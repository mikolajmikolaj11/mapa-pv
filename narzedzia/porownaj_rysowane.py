"""Porównuje zbiór pinezek narysowanych w pomiarze (pomiar_ladowania.py, pole 'rysowane') z bazą – TYLKO ODCZYT.

Kategoria liczona w bazie tak samo jak pv_liczniki() / cat() w app.js (administrator). Sesja tylko do odczytu.
Użycie: porownaj_rysowane.py <plik wyników pomiaru .json> [kategoria ...]   (domyślnie: potencjal)
Dla każdego wiersza wyniku: ile narysowano, ile w bazie, ile tylko w jednym zbiorze (bez wypisywania id).
"""
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import psycopg  # noqa: E402
from zrzut_schematu import HOSTS, REF, env  # noqa: E402

SQL = """select p.id from public.pins p left join public.pin_admin a on a.pin_id = p.id
 where (case when p.ukryta_admin or a.status = 'ukryj' then 'usun'
             when p.status is not null then p.status
             when a.status = 'potencjal' then 'potencjal'
             when p.zrodlo = 'reczne' then 'reczne'
             when p.zrodlo = 'stare' or p.pewnosc = 'pewne' then 'nowe_p'
             else 'nowe_m' end) = any(%s)"""


def main():
    plik = Path(sys.argv[1])
    kat = sys.argv[2:] or ['potencjal']
    pw = env()['SUPABASE_DB_PASSWORD']
    con = None
    for h in HOSTS:
        try:
            con = psycopg.connect(host=h, port=5432, dbname='postgres', user=f'postgres.{REF}', password=pw,
                                  sslmode='require', connect_timeout=15)
            break
        except psycopg.OperationalError:
            continue
    if con is None:
        raise SystemExit('Brak połączenia z bazą.')
    with con:
        cur = con.cursor()
        cur.execute('set transaction read only')
        cur.execute(SQL, (kat,))
        baza = {r[0] for r in cur.fetchall()}
        con.rollback()
    for w in json.loads(plik.read_text(encoding='utf-8')):
        if 'rysowane' not in w:
            continue
        r = set(w['rysowane'])
        print(f"{w.get('scenariusz')} powt.{w.get('powtorzenie')} zimny={w.get('zimny')}: narysowano {len(r)}, "
              f"w bazie ({','.join(kat)}) {len(baza)}, tylko w aplikacji {len(r - baza)}, tylko w bazie {len(baza - r)}")


if __name__ == '__main__':
    main()
