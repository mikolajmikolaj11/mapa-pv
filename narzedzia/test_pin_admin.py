"""Test zasad dostępu do pin_admin na żywej bazie, przez to samo API co aplikacja (klucz publiczny + logowanie).

Konta i hasła z C:\\MapaPV\\.env (ADMIN_*, HANDLOWIEC_*). Test dopisuje JEDEN tymczasowy wiersz do pin_admin
i na końcu go usuwa (także gdy test się wywali). Tabeli pins nie zmienia.
Uruchomienie:  C:\\MapaPV\\venv\\Scripts\\python.exe narzedzia\\test_pin_admin.py
"""
import json
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from zrzut_schematu import env  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
cfg = (ROOT / 'config.js').read_text(encoding='utf-8')
URL = re.search(r"url:\s*'([^']+)'", cfg).group(1)
KEY = re.search(r"key:\s*'([^']+)'", cfg).group(1)
E = env()
wyniki = []


def http(method, path, token=None, body=None, extra=None):
    h = {'apikey': KEY, 'Content-Type': 'application/json', 'Authorization': f'Bearer {token or KEY}'}
    h.update(extra or {})
    req = urllib.request.Request(URL + path, method=method, headers=h,
                                 data=json.dumps(body).encode() if body is not None else None)
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            t = r.read().decode()
            return r.status, (json.loads(t) if t else None)
    except urllib.error.HTTPError as e:
        t = e.read().decode()
        try:
            return e.code, json.loads(t)
        except ValueError:
            return e.code, t


def login(email, pw):
    s, d = http('POST', '/auth/v1/token?grant_type=password', body={'email': email, 'password': pw})
    if s != 200:
        raise SystemExit(f'Logowanie {email} nieudane ({s}): {d}')
    return d['access_token'], d['user']['id']


def check(opis, ok, szczegol=''):
    wyniki.append(ok)
    print(('  OK   ' if ok else '  BŁĄD ') + opis + (f'  [{szczegol}]' if szczegol else ''))


def main():
    adm, adm_id = login(E['ADMIN_EMAIL'], E['ADMIN_PASSWORD'])
    han, han_id = login(E['HANDLOWIEC_EMAIL'], E['HANDLOWIEC_PASSWORD'])
    _, pa = http('GET', f'/rest/v1/profiles?id=eq.{adm_id}&select=rola', adm)
    _, ph = http('GET', f'/rest/v1/profiles?id=eq.{han_id}&select=rola,manager_id', han)
    print(f'Zalogowano: administrator (rola {pa[0]["rola"]}), handlowiec testowy (rola {ph[0]["rola"]})')

    s, hp = http('GET', '/rest/v1/pins?select=*&order=id&limit=1000', han)
    print(f'Handlowiec widzi {len(hp)} pinezek (pierwsza strona).')
    if not hp:
        raise SystemExit('Handlowiec nie widzi żadnej pinezki – nie da się sprawdzić, że widzi je bez zmian.')
    pin = next((p for p in hp if not p['status']), hp[0])
    pid = pin['id']
    print(f'Pinezka testowa: {pid} ({pin.get("adres")}, {pin.get("obszar")})\n')

    _, c0 = http('POST', '/rest/v1/rpc/pv_liczniki', adm, {})
    c0 = {r['kat']: r['n'] for r in c0}
    try:
        print('Administrator:')
        s, d = http('GET', '/rest/v1/pin_admin?select=*&limit=5', adm)
        check('widzi tabelę pin_admin', s == 200, f'HTTP {s}')
        s, d = http('POST', '/rest/v1/pin_admin', adm, {'pin_id': pid, 'status': 'potencjal', 'pv': 'jest'},
                    {'Prefer': 'return=representation'})
        check('może zapisać prywatny status (potencjał)', s == 201, f'HTTP {s}')
        s, d = http('GET', f'/rest/v1/pin_admin?pin_id=eq.{pid}&select=status,pv', adm)
        check('odczytuje go z powrotem', s == 200 and d and d[0]['status'] == 'potencjal', str(d))
        _, c1 = http('POST', '/rest/v1/rpc/pv_liczniki', adm, {})
        c1 = {r['kat']: r['n'] for r in c1}
        check('licznik „Potencjał” u administratora wzrósł o 1',
              c1.get('potencjal', 0) == c0.get('potencjal', 0) + 1, f'{c0.get("potencjal", 0)} → {c1.get("potencjal", 0)}')

        print('\nHandlowiec:')
        s, d = http('GET', '/rest/v1/pin_admin?select=*', han)
        check('NIE widzi żadnych prywatnych statusów', s in (200, 401, 403) and not (isinstance(d, list) and d), f'HTTP {s}, wierszy {len(d) if isinstance(d, list) else "-"}')
        s, d = http('POST', '/rest/v1/pin_admin', han, {'pin_id': pid, 'status': 'ukryj'})
        check('NIE może dopisać prywatnego statusu', s >= 400, f'HTTP {s}')
        s, d = http('PATCH', f'/rest/v1/pin_admin?pin_id=eq.{pid}', han, {'status': 'ukryj'}, {'Prefer': 'return=representation'})
        check('NIE może zmienić statusu administratora', s >= 400 or d == [], f'HTTP {s}, zmieniono {len(d) if isinstance(d, list) else "-"}')
        s, d = http('DELETE', f'/rest/v1/pin_admin?pin_id=eq.{pid}', han, None, {'Prefer': 'return=representation'})
        check('NIE może usunąć statusu administratora', s >= 400 or d == [], f'HTTP {s}, usunięto {len(d) if isinstance(d, list) else "-"}')
        s, d = http('GET', f'/rest/v1/pins?id=eq.{pid}&select=*', han)
        check('nadal widzi tę pinezkę, bez żadnej zmiany', s == 200 and d == [pin], 'identyczne pola' if d == [pin] else str(d)[:200])
        s, d = http('GET', '/rest/v1/pins?select=*&order=id&limit=1000', han)
        check('widzi tyle samo pinezek co przed testem', len(d) == len(hp), f'{len(hp)} → {len(d)}')
        s, d = http('GET', '/rest/v1/pin_admin?select=*', None)
        check('osoba niezalogowana NIE widzi pin_admin', not (isinstance(d, list) and d), f'HTTP {s}')
    finally:
        s, d = http('DELETE', f'/rest/v1/pin_admin?pin_id=eq.{pid}', adm, None, {'Prefer': 'return=representation'})
        _, left = http('GET', '/rest/v1/pin_admin?select=pin_id', adm)
        print(f'\nSprzątanie: usunięto wiersz testowy (HTTP {s}); w pin_admin zostało {len(left)} wierszy.')

    print(f'\nWYNIK: {sum(wyniki)}/{len(wyniki)} sprawdzeń zaliczonych.')
    sys.exit(0 if all(wyniki) else 1)


if __name__ == '__main__':
    main()
