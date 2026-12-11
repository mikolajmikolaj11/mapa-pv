"""Wgrywanie plików powiatów i plików statusów prosto do bazy – ta sama logika co przyciski w app.js.

  • „🔁 Aktualizuj powiat z pliku”   (app.js: $('updfile').onchange, normalize, dist)
  • „Wczytaj moje statusy z pliku”  (app.js: $('statfile').onchange)

Wszystko idzie w JEDNEJ transakcji. Domyślnie to próba na sucho (na końcu cofa). Z --zapisz zapisuje.
Zabezpieczenie: suma kontrolna wszystkich kolumn pinezek „z działaniem” (status, pv, notatka, ręczne,
ukryta_admin, prywatny status w pin_admin, a dodatkowo przypisane komuś) oraz całej tabeli historia –
musi być identyczna przed i po. Osobno pin_admin: wiersze spoza plików statusów identyczne (md5 wiersza),
wiersze z plików – zgodne z plikiem (od 1.12.2026, propozycja kontrolera). Jeśli nie – całość jest cofana.

Uruchomienie (powiaty po kolei, w podanej kolejności; statusy po wszystkich powiatach, jak w aplikacji):
  C:\\MapaPV\\venv\\Scripts\\python.exe narzedzia\\wgraj_powiaty.py --powiaty P1.json P2.json ... --statusy S1.json S2.json ... [--zapisz]
Można podać same --powiaty albo same --statusy.
--tylko-nowe (od 11.12.2026): statusy wpisywane WYŁĄCZNIE pinezkom bez żadnego działania (bez wiersza pin_admin,
bez statusu/pv/notatki/ukrycia/przypisania, nie ręczne, bez wpisów historii) – sprawdzane w tej samej transakcji
(przy --zapisz po blokadzie tabel); pozostałe pomijane i liczone; istniejących wierszy pin_admin nic nie nadpisze.
Od 11.12.2026 (ta sama logika i ten sam wynik, krótsza transakcja):
  • pinezki pobierane z bazy RAZ na wywołanie (tylko kolumny potrzebne do decyzji) i aktualizowane w pamięci po każdym
    pliku – dawniej cała tabela `select *` przed każdym plikiem;
  • transakcja ma idle_in_transaction_session_timeout = 60 s (SET LOCAL) – jeśli połączenie zerwie się w trakcie, osierocona sesja
    (z blokadą tabel przy --zapisz) sama się zamknie po minucie, a baza cofnie transakcję;
  • błąd sieci (psycopg.OperationalError) przed zatwierdzeniem = nowe połączenie, NOWA transakcja i sumy kontrolne
    liczone od nowa (do --ponowienia razy, domyślnie 3, co 60 s). Błąd w trakcie samego COMMIT nie jest ponawiany –
    stan nieznany, narzędzie kończy się kodem 3 i trzeba sprawdzić bazę.
"""
import argparse
import hashlib
import json
import math
from collections import defaultdict
from datetime import datetime, timezone
from pathlib import Path
import sys
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import psycopg  # noqa: E402
from zrzut_schematu import HOSTS, REF, env  # noqa: E402

PIN_COLS = ['id', 'adres', 'miejscowosc', 'gmina', 'lat', 'lon', 'zrodlo', 'pewnosc', 'wynik', 'obszar']


# ---------- dokładne odpowiedniki funkcji z app.js ----------
def js_round(x):                       # Math.round: połówki w górę
    return math.floor(x + 0.5)


def normalize(r):                      # app.js normalize()
    try:
        lat, lon = float(r.get('lat')), float(r.get('lon'))
    except (TypeError, ValueError):
        return None
    if not (math.isfinite(lat) and math.isfinite(lon)):
        return None
    w = r.get('wynik')
    return {
        'id': r.get('id') or f'd{js_round(lat * 1e5)}_{js_round(lon * 1e5)}',
        'adres': r.get('adres') or None, 'miejscowosc': r.get('miejscowosc') or None, 'gmina': r.get('gmina') or None,
        'lat': lat, 'lon': lon, 'zrodlo': r.get('zrodlo') or 'nowe', 'pewnosc': r.get('pewnosc') or None,
        'wynik': float(w) if w is not None and w != '' else None, 'obszar': r.get('obszar') or None,
    }


