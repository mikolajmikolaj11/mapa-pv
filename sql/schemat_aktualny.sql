-- Zrzut schematu bazy Supabase (projekt lopqafdglqravoqfccqi), PostgreSQL 17.12
-- Wygenerowane przez narzedzia/zrzut_schematu.py – NIE edytuj ręcznie, uruchom skrypt ponownie.
-- Zawiera: rozszerzenia, tabele schematu public (kolumny, ograniczenia, indeksy, RLS, reguły),
-- widoki, funkcje, triggery (public i auth.users), uprawnienia. Bez danych.

-- ===== Rozszerzenia =====
create extension if not exists pg_stat_statements with schema extensions;  -- wersja 1.11
create extension if not exists pgcrypto with schema extensions;  -- wersja 1.3
create extension if not exists plpgsql with schema pg_catalog;  -- wersja 1.0
create extension if not exists postgis with schema extensions;  -- wersja 3.3.7
create extension if not exists supabase_vault with schema vault;  -- wersja 0.3.2
create extension if not exists uuid-ossp with schema extensions;  -- wersja 1.1

-- ===== Tabela public.dni_pracy =====
create table public.dni_pracy (
  id bigint generated always as identity not null,
  user_id uuid default auth.uid() not null,
  start timestamp with time zone default now() not null,
  koniec timestamp with time zone,
  auto boolean default false not null,
  constraint dni_pracy_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  constraint dni_pracy_pkey PRIMARY KEY (id)
);
CREATE INDEX dni_pracy_user ON public.dni_pracy USING btree (user_id, start DESC);
alter table public.dni_pracy enable row level security;
create policy dni_insert on public.dni_pracy for insert to authenticated
  with check (((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT pv_rola() AS pv_rola) = ANY (ARRAY['manager'::text, 'handlowiec'::text]))));
create policy dni_select on public.dni_pracy for select to authenticated
  using (((user_id = ( SELECT auth.uid() AS uid)) OR pv_moze_zarzadzac(user_id)));
create policy dni_update on public.dni_pracy for update to authenticated
  using ((user_id = ( SELECT auth.uid() AS uid)))
  with check ((user_id = ( SELECT auth.uid() AS uid)));
-- uprawnienia: authenticated: INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE
-- uprawnienia: service_role: REFERENCES, TRIGGER, TRUNCATE

-- ===== Tabela public.historia =====
create table public.historia (
  id bigint generated always as identity not null,
  pin_id text not null,
  czas timestamp with time zone default now() not null,
  user_id uuid,
  rodzaj text not null,
  status_przed text,
  status_po text,
  opis text,
  przypisany uuid,
  constraint historia_pin_id_fkey FOREIGN KEY (pin_id) REFERENCES pins(id) ON DELETE CASCADE,
  constraint historia_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE SET NULL,
  constraint historia_pkey PRIMARY KEY (id)
);
CREATE INDEX historia_czas ON public.historia USING btree (czas) WHERE (rodzaj = 'status'::text);
CREATE INDEX historia_pin ON public.historia USING btree (pin_id, czas DESC);
alter table public.historia enable row level security;
create policy historia_select on public.historia for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM pins p
  WHERE (p.id = historia.pin_id))));
-- uprawnienia: authenticated: REFERENCES, SELECT, TRIGGER, TRUNCATE
-- uprawnienia: service_role: REFERENCES, TRIGGER, TRUNCATE

