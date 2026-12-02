r"""Eksport odpowiedzi ze strony ramek (/ocena/ramki.html, pilotaż detektora) – TYLKO ODCZYT bazy.

Dla partii ramki_* pobiera (stronami po 1000) pozycje z ocena_pinezki (kolumna ramki) i odpowiedzi z ocena_ramki,
zapisuje C:\MapaPV\dane\ramki\<katalog>\odpowiedzi.json w formacie z dane\ramki\FORMAT.md (sekcja 3) i drukuje
podsumowanie (pozycje gotowe, odpowiedzi per typ/powód, kliknięcia, ramki bez odpowiedzi).
Katalog: nazwa partii bez przedrostka 'ramki_' (ramki_pilot1 → dane\ramki\pilot1\), jak w FORMAT.md.

Odpowiedzi ramek NIE trafiają do dane\oceny\ (to nie jest zbiór nauki – o użyciu decyduje trener z kontrolerem).
Wynik posesji (jest/nie) liczy trener, nie ten skrypt.

użycie: C:\MapaPV\venv\Scripts\python.exe narzedzia\ramki_eksport.py NAZWA [--sucho]
  --sucho  tylko pobiera i drukuje podsumowanie, niczego nie zapisuje.
Można uruchamiać wiele razy (np. w trakcie oceniania) – plik jest nadpisywany aktualnym stanem.
"""
import json
import sys
from collections import Counter
from pathlib import Path

RAMKI = Path(r'C:\MapaPV\dane\ramki')
POWODY = ('szklarnia', 'kolektor', 'okno_dachowe', 'ciemny_dach', 'sasiad', 'inne')


def katalog(nazwa, baza=RAMKI):
    if not nazwa.startswith('ramki_') or len(nazwa) <= len('ramki_'):
        raise SystemExit(f'To nie jest partia ramek (nazwa musi zaczynać się od ramki_): {nazwa}')
    out = Path(baza) / nazwa[len('ramki_'):]
    if 'oceny' in {p.lower() for p in out.parts}:   # bezpiecznik: nigdy do dane\oceny
        raise SystemExit(f'Odmowa: katalog wyjściowy w dane\\oceny: {out}')
    return out


def zbuduj(nazwa, pozycje, odp):
    """pozycje – wiersze ocena_pinezki {id, nr, ramki}; odp – wiersze ocena_ramki {id, ramki, klik, gotowe, czas}.
    Zwraca (rekordy w formacie FORMAT.md sekcja 3, podsumowanie dict)."""
    rid_poz = {p['id']: [r['rid'] for r in (p.get('ramki') or [])] for p in pozycje}
    nr = {p['id']: p.get('nr') for p in pozycje}
    rek, typy, obce = [], Counter(), []
    bez_odp_ramek = 0
    for o in sorted(odp, key=lambda o: (nr.get(o['id']) is None, nr.get(o['id']) or 0, o['id'])):
        if o['id'] not in rid_poz:
            obce.append(o['id'])
        rk = o.get('ramki') or {}
        for v in rk.values():
            typy['nie:' + v.get('powod', '?') if v.get('o') == 'nie' else v.get('o', '?')] += 1
        rek.append({'partia': nazwa, 'id': o['id'], 'ramki': rk, 'klik': o.get('klik') or [],
                    'gotowe': bool(o.get('gotowe')), 'czas': o.get('czas')})
    O = {o['id']: o for o in odp}
    for pid, rids in rid_poz.items():
        rk = (O.get(pid) or {}).get('ramki') or {}
        bez_odp_ramek += sum(1 for r in rids if r not in rk)
    n_ramek = sum(len(v) for v in rid_poz.values())
    pods = {
        'partia': nazwa,
        'pozycji_w_bazie': len(pozycje),
        'ramek_w_bazie': n_ramek,
        'pozycji_z_odpowiedzia': len(odp),
        'pozycji_gotowych': sum(1 for o in odp if o.get('gotowe')),
        'pozycji_z_kliknieciem': sum(1 for o in odp if o.get('klik')),
        'klikniec': sum(len(o.get('klik') or []) for o in odp),
        'odpowiedzi_ramek': sum(typy.values()),
        'ramek_bez_odpowiedzi': bez_odp_ramek,
        'typy': {'pv': typy['pv'], 'nie_wiem': typy['nie_wiem'],
                 'nie': {p: typy['nie:' + p] for p in POWODY}},
        'odpowiedzi_spoza_partii': obce,
    }
    inne = {k: v for k, v in typy.items() if k not in ('pv', 'nie_wiem') and k[4:] not in POWODY}
    if inne:
        pods['typy_nieznane'] = inne
    return rek, pods


def pobierz(http, tok, sciezka):
    w = []
    while True:
        s, part = http('GET', f'{sciezka}&limit=1000&offset={len(w)}', tok)
        if s != 200:
            raise SystemExit(f'Błąd pobierania {sciezka.split("?")[0]}: HTTP {s} {part}')
        w += part
        if len(part) < 1000:
            return w


def main():
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from test_pin_admin import E, http, login   # import tutaj – zbuduj() testowalne bez .env i bez bazy
    arg = [a for a in sys.argv[1:] if not a.startswith('--')]
    sucho = '--sucho' in sys.argv
    if len(arg) != 1:
        raise SystemExit(__doc__)
    nazwa = arg[0]
    out = katalog(nazwa)
    tok, _ = login(E['ADMIN_EMAIL'], E['ADMIN_PASSWORD'])
    pozycje = pobierz(http, tok, f'/rest/v1/ocena_pinezki?partia=eq.{nazwa}&select=id,nr,ramki&order=id')
    odp = pobierz(http, tok, f'/rest/v1/ocena_ramki?partia=eq.{nazwa}&select=id,ramki,klik,gotowe,czas&order=id')
    rek, pods = zbuduj(nazwa, pozycje, odp)
    print(json.dumps(pods, ensure_ascii=False, indent=1))
    if not pozycje:
        print(f'UWAGA: partii {nazwa} nie ma w ocena_pinezki (nie wgrana?).')
    if sucho:
        print(f'[na sucho] nic nie zapisano; zapis byłby do {out / "odpowiedzi.json"}')
        return
    out.mkdir(parents=True, exist_ok=True)
    (out / 'odpowiedzi.json').write_text(json.dumps(rek, ensure_ascii=False, indent=0), encoding='utf-8')
    (out / 'odpowiedzi_podsumowanie.json').write_text(json.dumps(pods, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'zapisano {len(rek)} odpowiedzi → {out / "odpowiedzi.json"}')


if __name__ == '__main__':
    main()
