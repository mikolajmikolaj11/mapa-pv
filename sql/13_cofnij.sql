-- Cofnięcie 13_zamknij_funkcje.sql: przywraca prawo wykonania jak 5.12.2026 (PUBLIC = każdy, w tym anon;
-- pv_liczniki, pv_wyniki, pv_ostatnie_pozycje dodatkowo jawnie authenticated).
-- Uruchomienie: narzedzia\uruchom_sql.py sql\13_cofnij.sql --zapisz
do $$
declare f text;
begin
  foreach f in array array[
    'public.pv_w_terenie(uuid, double precision, double precision)',
    'public.pv_nowy_uzytkownik()', 'public.pv_pins_straznik()', 'public.pv_historia_zapis()',
    'public.pv_dzien_start()', 'public.pv_pozycje_sprzatanie()', 'public.pv_teren_bbox()',
    'public.pv_w_wielokacie(double precision, double precision, jsonb)',
    'public.pv_rola()', 'public.pv_widzi(double precision, double precision)', 'public.pv_moze_zarzadzac(uuid)',
    'public.pv_moj_menedzer()', 'public.pv_koniec_dnia(timestamp with time zone)', 'public.pv_obwody(jsonb)',
    'public.pv_teren_geom(jsonb)', 'public.ocena_ramki_ok(jsonb, jsonb)', 'public.pv_liczniki()',
    'public.pv_wyniki(timestamp with time zone, timestamp with time zone)', 'public.pv_ostatnie_pozycje()'] loop
    execute format('revoke execute on function %s from anon, authenticated, service_role', f);
    execute format('grant execute on function %s to public', f);
  end loop;
end $$;
grant execute on function public.pv_liczniki() to authenticated;
grant execute on function public.pv_wyniki(timestamp with time zone, timestamp with time zone) to authenticated;
grant execute on function public.pv_ostatnie_pozycje() to authenticated;
