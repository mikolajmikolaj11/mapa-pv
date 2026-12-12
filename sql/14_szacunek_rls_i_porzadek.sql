-- 14: naprawa incydentu 12.12.2026 („Nie udało się pobrać danych: canceling statement due to statement timeout”)
--     – PROJEKT, do uruchomienia dopiero po zgodzie użytkownika.
--
-- Przyczyna (pomiary: raporty/incydenty/2026-12-12_blad_ladowania_590k.md):
--  a) Reguły RLS zaczynają się od „(select pv_rola()) = 'admin'”. Planista nie zna wyniku i zakłada, że przejdzie
--     0,5% wierszy (590 410 → 2 952; pin_admin 6 524 → 33). Przy złączeniu pins × pin_admin (filtr „Potencjał”
--     i „Usunięte” administratora, PostgREST pin_admin!inner) wybiera pętlę zagnieżdżoną: 590 tys. × 667 = 393 mln
--     porównań, 75–79 s, limit 8 s.
--  b) Po wgraniu 4 województw kolejność wierszy na dysku nie odpowiada id (korelacja id 0,036), a prawie każde
--     zapytanie aplikacji idzie po indeksie id (order by id + paczki po 1000) – 590 tys. losowych odczytów,
--     5–9 s (liczniki administratora, każda paczka zespołu).
-- Zmiana:
--  1) CLUSTER pins wg klucza id + ANALYZE – tylko fizyczna kolejność wierszy; zawartość identyczna (uruchom_sql.py
--     sprawdza sumę kontrolną wszystkich pinezek i historii, przy różnicy cofa). Blokuje pins na ok. 15–30 s.
--  2) W regułach pins_select i pin_admin.admin_all warunek admina owinięty w coalesce(…, false). Znaczenie bez zmian
--     (NULL i false w regule oznaczają to samo – wiersz niewidoczny), ale planista szacuje go na 50% zamiast 0,5%
--     i wybiera złączenie scalające. Test na kopiach tabel: złączenie 75 s → 0,6 s, liczniki 7,6 s → 1,0 s,
--     paczka zespołu 6,9 s → 0,55 s.
-- Uruchomienie: narzedzia\uruchom_sql.py sql\14_szacunek_rls_i_porzadek.sql --zapisz
-- Potem: narzedzia\zrzut_schematu.py, narzedzia\test_pin_admin.py (test RLS), pomiar obu kont.
-- Cofnięcie reguł: sql\14_cofnij.sql (CLUSTER nie wymaga cofania – to tylko kolejność na dysku).

cluster public.pins using pins_pkey;
analyze public.pins;
analyze public.pin_admin;

alter policy pins_select on public.pins
  using (coalesce(( select pv_rola() ) = 'admin'::text, false)
         or ((( select pv_rola() ) is not null)
             and (coalesce(status, ''::text) <> all (array['usun'::text, 'potencjal'::text]))
             and ((przypisany = ( select auth.uid() ))
                  or (lat >= ( select (private.pv_ramka())[1] ) and lat <= ( select (private.pv_ramka())[2] )
                      and lon >= ( select (private.pv_ramka())[3] ) and lon <= ( select (private.pv_ramka())[4] )
                      and extensions.st_intersects(( select private.pv_obszar(false) ),
                            extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326))
                      and extensions.st_intersects(( select private.pv_obszar(true) ),
                            extensions.st_setsrid(extensions.st_makepoint(lon, lat), 4326))))));

alter policy admin_all on public.pin_admin
  using (coalesce(( select pv_rola() ) = 'admin'::text, false));
