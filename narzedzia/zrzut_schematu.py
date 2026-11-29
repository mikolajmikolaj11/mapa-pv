"""Zrzut schematu bazy Supabase (schemat public + triggery na auth.users) do sql/schemat_aktualny.sql.

Tylko odczyt (transakcja read-only). Hasło do bazy czyta z C:\\MapaPV\\.env (SUPABASE_DB_PASSWORD).
Uruchomienie:  C:\\MapaPV\\venv\\Scripts\\python.exe narzedzia\\zrzut_schematu.py
"""
import os
import sys
from pathlib import Path

import psycopg

REF = 'lopqafdglqravoqfccqi'
ENV = Path(r'C:\MapaPV\.env')
OUT = Path(__file__).resolve().parent.parent / 'sql' / 'schemat_aktualny.sql'
HOSTS = ['aws-0-eu-west-1.pooler.supabase.com', 'aws-1-eu-west-1.pooler.supabase.com', 'aws-0-eu-central-1.pooler.supabase.com', 'aws-1-eu-central-1.pooler.supabase.com']


def env():
    d = {}
    for line in ENV.read_text(encoding='utf-8').splitlines():
        if '=' in line and not line.lstrip().startswith('#'):
            k, v = line.split('=', 1)
            d[k.strip()] = v.strip()
    return d


def connect():
    pw = env()['SUPABASE_DB_PASSWORD']
    last = None
    for h in HOSTS:
        try:
            return psycopg.connect(host=h, port=5432, dbname='postgres', user=f'postgres.{REF}',
                                   password=pw, sslmode='require', connect_timeout=15,
                                   options='-c default_transaction_read_only=on')
        except psycopg.OperationalError as e:
            last = e
    raise SystemExit(f'Nie udało się połączyć: {last}')


def q(cur, sql, *a):
    cur.execute(sql, a)
    return cur.fetchall()


