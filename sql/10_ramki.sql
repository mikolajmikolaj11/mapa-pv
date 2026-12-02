-- =====================================================================
-- 10_ramki.sql  (2.12.2026) – PROJEKT, NIE URUCHOMIONY (zmiana schematu = zgoda użytkownika)
-- Strona ocen ramek /ocena/ramki.html (pilotaż detektora ramek, plan modelu pkt 3 / D1).
--  * ocena_pinezki.ramki  – lista ramek pozycji (jsonb, jak w dane/ramki/<partia>/pozycje.json);
--                           NULL dla zwykłych partii (strona /ocena/ działa bez zmian).
--  * ocena_ramki          – odpowiedzi: jedna na pozycję (ramki + kliknięcia + „gotowe”).
-- Wszystko TYLKO dla administratora (RLS przez pv_rola()), jak 08_ocena.sql.
-- Tabele pins, historia, pin_admin, ocena_oceny – bez zmian. Skrypt można uruchomić ponownie.
-- =====================================================================

-- 1. Ramki przy pozycji partii (tylko partie ramki_*)
alter table public.ocena_pinezki add column if not exists ramki jsonb;
alter table public.ocena_pinezki drop constraint if exists ocena_pinezki_ramki_lista;
alter table public.ocena_pinezki add constraint ocena_pinezki_ramki_lista
  check (ramki is null or jsonb_typeof(ramki) = 'array');

-- 2. Sprawdzenie formatu odpowiedzi (używane w ograniczeniu CHECK poniżej)
--    ramki: {"r1": {"o": "pv"}, "r2": {"o": "nie", "powod": "okno_dachowe"}, "r3": {"o": "nie_wiem"}}
--    klik:  [{"x": 312, "y": 208}, ...]  (piksele obrazka 960 x 480, oba panele)
create or replace function public.ocena_ramki_ok(r jsonb, k jsonb)
returns boolean language sql immutable as $$
  select jsonb_typeof(r) = 'object'
     and jsonb_typeof(k) = 'array'
     and jsonb_array_length(k) <= 50
     and not exists (
       select 1 from jsonb_each(r) e
       where e.key !~ '^r[0-9]{1,2}$'
          or jsonb_typeof(e.value) <> 'object'
          or not coalesce(
               (e.value->>'o' in ('pv', 'nie_wiem') and not (e.value ? 'powod'))
            or (e.value->>'o' = 'nie' and e.value->>'powod' in
                 ('szklarnia', 'kolektor', 'okno_dachowe', 'ciemny_dach', 'sasiad', 'inne')), false))
     and not exists (
       select 1 from jsonb_array_elements(k) p
       where jsonb_typeof(p) <> 'object'
          or coalesce(jsonb_typeof(p->'x'), '') <> 'number'
          or coalesce(jsonb_typeof(p->'y'), '') <> 'number'
          or (p->>'x')::numeric not between 0 and 960
          or (p->>'y')::numeric not between 0 and 480)
$$;

-- 3. Odpowiedzi (jedna na pozycję; ponowne „Gotowe” nadpisuje)
create table if not exists public.ocena_ramki (
  partia  text not null,
  id      text not null,
  ramki   jsonb not null default '{}'::jsonb,
  klik    jsonb not null default '[]'::jsonb,
  gotowe  boolean not null default false,
  kto     uuid default auth.uid() references auth.users(id) on delete set null,
  czas    timestamptz not null default now(),
  primary key (partia, id),
  foreign key (partia, id) references public.ocena_pinezki (partia, id) on delete cascade,
  constraint ocena_ramki_format check (public.ocena_ramki_ok(ramki, klik))
);

alter table public.ocena_ramki enable row level security;
drop policy if exists admin_all on public.ocena_ramki;
create policy admin_all on public.ocena_ramki for all to authenticated
  using ((select public.pv_rola()) = 'admin') with check ((select public.pv_rola()) = 'admin');
revoke all on table public.ocena_ramki from anon;
grant select, insert, update, delete on table public.ocena_ramki to authenticated;
revoke all on function public.ocena_ramki_ok(jsonb, jsonb) from anon;

-- Obrazki pasków: ten sam prywatny kosz 'ocena' ({partia}/s000.jpg) – zasady z 08_ocena.sql, bez zmian.