-- ===== Tabela public.ocena_oceny =====
create table public.ocena_oceny (
  partia text not null,
  id text not null,
  o text not null,
  s text,
  kto uuid default auth.uid(),
  czas timestamp with time zone default now() not null,
  powod text,
  constraint ocena_oceny_o_check CHECK ((o = ANY (ARRAY['jest'::text, 'nie'::text, 'nw'::text]))),
  constraint ocena_oceny_powod_check CHECK (((powod IS NULL) OR (powod = ANY (ARRAY['nowy_dom'::text, 'gospodarstwo'::text, 'duza_instalacja'::text, 'inne'::text])))),
  constraint ocena_oceny_powod_tylko_ukryj CHECK (((powod IS NULL) OR (s = 'ukryj'::text))),
  constraint ocena_oceny_s_check CHECK ((s = ANY (ARRAY['potencjal'::text, 'ukryj'::text]))),
  constraint ocena_oceny_kto_fkey FOREIGN KEY (kto) REFERENCES auth.users(id) ON DELETE SET NULL,
  constraint ocena_oceny_partia_id_fkey FOREIGN KEY (partia, id) REFERENCES ocena_pinezki(partia, id) ON DELETE CASCADE,
  constraint ocena_oceny_pkey PRIMARY KEY (partia, id)
);
alter table public.ocena_oceny enable row level security;
create policy admin_all on public.ocena_oceny for all to authenticated
  using ((( SELECT pv_rola() AS pv_rola) = 'admin'::text))
  with check ((( SELECT pv_rola() AS pv_rola) = 'admin'::text));
-- uprawnienia: authenticated: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE
-- uprawnienia: service_role: REFERENCES, TRIGGER, TRUNCATE

-- ===== Tabela public.ocena_pinezki =====
create table public.ocena_pinezki (
  partia text not null,
  id text not null,
  nr integer not null,
  t text,
  bidx integer,
  e double precision,
  n double precision,
  lat double precision not null,
  lon double precision not null,
  grupa text,
  v4 real,
  v6 real,
  na_mapie boolean default false not null,
  adres text,
  miejscowosc text,
  gmina text,
  sp integer not null,
  si integer not null,
  ramki jsonb,
  constraint ocena_pinezki_ramki_lista CHECK (((ramki IS NULL) OR (jsonb_typeof(ramki) = 'array'::text))),
  constraint ocena_pinezki_pkey PRIMARY KEY (partia, id)
);
CREATE INDEX ocena_pinezki_nr ON public.ocena_pinezki USING btree (partia, nr);
alter table public.ocena_pinezki enable row level security;
create policy admin_all on public.ocena_pinezki for all to authenticated
  using ((( SELECT pv_rola() AS pv_rola) = 'admin'::text))
  with check ((( SELECT pv_rola() AS pv_rola) = 'admin'::text));
-- uprawnienia: authenticated: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE
-- uprawnienia: service_role: REFERENCES, TRIGGER, TRUNCATE

-- ===== Tabela public.ocena_ramki =====
create table public.ocena_ramki (
  partia text not null,
  id text not null,
  ramki jsonb default '{}'::jsonb not null,
  klik jsonb default '[]'::jsonb not null,
  gotowe boolean default false not null,
  kto uuid default auth.uid(),
  czas timestamp with time zone default now() not null,
  constraint ocena_ramki_format CHECK (ocena_ramki_ok(ramki, klik)),
  constraint ocena_ramki_kto_fkey FOREIGN KEY (kto) REFERENCES auth.users(id) ON DELETE SET NULL,
  constraint ocena_ramki_partia_id_fkey FOREIGN KEY (partia, id) REFERENCES ocena_pinezki(partia, id) ON DELETE CASCADE,
  constraint ocena_ramki_pkey PRIMARY KEY (partia, id)
);
alter table public.ocena_ramki enable row level security;
create policy admin_all on public.ocena_ramki for all to authenticated
  using ((( SELECT pv_rola() AS pv_rola) = 'admin'::text))
  with check ((( SELECT pv_rola() AS pv_rola) = 'admin'::text));
-- uprawnienia: authenticated: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE
-- uprawnienia: service_role: REFERENCES, TRIGGER, TRUNCATE

