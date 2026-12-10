"""Pomiar na sucho reguły RLS pinezek dla zespołu (przed / po sql/12_rls_ramka_terenu.sql).

NIC NIE ZAPISUJE: każdy wariant to osobna transakcja zakończona ROLLBACK. W transakcji:
  tymczasowe tereny kont testowych (handlowiec + jego menedżer) -> [zmiana z pliku 12, wariant A]
  -> SET LOCAL ROLE authenticated + request.jwt.claims konta testowego -> zapytania jak aplikacja zespołu
  -> ROLLBACK.
Warianty (litery łączą się): base = dziś; A = reguła z pliku 12 (prostokąt + obszar liczony raz);
  B = aplikacja wysyła filtr lat/lon prostokąta własnego terenu; K = aplikacja pobiera paczki „po id” (id > ostatnie)
  zamiast „od wiersza N” (offset).
Uruchomienie: ... pomiar_rls.py [WARIANT ...] (domyślnie: base K BK A AK ABK)
Przed i po całym pomiarze: suma kontrolna pins, historia, pin_admin, tereny, profiles – muszą być identyczne.
Uruchomienie: C:\\MapaPV\\venv\\Scripts\\python.exe narzedzia\\pomiar_rls.py [--szybko]
Wyniki: pomiary/dane/rls_<data>_<warianty>.json (zawiera id pinezek – folder poza git).
"""
import json
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import psycopg  # noqa: E402
from zrzut_schematu import HOSTS, REF, env  # noqa: E402

KAT = Path(__file__).resolve().parent.parent
SQL_A = (KAT / 'sql' / '12_rls_ramka_terenu.sql').read_text(encoding='utf-8')
PG = 1000

KONTROLA = """select
 (select count(*) || ':' || md5(coalesce(string_agg(p::text, '|' order by p.id), '')) from public.pins p),
 (select count(*) || ':' || md5(coalesce(string_agg(h::text, '|' order by h.id), '')) from public.historia h),
 (select count(*) || ':' || md5(coalesce(string_agg(a::text, '|' order by a.pin_id), '')) from public.pin_admin a),
 (select count(*) || ':' || md5(coalesce(string_agg(t::text, '|' order by t.id), '')) from public.tereny t),
 (select count(*) || ':' || md5(coalesce(string_agg(r::text, '|' order by r.id), '')) from public.profiles r),
 (select md5(string_agg(polname || pg_get_expr(polqual, polrelid), '|' order by polname)) from pg_policy
   where polrelid = 'public.pins'::regclass),
 (select count(*) from pg_proc where proname in ('pv_ramka', 'pv_obszar')),
 (select count(*) from pg_namespace where nspname = 'private')"""


def prost(a, b, c, d):
    """prostokąt lat a..b, lon c..d jako obwód [[lat, lon], ...]"""
    return [[a, c], [b, c], [b, d], [a, d]]


# Scenariusze: (nazwa, rola mierzonego konta, tereny handlowca, tereny menedżera)
SCEN = [
    ('S1 mały (ok. 11x11 km, Kielecczyzna)', 'handlowiec',
     [prost(50.80, 50.90, 20.38, 20.53)], [prost(50.75, 50.95, 20.30, 20.60)]),
    ('S2 powiat, nieregularny; menedżer ucina wschód', 'handlowiec',
     [[[50.55, 20.60], [50.75, 20.15], [51.00, 20.30], [51.05, 20.80], [50.90, 21.15], [50.60, 21.00]]],
     [prost(50.50, 51.10, 20.10, 20.90)]),
    ('S3 duży, wklęsły (L) z dziurą, Lubelszczyzna', 'handlowiec',
     [[[[50.30, 21.80], [51.45, 21.80], [51.45, 22.30], [50.90, 22.30], [50.90, 23.70], [50.30, 23.70]],
       prost(50.50, 50.70, 22.60, 23.00)]],
     [prost(50.20, 51.50, 21.70, 23.80)]),
    ('S4 dwa rozłączne tereny (Kielce + Piaseczno)', 'handlowiec',
     [prost(50.80, 50.90, 20.38, 20.53), prost(51.95, 52.05, 20.85, 21.05)],
     [prost(50.75, 50.95, 20.30, 20.60), prost(51.90, 52.10, 20.80, 21.10)]),
    ('S5 konto menedżera (teren jak S2 menedżer)', 'manager',
     [prost(50.80, 50.90, 20.38, 20.53)], [prost(50.50, 51.10, 20.10, 20.90)]),
    ('S6 handlowiec bez terenu', 'handlowiec',
     [], [prost(50.75, 50.95, 20.30, 20.60)]),
]


