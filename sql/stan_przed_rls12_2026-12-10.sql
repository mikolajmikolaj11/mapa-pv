-- Stan polityk RLS, funkcji i uprawnień przed sql/12 i sql/13 – zrzut 2026-12-10 (tylko odczyt).
-- Odtworzenie: najpierw sql/12_cofnij.sql i sql/13_cofnij.sql; ten plik = pełny zapis stanu do porównania/odtworzenia ręcznego.

-- ===== POLITYKI =====
create policy "dni_insert" on public.dni_pracy as permissive for insert to authenticated
  with check (((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT pv_rola() AS pv_rola) = ANY (ARRAY['manager'::text, 'handlowiec'::text]))));
create policy "dni_select" on public.dni_pracy as permissive for select to authenticated
  using (((user_id = ( SELECT auth.uid() AS uid)) OR pv_moze_zarzadzac(user_id)));
create policy "dni_update" on public.dni_pracy as permissive for update to authenticated
  using ((user_id = ( SELECT auth.uid() AS uid)))
  with check ((user_id = ( SELECT auth.uid() AS uid)));
create policy "historia_select" on public.historia as permissive for select to authenticated
  using ((EXISTS ( SELECT 1
   FROM pins p
  WHERE (p.id = historia.pin_id))));
create policy "admin_all" on public.ocena_oceny as permissive for all to authenticated
  using ((( SELECT pv_rola() AS pv_rola) = 'admin'::text))
  with check ((( SELECT pv_rola() AS pv_rola) = 'admin'::text));
create policy "admin_all" on public.ocena_pinezki as permissive for all to authenticated
  using ((( SELECT pv_rola() AS pv_rola) = 'admin'::text))
  with check ((( SELECT pv_rola() AS pv_rola) = 'admin'::text));
create policy "admin_all" on public.ocena_ramki as permissive for all to authenticated
  using ((( SELECT pv_rola() AS pv_rola) = 'admin'::text))
  with check ((( SELECT pv_rola() AS pv_rola) = 'admin'::text));
create policy "admin_all" on public.pin_admin as permissive for all to authenticated
  using ((( SELECT pv_rola() AS pv_rola) = 'admin'::text))
  with check ((( SELECT pv_rola() AS pv_rola) = 'admin'::text));
create policy "pins_delete" on public.pins as permissive for delete to authenticated
  using ((( SELECT pv_rola() AS pv_rola) = 'admin'::text));
create policy "pins_insert" on public.pins as permissive for insert to authenticated
  with check (((( SELECT pv_rola() AS pv_rola) = 'admin'::text) OR ((zrodlo = 'reczne'::text) AND (COALESCE(status, ''::text) <> ALL (ARRAY['usun'::text, 'potencjal'::text])) AND pv_widzi(lat, lon))));
create policy "pins_select" on public.pins as permissive for select to authenticated
  using (((( SELECT pv_rola() AS pv_rola) = 'admin'::text) OR ((( SELECT pv_rola() AS pv_rola) IS NOT NULL) AND (COALESCE(status, ''::text) <> ALL (ARRAY['usun'::text, 'potencjal'::text])) AND ((przypisany = ( SELECT auth.uid() AS uid)) OR pv_widzi(lat, lon)))));
create policy "pins_update" on public.pins as permissive for update to authenticated
  using (((( SELECT pv_rola() AS pv_rola) = 'admin'::text) OR ((( SELECT pv_rola() AS pv_rola) IS NOT NULL) AND (COALESCE(status, ''::text) <> ALL (ARRAY['usun'::text, 'potencjal'::text])) AND ((przypisany = ( SELECT auth.uid() AS uid)) OR pv_widzi(lat, lon)))))
  with check (((( SELECT pv_rola() AS pv_rola) = 'admin'::text) OR (przypisany = ( SELECT auth.uid() AS uid)) OR pv_widzi(lat, lon)));
create policy "pozycje_insert" on public.pozycje as permissive for insert to authenticated
  with check (((user_id = ( SELECT auth.uid() AS uid)) AND (( SELECT pv_rola() AS pv_rola) = ANY (ARRAY['manager'::text, 'handlowiec'::text])) AND (czas <= (now() + '00:05:00'::interval)) AND (EXISTS ( SELECT 1
   FROM dni_pracy d
  WHERE ((d.user_id = ( SELECT auth.uid() AS uid)) AND (pozycje.czas >= d.start) AND (pozycje.czas <= COALESCE(d.koniec, pv_koniec_dnia(d.start))))))));