-- ===== Tabela public.pin_admin =====
create table public.pin_admin (
  pin_id text not null,
  status text,
  pv text,
  zmieniono timestamp with time zone default now(),
  constraint pin_admin_pv_check CHECK ((pv = ANY (ARRAY['jest'::text, 'nie'::text]))),
  constraint pin_admin_status_check CHECK ((status = ANY (ARRAY['potencjal'::text, 'ukryj'::text]))),
  constraint pin_admin_pin_id_fkey FOREIGN KEY (pin_id) REFERENCES pins(id) ON DELETE CASCADE,
  constraint pin_admin_pkey PRIMARY KEY (pin_id)
);
alter table public.pin_admin enable row level security;
create policy admin_all on public.pin_admin for all to authenticated
  using (COALESCE((( SELECT pv_rola() AS pv_rola) = 'admin'::text), false))
  with check ((( SELECT pv_rola() AS pv_rola) = 'admin'::text));
-- uprawnienia: authenticated: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE
-- uprawnienia: service_role: REFERENCES, TRIGGER, TRUNCATE

-- ===== Tabela public.pins =====
create table public.pins (
  id text not null,
  adres text,
  miejscowosc text,
  gmina text,
  lat double precision not null,
  lon double precision not null,
  zrodlo text,
  pewnosc text,
  wynik real,
  obszar text,
  status text,
  notatka text,
  zmieniono timestamp with time zone default now(),
  pv text,
  zmienil uuid,
  ukryta_admin boolean default false not null,
  klient_imie text,
  klient_nazwisko text,
  klient_telefon text,
  produkt text,
  termin timestamp with time zone,
  autor_statusu uuid,
  przypisany uuid,
  constraint pins_status_check CHECK (((status IS NULL) OR (status = ANY (ARRAY['ponownie'::text, 'lead'::text, 'spotkanie'::text, 'umowa'::text, 'nie'::text, 'potencjal'::text, 'usun'::text])))) NOT VALID,
  constraint pins_autor_statusu_fkey FOREIGN KEY (autor_statusu) REFERENCES auth.users(id) ON DELETE SET NULL,
  constraint pins_przypisany_fkey FOREIGN KEY (przypisany) REFERENCES auth.users(id) ON DELETE SET NULL,
  constraint pins_zmienil_fkey FOREIGN KEY (zmienil) REFERENCES auth.users(id) ON DELETE SET NULL,
  constraint pins_pkey PRIMARY KEY (id)
);
CREATE INDEX pins_lat_lon ON public.pins USING btree (lat, lon);
CREATE INDEX pins_status ON public.pins USING btree (status) WHERE (status IS NOT NULL);
alter table public.pins enable row level security;
create policy pins_delete on public.pins for delete to authenticated
  using ((( SELECT pv_rola() AS pv_rola) = 'admin'::text));
create policy pins_insert on public.pins for insert to authenticated
  with check (((( SELECT pv_rola() AS pv_rola) = 'admin'::text) OR ((zrodlo = 'reczne'::text) AND (COALESCE(status, ''::text) <> ALL (ARRAY['usun'::text, 'potencjal'::text])) AND pv_widzi(lat, lon))));
create policy pins_select on public.pins for select to authenticated
  using ((COALESCE((( SELECT pv_rola() AS pv_rola) = 'admin'::text), false) OR ((( SELECT pv_rola() AS pv_rola) IS NOT NULL) AND (COALESCE(status, ''::text) <> ALL (ARRAY['usun'::text, 'potencjal'::text])) AND ((przypisany = ( SELECT auth.uid() AS uid)) OR ((lat >= ( SELECT (private.pv_ramka())[1] AS pv_ramka)) AND (lat <= ( SELECT (private.pv_ramka())[2] AS pv_ramka)) AND (lon >= ( SELECT (private.pv_ramka())[3] AS pv_ramka)) AND (lon <= ( SELECT (private.pv_ramka())[4] AS pv_ramka)) AND st_intersects(( SELECT private.pv_obszar(false) AS pv_obszar), st_setsrid(st_makepoint(lon, lat), 4326)) AND st_intersects(( SELECT private.pv_obszar(true) AS pv_obszar), st_setsrid(st_makepoint(lon, lat), 4326)))))));
