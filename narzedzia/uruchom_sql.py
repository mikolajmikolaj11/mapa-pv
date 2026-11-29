"""Uruchamia skrypt SQL na bazie Supabase w jednej transakcji, z zabezpieczeniem pinezek.

Przed i po skrypcie liczy sumę kontrolną WSZYSTKICH wierszy tabeli pins (oraz historia).
Jeśli cokolwiek się w nich zmieniło – cofa całą transakcję i nic nie zostaje zapisane.
Uruchomienie:  C:\\MapaPV\\venv\\Scripts\\python.exe narzedzia\\uruchom_sql.py sql\\07_statusy_admina.sql
Bez --zapisz robi tylko próbę (na końcu cofa transakcję).
"""
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import psycopg  # noqa: E402
from zrzut_schematu import HOSTS, REF, env  # noqa: E402

KONTROLA = """select (select count(*) from public.pins),
                     (select md5(coalesce(string_agg(p::text, '|' order by p.id), '')) from public.pins p),
                     (select count(*) from public.historia),
                     (select md5(coalesce(string_agg(h::text, '|' order by h.id), '')) from public.historia h)"""


def main():
    plik = Path(sys.argv[1])
    zapisz = '--zapisz' in sys.argv
    sql = plik.read_text(encoding='utf-8')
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
        raise SystemExit('Nie udało się połączyć z bazą.')
    with con:
        cur = con.cursor()
        cur.execute(KONTROLA)
        przed = cur.fetchone()
        print(f'Przed: pinezek {przed[0]}, wpisów historii {przed[2]}')
        cur.execute(sql)
        cur.execute(KONTROLA)
        po = cur.fetchone()
        print(f'Po:    pinezek {po[0]}, wpisów historii {po[2]}')
        if przed != po:
            con.rollback()
            raise SystemExit('UWAGA: skrypt zmienił pinezki albo historię – wszystko cofnięte, nic nie zapisano.')
        print('Pinezki i historia nienaruszone (identyczna suma kontrolna).')
        if zapisz:
            con.commit()
            print('ZAPISANO zmiany w bazie.')
        else:
            con.rollback()
            print('Próba zakończona – cofnięto (nic nie zapisano). Dodaj --zapisz, żeby zapisać.')


if __name__ == '__main__':
    main()
