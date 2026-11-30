"""Wgrywa partię do strony /ocena/: wiersze do ocena_pinezki i paski img/s000.jpg do prywatnego kosza 'ocena'.

Loguje się kontem administratora z C:\\MapaPV\\.env (ADMIN_EMAIL / ADMIN_PASSWORD) – działa przez te same zasady RLS co strona.
użycie: C:\\MapaPV\\venv\\Scripts\\python.exe narzedzia\\ocena_wgraj.py KATALOG_PARTII NAZWA
  np.   ... ocena_wgraj.py C:\\MapaPV\\wojewodztwa\\14_mazowieckie\\ocena\\maz_szara1 maz_szara1
Nie nadpisuje ocen. Ponowne uruchomienie aktualizuje opisy domów i obrazki.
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


def main():
    kat, nazwa = Path(sys.argv[1]), sys.argv[2]
    R = json.loads((kat / 'partia.json').read_text(encoding='utf-8'))
    tok, _ = login(E['ADMIN_EMAIL'], E['ADMIN_PASSWORD'])
    rows = [{('t' if k == 'T' else k): r.get(k) for k in POLA} | {'partia': nazwa} for r in R]
    for i in range(0, len(rows), 500):
        s, d = http('POST', '/rest/v1/ocena_pinezki?on_conflict=partia,id', tok, rows[i:i + 500],
                    {'Prefer': 'resolution=merge-duplicates,return=minimal'})
        if s >= 300:
            raise SystemExit(f'Błąd zapisu domów: HTTP {s} {d}')
    imgs = sorted((kat / 'img').glob('s*.jpg'))
    for p in imgs:
        upload(tok, f'{nazwa}/{p.name}', p.read_bytes())
    print(f'Partia {nazwa}: domów wysłanych {len(rows)}, pasków wgranych {len(imgs)}')


if __name__ == '__main__':
    main()