create policy pins_update on public.pins for update to authenticated
  using (((( SELECT pv_rola() AS pv_rola) = 'admin'::text) OR ((( SELECT pv_rola() AS pv_rola) IS NOT NULL) AND (COALESCE(status, ''::text) <> ALL (ARRAY['usun'::text, 'potencjal'::text])) AND ((przypisany = ( SELECT auth.uid() AS uid)) OR pv_widzi(lat, lon)))))
  with check (((( SELECT pv_rola() AS pv_rola) = 'admin'::text) OR (przypisany = ( SELECT auth.uid() AS uid)) OR pv_widzi(lat, lon)));
-- uprawnienia: authenticated: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE
-- uprawnienia: service_role: REFERENCES, TRIGGER, TRUNCATE

-- ===== Tabela public.pozycje =====
create table public.pozycje (
  id bigint generated always as identity not null,
  user_id uuid default auth.uid() not null,
  lat double precision not null,
  lon double precision not null,
  dokladnosc real,
  czas timestamp with time zone default now() not null,
  constraint pozycje_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  constraint pozycje_pkey PRIMARY KEY (id)
);
CREATE INDEX pozycje_czas ON public.pozycje USING btree (czas);
CREATE INDEX pozycje_user_czas ON public.pozycje USING btree (user_id, czas DESC);
alter table public.pozycje enable row level security;
create policy pozycje_insert on public.pozycje for insert to authenticated
  with check (((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT pv_rola() AS pv_rola) = ANY (ARRAY['manager'::text, 'handlowiec'::text])) AND (czas <= (now() + '00:05:00'::interval)) AND (EXISTS ( SELECT 1
   FROM dni_pracy d
  WHERE ((d.user_id = ( SELECT auth.uid() AS uid)) AND (pozycje.czas >= d.start) AND (pozycje.czas <= COALESCE(d.koniec, pv_koniec_dnia(d.start))))))));
create policy pozycje_select on public.pozycje for select to authenticated
  using (((czas > (now() - '7 days'::interval)) AND ((user_id = ( SELECT auth.uid() AS uid)) OR pv_moze_zarzadzac(user_id))));
-- uprawnienia: authenticated: INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE
-- uprawnienia: service_role: REFERENCES, TRIGGER, TRUNCATE

-- ===== Tabela public.profiles =====
create table public.profiles (
  id uuid not null,
  email text,
  imie text,
  rola text default 'handlowiec'::text not null,
  manager_id uuid,
  utworzono timestamp with time zone default now() not null,
  zablokowany boolean default false not null,
  constraint profiles_rola_check CHECK ((rola = ANY (ARRAY['admin'::text, 'manager'::text, 'handlowiec'::text]))),
  constraint profiles_id_fkey FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE CASCADE,
  constraint profiles_manager_id_fkey FOREIGN KEY (manager_id) REFERENCES profiles(id) ON DELETE SET NULL,
  constraint profiles_pkey PRIMARY KEY (id)
);
alter table public.profiles enable row level security;
create policy profiles_select on public.profiles for select to authenticated
  using (((id = ( SELECT auth.uid() AS uid)) OR (manager_id = ( SELECT auth.uid() AS uid)) OR (rola = 'admin'::text) OR (id = ( SELECT pv_moj_menedzer() AS pv_moj_menedzer)) OR (( SELECT pv_rola() AS pv_rola) = 'admin'::text)));
create policy profiles_update on public.profiles for update to authenticated
  using ((( SELECT pv_rola() AS pv_rola) = 'admin'::text))
  with check ((( SELECT pv_rola() AS pv_rola) = 'admin'::text));
-- uprawnienia: authenticated: REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE
-- uprawnienia: service_role: REFERENCES, TRIGGER, TRUNCATE

