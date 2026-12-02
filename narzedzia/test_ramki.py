"""Test zasad dostępu do ocen ramek (sql/10_ramki.sql) na żywej bazie, przez to samo API co strona.

Sprawdza: niezalogowany i handlowiec nie widzą tabeli ocena_ramki ani kolumny ocena_pinezki.ramki (ani wierszy
ocena_pinezki); administrator widzi, może zapisać odpowiedź testową (potem ją kasuje), a zły format jest odrzucany.
Odpowiedź testowa idzie do pierwszej pozycji ocena_pinezki, która NIE ma jeszcze odpowiedzi w ocena_ramki,
i jest usuwana na końcu (także gdy test się wywali). Tabel pins, historia, pin_admin, ocena_oceny nie zmienia.
Uruchomienie:  C:\\MapaPV\\venv\\Scripts\\python.exe narzedzia\\test_ramki.py
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_pin_admin import E, http, login  # noqa: E402

wyniki = []


def check(opis, ok, szczegol=''):
    wyniki.append(ok)
    print(('  OK   ' if ok else '  BŁĄD ') + opis + (f'  [{szczegol}]' if szczegol else ''))


def pusto_albo_odmowa(s, d):
    return (s >= 400) or (s < 300 and d == [])


def main():
    adm, _ = login(E['ADMIN_EMAIL'], E['ADMIN_PASSWORD'])
    han, _ = login(E['HANDLOWIEC_EMAIL'], E['HANDLOWIEC_PASSWORD'])

    for kto, tok in (('niezalogowany', None), ('handlowiec', han)):
        s, d = http('GET', '/rest/v1/ocena_ramki?select=*&limit=5', tok)
        check(f'{kto}: ocena_ramki niewidoczna', pusto_albo_odmowa(s, d), f'{s} {str(d)[:80]}')
        s, d = http('GET', '/rest/v1/ocena_pinezki?select=partia,id,ramki&limit=5', tok)
        check(f'{kto}: ocena_pinezki.ramki niewidoczna', pusto_albo_odmowa(s, d), f'{s} {str(d)[:80]}')
        s, d = http('POST', '/rest/v1/ocena_ramki', tok, {'partia': 'x', 'id': 'x', 'ramki': {}, 'klik': []},
                    {'Prefer': 'return=minimal'})
        check(f'{kto}: zapis do ocena_ramki odrzucony', s >= 400, f'{s}')

    s, d = http('GET', '/rest/v1/ocena_pinezki?select=partia,id,ramki&order=partia,id&limit=1', adm)
    check('admin: widzi ocena_pinezki z kolumną ramki', s < 300 and len(d) == 1 and 'ramki' in d[0], f'{s}')
    s, d = http('GET', '/rest/v1/ocena_ramki?select=partia,id&limit=1000', adm)
    check('admin: widzi ocena_ramki', s < 300 and isinstance(d, list), f'{s}, wierszy {len(d) if isinstance(d, list) else "-"}')
    zajete = {(r['partia'], r['id']) for r in d} if isinstance(d, list) else set()
    s, poz = http('GET', '/rest/v1/ocena_pinezki?select=partia,id&order=partia,id&limit=50', adm)
    cel = next((p for p in poz if (p['partia'], p['id']) not in zajete), None)
    if cel is None:
        raise SystemExit('Brak wolnej pozycji do testu zapisu.')
    filtr = f"partia=eq.{cel['partia']}&id=eq.{cel['id']}"
    try:
        s, d = http('POST', '/rest/v1/ocena_ramki', adm,
                    {**cel, 'ramki': {'r1': {'o': 'zle'}}, 'klik': []}, {'Prefer': 'return=minimal'})
        check('admin: zły format odpowiedzi odrzucony (CHECK)', s >= 400, f'{s}')
        s, d = http('POST', '/rest/v1/ocena_ramki', adm,
                    {**cel, 'ramki': {'r1': {'o': 'pv'}, 'r2': {'o': 'nie', 'powod': 'kolektor'}},
                     'klik': [{'x': 100, 'y': 50}], 'gotowe': True}, {'Prefer': 'return=minimal'})
        check('admin: próbny zapis odpowiedzi', s < 300, f'{s} {str(d)[:80]}')
        s, d = http('GET', f'/rest/v1/ocena_ramki?{filtr}&select=*', adm)
        check('admin: odczyt próbnej odpowiedzi', s < 300 and len(d) == 1 and d[0]['gotowe'] is True, f'{s}')
        s, d = http('GET', f'/rest/v1/ocena_ramki?{filtr}&select=*', han)
        check('handlowiec: nie widzi próbnej odpowiedzi', pusto_albo_odmowa(s, d), f'{s}')
    finally:
        s, _ = http('DELETE', f'/rest/v1/ocena_ramki?{filtr}', adm)
        s2, d2 = http('GET', f'/rest/v1/ocena_ramki?{filtr}&select=id', adm)
        check('admin: próbna odpowiedź skasowana', s < 300 and d2 == [], f'{s}')
    print(f'WYNIK: {sum(wyniki)}/{len(wyniki)} OK' + ('' if all(wyniki) else '  – SĄ BŁĘDY'))
    if not all(wyniki):
        raise SystemExit(1)


if __name__ == '__main__':
    main()
