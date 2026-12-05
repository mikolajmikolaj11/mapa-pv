"""Test na sucho pliku sql/13_zamknij_funkcje.sql (i 12+13 razem). NIC NIE ZAPISUJE – każdy stan to transakcja z ROLLBACK.

Dla stanów: „dziś”, „13”, „12+13” i ról: admin, menedżer, handlowiec (konta testowe; menedżer i handlowiec dostają
w transakcji tymczasowe tereny), anon:
  - co widać w tabelach (liczba + md5 listy id),
  - wywołania funkcji jak przez /rpc (wynik albo kod błędu),
  - zapisy, które robi aplikacja i które uruchamiają wyzwalacze / reguły z funkcjami: dni_pracy + pozycje (handlowiec),
    tereny (menedżer) – w punktach zapisu (SAVEPOINT), wycofywane.
Wynik: pomiary/dane/funkcje_13_2026-12-05.json; na ekranie różnice względem „dziś”.
"""
import hashlib
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from pomiar_rls import KONTROLA, polacz  # noqa: E402
from zrzut_schematu import env  # noqa: E402

KAT = Path(__file__).resolve().parent.parent
SQL12 = (KAT / 'sql' / '12_rls_ramka_terenu.sql').read_text(encoding='utf-8')
SQL13 = (KAT / 'sql' / '13_zamknij_funkcje.sql').read_text(encoding='utf-8')
TER_H = [[50.55, 20.60], [50.75, 20.15], [51.00, 20.30], [51.05, 20.80], [50.90, 21.15], [50.60, 21.00]]
TER_M = [[50.50, 20.10], [51.10, 20.10], [51.10, 20.90], [50.50, 20.90]]
TABELE = [('pins', 'id'), ('profiles', 'id'), ('tereny', 'nazwa'), ('dni_pracy', 'id'), ('pozycje', 'id'),
          ('historia', 'id'), ('pin_admin', 'pin_id'), ('ocena_pinezki', "partia || '/' || id"), ('ocena_oceny', "partia || '/' || id")]


def proba(cur, sql, args=()):
    cur.execute('savepoint t')
    try:
        cur.execute(sql, args)
        w = sorted(cur.fetchall(), key=str) if cur.description else 'OK'   # bez ORDER BY kolejność zależy od planu
        if isinstance(w, list):
            w = hashlib.md5(json.dumps(w, default=str, sort_keys=True).encode()).hexdigest()[:12] + f' ({len(w)} w.)'
        cur.execute('release savepoint t')
        return w
    except Exception as e:  # noqa: BLE001
        cur.execute('rollback to savepoint t')
        return 'BŁĄD ' + (getattr(e, 'sqlstate', '') or '') + ' ' + str(e).split('\n')[0][:70]


