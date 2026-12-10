-- 12: szybsza reguła widoczności pinezek dla zespołu (handlowiec, menedżer) – PROJEKT do zatwierdzenia.
--
-- Problem: reguła pins_select liczy pv_widzi(lat, lon) (funkcja plpgsql: odczyt profilu + 2 zapytania PostGIS do
-- tabeli tereny) dla każdej z ~179 tys. pinezek, więc każde zapytanie zespołu kosztuje w bazie ok. 5 s.
-- Zmiana (tylko reguła SELECT; insert/update/delete bez zmian – sprawdzają po jednym wierszu):
--  1) tani warunek „pinezka w prostokącie terenu” (lat/lon między granicami, pv_ramka() liczone raz na zapytanie),
--  2) dokładny warunek bez pv_widzi: punkt w obszarze konta i (dla handlowca) w obszarze jego menedżera;
--     obszary (pv_obszar) liczone raz na zapytanie, a PostGIS sprawdza punkt w wielokącie z pamięci podręcznej.
--  Znaczenie jak pv_widzi: admin – osobna gałąź (wszystko); menedżer – jego tereny; handlowiec – jego tereny
--  i tereny menedżera (bez menedżera / bez terenu – nic, jak dotąd).
-- Zbiór widocznych pinezek bez zmian – sprawdzone w pomiarze (aplikacja/pomiary/rls_handlowcy_2026-12-05.md).
-- Uruchomienie (po zgodzie użytkownika): narzedzia\uruchom_sql.py sql\12_rls_ramka_terenu.sql --zapisz
-- Potem: narzedzia\zrzut_schematu.py i narzedzia\test_pin_admin.py (test RLS).
-- Cofnięcie: sql\12_cofnij.sql.
-- Bezpieczeństwo: funkcje pomocnicze są w schemacie „private”, którego API (PostgREST) nie wystawia – handlowiec
-- nie może ich wywołać przez /rpc i poznać prostokąta ani geometrii terenu menedżera. Rola authenticated ma do nich
-- tylko USAGE/EXECUTE potrzebne regule (reguła wykonuje się z prawami użytkownika).

create schema if not exists private;
revoke all on schema private from public, anon;
grant usage on schema private to authenticated;

-- prostokąt [min_lat, max_lat, min_lon, max_lon] obejmujący to, co konto może widzieć
create or replace function private.pv_ramka()
 returns double precision[]
 language sql
 stable security definer
 set search_path to 'public', 'extensions'
as $function$
  with u as (select id, rola, manager_id from public.profiles where id = auth.uid()),
  k as (
    select t.user_id,
           min(st_ymin(t.geom)) as a, max(st_ymax(t.geom)) as b,
           min(st_xmin(t.geom)) as c, max(st_xmax(t.geom)) as d
    from public.tereny t
    where t.geom is not null
      and (t.user_id in (select id from u) or t.user_id in (select manager_id from u where rola = 'handlowiec'))
    group by t.user_id)
  -- brak terenu = pusty prostokąt (min > max), a nie NULL: przy NULL baza i tak liczyłaby dalsze warunki
  select coalesce(case (select rola from u)
    when 'admin' then array[-90, 90, -180, 180]::double precision[]
    when 'manager' then (select array[a, b, c, d] from k where k.user_id = (select id from u))
    when 'handlowiec' then
      (select array[greatest(x.a, y.a), least(x.b, y.b), greatest(x.c, y.c), least(x.d, y.d)]
         from k x, k y
        where x.user_id = (select id from u) and y.user_id = (select manager_id from u))
  end, array[1, -1, 1, -1]::double precision[]);
$function$;

-- obszar konta (p_menedzer = false) albo – dla handlowca – obszar jego menedżera (p_menedzer = true;
-- dla menedżera to znowu jego własny obszar). Jeden teren – geometria bez zmian; kilka – ich suma.
create or replace function private.pv_obszar(p_menedzer boolean)
 returns extensions.geometry
 language sql
 stable security definer
 set search_path to 'public', 'extensions'
as $function$
  with u as (select id, rola, manager_id from public.profiles where id = auth.uid()),
  k as (select case when (select rola from u) = 'handlowiec' and p_menedzer then (select manager_id from u)
                    when (select rola from u) in ('manager', 'handlowiec') then (select id from u) end as uid)
  select case when count(*) = 1 then (array_agg(t.geom))[1] else st_union(t.geom) end
  from public.tereny t
  where t.user_id = (select uid from k) and t.geom is not null;
$function$;

revoke execute on function private.pv_ramka() from public, anon;
grant execute on function private.pv_ramka() to authenticated;
revoke execute on function private.pv_obszar(boolean) from public, anon;
grant execute on function private.pv_obszar(boolean) to authenticated;

alter policy pins_select on public.pins
  using ((( select pv_rola() ) = 'admin'::text)
         or ((( select pv_rola() ) is not null)
             and (coalesce(status, ''::text) <> all (array['usun'::text, 'potencjal'::text]))
             and ((przypisany = ( select auth.uid() ))
                  or (lat >= ( select (private.pv_ramka())[1] ) and lat <= ( select (private.pv_ramka())[2] )
                      and lon >= ( select (private.pv_ramka())[3] ) and lon <= ( select (private.pv_ramka())[4] )
                      and extensions.st_intersects(( select private.pv_obszar(false) ),
                            extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326))
                      and extensions.st_intersects(( select private.pv_obszar(true) ),
                            extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326))))));

-- Dodane 10.12.2026 (po pomiarze przy 386 tys. pinezek): przy nowej regule planista szacuje ok. 1 900 widocznych
-- pinezek zamiast wszystkich (admin) i w pv_liczniki() wybiera złączenie pins × pin_admin pętlą zagnieżdżoną
-- (386 tys. × 6,5 tys.) – zapytanie przekraczało 15–60 s (limit dla zalogowanych 8 s). Wyłączenie pętli zagnieżdżonej
-- tylko w tej funkcji przywraca złączenie haszowe: 0,9–1,5 s, wynik bez zmian (to tylko wybór planu).
alter function public.pv_liczniki() set enable_nestloop = off;
