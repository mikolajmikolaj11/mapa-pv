-- =====================================================================
-- 11_powod_ukryj.sql  (2.12.2026) – PRZYGOTOWANY, NIEURUCHOMIONY (czeka na zgodę użytkownika)
-- Strona /ocena/: przy „Jest PV, ukryj” opcjonalny powód ukrycia (dla przyszłego modelu
-- potencjału sprzedażowego; DECYZJE 2.12 wieczór).
--  * ocena_oceny.powod – null (brak powodu) albo jedna z 4 wartości:
--      nowy_dom        – nowy / ładny dom
--      gospodarstwo    – gospodarstwo rolne
--      duza_instalacja – duża instalacja
--      inne
--  * powód tylko przy ocenie z s = 'ukryj' (inaczej null) – ponowna ocena na inną czyści powód.
-- RLS bez zmian (polityka admin_all na ocena_oceny obejmuje nową kolumnę).
-- Tabele pins, historia, pin_admin, ocena_pinezki, ocena_ramki – bez zmian.
-- Istniejące wiersze dostają powod = null (spełniają oba warunki). Skrypt można uruchomić ponownie.
-- KOLEJNOŚĆ: najpierw ten skrypt, potem publikacja strony (nowa strona wysyła pole powod;
-- bez kolumny zapisy ocen by nie przechodziły i czekałyby w telefonie).
-- =====================================================================

alter table public.ocena_oceny add column if not exists powod text;

alter table public.ocena_oceny drop constraint if exists ocena_oceny_powod_check;
alter table public.ocena_oceny add constraint ocena_oceny_powod_check
  check (powod is null or powod in ('nowy_dom', 'gospodarstwo', 'duza_instalacja', 'inne'));

alter table public.ocena_oceny drop constraint if exists ocena_oceny_powod_tylko_ukryj;
alter table public.ocena_oceny add constraint ocena_oceny_powod_tylko_ukryj
  check (powod is null or s = 'ukryj');

-- Kontrola w tej samej transakcji: kolumna jest, RLS nadal włączony
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'ocena_oceny' and column_name = 'powod') then
    raise exception 'brak kolumny ocena_oceny.powod';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.ocena_oceny'::regclass) then
    raise exception 'RLS na ocena_oceny wyłączony';
  end if;
end $$;