def dist(a, b):                        # app.js dist() – haversine
    R, rad = 6371000, math.pi / 180
    dl, dn = (b['lat'] - a['lat']) * rad, (b['lon'] - a['lon']) * rad
    x = math.sin(dl / 2) ** 2 + math.cos(a['lat'] * rad) * math.cos(b['lat'] * rad) * math.sin(dn / 2) ** 2
    return 2 * R * math.asin(math.sqrt(x))


class Siatka:                          # tylko przyspieszenie list.some(p => dist(p, r) < m); oczko > 100 m > 30 m
    def __init__(self, lst):
        self.g = defaultdict(list)
        for p in lst:
            self.g[self.k(p)].append(p)

    @staticmethod
    def k(p):
        return int(math.floor(p['lat'] * 1000)), int(math.floor(p['lon'] * 600))

    def near(self, r, m):
        a, b = self.k(r)
        return any(dist(p, r) < m for i in (a - 1, a, a + 1) for j in (b - 1, b, b + 1) for p in self.g.get((i, j), ()))


# ---------- baza ----------
def polacz():
    pw = env()['SUPABASE_DB_PASSWORD']
    for h in HOSTS:
        try:
            return psycopg.connect(host=h, port=5432, dbname='postgres', user=f'postgres.{REF}', password=pw,
                                   sslmode='require', connect_timeout=15)
        except psycopg.OperationalError:
            continue
    raise SystemExit('Nie udało się połączyć z bazą.')


def wszystkie(cur):                    # fetchAllPins()
    cur.execute('select * from public.pins order by id')
    cols = [d.name for d in cur.description]
    return [dict(zip(cols, r)) for r in cur.fetchall()]


# kolumny pinezek, z których korzysta decyzja (touched, przypisane, obszar, odległości) – bez adresów i danych klienta
LEKKIE = ['id', 'lat', 'lon', 'obszar', 'status', 'pv', 'notatka', 'zrodlo', 'ukryta_admin', 'przypisany']


def wszystkie_lekkie(cur):
    cur.execute(f'select {", ".join(LEKKIE)} from public.pins order by id')
    return [dict(zip(LEKKIE, r)) for r in cur.fetchall()]


def adm(cur):                          # loadAdm()
    cur.execute('select pin_id, status, pv from public.pin_admin')
    return {r[0]: {'status': r[1], 'pv': r[2]} for r in cur.fetchall()}


def touched_f(ADM):                    # app.js touched()
    return lambda p: bool(p['status'] or p['pv'] or p['notatka'] or p['zrodlo'] == 'reczne' or p['ukryta_admin']
                          or (ADM.get(p['id']) and ADM[p['id']]['status']))


def kontrola(cur, ids, bez_historii=()):
    cur.execute("select coalesce(md5(string_agg(p::text, '|' order by p.id)), '') , count(*) from public.pins p where p.id = any(%s)", (list(ids),))
    piny = cur.fetchone()
    cur.execute("select coalesce(md5(string_agg(h::text, '|' order by h.id)), ''), count(*) from public.historia h "
                "where not (h.pin_id = any(%s))", (list(bez_historii),))
    hist = cur.fetchone()
    return piny, hist


def kontrola_admin(cur):
    """Prywatne statusy admina: pin_id -> md5 całego wiersza (status, pv, data)."""
    cur.execute("select pin_id, md5(a::text), status, pv from public.pin_admin a")
    return {r[0]: (r[1], r[2], r[3]) for r in cur.fetchall()}


def sprawdz_admin(przed, po, zapisane):
    """Wiersze pin_admin spoza plików statusów muszą być identyczne; zapisane – zgodne z plikiem. Zwraca listę błędów."""
    bledy = []
    for pid, (h, _, _) in przed.items():
        if pid in zapisane:
            continue
        if pid not in po:
            bledy.append(f'zniknął prywatny status pinezki {pid}')
        elif po[pid][0] != h:
            bledy.append(f'zmienił się prywatny status pinezki {pid}')
    for pid in po:
        if pid not in przed and pid not in zapisane:
            bledy.append(f'nowy prywatny status spoza plików: {pid}')
    for pid, (st, pv) in zapisane.items():
        if pid not in po or (po[pid][1], po[pid][2]) != (st, pv):
            bledy.append(f'prywatny status {pid} niezgodny z plikiem')
    return bledy


