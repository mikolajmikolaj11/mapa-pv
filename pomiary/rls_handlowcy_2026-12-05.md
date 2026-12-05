# Reguła RLS pinezek dla zespołu – pomiar na sucho, 5.12.2026

**Nic nie zostało zmienione w bazie.** Każdy wariant to osobna transakcja zakończona ROLLBACK. Kopia przed pomiarem:
`C:\MapaPV\kopie\baza_przed_pomiar_rls_2026-12-05\` (pins 179 029, historia 93, pin_admin 6 152 – zgodne z bazą).

## Problem
Reguła `pins_select` dla handlowca/menedżera liczy `pv_widzi(lat, lon)` (plpgsql: odczyt profilu + 2 zapytania PostGIS
do `tereny`) dla każdej z 179 029 pinezek → każde zapytanie zespołu ~5 s w bazie, niezależnie od wielkości terenu.

## Projekt do zatwierdzenia: `sql/12_rls_ramka_terenu.sql` (cofnięcie: `sql/12_cofnij.sql`)
Zmienia tylko regułę SELECT na `pins` i dodaje 2 funkcje (bez nowych tabel i indeksów, bez zmian w danych):
1. `pv_ramka()` – prostokąt lat/lon terenu liczony **raz na zapytanie** (handlowiec: część wspólna z terenem menedżera;
   brak terenu → pusty prostokąt). Tani warunek `lat/lon między` odrzuca prawie wszystkie pinezki.
2. `pv_obszar(false/true)` – geometria terenu konta i (dla handlowca) jego menedżera, liczona raz na zapytanie;
   dokładne sprawdzenie „punkt w wielokącie” robi PostGIS z pamięci podręcznej zamiast `pv_widzi` dla każdego wiersza.
Znaczenie bez zmian: admin – wszystko; menedżer – jego tereny; handlowiec – jego tereny ∩ tereny menedżera;
przypisane do konta – zawsze; „usun”/„potencjal” – nigdy. Reguły insert/update/delete bez zmian (sprawdzają po 1 wierszu).
Funkcje: wykonywanie tylko dla `authenticated` (odebrane `anon`).

## Sposób pomiaru (`narzedzia/pomiar_rls.py`)
W transakcji: tymczasowe tereny konta testowego handlowca i jego menedżera → [plik 12] → `SET LOCAL ROLE authenticated`
+ `request.jwt.claims` konta → zapytania jak aplikacja zespołu (`select * … order by id`, paczki po 1000) → ROLLBACK.
Zbiór „oczekiwany” liczony niezależnie (rola postgres, bez RLS, `st_intersects` wprost na terenach).
Czas „baza” = EXPLAIN ANALYZE całego widocznego zbioru; „pobranie” = wszystkie paczki z tego komputera (psycopg, Irlandia),
zawiera przesył pełnych wierszy – w aplikacji (PostgREST, telefon) przesył będzie inny, porównywać tylko względnie.

Warianty: **base** = dziś; **A** = plik 12; **K** = aplikacja pobiera paczki „po id” (`id > ostatnie`) zamiast „od wiersza N”;
**B** = aplikacja dodaje filtr lat/lon prostokąta własnego terenu (z przypisanymi: `or=(przypisany.eq.ja, and(lat…,lon…))`).

## Wyniki (2. przebieg, plik `pomiary/dane/rls_2026-12-05_base_K_BK_A_AK_ABK.json`, log `…_v2.log`)
| Teren | widoczne = oczekiwane | baza: base → A | pobranie: base → A → AK → ABK → BK (bez zmian w bazie) |
|---|---|---|---|
| S1 mały 11×11 km (Kielecczyzna) | 567 = 567 (wszystkie warianty) | 5,30 s → 0,08 s | 5,66 → 0,97 → 0,68 → 0,54 → 0,56 s |
| S2 powiat, nieregularny, menedżer ucina wschód | 7 315 = 7 315 | 5,78 s → 0,08 s | 22,65 → 6,20 → 6,27 → 4,44 → 6,64 s |
| S3 duży wklęsły (L) z dziurą (Lubelszczyzna) | 17 209 = 17 209 | 5,98 s → 0,12 s | 43,69 → 16,35 → 16,50 → 13,98 → 22,96 s |
| S4 dwa rozłączne tereny (Kielce + Piaseczno) | 1 516 = 1 516 | 6,15 s → 0,08 s | 12,28 → 2,33 → 1,28 → 0,89 → 1,29 s |
| S5 konto menedżera (powiat) | 9 751 = 9 751 | 5,54 s → 0,08 s | 25,15 → 11,37 → 7,80 → 7,24 → 10,02 s |
| S6 handlowiec bez terenu | 0 = 0 | 4,81 s → 0,07 s | 6,78 → 0,21 → 0,20 → 0,17 → 0,13 s |

- **Zbiór widocznych id identyczny z oczekiwanym we wszystkich 36 przebiegach** (6 terenów × 6 wariantów) i w 1. przebiegu
  (24 przebiegi, wersja 1 projektu).
- Pozostały czas pobrania w A to głównie przesył pełnych wierszy (np. S3: 18 paczek po 1000 wierszy `select *`), nie reguła.
- Zmiana DDL w transakcji: 0,12–0,16 s.

### Wersja 1 projektu (odrzucona) – sam prostokąt przed `pv_widzi` (log `…_v1.log`)
Mały teren: 4,8 s → 0,09 s, ale duży (S3) wciąż 1,7 s na zapytanie i pobranie wolniejsze niż dziś (38 s vs 33 s),
bo `pv_widzi` nadal liczone dla każdej pinezki w prostokącie i przy każdej paczce od nowa; bez terenu nadal 4,7 s
(prostokąt NULL nie zatrzymywał liczenia). Dlatego wersja 2 zastępuje `pv_widzi` w regule SELECT geometrią liczoną raz
i pustym prostokątem przy braku terenu.

### Sama aplikacja (bez zmiany bazy) – wariant BK
Pomaga mocno dla małych terenów (S1 5,7 → 0,6 s, bez terenu 6,8 → 0,1 s), słabiej dla dużych (S3 1,4 s w bazie na zapytanie),
bo `pv_widzi` zostaje. Wymaga publikacji aplikacji, a przypisane pinezki trzeba dołączać warunkiem `or`.

## Zalecenie
1. **Plik 12 (A)** – główna poprawka: baza 5–6 s → ok. 0,1 s na zapytanie dla każdego terenu, bez zmiany aplikacji.
2. Opcjonalnie później (osobna zgoda, publikacja): w aplikacji paczki „po id” (K) i filtr prostokąta (B) – dodatkowe 10–40%
   na przesyle; nie są potrzebne do usunięcia 5 s.

## Kontrola „zero trwałych zmian”
- Suma kontrolna (md5 wszystkich wierszy) pins, historia, pin_admin, tereny, profiles + md5 reguł `pins` + liczba funkcji
  `pv_ramka`/`pv_obszar` (0): przed = po w obu przebiegach (`kontrola_przed` = `kontrola_po` w plikach JSON).
- `zrzut_schematu.py` po pomiarze: `sql/schemat_aktualny.sql` bez różnic w git; tereny w bazie: 0 (jak przed).

## Po zatwierdzeniu (kolejność)
kopia (`kopia_tabel.py`) → `uruchom_sql.py sql\12_rls_ramka_terenu.sql` (na sucho) → `--zapisz` → `zrzut_schematu.py`
→ `test_pin_admin.py` (RLS admin/handlowiec) → `pomiar_rls.py base` dla potwierdzenia (base = już nowa reguła) →
sprawdzenie na koncie handlowca w aplikacji. Uwaga: `ALTER POLICY` na chwilę (ok. 0,1 s) blokuje tabelę `pins`.

## Poprawka po uwadze kontrolera (5.12.2026, wersja 3 projektu): funkcje w schemacie `private`
Uwaga kontrolera: w wersji 2 handlowiec mógł przez API wywołać `public.pv_obszar(true)` / `public.pv_ramka()` i poznać
geometrię / prostokąt terenu menedżera. Zmiana: plik 12 zakłada schemat `private` (USAGE tylko `authenticated`,
odebrane `public`, `anon`), funkcje `private.pv_ramka()` i `private.pv_obszar(bool)` (SECURITY DEFINER, stały
search_path `public, extensions`), reguła woła je z `private.`; `12_cofnij.sql` usuwa funkcje i pusty schemat.
EXECUTE dla `authenticated` musi zostać, bo reguła RLS wykonuje się z prawami użytkownika – ochroną jest to, że API
(PostgREST) wystawia tylko schematy `public` i `graphql_public`.

Powtórny pomiar na sucho (warianty base, A, AK; `pomiary/dane/rls_2026-12-05_base_A_AK.json`, log `…_v3.log`):
| Teren | widoczne = oczekiwane | baza: base → A → AK |
|---|---|---|
| S1 | 567 = 567 | 4,82 → 0,07 → 0,08 s |
| S2 | 7 315 = 7 315 | 5,11 → 0,08 → 0,09 s |
| S3 | 17 209 = 17 209 | 11,45 → 0,21 → 0,11 s |
| S4 | 1 516 = 1 516 | 5,18 → 0,09 → 0,08 s |
| S5 | 9 751 = 9 751 | 5,19 → 0,67 → 0,08 s |
| S6 | 0 = 0 | 4,43 → 0,06 → 0,06 s |
- Zbiory identyczne z oczekiwanymi w 18/18 przebiegach. W każdym przebiegu A/AK sprawdzone w transakcji:
  `public.pv_ramka()` i `public.pv_obszar(boolean)` nie istnieją (`brak_w_public` = true).
- Sumy kontrolne przed = po (pins, historia, pin_admin, tereny, profiles, reguły `pins`, 0 funkcji, 0 schematów `private`);
  `zrzut_schematu.py` – `schemat_aktualny.sql` bez różnic w git.
- Rozrzut: S3 base 11,4 s (w 2. przebiegu 6,0 s), S5 A 0,67 s (w 2. przebiegu 0,08 s) – obciążenie wspólnego serwera;
  rząd wielkości bez zmian.

Test przez API jak telefon (`narzedzia/test_rpc_private.py`, konto testowe handlowca, tylko odczyt):
| Wywołanie | Wynik |
|---|---|
| `/rpc/pv_ramka`, `/rpc/pv_obszar` (schemat public) | HTTP 404 PGRST202 (nie ma takiej funkcji) |
| to samo z nagłówkiem `Content-Profile: private` | HTTP 406 PGRST106 (schemat niewystawiony w API) |
| kontrola: `/rpc/pv_widzi` | HTTP 200 (API działa) |
PGRST106 nie zależy od istnienia funkcji – schematu `private` nie da się wywołać przez API także po wgraniu.
Po wgraniu ten test trzeba powtórzyć (wtedy funkcje już istnieją).

### Znalezione przy okazji (dziś w bazie, poza zakresem pliku 12)
- `public.pv_w_terenie(p_user, lat, lon)` (SECURITY DEFINER) jest wywoływalna przez API: handlowiec dostał HTTP 200 dla
  id menedżera – może punkt po punkcie sprawdzać teren **dowolnego** konta (id widzi w `profiles`). Podobnie
  `pv_widzi` (ale ta zwraca tylko jego własną widoczność – bez wycieku). Propozycja: osobny plik – przenieść
  `pv_w_terenie` do `private` albo odebrać EXECUTE `authenticated` (używa jej tylko `pv_widzi`, SECURITY DEFINER).
- Rola `authenticated` ma `statement_timeout = 8 s`; przy obecnej regule pełny przegląd tabeli trwał 4,4–11,4 s, więc
  zapytania zespołu bywają blisko limitu lub ponad nim – kolejny powód do wgrania pliku 12.
