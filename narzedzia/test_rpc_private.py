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
    ]
    for nazwa, sc, dane, h in proby:
        st, txt = zapytaj('POST', sc, dane, {**auth, **h})
        kod = ''
        try:
            kod = json.loads(txt).get('code', '') if txt.startswith('{') else txt[:40]
        except Exception:
            kod = txt[:60]
        print(f'{nazwa:45s} HTTP {st}  {kod}')


if __name__ == '__main__':
    main()
