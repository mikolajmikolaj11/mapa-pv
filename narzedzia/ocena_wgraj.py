"""Wgrywa partię do strony /ocena/: wiersze do ocena_pinezki i paski img/s000.jpg do prywatnego kosza 'ocena'.

Loguje się kontem administratora z C:\\MapaPV\\.env (ADMIN_EMAIL / ADMIN_PASSWORD) – działa przez te same zasady RLS co strona.
użycie: C:\\MapaPV\\venv\\Scripts\\python.exe narzedzia\\ocena_wgraj.py KATALOG_PARTII NAZWA
  np.   ... ocena_wgraj.py C:\\MapaPV\\wojewodztwa\\14_mazowieckie\\ocena\\maz_szara1 maz_szara1
Nie nadpisuje ocen. Ponowne uruchomienie aktualizuje opisy domów i obrazki.

Partie ramek (pilotaż detektora, od 2.12.2026): katalog z pozycje.json (format dane/ramki/FORMAT.md) zamiast partia.json;
nazwa musi zaczynać się od 'ramki_'; lista ramek idzie do kolumny ocena_pinezki.ramki (wymaga sql/10_ramki.sql).
  --sucho  tylko sprawdza pliki i powtórzenia i pokazuje, co zostałoby wysłane (loguje się tylko do odczytu, nic nie zapisuje).

Powtórzenia (od 2.12.2026, ZESPOL.md pkt 4): jeden dom może być naraz tylko w jednej OTWARTEJ partii.
Przed wgraniem (także w --sucho) skrypt czyta ocena_pinezki, ocena_oceny i ocena_ramki i odmawia, jeśli któryś dom partii
jest w innej otwartej partii – po tym samym id albo w promieniu --promien metrów (domyślnie 60; 0 = tylko po id).
Otwarta partia = ma choć jedną pozycję bez oceny (zwykła: brak wiersza w ocena_oceny; ramki_*: brak 'gotowe' w ocena_ramki).
Ta sama nazwa partii (ponowne wgranie/aktualizacja) nie jest powtórzeniem.
  --promien M  promień sprawdzania w metrach (domyślnie 60).
"""
import json
import math
import sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_pin_admin import E, KEY, URL, http, login  # noqa: E402
import time  # noqa: E402
import urllib.request  # noqa: E402

POLA = ['id', 'nr', 'T', 'bidx', 'e', 'n', 'lat', 'lon', 'grupa', 'v4', 'v6', 'na_mapie', 'adres', 'miejscowosc', 'gmina', 'sp', 'si']


def upload(token, path, data):
    req = urllib.request.Request(f'{URL}/storage/v1/object/ocena/{path}', method='POST', data=data,
                                 headers={'apikey': KEY, 'Authorization': f'Bearer {token}', 'Content-Type': 'image/jpeg',
                                          'x-upsert': 'true', 'cache-control': '3600'})
    for proba in range(6):           # chwilowe błędy serwera (np. 520/502/503) – ponawiamy
        try:
            with urllib.request.urlopen(req, timeout=120) as r:
                return r.status
        except Exception:
            if proba == 5:
                raise
            time.sleep(5 * (proba + 1))


POLA_RAMKI = ('rid', 'xywh', 'xywh_p')     # minimum potrzebne stronie; pełny opis ramek zostaje w pozycje.json


def sprawdz_ramki(R, nazwa):
    """Partia ramek: nazwa ramki_*, każda ramka ma rid i xywh_p, rid unikalne w pozycji."""
    if not nazwa.startswith('ramki_'):
        raise SystemExit(f'Partia z ramkami musi mieć nazwę ramki_…, a jest: {nazwa}')
    for r in R:
        rk = r.get('ramki')
        if not isinstance(rk, list):
            raise SystemExit(f'{r.get("id")}: brak listy ramek')
        rids = [x.get('rid') for x in rk]
        if len(set(rids)) != len(rids) or not all(isinstance(x, str) and x[:1] == 'r' for x in rids):
            raise SystemExit(f'{r.get("id")}: złe rid ramek {rids}')
        for x in rk:
            if not (isinstance(x.get('xywh_p'), list) and len(x['xywh_p']) == 4):
                raise SystemExit(f'{r.get("id")}/{x.get("rid")}: brak xywh_p')


