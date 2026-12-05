"""Test przez API (jak telefon): czy handlowiec może wywołać funkcje pomocnicze reguły RLS przez /rpc.

Tylko odczyt. Loguje się kontem testowym handlowca (.env), kluczem publicznym z config.js.
Oczekiwane po wgraniu sql/12: private.pv_ramka / private.pv_obszar niedostępne (schemat „private” niewystawiony),
public.pv_ramka nie istnieje. Kontrola: public.pv_widzi odpowiada (API działa).
Uruchomienie: C:\\MapaPV\\venv\\Scripts\\python.exe narzedzia\\test_rpc_private.py
"""
import json
import re
import sys
import urllib.error
import urllib.request
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from zrzut_schematu import env  # noqa: E402

KAT = Path(__file__).resolve().parent.parent
cfg = (KAT / 'config.js').read_text(encoding='utf-8')
URL = re.search(r"url:\s*'([^']+)'", cfg).group(1)
KEY = re.search(r"key:\s*'([^']+)'", cfg).group(1)


def zapytaj(metoda, sciezka, dane=None, naglowki=None):
    h = {'apikey': KEY, 'Content-Type': 'application/json'}
    h.update(naglowki or {})
    r = urllib.request.Request(URL + sciezka, method=metoda, headers=h,
                               data=json.dumps(dane).encode() if dane is not None else None)
    try:
        with urllib.request.urlopen(r, timeout=30) as o:
            return o.status, o.read().decode()
    except urllib.error.HTTPError as e:
        return e.code, e.read().decode()


def main():
    e = env()
    st, txt = zapytaj('POST', '/auth/v1/token?grant_type=password',
                      {'email': e['HANDLOWIEC_EMAIL'], 'password': e['HANDLOWIEC_PASSWORD']})
    assert st == 200, f'logowanie nieudane: {st}'
    tok = json.loads(txt)['access_token']
    auth = {'Authorization': 'Bearer ' + tok}
    proby = [
        ('rpc pv_ramka (public)', '/rest/v1/rpc/pv_ramka', {}, {}),
        ('rpc pv_obszar (public)', '/rest/v1/rpc/pv_obszar', {'p_menedzer': True}, {}),
        ('rpc pv_ramka (Content-Profile: private)', '/rest/v1/rpc/pv_ramka', {}, {'Content-Profile': 'private'}),
        ('rpc pv_obszar (Content-Profile: private)', '/rest/v1/rpc/pv_obszar', {'p_menedzer': True},
         {'Content-Profile': 'private'}),
        ('kontrola: rpc pv_widzi (public)', '/rest/v1/rpc/pv_widzi', {'p_lat': 0, 'p_lon': 0}, {}),
        # plik 13: po wgraniu pv_w_terenie -> 42501 (brak prawa); RPC aplikacji -> 200
        ('rpc pv_w_terenie (menedżer)', '/rest/v1/rpc/pv_w_terenie', {'p_user': None, 'p_lat': 0, 'p_lon': 0}, {}),
        ('aplikacja: rpc pv_liczniki', '/rest/v1/rpc/pv_liczniki', {}, {}),
        ('aplikacja: rpc pv_wyniki', '/rest/v1/rpc/pv_wyniki',
         {'p_od': '2026-11-01T00:00:00Z', 'p_do': '2026-12-06T00:00:00Z'}, {}),
        ('aplikacja: rpc pv_ostatnie_pozycje', '/rest/v1/rpc/pv_ostatnie_pozycje', {}, {}),
    ]
    st, txt = zapytaj('GET', '/rest/v1/profiles?select=id&rola=eq.manager', None, auth)
    men = (json.loads(txt) or [{}])[0].get('id') if st == 200 else None
    proby = [(n, s, ({**d, 'p_user': men} if 'p_user' in d else d), h) for n, s, d, h in proby]
    # niezalogowany (anon): po pliku 13 wszystkie -> 401/42501
    anon = [('ANON rpc pv_w_terenie', '/rest/v1/rpc/pv_w_terenie', {'p_user': men, 'p_lat': 0, 'p_lon': 0}, None),
            ('ANON rpc pv_rola', '/rest/v1/rpc/pv_rola', {}, None),
            ('ANON rpc pv_widzi', '/rest/v1/rpc/pv_widzi', {'p_lat': 0, 'p_lon': 0}, None),
            ('ANON rpc pv_liczniki', '/rest/v1/rpc/pv_liczniki', {}, None)]
    proby += anon
    for nazwa, sc, dane, h in proby:
        st, txt = zapytaj('POST', sc, dane, {} if h is None else {**auth, **h})
        kod = ''
        try:
            kod = json.loads(txt).get('code', '') if txt.startswith('{') else txt[:40].replace(chr(10), ' ')
        except Exception:
            kod = txt[:60]
        print(f'{nazwa:45s} HTTP {st}  {kod}')  # wynik: kod błędu albo początek odpowiedzi


if __name__ == '__main__':
    main()
