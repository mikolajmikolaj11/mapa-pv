-- 09: poprawa nazwy obszaru lubartowskiego (decyzja użytkownika 1.12.2026, DECYZJE.md).
-- „pow. powiat lubartowski” (podwójne „powiat”) → „pow. lubartowski”. Dotyczy 2 310 pinezek.
--
-- NIE uruchamiać przez uruchom_sql.py – to narzędzie z założenia cofa każdą zmianę w pins.
-- Uruchamiać przez:  narzedzia\zmien_obszar.py --z "pow. powiat lubartowski" --na "pow. lubartowski" --oczekiwane 2310 [--zapisz]
-- Narzędzie wykonuje dokładnie poniższą instrukcję w jednej transakcji i sprawdza:
--   • pins: wszystkie kolumny poza `obszar` identyczne (md5), pinezki spoza obszaru identyczne w całości,
--   • zmienionych dokładnie tyle, ile oczekiwano; starej nazwy nie zostaje; nowej nie było przed,
--   • historia, pin_admin, ocena_pinezki – identyczne (md5).
-- Triggery: pv_pins_straznik przy połączeniu bez użytkownika (auth.uid() null) nic nie zmienia;
-- pv_historia_zapis nie reaguje na zmianę `obszar` (tylko status, notatka, pv, dane klienta, przypisanie).
-- Schemat bazy bez zmian (to zmiana danych, nie struktury).

update public.pins set obszar = 'pow. lubartowski' where obszar = 'pow. powiat lubartowski';