def polacz():
    pw = env()['SUPABASE_DB_PASSWORD']
    for h in HOSTS:
        try:
            return psycopg.connect(host=h, port=5432, dbname='postgres', user=f'postgres.{REF}', password=pw,
                                   sslmode='require', connect_timeout=15)
        except psycopg.OperationalError:
            continue
    raise SystemExit('Nie udało się połączyć z bazą.')


def ramka_b(polys):
    pts = [p for poly in polys for ring in (poly if isinstance(poly[0][0], list) else [poly]) for p in ring]
    if not pts:
        return None
    return (min(p[0] for p in pts), max(p[0] for p in pts), min(p[1] for p in pts), max(p[1] for p in pts))


def explain(cur, sql, args=()):
    cur.execute('explain (analyze, buffers, format json) ' + sql, args)
    j = cur.fetchone()[0][0]
    plan = j['Plan']

    def wezly(n, g=0):
        s = ['  ' * g + n['Node Type'] + (f" [{n.get('Index Name')}]" if n.get('Index Name') else '')
             + (f" rows={n.get('Actual Rows')}" if 'Actual Rows' in n else '')]
        for c in n.get('Plans', []):
            s += wezly(c, g + 1)
        return s
    return round(j['Execution Time'], 1), wezly(plan)


def wariant(con, scen, war, ids_h, szybko):
    nazwa, rola, ter_h, ter_m = scen
    H, M = ids_h
    kto = M if rola == 'manager' else H
    wyn = {}
    cur = con.cursor()
    cur.execute("set local lock_timeout = '5s'; set local statement_timeout = '300s'")
    for u, polys in ((H, ter_h), (M, ter_m)):
        for i, poly in enumerate(polys):
            cur.execute('insert into public.tereny (user_id, nazwa, poly) values (%s, %s, %s)',
                        (u, f'POMIAR_RLS_{i}', json.dumps(poly)))
    if war == 'base':
        # oczekiwany zbiór liczony niezależnie (rola postgres, bez RLS, PostGIS wprost)
        cur.execute("""select id from public.pins p
          where coalesce(p.status, '') not in ('usun', 'potencjal')
            and (p.przypisany = %(k)s or (
                 exists (select 1 from public.tereny t where t.user_id = %(k)s
                          and st_intersects(t.geom, st_setsrid(st_makepoint(p.lon, p.lat), 4326)))
             and (%(r)s = 'manager' or exists (select 1 from public.tereny t where t.user_id = %(m)s
                          and st_intersects(t.geom, st_setsrid(st_makepoint(p.lon, p.lat), 4326))))))""",
                    {'k': kto, 'm': M, 'r': rola})
        wyn['oczekiwane'] = sorted(r[0] for r in cur.fetchall())
    if 'A' in war:
        t0 = time.perf_counter()
        cur.execute(SQL_A)
        wyn['ddl_s'] = round(time.perf_counter() - t0, 2)
    b = ramka_b(ter_h if rola == 'handlowiec' else ter_m) if 'B' in war else None
    if 'B' in war:
        if b:
            where, args = ' where (przypisany = %s or (lat >= %s and lat <= %s and lon >= %s and lon <= %s))', (kto, *b)
        else:
            where, args = ' where przypisany = %s', (kto,)
    else:
        where, args = '', ()
    cur.execute('set local role authenticated')
    cur.execute("select set_config('request.jwt.claims', %s, true)",
                (json.dumps({'sub': str(kto), 'role': 'authenticated'}),))
    cur.execute('select auth.uid(), pv_rola()')
    wyn['konto'] = [str(x) for x in cur.fetchone()]
    if 'A' in war:
        cur.execute('select private.pv_ramka()')
        wyn['pv_ramka'] = cur.fetchone()[0]
        cur.execute("select to_regprocedure('public.pv_ramka()') is null and to_regprocedure('public.pv_obszar(boolean)') is null")
        wyn['brak_w_public'] = cur.fetchone()[0]
    # 1) pierwsza paczka dokładnie jak aplikacja zespołu (select=*, order=id, range 0-999)
    wyn['explain_paczka0_ms'], wyn['plan_paczka0'] = explain(cur, 'select * from public.pins' + where +
                                                             ' order by id limit 1000 offset 0', args)
    # 2) cały widoczny zbiór (serwer)
    wyn['explain_calosc_ms'], wyn['plan_calosc'] = explain(cur, 'select id from public.pins' + where, args)
    # 3) wszystkie paczki po kolei jak aplikacja (czas z sieci), zbiór id
    ids, off, t0, n, ost = [], 0, time.perf_counter(), 0, ''
    if war == 'base' and szybko:   # stara reguła przy dużej bazie: paczki z dużym offsetem trwają minuty – pomijamy
        cur.execute('reset role')
        con.rollback()
        wyn.update({'paczek': 0, 'aplikacja_s': None, 'widoczne': None})
        return wyn
    while True:
        if 'K' in war:
            w2 = (where + ' and id > %s') if where else ' where id > %s'
            cur.execute('select * from public.pins' + w2 + ' order by id limit %s', (*args, ost, PG))
        else:
            cur.execute('select * from public.pins' + where + ' order by id limit %s offset %s', (*args, PG, off))
        rows = cur.fetchall()
        n += 1
        ids += [r[0] for r in rows]
        if len(rows) < PG:
            break
        off += PG
        ost = rows[-1][0]
    wyn['paczek'] = n
    wyn['aplikacja_s'] = round(time.perf_counter() - t0, 2)
    wyn['widoczne'] = sorted(ids) if ids is not None else None
    cur.execute('reset role')
    con.rollback()
    return wyn


