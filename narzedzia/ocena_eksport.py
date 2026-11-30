"""Pobiera oceny partii ze strony /ocena/ (Supabase) i zapisuje je:
  1) do nauki:   C:\\MapaPV\\dane\\oceny\\{woj}\\ocena_{NAZWA}\\partia.json + partia_ocenione.json  (pole 'o', 'kategoria', 'grupa')
  2) statusy:    {woj}\\ocena\\{NAZWA}\\statusy.json – format dla wgraj_powiaty.py --statusy (tylko domy z potencjałem / ukryj)
użycie: C:\\MapaPV\\venv\\Scripts\\python.exe narzedzia\\ocena_eksport.py NAZWA [kategoria]
Można uruchamiać wiele razy (np. w trakcie oceniania) – pliki są nadpisywane aktualnym stanem.
"""
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_pin_admin import E, http, login  # noqa: E402

sys.path.insert(0, r'C:\MapaPV\kod')
from sciezki import OCENY, woj  # noqa: E402


def main():
    nazwa = sys.argv[1]
    kategoria = sys.argv[2] if len(sys.argv) > 2 else 'szara_mistrz'
    tok, _ = login(E['ADMIN_EMAIL'], E['ADMIN_PASSWORD'])
    s, oc = http('GET', f'/rest/v1/ocena_oceny?partia=eq.{nazwa}&select=id,o,s,czas&limit=10000', tok)
    if s != 200:
        raise SystemExit(f'Błąd pobierania ocen: HTTP {s} {oc}')
    O = {r['id']: r for r in oc}
    s, P = http('GET', f'/rest/v1/ocena_pinezki?partia=eq.{nazwa}&select=t&limit=1', tok)
    ww = P[0]['t'][:2]
    kat = Path(woj(ww)) / 'ocena' / nazwa
    R = json.loads((kat / 'partia.json').read_text(encoding='utf-8'))
    out = Path(OCENY) / Path(woj(ww)).name / f'ocena_{nazwa}'
    out.mkdir(parents=True, exist_ok=True)
    (out / 'partia.json').write_text(json.dumps(R, ensure_ascii=False), encoding='utf-8')
    ocenione = [r | {'o': O[r['id']]['o'], 'kategoria': kategoria} for r in R if r['id'] in O]
    (out / 'partia_ocenione.json').write_text(json.dumps(ocenione, ensure_ascii=False), encoding='utf-8')
    stat = [{'id': r['id'], 'stare_id': None, 'pv': O[r['id']]['o'] if O[r['id']]['o'] in ('jest', 'nie') else None,
             'status': O[r['id']]['s'], 'lat': r['lat'], 'lon': r['lon']} for r in R if r['id'] in O and O[r['id']]['s']]
    (kat / 'statusy.json').write_text(json.dumps(stat, ensure_ascii=False), encoding='utf-8')
    print(f'{nazwa}: ocenionych {len(ocenione)} z {len(R)}; {dict(Counter(x["o"] for x in ocenione))}; '
          f'statusy {dict(Counter(x["status"] for x in stat))}\n  nauka → {out}\n  statusy → {kat / "statusy.json"}')


if __name__ == '__main__':
    main()
