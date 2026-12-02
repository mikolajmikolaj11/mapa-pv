"""Wgrywa partię do strony /ocena/: wiersze do ocena_pinezki i paski img/s000.jpg do prywatnego kosza 'ocena'.

Loguje się kontem administratora z C:\\MapaPV\\.env (ADMIN_EMAIL / ADMIN_PASSWORD) – działa przez te same zasady RLS co strona.
użycie: C:\\MapaPV\\venv\\Scripts\\python.exe narzedzia\\ocena_wgraj.py KATALOG_PARTII NAZWA
  np.   ... ocena_wgraj.py C:\\MapaPV\\wojewodztwa\\14_mazowieckie\\ocena\\maz_szara1 maz_szara1
Nie nadpisuje ocen. Ponowne uruchomienie aktualizuje opisy domów i obrazki.

Partie ramek (pilotaż detektora, od 2.12.2026): katalog z pozycje.json (format dane/ramki/FORMAT.md) zamiast partia.json;
nazwa musi zaczynać się od 'ramki_'; lista ramek idzie do kolumny ocena_pinezki.ramki (wymaga sql/10_ramki.sql).
  --sucho  tylko sprawdza pliki i pokazuje, co zostałoby wysłane (bez logowania i bez zapisu).
"""
import json
import sys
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


def main():
    arg = [a for a in sys.argv[1:] if not a.startswith('--')]
    sucho = '--sucho' in sys.argv
    kat, nazwa = Path(arg[0]), arg[1]
    plik = kat / 'partia.json' if (kat / 'partia.json').exists() else kat / 'pozycje.json'
    R = json.loads(plik.read_text(encoding='utf-8'))
    z_ramkami = any('ramki' in r for r in R)
    if z_ramkami:
        sprawdz_ramki(R, nazwa)
    elif nazwa.startswith('ramki_'):
        raise SystemExit('Nazwa ramki_… zarezerwowana dla partii z ramkami')
    rows = [{('t' if k == 'T' else k): r.get(k) for k in POLA} | {'partia': nazwa} for r in R]
    if z_ramkami:
        for row, r in zip(rows, R):
            row['ramki'] = [{k: x.get(k) for k in POLA_RAMKI} for x in r['ramki']]
    imgs = sorted((kat / 'img').glob('s*.jpg'))
    brak = sorted({f's{r["sp"]:03d}.jpg' for r in R} - {p.name for p in imgs})
    if brak:
        raise SystemExit(f'Brak pasków: {brak}')
    if sucho:
        nr = sum(len(r.get('ramki') or []) for r in rows)
        print(f'PRÓBA NA SUCHO {nazwa} ({plik.name}): pozycji {len(rows)}, ramek {nr}, pasków {len(imgs)}; nic nie wysłano')
        print('pierwszy wiersz:', json.dumps(rows[0], ensure_ascii=False))
        return
    tok, _ = login(E['ADMIN_EMAIL'], E['ADMIN_PASSWORD'])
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