def pobierz(tok, sciezka):
    """GET z PostgREST stronami po 1000 (tylko odczyt)."""
    w = []
    while True:
        s, part = http('GET', f'{sciezka}&limit=1000&offset={len(w)}', tok)
        if s != 200:
            raise SystemExit(f'Błąd odczytu {sciezka.split("?")[0]}: HTTP {s} {part}')
        w += part
        if len(part) < 1000:
            return w


def otwarte_partie(pinezki, oceny, ramki):
    """Zbiór nazw partii, w których choć jedna pozycja nie jest oceniona."""
    zrobione = {(o['partia'], o['id']) for o in oceny}
    zrobione |= {(o['partia'], o['id']) for o in ramki if o.get('gotowe')}
    return {p['partia'] for p in pinezki if (p['partia'], p['id']) not in zrobione}


def odleglosc_m(lat1, lon1, lat2, lon2):
    x = math.radians(lon2 - lon1) * math.cos(math.radians((lat1 + lat2) / 2))
    y = math.radians(lat2 - lat1)
    return 6371000 * math.hypot(x, y)


def powtorzenia(R, nazwa, pinezki, otwarte, promien=60.0):
    """Domy partii R, które są w innej otwartej partii: ten sam id albo bliżej niż promien metrów.
    Zwraca listę (id_nowy, partia_inna, id_inny, odległość_m) posortowaną."""
    inne = [p for p in pinezki if p['partia'] != nazwa and p['partia'] in otwarte]
    po_id = defaultdict(list)
    siatka = defaultdict(list)
    krok = max(promien, 1.0) / 111000.0          # komórka siatki w stopniach szerokości (>= promień)
    for p in inne:
        po_id[p['id']].append(p)
        siatka[(int(p['lat'] // krok), int(p['lon'] // krok))].append(p)
    wynik = set()
    for r in R:
        for p in po_id.get(r['id'], ()):
            wynik.add((r['id'], p['partia'], p['id'], 0.0))
        if promien <= 0:
            continue
        cy, cx = int(r['lat'] // krok), int(r['lon'] // krok)
        zasieg = 1 + int(1 / max(math.cos(math.radians(r['lat'])), 0.1))   # długość: stopień krótszy niż szerokość
        for dy in (-1, 0, 1):
            for dx in range(-zasieg, zasieg + 1):
                for p in siatka.get((cy + dy, cx + dx), ()):
                    d = odleglosc_m(r['lat'], r['lon'], p['lat'], p['lon'])
                    if d <= promien:
                        wynik.add((r['id'], p['partia'], p['id'], round(d, 1)))
    return sorted(wynik, key=lambda w: (w[0], w[3], w[1], w[2]))


def sprawdz_powtorzenia(tok, R, nazwa, promien):
    """Czyta bazę (tylko odczyt) i drukuje wynik; zwraca listę powtórzeń."""
    pinezki = pobierz(tok, '/rest/v1/ocena_pinezki?select=partia,id,lat,lon&order=partia,id')
    oceny = pobierz(tok, '/rest/v1/ocena_oceny?select=partia,id&order=partia,id')
    ramki = pobierz(tok, '/rest/v1/ocena_ramki?select=partia,id,gotowe&order=partia,id')
    otwarte = otwarte_partie(pinezki, oceny, ramki)
    juz = sum(1 for p in pinezki if p['partia'] == nazwa)
    inne_otw = sorted(otwarte - {nazwa})
    print(f'Baza: pozycji w ocena_pinezki {len(pinezki)}, otwartych partii (poza {nazwa}) {len(inne_otw)}: '
          f'{", ".join(inne_otw) or "brak"}')
    print(f'Partia {nazwa} w bazie: ' + (f'TAK ({juz} pozycji) – to będzie aktualizacja' if juz else 'NIE – nowa partia'))
    pw = powtorzenia(R, nazwa, pinezki, otwarte, promien)
    if pw:
        domy = len({w[0] for w in pw})
        print(f'POWTÓRZENIA: {domy} domów partii {nazwa} jest w innych otwartych partiach '
              f'(ten sam id albo ≤ {promien:g} m):')
        for w in pw:
            print(f'  {w[0]}  ->  {w[1]} / {w[2]}  ' + ('(ten sam id)' if w[0] == w[2] else f'({w[3]} m)'))
    else:
        print(f'Powtórzenia: brak (sprawdzono po id i w promieniu {promien:g} m)')
    return pw


def main():
    argv = sys.argv[1:]
    promien = 60.0
    if '--promien' in argv:
        i = argv.index('--promien')
        promien = float(argv[i + 1])
        del argv[i:i + 2]
    arg = [a for a in argv if not a.startswith('--')]
    sucho = '--sucho' in argv
    kat, nazwa = Path(arg[0]), arg[1]
    plik = kat / 'partia.json' if (kat / 'partia.json').exists() else kat / 'pozycje.json'
    R = json.loads(plik.read_text(encoding='utf-8'))
    z_ramkami = any('ramki' in r for r in R)
    if z_ramkami:
        sprawdz_ramki(R, nazwa)
    elif nazwa.startswith('ramki_'):
        raise SystemExit('Nazwa ramki_… zarezerwowana dla partii z ramkami')
    rows = [{('t' if k == 'T' else k): r.get(k) for k in POLA} | {'partia': nazwa} for r in R]
    for row in rows:   # partie oceniacza (7.12.2026): na_mapie = {mistrz, k3A, k3B}; kolumna jest boolean -> stan mapy (mistrz)
        if isinstance(row.get('na_mapie'), dict):
            row['na_mapie'] = bool(row['na_mapie'].get('mistrz'))
    if z_ramkami:
        for row, r in zip(rows, R):
            row['ramki'] = [{k: x.get(k) for k in POLA_RAMKI} for x in r['ramki']]
    imgs = sorted((kat / 'img').glob('s*.jpg'))
    brak = sorted({f's{r["sp"]:03d}.jpg' for r in R} - {p.name for p in imgs})
    if brak:
        raise SystemExit(f'Brak pasków: {brak}')
    ids = [r['id'] for r in R]
    if len(set(ids)) != len(ids):
        raise SystemExit(f'Ten sam dom dwa razy w partii: {sorted({i for i in ids if ids.count(i) > 1})}')
    tok, _ = login(E['ADMIN_EMAIL'], E['ADMIN_PASSWORD'])
    pw = sprawdz_powtorzenia(tok, R, nazwa, promien)
    if pw:
        raise SystemExit(f'ODMOWA: partia {nazwa} NIE zostanie wgrana – domy są już w innych otwartych partiach '
                         f'(lista wyżej). Usuń je z partii albo dokończ/zamknij tamte partie.')
    if sucho:
        nr = sum(len(r.get('ramki') or []) for r in rows)
        print(f'PRÓBA NA SUCHO {nazwa} ({plik.name}): pozycji {len(rows)}, ramek {nr}, pasków {len(imgs)}; nic nie wysłano')
        print('pierwszy wiersz:', json.dumps(rows[0], ensure_ascii=False))
        return
    for i in range(0, len(rows), 500):
        s, d = http('POST', '/rest/v1/ocena_pinezki?on_conflict=partia,id', tok, rows[i:i + 500],
                    {'Prefer': 'resolution=merge-duplicates,return=minimal'})
        if s >= 300:
            raise SystemExit(f'Błąd zapisu domów: HTTP {s} {d}')
    for p in imgs:
        upload(tok, f'{nazwa}/{p.name}', p.read_bytes())
    print(f'Partia {nazwa}: domów wysłanych {len(rows)}, pasków wgranych {len(imgs)}')


if __name__ == '__main__':
    main()
