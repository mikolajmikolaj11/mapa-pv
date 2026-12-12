-- Cofnięcie 14_szacunek_rls_i_porzadek.sql: przywraca reguły pins_select i pin_admin.admin_all w brzmieniu
-- z 11.12.2026 (sql/12 v4; kopia: kopie/schemat_przed_incydentem_2026-12-12/). CLUSTER nie wymaga cofania.
-- Uruchomienie: narzedzia\uruchom_sql.py sql\14_cofnij.sql --zapisz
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
alter policy admin_all on public.pin_admin
  using ((( select pv_rola() ) = 'admin'::text));
