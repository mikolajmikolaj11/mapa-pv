"""Pomiar czasu ładowania pinezek i zbioru rysowanych pinezek – prawdziwa aplikacja w Chrome bez okna.

Tylko ODCZYT bazy: zapisy (POST/PATCH/DELETE do /rest/v1/) są przechwytywane i NIE trafiają do bazy
(odpowiedź udawana), żeby test edycji nie ruszał danych.

Użycie (Python z venv):
  pomiar_ladowania.py --katalog <folder z aplikacją> --etykieta przed|po --konto admin|handlowiec
                      --scenariusze plik.json [--siec brak|4g] [--powtorzenia N] [--wyniki <folder>]
Każdy scenariusz: {"nazwa", "c": [lat, lon], "z": zoom, "filtry": {kat: true/false}, "przelacz": {kat: bool} (opcjonalnie),
                   "edycja": true (opcjonalnie – test zapisu statusu/notatki na przechwyconym zapytaniu)}
Hasła kont z C:\\MapaPV\\.env (ADMIN_*, HANDLOWIEC_*). Do aplikacji (tylko na czas testu, w kopii serwowanej
lokalnie) dopisywany jest uchwyt window.__pvT do odczytu listy pinezek; plik w repo się nie zmienia.
Listy id zapisywane są w folderze --wyniki (poza git – to współrzędne domów).
"""
import argparse
import base64
import functools
import http.server
import json
import os
import socket
import struct
import subprocess
import sys
import tempfile
import threading
import time
import urllib.parse
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from zrzut_schematu import env  # noqa: E402

CHROME = r'C:\Program Files\Google\Chrome\Application\chrome.exe'
HOOK = ("window.__pvT={P:()=>P,cat:cat,STAT:STAT,map:map,ADM:()=>ADM,byId:()=>byId,OQ:()=>OQ,open:open,"
        "cur:()=>cur};\n")
SIECI = {'brak': None,
         '4g': {'offline': False, 'latency': 100, 'downloadThroughput': 750 * 1024, 'uploadThroughput': 250 * 1024}}