-- ===== Tabela public.tereny =====
create table public.tereny (
  id bigint generated always as identity not null,
  user_id uuid not null,
  nazwa text,
  poly jsonb not null,
  min_lat double precision,
  max_lat double precision,
  min_lon double precision,
  max_lon double precision,
  utworzyl uuid default auth.uid(),
  utworzono timestamp with time zone default now() not null,
  teryt text,
  geom geometry(MultiPolygon,4326),
  constraint tereny_user_id_fkey FOREIGN KEY (user_id) REFERENCES profiles(id) ON DELETE CASCADE,
  constraint tereny_pkey PRIMARY KEY (id)
);
CREATE INDEX tereny_geom ON public.tereny USING gist (geom);
CREATE INDEX tereny_user_id ON public.tereny USING btree (user_id);
alter table public.tereny enable row level security;
create policy tereny_delete on public.tereny for delete to authenticated
  using (pv_moze_zarzadzac(user_id));
create policy tereny_insert on public.tereny for insert to authenticated
  with check (pv_moze_zarzadzac(user_id));
create policy tereny_select on public.tereny for select to authenticated
  using (((user_id = ( SELECT auth.uid() AS uid)) OR pv_moze_zarzadzac(user_id)));
create policy tereny_update on public.tereny for update to authenticated
  using (pv_moze_zarzadzac(user_id))
  with check (pv_moze_zarzadzac(user_id));
-- uprawnienia: authenticated: DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE
-- uprawnienia: service_role: REFERENCES, TRIGGER, TRUNCATE

-- ===== Funkcje (schemat public) =====
CREATE OR REPLACE FUNCTION public.ocena_ramki_ok(r jsonb, k jsonb)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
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
$function$;

CREATE OR REPLACE FUNCTION public.pv_dzien_start()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  new.start := now();
  new.koniec := null;
  update public.dni_pracy set koniec = least(now(), public.pv_koniec_dnia(start)), auto = true
  where user_id = new.user_id and koniec is null;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.pv_historia_zapis()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare u uuid := auth.uid(); t timestamptz := least(coalesce(new.zmieniono, now()), now());
begin
  if tg_op = 'INSERT' then
    if new.zrodlo = 'reczne' then
      insert into public.historia (pin_id, czas, user_id, rodzaj, opis) values (new.id, t, u, 'dodano', 'Dodano dom ręcznie');
    end if;
    if new.status is not null then
      insert into public.historia (pin_id, czas, user_id, rodzaj, status_po) values (new.id, t, u, 'status', new.status);
    end if;
    return null;
  end if;
  if new.status is distinct from old.status then
    insert into public.historia (pin_id, czas, user_id, rodzaj, status_przed, status_po) values (new.id, t, u, 'status', old.status, new.status);
  end if;
  if new.notatka is distinct from old.notatka and coalesce(new.notatka, '') <> '' then
    insert into public.historia (pin_id, czas, user_id, rodzaj, opis) values (new.id, t, u, 'notatka', left(new.notatka, 500));
  end if;
  if new.pv is distinct from old.pv then
    insert into public.historia (pin_id, czas, user_id, rodzaj, opis) values (new.id, t, u, 'pv', new.pv);
  end if;
  if (new.klient_imie, new.klient_nazwisko, new.klient_telefon, new.produkt, new.termin)
     is distinct from (old.klient_imie, old.klient_nazwisko, old.klient_telefon, old.produkt, old.termin)
     and new.status is not distinct from old.status then
    insert into public.historia (pin_id, czas, user_id, rodzaj, opis) values (new.id, t, u, 'dane', 'Zmieniono dane klienta');
  end if;
  if new.przypisany is distinct from old.przypisany then
    insert into public.historia (pin_id, czas, user_id, rodzaj, przypisany) values (new.id, t, u, 'przekazanie', new.przypisany);
  end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.pv_koniec_dnia(p_start timestamp with time zone)
 RETURNS timestamp with time zone
 LANGUAGE sql
 STABLE
AS $function$
  select (((p_start at time zone 'Europe/Warsaw')::date + time '21:00') at time zone 'Europe/Warsaw');
$function$;