def stan(con, z12, z13, ids):
    A, M, H = ids
    cur = con.cursor()
    cur.execute("set local lock_timeout = '5s'")
    cur.execute('insert into public.tereny (user_id, nazwa, poly) values (%s, %s, %s), (%s, %s, %s)',
                (H, 'POMIAR_H', json.dumps(TER_H), M, 'POMIAR_M', json.dumps(TER_M)))
    if z12:
        cur.execute(SQL12)
    if z13:
        cur.execute(SQL13)
    wyn = {}
    for nazwa, kto in (('admin', A), ('manager', M), ('handlowiec', H), ('anon', None)):
        r = {}
        cur.execute('set local role ' + ('anon' if kto is None else 'authenticated'))
        cur.execute("select set_config('request.jwt.claims', %s, true)",
                    (json.dumps({'sub': str(kto), 'role': 'authenticated'} if kto else {'role': 'anon'}),))
        for t, k in TABELE:
            r['tabela ' + t] = proba(cur, f'select {k}::text from public.{t} order by 1')
        r['rpc pv_liczniki'] = proba(cur, 'select * from public.pv_liczniki()')
        r['rpc pv_wyniki'] = proba(cur, "select * from public.pv_wyniki(now() - interval '60 days', now())")
        r['rpc pv_ostatnie_pozycje'] = proba(cur, 'select * from public.pv_ostatnie_pozycje()')
        r['rpc pv_w_terenie(menedżer)'] = proba(cur, 'select public.pv_w_terenie(%s, 50.8, 20.5)', (M,))
        r['rpc pv_widzi'] = proba(cur, 'select public.pv_widzi(50.8, 20.5)')
        r['rpc pv_rola'] = proba(cur, 'select public.pv_rola()')
        r['rpc pv_moze_zarzadzac'] = proba(cur, 'select public.pv_moze_zarzadzac(%s)', (H,))
        r['rpc pv_moj_menedzer'] = proba(cur, 'select public.pv_moj_menedzer()')
        r['rpc pv_obwody'] = proba(cur, """select public.pv_obwody('[[0,0],[0,1],[1,1]]'::jsonb)""")
        r['rpc pv_w_wielokacie'] = proba(cur, """select public.pv_w_wielokacie(0.2, 0.5, '[[0,0],[0,1],[1,1]]'::jsonb)""")
        r['rpc ocena_ramki_ok'] = proba(cur, """select public.ocena_ramki_ok('[]'::jsonb, '[]'::jsonb)""")
        if nazwa == 'handlowiec':
            r['zapis dni_pracy (wyzw. pv_dzien_start)'] = proba(cur, 'insert into public.dni_pracy default values returning 1')
            r['zapis pozycje (reguła pv_koniec_dnia, wyzw. sprzątanie)'] = proba(
                cur, 'insert into public.pozycje (lat, lon) values (50.8, 20.5) returning 1')
        if nazwa == 'manager':
            r['zapis tereny (wyzw. pv_teren_bbox → pv_obwody, pv_teren_geom)'] = proba(
                cur, "insert into public.tereny (user_id, nazwa, poly) values (%s, 'POMIAR_X', %s) returning 1",
                (H, json.dumps(TER_M)))
        cur.execute('reset role')
        wyn[nazwa] = r
    con.rollback()
    return wyn


def main():
    con = polacz()
    cur = con.cursor()
    cur.execute(KONTROLA)
    przed = cur.fetchone()
    e = env()
    cur.execute("select id from public.profiles where rola = 'admin'")
    A = cur.fetchone()[0]
    cur.execute('select id, manager_id from public.profiles where email = %s', (e['HANDLOWIEC_EMAIL'],))
    H, M = cur.fetchone()
    cur.execute("select p.oid::regprocedure::text, p.proacl::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace "
                "where n.nspname = 'public' order by 1")
    acl_przed = cur.fetchall()
    con.rollback()
    stany = {'dzis': stan(con, False, False, (A, M, H)),
             '13': stan(con, False, True, (A, M, H)),
             '12+13': stan(con, True, True, (A, M, H))}
    for s in ('13', '12+13'):
        print(f'=== różnice: dziś -> {s}')
        for rola in stany['dzis']:
            for k, v in stany['dzis'][rola].items():
                w = stany[s][rola][k]
                if v != w:
                    print(f'  {rola:10s} {k:55s} {v}  ->  {w}')
    print('=== dziś, wybrane wiersze (dla odniesienia)')
    for rola in stany['dzis']:
        for k in ('tabela pins', 'rpc pv_liczniki', 'zapis dni_pracy (wyzw. pv_dzien_start)',
                  'zapis tereny (wyzw. pv_teren_bbox → pv_obwody, pv_teren_geom)'):
            if k in stany['dzis'][rola]:
                print(f'  {rola:10s} {k:55s} {stany["dzis"][rola][k]}')
    cur.execute(KONTROLA)
    po = cur.fetchone()
    cur.execute("select p.oid::regprocedure::text, p.proacl::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace "
                "where n.nspname = 'public' order by 1")
    acl_po = cur.fetchall()
    con.rollback()
    print('Kontrola danych po:', 'IDENTYCZNA' if po == przed else f'RÓŻNICA! {przed} -> {po}')
    print('Uprawnienia funkcji po:', 'IDENTYCZNE' if acl_po == acl_przed else 'RÓŻNICA!')
    out = KAT / 'pomiary' / 'dane' / 'funkcje_13_2026-12-05.json'
    out.write_text(json.dumps({'kontrola_przed': przed, 'kontrola_po': po, 'acl_przed': acl_przed, 'acl_po': acl_po,
                               'stany': stany}, ensure_ascii=False, indent=1, default=str), encoding='utf-8')
    print('Zapisano', out)


if __name__ == '__main__':
    main()