# ---------- minimalny klient WebSocket (bez dodatkowych bibliotek) ----------
class WS:
    def __init__(self, url):
        u = urllib.parse.urlparse(url)
        self.s = socket.create_connection((u.hostname, u.port), timeout=120)
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall((f'GET {u.path} HTTP/1.1\r\nHost: {u.hostname}:{u.port}\r\nUpgrade: websocket\r\n'
                        f'Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n').encode())
        buf = b''
        while b'\r\n\r\n' not in buf:
            buf += self.s.recv(4096)
        head, self.rest = buf.split(b'\r\n\r\n', 1)
        if b' 101 ' not in head.split(b'\r\n')[0]:
            raise RuntimeError(head.decode(errors='replace'))

    def _read(self, n):
        while len(self.rest) < n:
            d = self.s.recv(1 << 20)
            if not d:
                raise ConnectionError('ws zamknięty')
            self.rest += d
        out, self.rest = self.rest[:n], self.rest[n:]
        return out

    def send(self, text):
        data = text.encode()
        h = bytearray([0x81])
        n = len(data)
        if n < 126:
            h.append(0x80 | n)
        elif n < 65536:
            h.append(0x80 | 126); h += struct.pack('>H', n)
        else:
            h.append(0x80 | 127); h += struct.pack('>Q', n)
        mask = os.urandom(4)
        self.s.sendall(bytes(h) + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def recv(self):
        msg = b''
        while True:
            b1, b2 = self._read(2)
            op, n = b1 & 0x0F, b2 & 0x7F
            if n == 126:
                n = struct.unpack('>H', self._read(2))[0]
            elif n == 127:
                n = struct.unpack('>Q', self._read(8))[0]
            data = self._read(n)
            if op == 9:
                continue
            if op == 8:
                raise ConnectionError('ws close')
            msg += data
            if b1 & 0x80:
                return msg.decode()


class CDP:
    def __init__(self, ws):
        self.ws, self.n, self.events = ws, 0, []
        self.handlers = []

    def call(self, method, **params):
        self.n += 1
        i = self.n
        self.ws.send(json.dumps({'id': i, 'method': method, 'params': params}))
        while True:
            m = json.loads(self.ws.recv())
            if m.get('id') == i:
                if 'error' in m:
                    raise RuntimeError(f"{method}: {m['error']}")
                return m.get('result', {})
            self._event(m)

    def _event(self, m):
        if 'method' in m:
            self.events.append((time.perf_counter(), m))
            for h in self.handlers:
                h(m)

    def pump(self, seconds):
        end = time.perf_counter() + seconds
        self.ws.s.settimeout(0.2)
        try:
            while time.perf_counter() < end:
                try:
                    m = json.loads(self.ws.recv())
                except socket.timeout:
                    continue
                self._event(m)
        finally:
            self.ws.s.settimeout(120)

    def ev(self, expr, await_promise=True):
        r = self.call('Runtime.evaluate', expression=expr, returnByValue=True, awaitPromise=await_promise)
        if 'exceptionDetails' in r:
            raise RuntimeError(json.dumps(r['exceptionDetails'])[:800])
        return r['result'].get('value')


# ---------- serwer lokalny z uchwytem testowym ----------
def serve(folder):
    folder = Path(folder)

    class H(http.server.SimpleHTTPRequestHandler):
        def __init__(self, *a, **k):
            super().__init__(*a, directory=str(folder), **k)

        def log_message(self, *a):
            pass

        def do_GET(self):
            path = urllib.parse.urlparse(self.path).path
            if path.endswith('/app.js'):
                t = (folder / 'app.js').read_text(encoding='utf-8')
                anchor = "if ('serviceWorker' in navigator)"
                assert anchor in t
                t = t.replace(anchor, HOOK + anchor).encode()
                self.send_response(200)
                self.send_header('Content-Type', 'application/javascript; charset=utf-8')
                self.send_header('Content-Length', str(len(t)))
                self.send_header('Cache-Control', 'no-store')
                self.end_headers()
                self.wfile.write(t)
                return
            return super().do_GET()

    srv = http.server.ThreadingHTTPServer(('127.0.0.1', 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv, srv.server_address[1]


def start_chrome(profile):
    port = 9300 + (os.getpid() % 500)
    p = subprocess.Popen([CHROME, '--headless=new', f'--remote-debugging-port={port}', f'--user-data-dir={profile}',
                          '--no-first-run', '--no-default-browser-check', '--disable-extensions',
                          '--window-size=412,915', 'about:blank'],
                         stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(100):
        try:
            with urllib.request.urlopen(f'http://127.0.0.1:{port}/json/list', timeout=2) as r:
                tabs = [t for t in json.load(r) if t.get('type') == 'page']
                if tabs:
                    return p, tabs[0]['webSocketDebuggerUrl']
        except OSError:
            pass
        time.sleep(0.2)
    raise RuntimeError('Chrome nie wstał')


class Siec:
    """Śledzi zapytania do Supabase /rest/v1/ i przechwytuje zapisy (nie trafiają do bazy)."""

    def __init__(self, cdp):
        self.cdp, self.req, self.zapisy = cdp, {}, []
        cdp.handlers.append(self.on)

    def reset(self):
        self.req = {}

    def on(self, m):
        meth, p = m['method'], m.get('params', {})
        if meth == 'Network.requestWillBeSent' and '/rest/v1/' in p['request']['url']:
            self.req[p['requestId']] = {'url': p['request']['url'], 'met': p['request']['method'], 't0': time.perf_counter(),
                                        't1': None, 'bajty': 0}
        elif meth == 'Network.responseReceived' and p.get('requestId') in self.req:
            self.req[p['requestId']]['http'] = p['response'].get('status')   # np. 500 = limit czasu zapytania w bazie
        elif meth in ('Network.loadingFinished', 'Network.loadingFailed') and p.get('requestId') in self.req:
            r = self.req[p['requestId']]
            r['t1'] = time.perf_counter()
            r['bajty'] = p.get('encodedDataLength', 0)
            # błąd = zerwane połączenie ALBO odpowiedź HTTP >= 400 (od 10.12.2026; wcześniej liczone tylko błędy sieci)
            r['blad'] = meth.endswith('Failed') or (r.get('http') or 0) >= 400
        elif meth == 'Fetch.requestPaused':
            rq = p['request']
            if rq['method'] in ('POST', 'PATCH', 'DELETE', 'PUT') and '/rest/v1/' in rq['url'] and '/rpc/' not in rq['url']:
                self.zapisy.append({'met': rq['method'], 'url': rq['url'], 'body': rq.get('postData')})
                q = urllib.parse.parse_qs(urllib.parse.urlparse(rq['url']).query)
                pid = (q.get('id', ['eq.x'])[0]).split('.', 1)[1]
                body = base64.b64encode(json.dumps([{'id': pid}]).encode()).decode()
                self.cdp.ws.send(json.dumps({'id': 10 ** 9 + len(self.zapisy), 'method': 'Fetch.fulfillRequest', 'params': {
                    'requestId': p['requestId'], 'responseCode': 200,
                    'responseHeaders': [{'name': 'Content-Type', 'value': 'application/json'},
                                        {'name': 'Access-Control-Allow-Origin', 'value': '*'}],
                    'body': body}}))
            else:
                self.cdp.ws.send(json.dumps({'id': 2 * 10 ** 9 + int(time.time() * 1000) % 10 ** 6, 'method': 'Fetch.continueRequest',
                                             'params': {'requestId': p['requestId']}}))

    def czekaj_cisza(self, start, cisza=2.5, limit=180, pierwsze=None):
        """Czeka, aż nie będzie zapytań w toku przez `cisza` s (i było co najmniej jedno do pins).
        pierwsze – słownik; zapisuje w nim 't' = czas (od start) pierwszego narysowania pinezki (sprawdzane co ok. 0,1 s)."""
        t_end = time.perf_counter() + limit
        while time.perf_counter() < t_end:
            self.cdp.pump(0.1 if pierwsze is not None and 't' not in pierwsze else 0.3)
            if pierwsze is not None and 't' not in pierwsze:
                try:
                    if self.cdp.ev(JS_ILE, await_promise=False):
                        pierwsze['t'] = round(time.perf_counter() - start, 2)
                except Exception:
                    pass
            tocz = [r for r in self.req.values() if r['t1'] is None]
            pins = [r for r in self.req.values() if '/rest/v1/pins' in r['url']]
            last = max([r['t1'] for r in self.req.values() if r['t1']] or [start])
            if pins and not tocz and time.perf_counter() - last >= cisza:
                return True
        self.niedokonczone = [r['met'] + ' ' + r['url'][:160] for r in self.req.values() if r['t1'] is None]
        return False

    def podsumuj(self, start):
        rs = list(self.req.values())
        pins = [r for r in rs if '/rest/v1/pins' in r['url'] or '/rest/v1/pin_admin' in r['url']]
        end_p = max([r['t1'] for r in pins if r['t1']] or [start])
        end_all = max([r['t1'] for r in rs if r['t1']] or [start])
        return {'czas_pinezki_s': round(end_p - start, 2), 'czas_wszystko_s': round(end_all - start, 2),
                'zapytania_pins': sum('/rest/v1/pins' in r['url'] for r in rs),
                'zapytania_pin_admin': sum('/rest/v1/pin_admin' in r['url'] for r in rs),
                'zapytania_razem': len(rs), 'kB_pinezki': round(sum(r['bajty'] for r in pins) / 1024),
                'kB_razem': round(sum(r['bajty'] for r in rs) / 1024),
                'bledy': sum(1 for r in rs if r.get('blad')),
                'bledy_http': sorted({r['http'] for r in rs if (r.get('http') or 0) >= 400})}


JS_ILE = """(() => { const T = window.__pvT; if (!T) return 0;
  return T.P().filter(p => { const c = T.cat(p); return T.STAT[c] && T.STAT[c].on; }).length; })()"""

JS_RYS = """(() => { const T = window.__pvT; if (!T) return null;
  const P = T.P(), d = P.filter(p => { const c = T.cat(p); return T.STAT[c] && T.STAT[c].on; });
  const b = T.map.getBounds(); const w = d.filter(p => b.contains([p.lat, p.lon]));
  const per = {}; for (const p of d) { const c = T.cat(p); per[c] = (per[c] || 0) + 1; }
  return { wP: P.length, rysowane: d.map(p => p.id).sort(), na_ekranie: w.length, kategorie: per,
           zoom: T.map.getZoom(), adm: Object.keys(T.ADM()).length };
})()"""


def zaloguj(cdp, base, email, haslo):
    cdp.call('Page.navigate', url=base + 'index.html')
    cdp.pump(3)
    if cdp.ev("getComputedStyle(document.getElementById('login')).display") == 'none':
        return
    cdp.ev(f"(document.getElementById('email').value={json.dumps(email)}, document.getElementById('pass').value={json.dumps(haslo)},"
           "document.getElementById('loginform').requestSubmit(), true)")
    cdp.pump(6)


def scenariusz(cdp, siec, base, sc, net, zimny=False):
    filtry = json.dumps(sc['filtry'])
    view = json.dumps({'c': sc['c'], 'z': sc['z']})
    cdp.ev(f"localStorage.setItem('pv_filters', {json.dumps(filtry)}); localStorage.setItem('pv_view', {json.dumps(view)});"
           "localStorage.removeItem('pv_queue');" + (" localStorage.removeItem('pv_pincache'); localStorage.removeItem('pv_cnt');" if zimny else "") + " true")
    cdp.call('Network.emulateNetworkConditions', **(SIECI[net] or {'offline': False, 'latency': 0, 'downloadThroughput': -1,
                                                                  'uploadThroughput': -1}))
    siec.reset()
    t0 = time.perf_counter()
    cdp.call('Page.navigate', url=base + 'index.html')
    pierwsze = {}
    ok = siec.czekaj_cisza(t0, pierwsze=pierwsze)
    wyn = {'scenariusz': sc['nazwa'], 'siec': net, 'zimny': zimny, 'cisza_ok': ok,
           'czas_pierwsze_pinezki_s': pierwsze.get('t'), **siec.podsumuj(t0)}
    if not ok:
        wyn['niedokonczone'] = getattr(siec, 'niedokonczone', [])
    rys = cdp.ev(JS_RYS)
    wyn.update({k: v for k, v in rys.items() if k != 'rysowane'})
    wyn['rysowane'] = rys['rysowane']
    if sc.get('przelacz'):
        siec.reset()
        t1 = time.perf_counter()
        for k, v in sc['przelacz'].items():
            cdp.ev(f"(() => {{ const e = document.querySelector('#filters input[data-k={k}]'); if (e && e.checked !== {str(v).lower()}) e.click(); return true; }})()")
        siec.czekaj_cisza(t1, cisza=2.5, limit=180)
        po = siec.podsumuj(t1)
        rys2 = cdp.ev(JS_RYS)
        wyn['po_przelaczeniu'] = {**po, **{k: v for k, v in rys2.items() if k != 'rysowane'}, 'rysowane': rys2['rysowane']}
    return wyn


def test_edycji(cdp, siec, base):
    """Edycja statusu i notatki – zapisy przechwycone (NIE trafiają do bazy).
    A: online, karta otwarta i dociągnięta w całości; B: bez internetu, karta otwarta bez pełnego wiersza."""
    out = {}
    ids = cdp.ev("""(() => { const T = window.__pvT; return T.P().filter(p => !p.status && !p.notatka && !p.pv && p.zrodlo !== 'reczne')
                    .slice(0, 2).map(p => p.id); })()""")
    if len(ids) < 2:
        return {'blad': 'brak pinezek do testu'}
    A, B = ids
    keys = lambda pid: cdp.ev(f"(() => {{ const p = window.__pvT.byId()[{json.dumps(pid)}]; return {{lite: !!p._lite, klucze: Object.keys(p).sort()}}; }})()")
    out['A'] = A; out['B'] = B
    out['A_przed_otwarciem'] = keys(A)
    cdp.ev(f"window.__pvT.open(window.__pvT.byId()[{json.dumps(A)}]); true")
    cdp.pump(3)
    out['A_po_otwarciu'] = keys(A)
    siec.zapisy.clear()
    cdp.ev("document.getElementById('note').value='TEST automatyczny'; document.querySelector('#tiles .st[data-s=ponownie]').click(); true")
    cdp.pump(2)
    out['A_zapis_online'] = list(siec.zapisy)
    siec.zapisy.clear()
    # B: bez internetu (przechwytywanie wyłączone, żeby zapytania naprawdę padały jak bez zasięgu)
    cdp.call('Fetch.disable')
    cdp.call('Network.emulateNetworkConditions', offline=True, latency=0, downloadThroughput=-1, uploadThroughput=-1)
    cdp.ev("window.dispatchEvent(new Event('offline')); true")
    cdp.ev(f"window.__pvT.open(window.__pvT.byId()[{json.dumps(B)}]); true")
    cdp.pump(2)
    out['B_po_otwarciu_offline'] = keys(B)
    cdp.ev("document.getElementById('note').value='TEST offline'; document.querySelector('#tiles .st[data-s=ponownie]').click(); true")
    cdp.pump(2)
    cdp.ev("document.getElementById('note').value='TEST offline 2'; document.getElementById('note').dispatchEvent(new Event('change')); true")
    cdp.pump(2)
    out['B_kolejka_offline'] = cdp.ev("JSON.parse(localStorage.getItem('pv_queue')||'[]')")
    out['B_ekran'] = cdp.ev(f"(() => {{ const p = window.__pvT.byId()[{json.dumps(B)}]; return {{status: p.status, notatka: p.notatka}}; }})()")
    out['B_zapisy_w_trakcie_offline'] = list(siec.zapisy)
    cdp.call('Fetch.enable', patterns=[{'urlPattern': '*/rest/v1/*', 'requestStage': 'Request'}])
    cdp.call('Network.emulateNetworkConditions', offline=False, latency=0, downloadThroughput=-1, uploadThroughput=-1)
    cdp.ev("window.dispatchEvent(new Event('online')); true")
    cdp.pump(5)
    out['B_zapis_po_powrocie_sieci'] = list(siec.zapisy)
    out['kolejka_po'] = cdp.ev("JSON.parse(localStorage.getItem('pv_queue')||'[]')")
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--katalog', required=True)
    ap.add_argument('--etykieta', required=True)
    ap.add_argument('--konto', choices=['admin', 'handlowiec'], required=True)
    ap.add_argument('--scenariusze', required=True)
    ap.add_argument('--siec', default='brak', choices=list(SIECI))
    ap.add_argument('--powtorzenia', type=int, default=1)
    ap.add_argument('--edycja', action='store_true')
    ap.add_argument('--zimny', action='store_true', help='przed każdym scenariuszem kasuje zapamiętane pinezki i liczniki')
    ap.add_argument('--zrzut', help='folder na zrzuty ekranu po każdym scenariuszu (bez kafelków Geoportalu)')
    ap.add_argument('--wyniki', required=True)
    a = ap.parse_args()
    E = env()
    email, haslo = (E['ADMIN_EMAIL'], E['ADMIN_PASSWORD']) if a.konto == 'admin' else (E['HANDLOWIEC_EMAIL'], E['HANDLOWIEC_PASSWORD'])
    srv, port = serve(a.katalog)
    base = f'http://127.0.0.1:{port}/'
    prof = tempfile.mkdtemp(prefix='pv_pomiar_')
    proc, wsurl = start_chrome(prof)
    wyniki = []
    try:
        cdp = CDP(WS(wsurl))
        siec = Siec(cdp)
        cdp.call('Network.enable')
        cdp.call('Page.enable')
        cdp.call('Network.setCacheDisabled', cacheDisabled=True)
        # kafelki Geoportalu zablokowane (mierzymy bazę; serwerów GUGiK nie obciążamy – także przy zrzutach ekranu)
        cdp.call('Network.setBlockedURLs', urls=['*geoportal.gov.pl*', '*gugik.gov.pl*'])
        cdp.call('Emulation.setDeviceMetricsOverride', width=412, height=915, deviceScaleFactor=2, mobile=True)
        zaloguj(cdp, base, email, haslo)
        for sc in json.loads(Path(a.scenariusze).read_text(encoding='utf-8')):
            for n in range(a.powtorzenia):
                w = scenariusz(cdp, siec, base, sc, a.siec, a.zimny)
                if a.zrzut:
                    cdp.pump(sc.get('czekaj_zrzut', 4))
                    png = cdp.call('Page.captureScreenshot', format='png')['data']
                    zf = Path(a.zrzut) / f"{a.etykieta}_{sc['nazwa']}.png"
                    zf.parent.mkdir(parents=True, exist_ok=True)
                    zf.write_bytes(base64.b64decode(png))
                    w['zrzut'] = str(zf)
                w.update({'etykieta': a.etykieta, 'konto': a.konto, 'powtorzenie': n + 1})
                wyniki.append(w)
                print(json.dumps({k: v for k, v in w.items() if k not in ('rysowane',)}, ensure_ascii=False, default=str)[:600], flush=True)
        if a.edycja:
            cdp.call('Fetch.enable', patterns=[{'urlPattern': '*/rest/v1/*', 'requestStage': 'Request'}])
            ed = test_edycji(cdp, siec, base)
            wyniki.append({'etykieta': a.etykieta, 'konto': a.konto, 'test_edycji': ed})
            print(json.dumps(ed, ensure_ascii=False)[:3000], flush=True)
    finally:
        proc.kill()
        srv.shutdown()
    out = Path(a.wyniki)
    out.mkdir(parents=True, exist_ok=True)
    f = out / f'{a.etykieta}_{a.konto}_{a.siec}_{Path(a.scenariusze).stem}.json'
    f.write_text(json.dumps(wyniki, ensure_ascii=False, indent=1), encoding='utf-8')
    print('zapisano', f)


if __name__ == '__main__':
    main()
