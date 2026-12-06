r"""Pobiera oceny partii ze strony /ocena/ (Supabase) i zapisuje je (wybór katalogu po polu 'grupa' w partia.json):
  1) oceny:
     - egzamin (grupa='egzamin'):  C:\MapaPV\egzaminy\{woj}\NAZWA\test.json + test_ocenione.json      – NIGDY do nauki
     - progowa (grupa='progowa' albo nazwa 'progowa*'):
                                    C:\MapaPV\dane\progowe\{WW}\NAZWA\partia.json + partia_ocenione.json
                                    – wyłącznie do doboru progów, NIGDY do nauki (kod/wykluczenia.progowe() czyta
                                    dane/progowe/**/*.json, punkty e/n; build7 wyklucza je w 60 m)
     - pozostałe (nauka):           C:\MapaPV\dane\oceny\{woj}\ocena_{NAZWA}\partia.json + partia_ocenione.json
     pola ocenionych: jak w partia.json + 'o' (ocena PV), 'kategoria' ('egzamin' / 'progowa' / podana)
  2) statusy sprzedażowe: {woj}\ocena\{NAZWA}\statusy.json – format dla wgraj_powiaty.py --statusy
     (tylko domy ze statusem). To plik do aplikacji (pinezki/statusy w mapie), nie do nauki – build7 go nie czyta.
     W egzaminie i partii progowej (losowe domy) „ukryj” jest pomijane.
     Pole 'powod' (od 2.12.2026, sql/11_powod_ukryj.sql) – tylko przy 'ukryj', gdy podany na stronie:
     nowy_dom / gospodarstwo / duza_instalacja / inne (dla modelu potencjału sprzedażowego;
     wgraj_powiaty.py go nie czyta). Przed uruchomieniem 11_powod_ukryj.sql eksport działa jak dawniej (bez powodów).
  3) partie z wielu województw (od 6.12.2026, np. k3A_szara1, b1_grunt_gosp, ocz_partie_*): katalog partii
     to {woj}\ocena\NAZWA, a gdy go nie ma – C:\MapaPV\dane\partie\NAZWA (tam też statusy.json). Oceny nauki
     zapisywane osobno dla każdego województwa domu (pole 'woj', a bez niego T[:2]):
     dane\oceny\{woj}\ocena_{NAZWA}\partia.json + partia_ocenione.json – tylko domy tego województwa
     (żaden dom nie jest zapisany dwa razy). Egzamin i partia progowa muszą być z jednego województwa.
użycie: C:\MapaPV\venv\Scripts\python.exe narzedzia\ocena_eksport.py NAZWA [kategoria]
Można uruchamiać wiele razy (np. w trakcie oceniania) – pliki są nadpisywane aktualnym stanem.
"""
import json
import sys
from collections import Counter
from pathlib import Path

sys.path.insert(0, r'C:\MapaPV\kod')
from sciezki import DANE, EGZAMINY, OCENY, woj  # noqa: E402


def rodzaj(R, nazwa):
    """'egzamin' / 'progowa' / 'nauka' – na podstawie pola 'grupa' (progowa także po nazwie, na wszelki wypadek)."""
    g = {r.get('grupa') for r in R}
    if 'egzamin' in g:
        if g != {'egzamin'}:
            raise SystemExit(f'{nazwa}: partia miesza grupy {g} – przerwane, nic nie zapisano')
        return 'egzamin'
    if 'progowa' in g or nazwa.startswith('progowa'):
        if g != {'progowa'}:
            raise SystemExit(f'{nazwa}: partia progowa z innymi grupami {g} – przerwane, nic nie zapisano')
        return 'progowa'
    return 'nauka'


def ww_domu(r):
    """Województwo domu: pole 'woj', a bez niego pierwsze 2 znaki T."""
    w = str(r.get('woj') or str(r.get('T') or '')[:2])
    if len(w) != 2 or not w.isdigit():
        raise SystemExit(f'{r.get("id")}: nie da się ustalić województwa (woj={r.get("woj")}, T={r.get("T")})')
    return w


