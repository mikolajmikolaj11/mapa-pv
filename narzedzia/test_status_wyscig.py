"""Test „status nie łapie za pierwszym razem” (12.12.2026) – prawdziwa aplikacja w Chrome bez okna, konto administratora.

Nic nie zapisuje w bazie: zapisy (PATCH/POST/DELETE do /rest/v1/, poza /rpc/) są przechwytywane i dostają udawaną
odpowiedź (jak w pomiar_ladowania.py). Przebieg jak u użytkownika:
 1) pierwsze otwarcie z filtrem „Potencjał” (tryb całej Polski) – telefon zapamiętuje pinezki,
 2) ponowne otwarcie aplikacji: pinezki z pamięci telefonu są od razu na mapie, wczytywanie z bazy trwa,
 3) w tym czasie: otwarcie karty domu i kliknięcie statusu „Nie zainteresowany”,
 4) po wczytaniu: czy dom w pamięci aplikacji ma nowy status, czy otwarta karta wskazuje ten sam obiekt.
Dom testowy: prywatny status „potencjał” w pin_admin i pusty status w pins (zapis i tak nie trafia do bazy).
Użycie: test_status_wyscig.py --katalog <folder aplikacji> [--powtorzenia N]
"""
import argparse
import json
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import pomiar_ladowania as PL  # noqa: E402
from zrzut_schematu import env  # noqa: E402

FILTRY = {"nowe_p": False, "nowe_m": False, "nowe": False, "reczne": False, "ponownie": False, "lead": False,
          "spotkanie": False, "umowa": False, "potencjal": True, "nie": False, "usun": False}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--katalog', required=True)
    ap.add_argument('--powtorzenia', type=int, default=2)
    a = ap.parse_args()
    E = env()
    srv, port = PL.serve(a.katalog)
    base = f'http://127.0.0.1:{port}/'
    proc, wsurl = PL.start_chrome(tempfile.mkdtemp(prefix='pv_wyscig_'))
    wyniki = []
    try:
        cdp = PL.CDP(PL.WS(wsurl))
        siec = PL.Siec(cdp)
        cdp.call('Network.enable'); cdp.call('Page.enable')
        cdp.call('Network.setCacheDisabled', cacheDisabled=True)
        cdp.call('Network.setBlockedURLs', urls=['*geoportal.gov.pl*', '*gugik.gov.pl*'])
        cdp.call('Fetch.enable', patterns=[{'urlPattern': '*/rest/v1/*', 'requestStage': 'Request'}])
        cdp.call('Emulation.setDeviceMetricsOverride', width=412, height=915, deviceScaleFactor=2, mobile=True)
        PL.zaloguj(cdp, base, E['ADMIN_EMAIL'], E['ADMIN_PASSWORD'])
        view = json.dumps({'c': [51.9, 19.5], 'z': 6})
        cdp.ev(f"localStorage.setItem('pv_filters', {json.dumps(json.dumps(FILTRY))}); localStorage.setItem('pv_view', {json.dumps(view)}); true")
        siec.reset(); t0 = time.perf_counter()
        cdp.call('Page.navigate', url=base + 'index.html'); siec.czekaj_cisza(t0)   # 1) pierwsze otwarcie
        for n in range(a.powtorzenia):
            mam = cdp.ev("!!localStorage.getItem('pv_pincache')")
            siec.reset(); siec.zapisy.clear(); t0 = time.perf_counter()
            cdp.call('Page.navigate', url=base + 'index.html')                       # 2) ponowne otwarcie
            pid = None
            while time.perf_counter() - t0 < 20 and not pid:                          # pinezki z pamięci telefonu
                cdp.pump(0.05)
                try:
                    pid = cdp.ev("""(() => { const T = window.__pvT; if (!T || !T.P().length) return null;
                        const A = T.ADM(); const p = T.P().find(p => !p.status && !p.notatka && !p.pv && A[p.id] && A[p.id].status === 'potencjal');
                        return p ? p.id : null; })()""", await_promise=False)
                except Exception:
                    pid = None
            t_klik = round(time.perf_counter() - t0, 2)
            if not pid:
                wyniki.append({'proba': n + 1, 'blad': 'brak domu testowego na mapie z pamięci telefonu', 'cache': mam}); continue
            cdp.ev(f"window.__pvT.open(window.__pvT.byId()[{json.dumps(pid)}]); document.querySelector('#tiles .st[data-s=nie]').click(); true")
            cdp.pump(1)
            zapis = [z['met'] for z in siec.zapisy]
            pins_w_toku = [r for r in siec.req.values() if '/rest/v1/pins' in r['url'] and r['t1'] is None]
            siec.czekaj_cisza(t0)
            stan = cdp.ev(f"""(() => {{ const T = window.__pvT, p = T.byId()[{json.dumps(pid)}];
                return {{ status_w_pamieci: p ? p.status : '(brak)', kategoria_na_mapie: p ? T.cat(p) : '(brak)',
                          karta_ten_sam_obiekt: T.cur() === p, karta_status: T.cur() ? T.cur().status : null }}; }})()""")
            wyniki.append({'proba': n + 1, 'cache': mam, 'klik_po_s': t_klik, 'zapis_przechwycony': zapis,
                           'paczki_pinezek_w_toku_przy_zapisie': len(pins_w_toku), **stan,
                           'OK': stan['status_w_pamieci'] == 'nie' and stan['karta_ten_sam_obiekt']})
            print(json.dumps(wyniki[-1], ensure_ascii=False), flush=True)
            cdp.ev("localStorage.removeItem('pv_queue'); true")
    finally:
        proc.kill(); srv.shutdown()
    print('WYNIK:', sum(1 for w in wyniki if w.get('OK')), '/', len(wyniki), 'prób OK')


if __name__ == '__main__':
    main()