# ---------- „Aktualizuj powiat z pliku” ----------
def aktualizuj_powiat(cur, plik, ALL, ADM):
    """ALL (lista pinezek, kolumny LEKKIE) i ADM (pin_admin) to stan bazy w tej transakcji; po pliku funkcja zwraca
    nowy ALL i poprawia ADM tak, jak wyglądałyby po ponownym odczycie z bazy (dawniej: odczyt przed każdym plikiem)."""
    rows = [x for x in map(normalize, json.loads(Path(plik).read_text(encoding='utf-8'))) if x]
    areas = list(dict.fromkeys(r['obszar'] for r in rows if r['obszar']))
    if not rows or not areas:
        raise SystemExit(f'{plik}: plik nie wygląda na plik powiatu.')
    byAll = {p['id'] for p in ALL}
    touched = touched_f(ADM)
    inArea = [p for p in ALL if p['obszar'] in areas]
    newIds = {r['id'] for r in rows}
    toDelete = [p['id'] for p in inArea if not touched(p) and p['id'] not in newIds]
    dels = set(toDelete)
    keep = [p for p in ALL if p['id'] not in dels]
    handled = Siatka([p for p in keep if touched(p)])
    keepS = Siatka(keep)
    toAdd = [r for r in rows if r['id'] not in byAll and not handled.near(r, 30) and not keepS.near(r, 15)]
    # ostrzeżenie: usuwane pinezki przypisane komuś (aplikacja też by je usunęła)
    przyp = sum(1 for p in inArea if p['id'] in dels and p.get('przypisany'))
    for i in range(0, len(toDelete), 200):
        cur.execute('delete from public.pins where id = any(%s)', (toDelete[i:i + 200],))
    dodane = 0
    for i in range(0, len(toAdd), 500):
        part = toAdd[i:i + 500]
        cur.executemany(f'insert into public.pins ({", ".join(PIN_COLS)}) values ({", ".join(["%s"] * len(PIN_COLS))}) on conflict (id) do nothing',
                        [tuple(r[c] for c in PIN_COLS) for r in part])
        dodane += len(part)
    # stan po pliku w pamięci = to, co zwróciłby ponowny odczyt: usunięte znikają (z nimi ich wiersze pin_admin –
    # on delete cascade), dodane dochodzą raz (on conflict do nothing: przy powtórzonym id w pliku zostaje pierwszy)
    for pid in dels:
        ADM.pop(pid, None)
    nowe, widziane = [], set()
    for r in toAdd:
        if r['id'] in widziane:
            continue
        widziane.add(r['id'])
        nowe.append({'id': r['id'], 'lat': r['lat'], 'lon': r['lon'], 'obszar': r['obszar'], 'status': None, 'pv': None,
                     'notatka': None, 'zrodlo': r['zrodlo'], 'ukryta_admin': False, 'przypisany': None})
    return {'plik': Path(plik).name, 'obszar': ', '.join(areas), 'usuniete': len(toDelete), 'dodane': len(toAdd),
            'przypisane_usuniete': przyp}, keep + nowe


# ---------- „Wczytaj moje statusy z pliku” ----------
ST = {'potencjal': 'potencjal', 'potencjał': 'potencjal', 'ukryj': 'ukryj', 'usun': 'ukryj', 'usuń': 'ukryj'}


