-- Cofnięcie 12_rls_ramka_terenu.sql: przywraca regułę pins_select sprzed zmiany (jak w schemat_aktualny.sql z 5.12.2026)
-- i usuwa funkcje pomocnicze. Uruchomienie: narzedzia\uruchom_sql.py sql\12_cofnij.sql --zapisz
alter policy pins_select on public.pins
  using (((( select pv_rola() ) = 'admin'::text)
          or ((( select pv_rola() ) is not null)
              and (coalesce(status, ''::text) <> all (array['usun'::text, 'potencjal'::text]))
              and ((przypisany = ( select auth.uid() )) or pv_widzi(lat, lon)))));
alter function public.pv_liczniki() reset enable_nestloop;   -- dodane 10.12.2026 razem z plikiem 12
drop function if exists private.pv_ramka();
drop function if exists private.pv_obszar(boolean);
drop schema if exists private;   -- tylko gdy pusty (bez cascade)
