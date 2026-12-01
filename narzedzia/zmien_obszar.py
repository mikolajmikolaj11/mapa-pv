"""Zmiana nazwy obszaru (etykiety powiatu) w tabeli pins – jedna transakcja, z sumami kontrolnymi.

Dlaczego osobne narzędzie: uruchom_sql.py cofa każdą zmianę w pins (tak ma zostać), a ta operacja celowo
zmienia kolumnę `obszar`. Tu sprawdzamy, że zmieniło się TYLKO to:
  • pins: md5 wszystkich wierszy bez kolumny `obszar` – identyczne przed i po (żadna inna kolumna, w tym
    status, notatka, pv, zmieniono, zmienil, autor_statusu, przypisany, dane klienta – nie drgnęła),
  • pins spoza zmienianego obszaru – identyczne w całości (md5 pełnego wiersza),
  • liczba pinezek ze starą nazwą przed = --oczekiwane; po: 0 ze starą, --oczekiwane z nową; nowej nazwy przed nie było,
  • liczba pinezek ogółem bez zmian,
  • historia, pin_admin, ocena_pinezki – md5 całych tabel identyczne.
Jeśli cokolwiek się nie zgadza – całość cofnięta. Bez --zapisz zawsze cofa (próba na sucho).

Uruchomienie:
  C:\\MapaPV\\venv\\Scripts\\python.exe narzedzia\\zmien_obszar.py --z "pow. powiat lubartowski" --na "pow. lubartowski" --oczekiwane 2310 [--zapisz]
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from wgraj_powiaty import polacz  # noqa: E402

SUMY = {
    'pins_bez_obszaru': "select md5(coalesce(string_agg((to_jsonb(p) - 'obszar')::text, '|' order by p.id), '')) from public.pins p",
    'pins_poza_obszarem': "select md5(coalesce(string_agg(p::text, '|' order by p.id), '')) from public.pins p "
                          "where p.obszar is distinct from %(z)s and p.obszar is distinct from %(na)s",
    'ids_obszaru': None,  # liczone osobno
    'historia': "select count(*)::text || ':' || md5(coalesce(string_agg(h::text, '|' order by h.id), '')) from public.historia h",
    'pin_admin': "select count(*)::text || ':' || md5(coalesce(string_agg(a::text, '|' order by a.pin_id), '')) from public.pin_admin a",
    'ocena_pinezki': "select count(*)::text || ':' || md5(coalesce(string_agg(o::text, '|' order by o.partia, o.id), '')) from public.ocena_pinezki o",
    'pinezek': "select count(*)::text from public.pins",
}


def sumy(cur, z, na):
    w = {}
    for k, q in SUMY.items():
        if q is None:
            continue
        cur.execute(q, {'z': z, 'na': na})
        w[k] = cur.fetchone()[0]
    return w


def liczby(cur, z, na):
    cur.execute('select count(*) filter (where obszar = %s), count(*) filter (where obszar = %s) from public.pins', (z, na))
    return cur.fetchone()


def ids(cur, nazwa):
    cur.execute('select md5(coalesce(string_agg(id, \'|\' order by id), \'\')) from public.pins where obszar = %s', (nazwa,))
    return cur.fetchone()[0]


def dzialania(cur, nazwa):
    cur.execute("""
        select count(*),
               count(*) filter (where p.status is not null),
               count(*) filter (where coalesce(p.notatka, '') <> ''),
               count(*) filter (where p.pv is not null),
               count(*) filter (where p.zrodlo = 'reczne'),
               count(*) filter (where p.ukryta_admin),
               count(*) filter (where p.przypisany is not null),
               count(*) filter (where a.pin_id is not null),
               count(*) filter (where a.status = 'potencjal'),
               count(*) filter (where a.status = 'ukryj'),
               count(*) filter (where a.pv is not null),
               count(*) filter (where p.status is not null or p.pv is not null or coalesce(p.notatka, '') <> ''
                                or p.zrodlo = 'reczne' or p.ukryta_admin or a.status is not null or p.przypisany is not null),
               (select count(*) from public.historia h join public.pins q on q.id = h.pin_id where q.obszar = %(n)s),
               (select count(*) from public.ocena_pinezki o join public.pins q on q.id = o.id where q.obszar = %(n)s)
        from public.pins p left join public.pin_admin a on a.pin_id = p.id
        where p.obszar = %(n)s""", {'n': nazwa})
    k = ['pinezek', 'status (sprzedażowy)', 'notatka', 'pv', 'ręczne', 'ukryta_admin', 'przypisane',
         'pin_admin (dowolny wiersz)', 'pin_admin: potencjał', 'pin_admin: ukryj', 'pin_admin: pv',
         'z działaniem użytkownika razem (jak touched() + przypisane)', 'wpisy historii', 'w partiach ocena_pinezki']
    return dict(zip(k, cur.fetchone()))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--z', required=True)
    ap.add_argument('--na', required=True)
    ap.add_argument('--oczekiwane', type=int, required=True)
    ap.add_argument('--zapisz', action='store_true')
    a = ap.parse_args()
    con = polacz()
    with con:
        cur = con.cursor()
        if a.zapisz:
            cur.execute('lock table public.pins, public.pin_admin in share row exclusive mode')
        n_z, n_na = liczby(cur, a.z, a.na)
        print(f'Przed: „{a.z}” {n_z} pinezek, „{a.na}” {n_na} pinezek (oczekiwano {a.oczekiwane} i 0)')
        if n_z != a.oczekiwane or n_na != 0:
            con.rollback()
            raise SystemExit('STOP: liczby przed zmianą niezgodne z oczekiwanymi – nic nie zrobiono.')
        d = dzialania(cur, a.z)
        print('\nPinezki w tym obszarze z działaniem użytkownika (zmienia się tylko etykieta obszaru, działania zostają):')
        for k, v in d.items():
            print(f'  {k:62s} {v:6d}')
        przed = sumy(cur, a.z, a.na)
        ids_przed = ids(cur, a.z)
        print('\nSumy kontrolne przed:')
        for k, v in przed.items():
            print(f'  {k:20s} {v}')

        cur.execute('update public.pins set obszar = %s where obszar = %s', (a.na, a.z))
        zmienione = cur.rowcount

        po = sumy(cur, a.z, a.na)
        n_z2, n_na2 = liczby(cur, a.z, a.na)
        ids_po = ids(cur, a.na)
        print(f'\nZmieniono wierszy: {zmienione}. Po: „{a.z}” {n_z2}, „{a.na}” {n_na2}')
        bledy = [f'suma „{k}” inna po zmianie' for k in przed if przed[k] != po[k]]
        if zmienione != a.oczekiwane:
            bledy.append(f'zmieniono {zmienione}, oczekiwano {a.oczekiwane}')
        if n_z2 != 0 or n_na2 != a.oczekiwane:
            bledy.append('liczby po zmianie niezgodne')
        if ids_po != ids_przed:
            bledy.append('zbiór pinezek z nową nazwą różni się od zbioru ze starą nazwą')
        d2 = dzialania(cur, a.na)
        if d2 != d:
            bledy.append('liczby działań użytkownika w obszarze różne przed i po')
        if bledy:
            con.rollback()
            raise SystemExit('UWAGA – WSZYSTKO COFNIĘTE:\n  ' + '\n  '.join(bledy))
        print('Sumy kontrolne po: identyczne ✔ (pins bez kolumny obszar, pins spoza obszaru, historia, pin_admin, ocena_pinezki, liczba pinezek)')
        print(f'Ten sam zbiór {n_na2} pinezek (md5 listy id {ids_po}) ✔; działania użytkownika w obszarze identyczne ✔')
        if a.zapisz:
            con.commit()
            print('ZAPISANO w bazie.')
        else:
            con.rollback()
            print('PRÓBA NA SUCHO – cofnięto, nic nie zapisano. Dodaj --zapisz, żeby zapisać.')


if __name__ == '__main__':
    main()