def wczytaj_statusy(cur, pliki, pomin=None):
    raw = []
    for f in pliki:
        j = json.loads(Path(f).read_text(encoding='utf-8'))
        if not isinstance(j, list):
            raise SystemExit(f'{f}: to nie jest lista statusów')
        raw += j
    items = []
    for r in raw:
        it = {'id': str(r['id']) if r.get('id') else None, 'stare': str(r['stare_id']) if r.get('stare_id') else None,
              'status': (ST.get(str(r['status']).lower(), 'zly') if r.get('status') else None),
              'pv': r.get('pv') if r.get('pv') in ('jest', 'nie') else None}
        if it['id'] or it['stare']:
            items.append(it)
    zle = sum(1 for r in items if r['status'] == 'zly')
    ids = list(dict.fromkeys(x for r in items for x in (r['id'], r['stare']) if x))
    cur.execute('select id from public.pins where id = any(%s)', (ids,))
    exist = {r[0] for r in cur.fetchall()}
    now = datetime.now(timezone.utc)
    rows, brak, brak_pot, zajete = {}, 0, [], 0
    for r in items:
        if r['status'] == 'zly':
            continue
        pid = r['id'] if r['id'] in exist else (r['stare'] if r['stare'] in exist else None)
        if not pid:
            brak += 1
            if r['status'] == 'potencjal':
                brak_pot.append(r)
            continue
        if pomin is not None and pid in pomin:   # --tylko-nowe: dom ma już jakieś działanie – nie ruszamy
            zajete += 1
            continue
        rows.pop(pid, None)            # Map.set: przy powtórce wygrywa ostatni wpis
        rows[pid] = (pid, r['status'], r['pv'], now)
    lst = list(rows.values())
    konfl = ('on conflict (pin_id) do nothing' if pomin is not None else
             'on conflict (pin_id) do update set status = excluded.status, pv = excluded.pv, zmieniono = excluded.zmieniono')
    cur.executemany('insert into public.pin_admin (pin_id, status, pv, zmieniono) values (%s, %s, %s, %s) ' + konfl, lst)
    n = lambda k: sum(1 for x in lst if x[1] == k)
    return {'zapisane': {x[0]: (x[1], x[2]) for x in lst}, 'zapisano': len(lst), 'potencjal': n('potencjal'), 'ukryte': n('ukryj'), 'pominieto_brak': brak, 'pominieto_zly': zle,
            'wejsciowe': len(items), 'brak_pot': brak_pot, 'pominieto_zajete': zajete}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--powiaty', nargs='*', default=[])
    ap.add_argument('--statusy', nargs='*', default=[])
    ap.add_argument('--zapisz', action='store_true')
    ap.add_argument('--tylko-nowe', action='store_true',
                    help='statusy tylko dla pinezek bez żadnego działania (bez pin_admin, statusu, notatki, historii itd.)')
    ap.add_argument('--pozwol-usunac-historie', nargs='*', default=[], metavar='PIN_ID',
                    help='pinezki, których wpisy historii mogą zniknąć razem z pinezką (tylko po zgodzie użytkownika)')
    ap.add_argument('--ponowienia', type=int, default=3, help='ile razy ponowić całość po błędzie sieci (domyślnie 3)')
    a = ap.parse_args()
    for nr in range(a.ponowienia + 1):
        stan = {'commit': False}
        t0 = time.time()
        try:
            jedna_proba(a, stan)
            print(f'Czas: {time.time() - t0:.0f} s')
            return
        except psycopg.OperationalError as e:
            if stan['commit']:
                print(f'BŁĄD SIECI W TRAKCIE ZATWIERDZANIA: {str(e).splitlines()[0]}')
                print('Stan nieznany – NIE ponawiam. Sprawdź w bazie, czy zmiany są zapisane (liczba pinezek, obszary).')
                sys.exit(3)
            print(f'\nBŁĄD SIECI po {time.time() - t0:.0f} s: {str(e).splitlines()[0]} – transakcja nie została zatwierdzona, '
                  f'baza ją cofa.', flush=True)
            if nr == a.ponowienia:
                raise SystemExit(f'Nie udało się po {a.ponowienia + 1} podejściach – nic nie zapisano.')
            print(f'PONOWIENIE {nr + 1}/{a.ponowienia} za 60 s: nowe połączenie, nowa transakcja, sumy kontrolne od nowa.\n', flush=True)
            time.sleep(60)


