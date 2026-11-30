-- =====================================================================
-- 08_ocena.sql  (30.11.2026)
-- Strona do oceniania /ocena/ (paski po 10, przyciski 1–5): partie domów, oceny i obrazki.
-- Wszystko TYLKO dla administratora (RLS przez pv_rola()). Zespół nie ma dostępu.
-- Tabele pins, pin_admin, historia – bez zmian. Skrypt można uruchomić ponownie.
-- =====================================================================

-- Domy w partii (adresy – dlatego tylko w bazie, nie w publicznym repozytorium)
create table if not exists public.ocena_pinezki (
  partia      text not null,
  id          text not null,            -- id domu = d{lat*1e5}_{lon*1e5} (to samo co pins.id)
  nr          int  not null,
  t           text,                     -- TERYT powiatu
  bidx        int,
  e           double precision,
  n           double precision,
  lat         double precision not null,
  lon         double precision not null,
  grupa       text,
  v4          real,
  v6          real,
  na_mapie    boolean not null default false,
  adres       text,
  miejscowosc text,
  gmina       text,
  sp          int not null,             -- numer paska (obrazek img/s{sp}.jpg)
  si          int not null,             -- pozycja w pasku 0..9
  primary key (partia, id)
);
create index if not exists ocena_pinezki_nr on public.ocena_pinezki (partia, nr);

-- Oceny: o = jest / nie / nw (nie wiem), s = potencjal / ukryj (wybór sprzedażowy)
create table if not exists public.ocena_oceny (
  partia  text not null,
  id      text not null,
  o       text not null check (o in ('jest', 'nie', 'nw')),
  s       text check (s in ('potencjal', 'ukryj')),
  kto     uuid default auth.uid() references auth.users(id) on delete set null,
  czas    timestamptz not null default now(),
  primary key (partia, id),
  foreign key (partia, id) references public.ocena_pinezki (partia, id) on delete cascade
);

alter table public.ocena_pinezki enable row level security;
alter table public.ocena_oceny   enable row level security;
drop policy if exists admin_all on public.ocena_pinezki;
create policy admin_all on public.ocena_pinezki for all to authenticated
  using ((select public.pv_rola()) = 'admin') with check ((select public.pv_rola()) = 'admin');
drop policy if exists admin_all on public.ocena_oceny;
create policy admin_all on public.ocena_oceny for all to authenticated
  using ((select public.pv_rola()) = 'admin') with check ((select public.pv_rola()) = 'admin');
revoke all on table public.ocena_pinezki, public.ocena_oceny from anon;
grant select, insert, update, delete on table public.ocena_pinezki, public.ocena_oceny to authenticated;

-- Obrazki pasków: prywatny kosz 'ocena' (ścieżka {partia}/s000.jpg), czyta i zapisuje tylko administrator
insert into storage.buckets (id, name, public) values ('ocena', 'ocena', false)
on conflict (id) do nothing;
drop policy if exists ocena_admin_select on storage.objects;
drop policy if exists ocena_admin_insert on storage.objects;
drop policy if exists ocena_admin_update on storage.objects;
drop policy if exists ocena_admin_delete on storage.objects;
create policy ocena_admin_select on storage.objects for select to authenticated
  using (bucket_id = 'ocena' and (select public.pv_rola()) = 'admin');
create policy ocena_admin_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'ocena' and (select public.pv_rola()) = 'admin');
create policy ocena_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'ocena' and (select public.pv_rola()) = 'admin');
create policy ocena_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'ocena' and (select public.pv_rola()) = 'admin');