CREATE OR REPLACE FUNCTION public.pv_liczniki()
 RETURNS TABLE(kat text, n bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
 SET enable_nestloop TO 'off'
AS $function$
  select case when p.ukryta_admin or a.status = 'ukryj' then 'usun'
              when p.status is not null then p.status
              when a.status = 'potencjal' then 'potencjal'
              when p.zrodlo = 'reczne' then 'reczne'
              when p.zrodlo = 'stare' or p.pewnosc = 'pewne' then 'nowe_p'
              else 'nowe_m' end, count(*)
  from public.pins p
  left join public.pin_admin a on a.pin_id = p.id
  group by 1;
$function$;

CREATE OR REPLACE FUNCTION public.pv_moj_menedzer()
 RETURNS uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select manager_id from public.profiles where id = auth.uid();
$function$;

CREATE OR REPLACE FUNCTION public.pv_moze_zarzadzac(p_user uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select case public.pv_rola()
    when 'admin' then true
    when 'manager' then exists (select 1 from public.profiles
                                where id = p_user and rola = 'handlowiec' and manager_id = auth.uid())
    else false end;
$function$;

CREATE OR REPLACE FUNCTION public.pv_nowy_uzytkownik()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  insert into public.profiles (id, email, rola) values (new.id, new.email, 'handlowiec')
  on conflict (id) do nothing;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.pv_obwody(poly jsonb)
 RETURNS jsonb
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select case when jsonb_typeof(poly->0->0) = 'array' then poly else jsonb_build_array(poly) end;
$function$;

CREATE OR REPLACE FUNCTION public.pv_ostatnie_pozycje()
 RETURNS TABLE(user_id uuid, lat double precision, lon double precision, dokladnosc real, czas timestamp with time zone)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select distinct on (p.user_id) p.user_id, p.lat, p.lon, p.dokladnosc, p.czas
  from public.pozycje p
  where p.czas > now() - interval '7 days'
  order by p.user_id, p.czas desc;
$function$;

CREATE OR REPLACE FUNCTION public.pv_pins_straznik()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare pusty constant text := ''; r text := public.pv_rola();
begin
  if auth.uid() is null then return new; end if;   -- SQL Editor: bez ograniczeń

  if tg_op = 'UPDATE' and r is distinct from 'admin' then
    if (new.id, new.adres, new.miejscowosc, new.gmina, new.lat, new.lon, new.zrodlo,
        new.pewnosc, new.wynik, new.obszar, new.ukryta_admin)
       is distinct from
       (old.id, old.adres, old.miejscowosc, old.gmina, old.lat, old.lon, old.zrodlo,
        old.pewnosc, old.wynik, old.obszar, old.ukryta_admin) then
      raise exception 'Brak uprawnień do zmiany danych pinezki';
    end if;
    if new.status in ('usun', 'potencjal') and old.status is distinct from new.status then
      raise exception 'Brak uprawnień do tego statusu';
    end if;
    -- przekazanie: menedżer – sobie albo swojemu handlowcowi; handlowiec – nie może
    if new.przypisany is distinct from old.przypisany then
      if r is distinct from 'manager' or not (new.przypisany is null or new.przypisany = auth.uid()
           or exists (select 1 from public.profiles where id = new.przypisany and manager_id = auth.uid())) then
        raise exception 'Brak uprawnień do przekazania tego klienta';
      end if;
    end if;
  end if;
  if tg_op = 'INSERT' and r is distinct from 'admin' and new.przypisany is not null then
    raise exception 'Brak uprawnień do przekazania tego klienta';
  end if;

  -- wymagane dane klienta (sprawdzane, gdy zmienia się status albo dane klienta)
  if new.status in ('lead', 'spotkanie', 'umowa') and (
       tg_op = 'INSERT' or old.status is distinct from new.status
       or (new.klient_imie, new.klient_nazwisko, new.klient_telefon, new.produkt, new.termin)
          is distinct from (old.klient_imie, old.klient_nazwisko, old.klient_telefon, old.produkt, old.termin)
       or (new.status in ('lead', 'spotkanie') and new.notatka is distinct from old.notatka)) then
    if coalesce(btrim(new.klient_imie), pusty) = pusty then
      raise exception 'Wpisz imię klienta';
    end if;
    if new.status in ('lead', 'spotkanie') then
      if length(regexp_replace(coalesce(new.klient_telefon, pusty), '\D', '', 'g')) < 9 then
        raise exception 'Wpisz numer telefonu klienta (co najmniej 9 cyfr)';
      end if;
      if coalesce(btrim(new.notatka), pusty) = pusty then
        raise exception 'Wpisz notatkę';
      end if;
      if new.status = 'spotkanie' and new.termin is null then
        raise exception 'Wpisz termin spotkania';
      end if;
    else
      if coalesce(btrim(new.klient_nazwisko), pusty) = pusty then
        raise exception 'Wpisz nazwisko klienta';
      end if;
      if coalesce(btrim(new.produkt), pusty) = pusty then
        raise exception 'Wpisz sprzedany produkt';
      end if;
    end if;
  end if;

  -- autor statusu: zmienia się tylko razem ze statusem
  if tg_op = 'INSERT' then
    new.autor_statusu := case when new.status is not null then auth.uid() end;
  elsif new.status is distinct from old.status then
    new.autor_statusu := case when new.status is not null then auth.uid() end;
  else
    new.autor_statusu := old.autor_statusu;
  end if;

  if tg_op = 'UPDATE' then
    new.zmienil := auth.uid();
  elsif new.zrodlo = 'reczne' then
    new.zmienil := auth.uid();
  end if;
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.pv_pozycje_sprzatanie()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
begin
  delete from public.pozycje where czas < now() - interval '7 days';
  return null;
end $function$;

CREATE OR REPLACE FUNCTION public.pv_rola()
 RETURNS text
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select rola from public.profiles where id = auth.uid() and not zablokowany;
$function$;

CREATE OR REPLACE FUNCTION public.pv_teren_bbox()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'extensions'
AS $function$
begin
  if jsonb_typeof(new.poly) is distinct from 'array'
     or jsonb_array_length(public.pv_obwody(new.poly)->0) < 3 then
    raise exception 'Teren musi mieć co najmniej 3 punkty';
  end if;
  select min((p->>0)::float8), max((p->>0)::float8), min((p->>1)::float8), max((p->>1)::float8)
    into new.min_lat, new.max_lat, new.min_lon, new.max_lon
    from jsonb_array_elements(public.pv_obwody(new.poly)) r, jsonb_array_elements(r) p;
  new.geom := public.pv_teren_geom(new.poly);
  return new;
end $function$;

CREATE OR REPLACE FUNCTION public.pv_teren_geom(poly jsonb)
 RETURNS geometry
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'public', 'extensions'
AS $function$
declare r jsonb; ring geometry; acc geometry;
begin
  for r in select value from jsonb_array_elements(public.pv_obwody(poly)) loop
    if jsonb_array_length(r) < 3 then continue; end if;
    select st_makepolygon(st_addpoint(
             st_makeline(array_agg(st_makepoint((p->>1)::float8, (p->>0)::float8) order by o)),
             st_makepoint((r->0->>1)::float8, (r->0->>0)::float8)))
      into ring from jsonb_array_elements(r) with ordinality as e(p, o);
    ring := st_makevalid(st_setsrid(ring, 4326));
    acc := case when acc is null then ring else st_symdifference(acc, ring) end;
  end loop;
  return st_multi(st_collectionextract(st_makevalid(acc), 3));
end $function$;

CREATE OR REPLACE FUNCTION public.pv_w_terenie(p_user uuid, p_lat double precision, p_lon double precision)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
  select exists (select 1 from public.tereny t
                 where t.user_id = p_user
                   and st_intersects(t.geom, st_setsrid(st_makepoint(p_lon, p_lat), 4326)));
$function$;

CREATE OR REPLACE FUNCTION public.pv_w_wielokacie(p_lat double precision, p_lon double precision, poly jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
AS $function$
declare n int := jsonb_array_length(poly); i int; j int; ins boolean := false;
        yi float8; xi float8; yj float8; xj float8;
begin
  if n < 3 then return false; end if;
  j := n - 1;
  for i in 0 .. n - 1 loop
    yi := (poly->i->>0)::float8; xi := (poly->i->>1)::float8;
    yj := (poly->j->>0)::float8; xj := (poly->j->>1)::float8;
    if ((yi > p_lat) <> (yj > p_lat)) and (p_lon < (xj - xi) * (p_lat - yi) / (yj - yi) + xi) then
      ins := not ins;
    end if;
    j := i;
  end loop;
  return ins;
end $function$;

CREATE OR REPLACE FUNCTION public.pv_widzi(p_lat double precision, p_lon double precision)
 RETURNS boolean
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare r text; m uuid; u uuid := auth.uid();
begin
  select rola, manager_id into r, m from public.profiles where id = u;
  if r = 'admin' then return true; end if;
  if r = 'manager' then return public.pv_w_terenie(u, p_lat, p_lon); end if;
  if r = 'handlowiec' then
    return m is not null and public.pv_w_terenie(u, p_lat, p_lon) and public.pv_w_terenie(m, p_lat, p_lon);
  end if;
  return false;
end $function$;

CREATE OR REPLACE FUNCTION public.pv_wyniki(p_od timestamp with time zone, p_do timestamp with time zone)
 RETURNS TABLE(user_id uuid, status text, n bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select h.user_id, h.status_po, count(distinct h.pin_id)
  from public.historia h
  where h.rodzaj = 'status' and h.status_po in ('lead', 'spotkanie', 'umowa')
    and h.czas >= p_od and h.czas < p_do and h.user_id is not null
  group by 1, 2;
$function$;

-- ===== Triggery =====
CREATE TRIGGER pv_nowy_uzytkownik AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION pv_nowy_uzytkownik();
CREATE TRIGGER pv_dzien_start BEFORE INSERT ON public.dni_pracy FOR EACH ROW EXECUTE FUNCTION pv_dzien_start();
CREATE TRIGGER pv_historia_zapis AFTER INSERT OR UPDATE ON public.pins FOR EACH ROW EXECUTE FUNCTION pv_historia_zapis();
CREATE TRIGGER pv_pins_straznik BEFORE INSERT OR UPDATE ON public.pins FOR EACH ROW EXECUTE FUNCTION pv_pins_straznik();
CREATE TRIGGER pv_pozycje_sprzatanie AFTER INSERT ON public.pozycje FOR EACH STATEMENT EXECUTE FUNCTION pv_pozycje_sprzatanie();
CREATE TRIGGER pv_teren_bbox BEFORE INSERT OR UPDATE OF poly ON public.tereny FOR EACH ROW EXECUTE FUNCTION pv_teren_bbox();

-- ===== Uprawnienia do funkcji (anon / authenticated) =====
-- ocena_ramki_ok(r jsonb, k jsonb): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
-- pv_dzien_start(): {postgres=X/postgres}
-- pv_historia_zapis(): {postgres=X/postgres}
-- pv_koniec_dnia(p_start timestamp with time zone): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
-- pv_liczniki(): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
-- pv_moj_menedzer(): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
-- pv_moze_zarzadzac(p_user uuid): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
-- pv_nowy_uzytkownik(): {postgres=X/postgres}
-- pv_obwody(poly jsonb): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
-- pv_ostatnie_pozycje(): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
-- pv_pins_straznik(): {postgres=X/postgres}
-- pv_pozycje_sprzatanie(): {postgres=X/postgres}
-- pv_rola(): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
-- pv_teren_bbox(): {postgres=X/postgres}
-- pv_teren_geom(poly jsonb): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
-- pv_w_terenie(p_user uuid, p_lat double precision, p_lon double precision): {postgres=X/postgres}
-- pv_w_wielokacie(p_lat double precision, p_lon double precision, poly jsonb): {postgres=X/postgres}
-- pv_widzi(p_lat double precision, p_lon double precision): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}
-- pv_wyniki(p_od timestamp with time zone, p_do timestamp with time zone): {postgres=X/postgres,authenticated=X/postgres,service_role=X/postgres}

-- ===== Publikacje realtime =====