def main():
    out = []
    w = out.append
    with connect() as con, con.cursor() as cur:
        ver = q(cur, 'show server_version')[0][0]
        w(f'-- Zrzut schematu bazy Supabase (projekt {REF}), PostgreSQL {ver}')
        w('-- Wygenerowane przez narzedzia/zrzut_schematu.py – NIE edytuj ręcznie, uruchom skrypt ponownie.')
        w('-- Zawiera: rozszerzenia, tabele schematu public (kolumny, ograniczenia, indeksy, RLS, reguły),')
        w('-- widoki, funkcje, triggery (public i auth.users), uprawnienia. Bez danych.\n')

        w('-- ===== Rozszerzenia =====')
        for n, v, s in q(cur, "select e.extname, e.extversion, n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace order by 1"):
            w(f'create extension if not exists {n} with schema {s};  -- wersja {v}')
        w('')

        tabs = [r[0] for r in q(cur, "select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace "
                                    "where n.nspname='public' and c.relkind in ('r','p') order by 1")]
        for t in tabs:
            w(f'-- ===== Tabela public.{t} =====')
            cols = q(cur, """select a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull,
                                    pg_get_expr(d.adbin, d.adrelid), a.attidentity, a.attgenerated
                             from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
                             where a.attrelid=('public.'||quote_ident(%s))::regclass and a.attnum>0 and not a.attisdropped
                             order by a.attnum""", t)
            lines = []
            for name, typ, nn, dflt, ident, gen in cols:
                s = f'  {name} {typ}'
                if ident:
                    s += ' generated ' + ('always' if ident == 'a' else 'by default') + ' as identity'
                elif gen == 's':
                    s += f' generated always as ({dflt}) stored'
                elif dflt is not None:
                    s += f' default {dflt}'
                if nn:
                    s += ' not null'
                lines.append(s)
            for cname, cdef in q(cur, """select conname, pg_get_constraintdef(oid) from pg_constraint
                                          where conrelid=('public.'||quote_ident(%s))::regclass and contype<>'n'
                                          order by contype, conname""", t):
                lines.append(f'  constraint {cname} {cdef}')
            w(f'create table public.{t} (\n' + ',\n'.join(lines) + '\n);')
            for (idef,) in q(cur, """select pg_get_indexdef(i.indexrelid) from pg_index i
                                     where i.indrelid=('public.'||quote_ident(%s))::regclass
                                       and not exists (select 1 from pg_constraint c where c.conindid=i.indexrelid)
                                     order by 1""", t):
                w(idef + ';')
            rls, force = q(cur, "select relrowsecurity, relforcerowsecurity from pg_class where oid=('public.'||quote_ident(%s))::regclass", t)[0]
            if rls:
                w(f'alter table public.{t} enable row level security;')
            if force:
                w(f'alter table public.{t} force row level security;')
            for pol, perm, roles, cmd, qual, chk in q(cur, """select policyname, permissive, roles, cmd, qual, with_check
                                                              from pg_policies where schemaname='public' and tablename=%s order by 1""", t):
                s = f'create policy {pol} on public.{t}'
                if perm != 'PERMISSIVE':
                    s += ' as restrictive'
                s += f' for {cmd.lower()} to {", ".join(roles)}'
                if qual:
                    s += f'\n  using ({qual})'
                if chk:
                    s += f'\n  with check ({chk})'
                w(s + ';')
            for grantee, privs in q(cur, """select grantee, string_agg(privilege_type, ', ' order by privilege_type)
                                            from information_schema.role_table_grants
                                            where table_schema='public' and table_name=%s
                                              and grantee in ('anon','authenticated','service_role')
                                            group by grantee order by grantee""", t):
                w(f'-- uprawnienia: {grantee}: {privs}')
            w('')

        views = q(cur, "select c.relname, pg_get_viewdef(c.oid, true), c.relkind from pg_class c join pg_namespace n on n.oid=c.relnamespace "
                       "where n.nspname='public' and c.relkind in ('v','m') order by 1")
        if views:
            w('-- ===== Widoki =====')
            for name, d, k in views:
                w(f'create {"materialized " if k == "m" else ""}view public.{name} as\n{d}\n')

        w('-- ===== Funkcje (schemat public) =====')
        for name, d in q(cur, """select p.proname, pg_get_functiondef(p.oid) from pg_proc p
                                 join pg_namespace n on n.oid=p.pronamespace
                                 where n.nspname='public' and p.prokind in ('f','p')
                                   and not exists (select 1 from pg_depend dp where dp.objid=p.oid and dp.deptype='e')
                                 order by 1, 2"""):
            w(d.rstrip() + ';\n')

        w('-- ===== Triggery =====')
        for tbl, tg in q(cur, """select c.relnamespace::regnamespace||'.'||c.relname, pg_get_triggerdef(t.oid)
                                 from pg_trigger t join pg_class c on c.oid=t.tgrelid
                                 where not t.tgisinternal and (c.relnamespace='public'::regnamespace or c.oid='auth.users'::regclass)
                                 order by 1, 2"""):
            w(tg + ';')
        w('')

        w('-- ===== Uprawnienia do funkcji (anon / authenticated) =====')
        for name, args, acl in q(cur, """select p.proname, pg_get_function_identity_arguments(p.oid), coalesce(p.proacl::text,'(domyślne)')
                                         from pg_proc p join pg_namespace n on n.oid=p.pronamespace
                                         where n.nspname='public'
                                           and not exists (select 1 from pg_depend dp where dp.objid=p.oid and dp.deptype='e')
                                         order by 1"""):
            w(f'-- {name}({args}): {acl}')

        w('\n-- ===== Publikacje realtime =====')
        for pub, tbl in q(cur, "select pubname, schemaname||'.'||tablename from pg_publication_tables order by 1, 2"):
            w(f'-- {pub}: {tbl}')

        print('Liczba wierszy w tabelach (tylko do raportu, nie trafia do pliku):')
        for t in tabs:
            print(f'  {t}: {q(cur, f"select count(*) from public.{t}")[0][0]}')

    OUT.write_text('\n'.join(out) + '\n', encoding='utf-8')
    print(f'Zapisano {OUT} ({len(out)} linii)')


if __name__ == '__main__':
    main()