create policy "pozycje_select" on public.pozycje as permissive for select to authenticated
  using (((czas > (now() - '7 days'::interval)) AND ((user_id = ( SELECT auth.uid() AS uid)) OR pv_moze_zarzadzac(user_id))));
create policy "profiles_select" on public.profiles as permissive for select to authenticated
  using (((id = ( SELECT auth.uid() AS uid)) OR (manager_id = ( SELECT auth.uid() AS uid)) OR (rola = 'admin'::text) OR (id = ( SELECT pv_moj_menedzer() AS pv_moj_menedzer)) OR (( SELECT pv_rola() AS pv_rola) = 'admin'::text)));
create policy "profiles_update" on public.profiles as permissive for update to authenticated
  using ((( SELECT pv_rola() AS pv_rola) = 'admin'::text))
  with check ((( SELECT pv_rola() AS pv_rola) = 'admin'::text));
create policy "tereny_delete" on public.tereny as permissive for delete to authenticated
  using (pv_moze_zarzadzac(user_id));
create policy "tereny_insert" on public.tereny as permissive for insert to authenticated
  with check (pv_moze_zarzadzac(user_id));
create policy "tereny_select" on public.tereny as permissive for select to authenticated
  using (((user_id = ( SELECT auth.uid() AS uid)) OR pv_moze_zarzadzac(user_id)));
create policy "tereny_update" on public.tereny as permissive for update to authenticated
  using (pv_moze_zarzadzac(user_id))
  with check (pv_moze_zarzadzac(user_id));
create policy "ocena_admin_delete" on storage.objects as permissive for delete to authenticated
  using (((bucket_id = 'ocena'::text) AND (( SELECT pv_rola() AS pv_rola) = 'admin'::text)));
create policy "ocena_admin_insert" on storage.objects as permissive for insert to authenticated
  with check (((bucket_id = 'ocena'::text) AND (( SELECT pv_rola() AS pv_rola) = 'admin'::text)));
create policy "ocena_admin_select" on storage.objects as permissive for select to authenticated
  using (((bucket_id = 'ocena'::text) AND (( SELECT pv_rola() AS pv_rola) = 'admin'::text)));
create policy "ocena_admin_update" on storage.objects as permissive for update to authenticated
  using (((bucket_id = 'ocena'::text) AND (( SELECT pv_rola() AS pv_rola) = 'admin'::text)));

-- ===== FUNKCJE (public, private) =====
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

-- ===== UPRAWNIENIA DO FUNKCJI =====
-- ocena_ramki_ok(jsonb,jsonb): {=X/postgres,postgres=X/postgres}
-- pv_dzien_start(): (domyślne)
-- pv_historia_zapis(): (domyślne)
-- pv_koniec_dnia(timestamp with time zone): (domyślne)
-- pv_liczniki(): {=X/postgres,postgres=X/postgres,authenticated=X/postgres}
-- pv_moj_menedzer(): (domyślne)
-- pv_moze_zarzadzac(uuid): (domyślne)
-- pv_nowy_uzytkownik(): (domyślne)
-- pv_obwody(jsonb): (domyślne)
-- pv_ostatnie_pozycje(): {=X/postgres,postgres=X/postgres,authenticated=X/postgres}
-- pv_pins_straznik(): (domyślne)
-- pv_pozycje_sprzatanie(): (domyślne)
-- pv_rola(): (domyślne)
-- pv_teren_bbox(): (domyślne)
-- pv_teren_geom(jsonb): (domyślne)
-- pv_w_terenie(uuid,double precision,double precision): (domyślne)
-- pv_w_wielokacie(double precision,double precision,jsonb): (domyślne)
-- pv_widzi(double precision,double precision): (domyślne)
-- pv_wyniki(timestamp with time zone,timestamp with time zone): {=X/postgres,postgres=X/postgres,authenticated=X/postgres}
-- schemat private istnieje: False