def jedna_proba(a, stan):
    con = polacz()
    with con:
        cur = con.cursor()
        # zerwane połączenie nie zostawi w bazie sesji z otwartą transakcją (i blokadą) dłużej niż minutę.
        # SET LOCAL – tylko w tej transakcji: pośrednik (Supavisor) oddaje połączenie serwera kolejnym klientom
        # i zwykły SET przechodziłby na nich (sprawdzone 11.12.2026).
        cur.execute("set local idle_in_transaction_session_timeout = '60s'")
        if a.zapisz:   # przy zapisie nikt nie zmieni danych w trakcie; próba na sucho nie blokuje pracy zespołu
            cur.execute('lock table public.pins, public.pin_admin in share row exclusive mode')
        ALL = wszystkie_lekkie(cur)
        ADM = adm(cur)
        t = touched_f(ADM)
        chron = {p['id'] for p in ALL if t(p) or p.get('przypisany')}
        przed = kontrola(cur, chron, a.pozwol_usunac_historie)
        adm_przed = kontrola_admin(cur)
        zapisane = {}
        print(f'Przed: pinezek {len(ALL)}, z Twoim działaniem (chronione) {przed[0][1]}, wpisów historii {przed[1][1]}, '
              f'prywatnych statusów {len(ADM)}\n')
        if a.powiaty:
            print(f'{"plik":30s} {"usunie":>7s} {"doda":>7s}')
            ADM_p = dict(ADM)   # kopia: --tylko-nowe niżej używa ADM sprzed powiatów, jak dawniej
            for f in a.powiaty:
                w, ALL = aktualizuj_powiat(cur, f, ALL, ADM_p)
                extra = f'   UWAGA: w tym {w["przypisane_usuniete"]} przypisanych komuś' if w['przypisane_usuniete'] else ''
                print(f'{w["plik"]:30s} {w["usuniete"]:7d} {w["dodane"]:7d}{extra}')
        if a.statusy:
            pomin = None
            if a.tylko_nowe:
                cur.execute('select distinct pin_id from public.historia where pin_id is not null')
                pomin = set(ADM) | chron | {r[0] for r in cur.fetchall()}
            s = wczytaj_statusy(cur, a.statusy, pomin)
            zapisane = s['zapisane']
            print(f'\nStatusy z {len(a.statusy)} plików ({s["wejsciowe"]} domów): zapisano {s["zapisano"]} '
                  f'(potencjał: {s["potencjal"]}, ukryte: {s["ukryte"]}); pominięto {s["pominieto_brak"]} – brak takiej pinezki; '
                  f'nieznany status: {s["pominieto_zly"]}')
            if a.tylko_nowe:
                print(f'--tylko-nowe: pominięto {s["pominieto_zajete"]} domów, które mają już działanie (pin_admin/status/notatka/historia itd.)')
            for r in s['brak_pot']:
                print(f'  domu z potencjałem nie ma w aplikacji: id {r["id"]}, stare_id {r["stare"]}')
        po = kontrola(cur, chron, a.pozwol_usunac_historie)
        cur.execute('select count(*) from public.pins')
        npo = cur.fetchone()[0]
        cur.execute('select count(*) from public.pin_admin')
        nadm = cur.fetchone()[0]
        print(f'\nPo: pinezek {npo}, chronionych {po[0][1]}, wpisów historii {po[1][1]}, prywatnych statusów {nadm}')
        if po != przed:
            con.rollback()
            raise SystemExit('UWAGA: zmieniły się pinezki z Twoim działaniem albo historia – WSZYSTKO COFNIĘTE.')
        print('Pinezki z Twoim działaniem i historia: identyczna suma kontrolna ✔')
        bl = sprawdz_admin(adm_przed, kontrola_admin(cur), zapisane)
        if bl:
            con.rollback()
            raise SystemExit('UWAGA: prywatne statusy (pin_admin) niezgodne – WSZYSTKO COFNIĘTE:\n  ' + '\n  '.join(bl[:20]))
        print(f'Prywatne statusy: {len(adm_przed) - len(set(adm_przed) & set(zapisane))} nieruszonych identycznych, '
              f'{len(zapisane)} zgodnych z plikami ✔')
        if a.zapisz:
            stan['commit'] = True
            con.commit()
            print('ZAPISANO w bazie.')
        else:
            con.rollback()
            print('PRÓBA NA SUCHO – cofnięto, nic nie zapisano. Dodaj --zapisz, żeby zapisać.')


if __name__ == '__main__':
    main()
