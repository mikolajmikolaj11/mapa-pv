-- 13: zamknięcie funkcji bazy przed wywołaniem przez API – PROJEKT do zatwierdzenia (niezależny od 12).
--
-- Problem: wszystkie funkcje w schemacie public mają domyślne prawo wykonania dla PUBLIC, więc przez API (/rpc)
-- może je wywołać każde konto, a nawet niezalogowany (anon). Najgroźniejsza: pv_w_terenie(p_user, lat, lon)
-- (SECURITY DEFINER) – pozwala punkt po punkcie sprawdzać teren DOWOLNEGO konta.
-- Zasada: prawo wykonania zostaje tylko tam, gdzie jest naprawdę potrzebne:
--   - funkcje w regułach RLS i w warunkach CHECK – baza sprawdza prawo wykonania użytkownika przy każdym zapytaniu,
--     więc authenticated MUSI je mieć (reguły są tylko „to authenticated”, anon nie potrzebuje niczego);
--   - funkcje wołane przez aplikację (sb.rpc): pv_liczniki, pv_wyniki, pv_ostatnie_pozycje – authenticated;
--   - funkcje wołane z wnętrza funkcji „invoker” (wyzwalacz pv_teren_bbox → pv_obwody, pv_teren_geom) – authenticated;
--   - funkcje wołane tylko z wnętrza funkcji SECURITY DEFINER (pv_w_terenie ← pv_widzi) – nikt (działa z prawami
--     właściciela postgres);
--   - funkcje wyzwalaczy – nikt (baza nie sprawdza prawa wykonania przy uruchamianiu wyzwalacza).
-- service_role (funkcja pv-konta) dostaje to samo co authenticated, żeby nic nie zmieniło się dla niej.
-- Uruchomienie (po zgodzie): narzedzia\uruchom_sql.py sql\13_zamknij_funkcje.sql --zapisz
-- Potem: zrzut_schematu.py, test_pin_admin.py, test_rpc_private.py. Cofnięcie: sql\13_cofnij.sql.

-- 1) zamknięte dla wszystkich ról API
revoke execute on function public.pv_w_terenie(uuid, double precision, double precision) from public, anon, authenticated, service_role;
revoke execute on function public.pv_nowy_uzytkownik() from public, anon, authenticated, service_role;
revoke execute on function public.pv_pins_straznik() from public, anon, authenticated, service_role;
revoke execute on function public.pv_historia_zapis() from public, anon, authenticated, service_role;
revoke execute on function public.pv_dzien_start() from public, anon, authenticated, service_role;
revoke execute on function public.pv_pozycje_sprzatanie() from public, anon, authenticated, service_role;
revoke execute on function public.pv_teren_bbox() from public, anon, authenticated, service_role;
revoke execute on function public.pv_w_wielokacie(double precision, double precision, jsonb) from public, anon, authenticated, service_role;  -- nieużywana

-- 2) tylko zalogowani (reguły RLS, CHECK, wyzwalacz invoker, RPC aplikacji); bez anon
do $$
declare f text;
begin
  foreach f in array array[
    'public.pv_rola()',
    'public.pv_widzi(double precision, double precision)',
    'public.pv_moze_zarzadzac(uuid)',
    'public.pv_moj_menedzer()',
    'public.pv_koniec_dnia(timestamp with time zone)',
    'public.pv_obwody(jsonb)',
    'public.pv_teren_geom(jsonb)',
    'public.ocena_ramki_ok(jsonb, jsonb)',
    'public.pv_liczniki()',
    'public.pv_wyniki(timestamp with time zone, timestamp with time zone)',
    'public.pv_ostatnie_pozycje()'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;

-- Nowe funkcje tworzone przez postgres w public już dziś nie dostają prawa dla PUBLIC (pg_default_acl: tylko postgres=X);
-- dotyczy to więc tylko starszych funkcji powyżej.