def main():
    # --base-bez-paczek: w wariancie base tylko zbiór oczekiwany i EXPLAIN (bez pobierania paczek)
    # --scen=1,3: tylko wybrane scenariusze (numery 1–6)
    szybko = '--base-bez-paczek' in sys.argv
    wybor = next((a.split('=', 1)[1] for a in sys.argv if a.startswith('--scen=')), None)
    scen_lista = [SCEN[int(i) - 1] for i in wybor.split(',')] if wybor else SCEN
    warianty = [a for a in sys.argv[1:] if not a.startswith('-')] or ['base', 'K', 'BK', 'A', 'AK', 'ABK']
    con = polacz()
    cur = con.cursor()
    cur.execute(KONTROLA)
    przed = cur.fetchone()
    e = env()
    cur.execute('select id, manager_id from public.profiles where email = %s', (e['HANDLOWIEC_EMAIL'],))
    H, M = cur.fetchone()
    cur.execute('select rola from public.profiles where id = %s', (M,))
    assert cur.fetchone()[0] == 'manager'
    con.rollback()
    print('Kontrola przed:', przed[:5], 'pv_ramka/pv_obszar:', przed[6], 'schemat private:', przed[7])
    wyniki = {}
    for scen in scen_lista:
        wyniki[scen[0]] = {}
        for war in ['base'] + [w for w in warianty if w != 'base']:
            w = wariant(con, scen, war, (H, M), szybko)
            wyniki[scen[0]][war] = w
            ocz = wyniki[scen[0]]['base']['oczekiwane']
            zg = None if w['widoczne'] is None else (w['widoczne'] == ocz)
            apl = '   –  ' if w['aplikacja_s'] is None else f"{w['aplikacja_s']:6.2f}"
            print(f"{scen[0][:40]:40s} {war:3s} paczka0 {w['explain_paczka0_ms']:8.1f} ms  całość {w['explain_calosc_ms']:8.1f} ms"
                  f"  aplikacja {apl} s ({w['paczek']} zap.)  widoczne {len(w['widoczne'] or [])}"
                  f"  = oczekiwane {len(ocz)}: {zg}  {w.get('pv_ramka', '')}", flush=True)
    cur.execute(KONTROLA)
    po = cur.fetchone()
    con.rollback()
    print('Kontrola po:   ', po[:5], 'pv_ramka/pv_obszar:', po[6], 'schemat private:', po[7])
    print('Kontrola po:   ', 'IDENTYCZNA' if po == przed else f'RÓŻNICA! {przed} -> {po}')
    out = KAT / 'pomiary' / 'dane' / f"rls_{time.strftime('%Y-%m-%d')}_{'_'.join(warianty)}{'_s' + wybor.replace(',', '') if wybor else ''}.json"
    out.write_text(json.dumps({'kontrola_przed': przed, 'kontrola_po': po, 'wyniki': wyniki},
                              ensure_ascii=False, indent=1, default=str), encoding='utf-8')
    print('Zapisano', out)


if __name__ == '__main__':
    main()
