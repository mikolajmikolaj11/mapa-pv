-- =====================================================================
-- 07_statusy_admina.sql  (29.11.2026)
-- Prywatne statusy administratora z ocen zza biurka: 'potencjal' / 'ukryj' (+ ocena pv).
-- Widzi i zmienia je tylko administrator. Menedżerowie i handlowcy widzą pinezki bez zmian.
-- Tabela pins zostaje bez zmian.
-- Uruchom w Supabase → SQL Editor → New query → Run. Skrypt można uruchomić ponownie.
-- =====================================================================

create table if not exists public.pin_admin (
  pin_id    text primary key references public.pins(id) on delete cascade,
  status    text check (status in ('potencjal', 'ukryj')),
  pv        text check (pv in ('jest', 'nie')),
  zmieniono timestamptz default now()
);
alter table public.pin_admin enable row level security;

-- Dostęp tylko dla roli 'admin' (ta sama funkcja pv_rola co w pozostałych regułach,
-- więc nie trzeba wpisywać identyfikatora konta; zablokowane konto nie ma roli).
drop policy if exists admin_all on public.pin_admin;
create policy admin_all on public.pin_admin for all to authenticated
  using ((select public.pv_rola()) = 'admin')
  with check ((select public.pv_rola()) = 'admin');

revoke all on table public.pin_admin from anon;
grant select, insert, update, delete on table public.pin_admin to authenticated;

-- Liczniki administratora uwzględniają jego prywatne statusy:
--   'ukryj'      → liczone jako ukryte (kategoria 'usun', jak ukryta_admin),
--   'potencjal'  → liczone jako Potencjał, o ile dom nie ma statusu sprzedażowego.
create or replace function public.pv_liczniki()
returns table (kat text, n bigint)
language sql stable security invoker set search_path = public as $$
  select case when p.ukryta_admin or a.status = 'ukryj' then 'usun'
              when p.status is not null then p.status
              when a.status = 'potencjal' then 'potencjal'
              when p.zrodlo = 'reczne' then 'reczne'
              when p.zrodlo = 'stare' or p.pewnosc = 'pewne' then 'nowe_p'
              else 'nowe_m' end, count(*)
  from public.pins p
  left join public.pin_admin a on a.pin_id = p.id
  group by 1;
$$;
grant execute on function public.pv_liczniki() to authenticated;

-- Kontrola po wczytaniu plików (uruchom osobno):
-- select status, count(*) from public.pin_admin group by status;