def zapisz(R, O, nazwa, ww, kategoria, kat, dane=DANE, egzaminy=EGZAMINY, oceny=OCENY):
    """R – partia.json, O – {id: {'o','s'}} z bazy, kat – katalog partii (statusy.json).
    Zwraca (rodzaj, [katalogi ocen], ocenione, stat). Partia nauki z wielu województw: osobny katalog na województwo
    domu. Parametr ww zostawiony dla zgodności (województwo bierzemy z domów)."""
    r_ = rodzaj(R, nazwa)
    grupy = {}
    for r in R:
        grupy.setdefault(ww_domu(r), []).append(r)
    if r_ != 'nauka' and len(grupy) > 1:
        raise SystemExit(f'{nazwa} ({r_}): domy z wielu województw {sorted(grupy)} – przerwane, nic nie zapisano')
    if r_ == 'egzamin':
        kategoria = 'egzamin'
    elif r_ == 'progowa':
        kategoria = 'progowa'
    outy, ocenione = [], []
    for w, Rw in sorted(grupy.items()):
        wnazwa = Path(woj(w)).name
        if r_ == 'egzamin':   # format jak dawne egzaminy
            out = Path(egzaminy) / wnazwa / nazwa; pref = 'test'
        elif r_ == 'progowa':
            out = Path(dane) / 'progowe' / w / nazwa; pref = 'partia'
        else:
            out = Path(oceny) / wnazwa / f'ocena_{nazwa}'; pref = 'partia'
        out.mkdir(parents=True, exist_ok=True)
        (out / f'{pref}.json').write_text(json.dumps(Rw, ensure_ascii=False), encoding='utf-8')
        ocw = [r | {'o': O[r['id']]['o'], 'kategoria': kategoria} for r in Rw if r['id'] in O]
        (out / f'{pref}_ocenione.json').write_text(json.dumps(ocw, ensure_ascii=False), encoding='utf-8')
        outy.append(out)
        ocenione += ocw
    losowe = r_ in ('egzamin', 'progowa')   # „ukryj” przy losowych domach nic nie znaczy
    stat = [{'id': r['id'], 'stare_id': None, 'pv': O[r['id']]['o'] if O[r['id']]['o'] in ('jest', 'nie') else None,
             'status': O[r['id']]['s'], 'lat': r['lat'], 'lon': r['lon']}
            | ({'powod': O[r['id']]['powod']} if O[r['id']]['s'] == 'ukryj' and O[r['id']].get('powod') else {})
            for r in R if r['id'] in O and O[r['id']]['s']
            and not (losowe and O[r['id']]['s'] == 'ukryj')]
    (Path(kat) / 'statusy.json').write_text(json.dumps(stat, ensure_ascii=False), encoding='utf-8')
    return r_, outy, ocenione, stat


def katalog_partii(nazwa, ww, dane=DANE):
    """{woj}/ocena/NAZWA, a gdy nie ma tam partia.json – dane/partie/NAZWA (partie z wielu województw)."""
    k1 = Path(woj(ww)) / 'ocena' / nazwa
    if (k1 / 'partia.json').exists():
        return k1
    k2 = Path(dane) / 'partie' / nazwa
    if (k2 / 'partia.json').exists():
        return k2
    raise SystemExit(f'Brak partia.json dla {nazwa}: ani {k1}, ani {k2}')


def main():
    from test_pin_admin import E, http, login   # import tutaj – test zapisz() działa bez .env i bez bazy
    nazwa = sys.argv[1]
    kategoria = sys.argv[2] if len(sys.argv) > 2 else 'szara_mistrz'
    tok, _ = login(E['ADMIN_EMAIL'], E['ADMIN_PASSWORD'])
    # Supabase oddaje najwyżej 1000 wierszy na zapytanie – pobieramy stronami (błąd do 1.12.2026: ucinało do 1000)
    oc, pola = [], 'id,o,s,powod,czas'
    while True:
        s, part = http('GET', f'/rest/v1/ocena_oceny?partia=eq.{nazwa}&select={pola}&order=id'
                              f'&limit=1000&offset={len(oc)}', tok)
        if s != 200 and not oc and 'powod' in pola and 'powod' in str(part):
            pola = 'id,o,s,czas'   # baza jeszcze bez kolumny powod (11_powod_ukryj.sql nieuruchomiony)
            print('Uwaga: w bazie nie ma jeszcze kolumny powod – eksport bez powodów.')
            continue
        if s != 200:
            raise SystemExit(f'Błąd pobierania ocen: HTTP {s} {part}')
        oc += part
        if len(part) < 1000:
            break
    O = {r['id']: r for r in oc}
    s, P = http('GET', f'/rest/v1/ocena_pinezki?partia=eq.{nazwa}&select=t&limit=1', tok)
    ww = P[0]['t'][:2]
    kat = katalog_partii(nazwa, ww)
    R = json.loads((kat / 'partia.json').read_text(encoding='utf-8'))
    r_, outy, ocenione, stat = zapisz(R, O, nazwa, ww, kategoria, kat)
    print(f'{nazwa} ({r_}): ocenionych {len(ocenione)} z {len(R)}; {dict(Counter(x["o"] for x in ocenione))}; '
          f'statusy {dict(Counter(x["status"] for x in stat))}; '
          f'powody ukrycia {dict(Counter(x["powod"] for x in stat if x.get("powod")))}\n  oceny → {", ".join(str(o) for o in outy)}\n  statusy → {kat / "statusy.json"}')


if __name__ == '__main__':
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    main()
