# Mapa PV – stan aplikacji (29.11.2026)

Dokument przekazania pracy nad aplikacją do Claude Code na komputerze właściciela.
Szczegółowy opis funkcji i bazy jest w `KONTEKST.md`. Ten plik opisuje stan, dostępy i rzeczy otwarte.
**Nie ma tu żadnych kluczy ani haseł i nie należy ich tu dopisywać.**

---

## 1. Repozytorium i publikacja

- Repozytorium: `https://github.com/mikolajmikolaj11/mapa-pv`, gałąź `main`.
- Hosting: GitHub Pages z gałęzi `main`, katalog główny. Adres: `https://mikolajmikolaj11.github.io/mapa-pv/`.
  Sprawdź w Settings → Pages, czy źródło to nadal `main` / root.
- Nie ma kroku budowania: czysty HTML/JS, biblioteki w `lib/` (Leaflet, proj4, proj4leaflet, supabase-js UMD).
- Do tej pory pliki wgrywano ręcznie przez „Add file → Upload files”, więc w historii są commity „Add files via upload”.
  Od teraz zwykłe `git commit` + `git push`.
- **Pamięć podręczna:** po każdej zmianie `app.js` albo `config.js` podbij `?v=RRRRMMDDNN` w obu tagach `<script>` w `index.html`.
  `sw.js` niczego nie zapisuje w pamięci podręcznej; służy tylko do instalacji aplikacji na telefonie (PWA).
- Struktura:
  - `index.html`: widoki, style, sprite ikon SVG;
  - `app.js`: cała logika;
  - `config.js`: adres projektu Supabase i klucz publiczny;
  - `sql/01…07`: skrypty bazy, uruchamiane po kolei;
  - `supabase/functions/pv-konta/index.ts`: Edge Function do zakładania kont i zmiany haseł;
  - `manifest.webmanifest`, ikony, `sw.js`.

## 2. Supabase

- Projekt `lopqafdglqravoqfccqi` (region eu-west-1, Irlandia; połączenie z bazą przez pooler `aws-1-eu-west-1.pooler.supabase.com`), adres `https://lopqafdglqravoqfccqi.supabase.co`.
- Logowanie e-mail + hasło, rejestracja wyłączona. Konta zakłada administrator w aplikacji (Edge Function `pv-konta`) albo ręcznie w panelu.
- Zmiany w bazie dotąd robiono ręcznie w SQL Editor. Skrypty w `sql/` można uruchamiać ponownie.

### Tabele (schemat `public`)

| Tabela | Do czego | Skrypt |
|---|---|---|
| `pins` | Pinezki: dom, adres, lat/lon, źródło (`nowe`/`stare`/`reczne`), pewność, wynik modelu, `obszar` (`pow. …`), status sprzedażowy, `pv`, notatka, dane klienta, `ukryta_admin`, `autor_statusu`, `przypisany`, `zmienil` | utworzona na początku projektu, kolumny dokładane w 01–06 (patrz uwaga niżej) |
| `profiles` | Konto: imię, e-mail, `rola` (`admin`/`manager`/`handlowiec`), `manager_id`, `zablokowany` | 01, 06 |
| `tereny` | Tereny przydzielone osobom (wielokąty, granice gmin/powiatów z ULDK), `geom` PostGIS liczony triggerem | 01, 03 |
| `historia` | Kto, co i kiedy zmienił przy domu (zapisuje trigger) | 06 |
| `pozycje` | Pozycje GPS menedżerów i handlowców (tylko w dniu pracy, przechowywane 7 dni) | 05, 06 |
| `dni_pracy` | „Zaczynam dzień / Kończę pracę”, automatyczny koniec o 21:00 | 06 |
| `pin_admin` | **Nowa.** Prywatne statusy administratora z ocen zza biurka: `potencjal` / `ukryj` + `pv` | 07 |

**Uwaga:** w repozytorium nie ma skryptu tworzącego samą tabelę `pins`. Powstała na starcie projektu i była potem rozbudowywana.
Pełny schemat bazy jest w `sql/schemat_aktualny.sql` (29.11.2026, po skrypcie 07). Odświeżanie: `narzedzia/zrzut_schematu.py`
(tylko odczyt, hasło do bazy z `C:\MapaPV\.env`). Porównanie 29.11: funkcje i reguły RLS w bazie są identyczne jak w `sql/01–06`.

### Zasady dostępu (RLS)

Wszystkie tabele mają włączone RLS. Rolę zwraca funkcja `pv_rola()`; zablokowane konto ma rolę null i nic nie widzi.

- **Administrator** widzi i zmienia wszystko: pinezki, konta, tereny, pozycje, `pin_admin`.
- **Menedżer** widzi pinezki w swoim terenie (`pv_widzi`, PostGIS), oraz domy przekazane mu przez `przypisany`.
- **Handlowiec** widzi pinezki w swoim terenie i w terenie swojego menedżera, oraz domy przekazane mu.
- Zespół, czyli menedżer i handlowiec:
  - nie widzi pinezek ze statusem `usun` ani `potencjal` w `pins.status`;
  - nie ma żadnego dostępu do `pin_admin`;
  - może zmieniać tylko status, `pv`, notatkę i dane klienta, oraz dodawać pinezki ręczne. Pilnuje tego trigger `pv_pins_straznik`.
- Zapytania z SQL Editor (bez zalogowanego użytkownika) nie są ograniczane triggerem.
- Konta testowe: `menedzer.test@example.com` i `handlowiec.test@example.com` (`sql/02_konta_testowe.sql`). Hasła zna właściciel.

### Dwa rodzaje „potencjału” i „ukrycia” (ważne, łatwo pomylić)

1. **W tabeli `pins`.** Administrator klika „Potencjał” na karcie domu, a wtedy `pins.status = 'potencjal'` i **zespół przestaje widzieć dom**.
   Administrator klika „Usuń (tylko u mnie)”, a wtedy `pins.ukryta_admin = true` i pinezka znika tylko u administratora.
2. **W tabeli `pin_admin`** (nowe, skrypt 07). Statusy wczytywane z plików ocen zza biurka.
   Działają **tylko u administratora**, zespół widzi te pinezki bez zmian.
   - `ukryj` działa jak „Usunięte (tylko u mnie)”;
   - `potencjal` daje kategorię Potencjał, jeśli dom nie ma statusu sprzedażowego;
   - `pv` z pliku zostaje w `pin_admin` i nie trafia do `pins.pv`.

## 3. Wgrywanie danych (tylko administrator, Menu)

- **„Importuj pinezki z pliku”** (JSON/CSV) dodaje nowe pinezki i pomija istniejące id.
- **„🔁 Aktualizuj powiat z pliku”** wgrywa plik powiatu z nową wersją modelu.
  - Usuwa pinezki danego `obszar`, których nie ma w pliku, ale tylko nieruszone.
  - Dodaje nowe, z pominięciem miejsc w promieniu 30 m od pinezek obsłużonych i 15 m od istniejących.
  - Za „obsłużoną” uważa pinezkę ze statusem, oceną `pv`, notatką, dodaną ręcznie, `ukryta_admin` albo z prywatnym statusem w `pin_admin`.
  - Format pliku: lista `{id, adres, miejscowosc, gmina, lat, lon, zrodlo, pewnosc, wynik, obszar}`; `id = d{round(lat·1e5)}_{round(lon·1e5)}`.
- **„Wczytaj moje statusy z pliku”** (nowe):
  - można wybrać kilka plików `statusy/{powiat}.json` naraz;
  - każdy plik to lista `{id, stare_id, pv, status, lat, lon}`;
  - dla każdego domu robi upsert do `pin_admin` z `pin_id = id`, a jeśli takiej pinezki nie ma, z `stare_id`; pozostałe pomija i pokazuje ich liczbę;
  - `status` przyjmuje `potencjal` albo `ukryj` (`usun` jest traktowane jak `ukryj`).
  - **Kolejność: najpierw „Aktualizuj powiat”, potem „Wczytaj moje statusy”.** Rekordy `pin_admin` mają `on delete cascade`, a statusy mają trafić na nowe id.
- **„Eksportuj dane do douczenia modelu”** zapisuje `pv_weryfikacja_RRRR-MM-DD.json`: `id, lat, lon, zrodlo, pewnosc, wynik, obszar, status, pv, zmieniono`.
  Z tego pliku korzysta model, więc **nie zmieniaj formatu bez uzgodnienia**.

Pliki powiatów i statusów powstają poza tym repozytorium: model wykrywania PV i strony do oceniania w claude.ai.
Kopia modelu i skryptów: `pv_kopia_zapasowa_v3.zip` u właściciela.

## 4. Co jest zrobione

- Logowanie, role (admin / menedżer / handlowiec), tereny (gmina lub powiat z ULDK albo narysowany), panel „Zespół i tereny”.
- Mapa: ortofotomapa Geoportalu (EPSG:2180), nakładka adresów, filtry kategorii, GPS, lista najbliższych domów.
- Karta domu: nawigacja, statusy (ponownie / lead / spotkanie / umowa / nie / potencjał), Jest/Nie ma PV, notatka,
  dane klienta wymagane przy lead/spotkanie/umowa, przekazanie domu, historia domu.
- Grafik spotkań, listy leadów / spotkań / umów, wyniki zespołu, eksport sprzedaży do CSV.
- Dzień pracy i śledzenie GPS zespołu, kolejka zmian bez internetu.
- Zakładanie kont, zmiana haseł i blokowanie przez Edge Function `pv-konta`.
- Import, aktualizacja powiatu, eksport do modelu.
- Prywatne statusy administratora (`pin_admin`) i przycisk „Wczytaj moje statusy z pliku”.
- **Granice województw (7.12.2026, jeszcze nieopublikowane):** plik statyczny `granice_woj.json` (ok. 160 kB, po kompresji
  ok. 52 kB), wczytywany raz po pinezkach; cienka ciemna linia z jasną obwódką, nieinteraktywna, osobna warstwa pod
  pinezkami; linie do przybliżenia 8, nazwy województw do przybliżenia 5; widoczne dla wszystkich kont. Mapa daje się
  oddalić do przybliżenia 0 (cała Polska na telefonie; wcześniej najdalej 2).
  **Źródło:** Państwowy Rejestr Granic (GUGiK, dane bez opłat) w opracowaniu github.com/ppatrzyk/polska-geojson
  (licencja MIT, © 2019 Piotr Patrzyk), plik `wojewodztwa/wojewodztwa-medium.geojson`, commit 74a22f9, pobrany przez
  cdn.jsdelivr.net. Budowa: `narzedzia/granice_woj.py` (wspólne granice zapisane raz, uproszczenie Douglasa-Peuckera
  150 m w EPSG:2180, współrzędne 4 miejsca po przecinku).
- **Mały zbiór pinezek dla całej Polski (7.12.2026, jeszcze nieopublikowane):** administrator – gdy włączone kategorie
  liczą w całej bazie ≤ 5 000 pinezek (`pv_liczniki`), pobiera je raz dla całej Polski (każde przybliżenie, bez
  przeładowania przy przesuwaniu; ponownie po zmianie filtra, „Odśwież dane”, powrocie do aplikacji albo gdy liczniki
  przekroczą próg). Przy większych zbiorach – jak dawniej (obszar od przybliżenia 4). Szybki start: ostatni taki zestaw
  (lekkie kolumny + prywatne statusy tych pinezek) w `localStorage` `pv_pincache` (do 2 MB, kasowany przy wylogowaniu),
  rysowany zaraz po wczytaniu konta i zastępowany danymi z bazy; liczniki w `pv_cnt`. Zespół – bez zmian.

## 5. Niedokończone / do zrobienia

- ~~Wdrożenie `pin_admin`~~ – ZROBIONE 29.11: skrypt 07 uruchomiony, test admin/handlowiec zaliczony (`narzedzia/test_pin_admin.py`),
  opublikowane; świętokrzyskie (8 powiatów v5 + statusy) wgrane narzędziem `narzedzia/wgraj_powiaty.py`.
- ~~Zrzut pełnego schematu bazy~~ – ZROBIONE 29.11 (`sql/schemat_aktualny.sql`).
- **Strona ocen ramek (pilotaż detektora, 2.12.2026) – GOTOWA LOKALNIE, NIEOPUBLIKOWANA, schemat NIEURUCHOMIONY:**
  `ocena/ramki.html` (partie `ramki_*`, tylko admin), `sql/10_ramki.sql` (kolumna `ocena_pinezki.ramki` jsonb + tabela `ocena_ramki`
  z RLS admin), `narzedzia/ocena_wgraj.py` czyta `pozycje.json` i pole `ramki` (`--sucho` = bez wysyłania). Strona `/ocena/` ukrywa partie `ramki_*`.
  Kolejność po zgodzie: uruchomić 10_ramki.sql → zrzut schematu → test RLS (handlowiec nie czyta `ocena_ramki`) → publikacja → wgranie partii (po ZGODNE kontrolera).
- **Powód przy „Jest PV, ukryj” na `/ocena/` – WDROŻONE 3.12.2026 (zgoda użytkownika 3.12 rano): schemat uruchomiony, strona opublikowana:**
  `sql/11_powod_ukryj.sql` (kolumna `ocena_oceny.powod`: null / nowy_dom / gospodarstwo / duza_instalacja / inne, tylko przy s='ukryj'),
  `ocena/index.html` (opcjonalny pasek powodu po „ukryj”, klawisze 6–9, wysyłki szeregowo, offline jak dotąd),
  `narzedzia/ocena_eksport.py` (pole `powod` w `statusy.json`; bez kolumny w bazie eksportuje jak dawniej).
  Wykonano: kopia `kopie/baza_przed_powod_ukryj_2026-12-03/` → 11_powod_ukryj.sql (próba, zapis; ocena_oceny 8500 → 8500,
  pins/historia/pin_admin bez zmian) → zrzut schematu → test w transakcji cofanej (zapis z powodem i bez, odrzucenie powodu przy
  „potencjał” i złej wartości, handlowiec i niezalogowany bez dostępu) → scalenie i publikacja.
  3.12 wieczór (commit 9d808e2): partie o nazwie `pot_wyb*` – pasek powodu się nie pokazuje (klawisze 6–9 nic nie robią);
  pozostałe partie bez zmian. Tego samego dnia wycofano ze strony pot_pn3–5 (517 nieocenionych wierszy `ocena_pinezki`;
  kopia `kopie/baza_przed_wycofanie_pn3-5_2026-12-03/`; zdjęcia w koszu `ocena` zostały).
- **Ukrywanie zakończonych partii na `/ocena/` – GOTOWE LOKALNIE 9.12.2026, NIEOPUBLIKOWANE (czeka na zgodę użytkownika):**
  `ocena/index.html` – po zalogowaniu strona liczy domy i oceny każdej partii (tylko kolumna `partia` z `ocena_pinezki`
  i `ocena_oceny`, strony po 1000, równolegle); lista pokazuje tylko partie nieocenione do końca, z postępem „(oceny/domy)”;
  w pełni ocenione pod przyciskiem „Pokaż zakończone (N)” (grupa „Zakończone”), dalej do wejścia i poprawy ocen.
  Domyślna partia = pierwsza nieukończona; link `?p=` do zakończonej działa (pokazana w grupie „Zakończona”).
  Gdy liczenie się nie uda – lista wszystkich partii jak dawniej. Bez zmian w bazie i w zapisie ocen.
  Raport partii (bez adresów): `C:\MapaPV\raporty\ocena_partie_2026-12-09.txt` (poza repo aplikacji – katalog `ocena/` jest publikowany).
- **Szybsze ładowanie pinezek – OPUBLIKOWANE 4.12.2026 (commit 69c3741, ZGODNE kontrolera, zgoda użytkownika 4.12; na żywej stronie: tylko „potencjał”, świętokrzyskie, przybl. 4 – 179 pinezek, ok. 1,3 s):**
  administrator pobiera z bazy tylko kategorie włączone w filtrach (warunek na `pins` + złączenie z `pin_admin` dla
  prywatnych „potencjał”/„ukryj”), tylko kolumny do mapy i list (pełny wiersz po otwarciu karty; zapis pinezki bez pełnego
  wiersza nie nadpisuje danych klienta ani przekazania), paczki po 1000 pobierane po 6 naraz, `pin_admin` raz przy starcie /
  „Odśwież dane” / powrocie do aplikacji / wczytaniu statusów – nie przy przesuwaniu mapy. Zespół: bez zmian (cały teren,
  pełne wiersze, jedno zapytanie) – u zespołu czas zabiera baza (reguła RLS `pv_widzi` dla każdej pinezki, ok. 5 s na zapytanie). Pomiary: `pomiary/ladowanie_2026-12-04.md`
  (listy id poza git: `pomiary/dane/`), narzędzie `narzedzia/pomiar_ladowania.py` (Chrome bez okna, zapisy przechwycone).
- Edycja kształtu istniejącego terenu (dziś tylko usunięcie i narysowanie od nowa).
- Brak testów automatycznych. Warto dodać choćby `node --check app.js` i prosty test zasad RLS na kontach testowych.

## 6. Znane ograniczenia i błędy

- GPS zespołu działa tylko przy otwartej aplikacji. Przy zamkniętej albo zablokowanym telefonie przeglądarka nie wysyła pozycji.
- Administrator wczytuje pinezki tylko z widocznego obszaru mapy (od przybliżenia 4) plus wszystkie leady/spotkania/umowy.
  Liczniki liczy baza (`pv_liczniki`), więc pinezki z potencjałem spoza widoku są policzone, ale narysują się dopiero po przesunięciu mapy.
- W kolejce offline wygrywa ostatni zapis: dwie osoby edytujące ten sam dom bez internetu mogą nadpisać sobie zmiany.
- Liczba pinezek z potencjałem na pasku może być mniejsza niż w pliku statusów, jeśli dom ma już status sprzedażowy.
  To zamierzone: status sprzedażowy ma pierwszeństwo.
- Jeśli projekt Supabase jest na planie darmowym, może zostać wstrzymany po dłuższym braku aktywności. Sprawdź plan w panelu.

## 7. Klucze i dostępy (bez wartości)

| Co | Do czego | Gdzie trzymać |
|---|---|---|
| Konto GitHub `mikolajmikolaj11` (`gh auth login` albo klucz SSH) | push do repozytorium, ustawienia Pages | lokalnie, logowanie `gh` |
| Klucz publiczny Supabase (publishable/anon) | logowanie i zapytania aplikacji z RLS | już jest w `config.js`; jest publiczny, dostęp do danych wymaga zalogowania |
| Supabase Personal Access Token | Supabase CLI: `supabase link`, `db dump`, wdrażanie funkcji | zmienna środowiskowa `SUPABASE_ACCESS_TOKEN`, nigdy w repozytorium |
| Hasło do bazy Supabase | `supabase link` / `db dump` / migracje | wpisywane w terminalu albo w menedżerze haseł, nigdy w repozytorium |
| Klucz sekretny / service_role | tylko Edge Function `pv-konta` (ustawia go sam Supabase: `SUPABASE_SECRET_KEYS` / `SUPABASE_SERVICE_ROLE_KEY`) | **nigdy w aplikacji, w repozytorium ani w czacie** |
| Konto administratora aplikacji i hasła kont testowych | testy ról | menedżer haseł właściciela |

Geoportal (ortofotomapa, adresy, ULDK) nie wymaga kluczy.

Edge Function `pv-konta`:
- wdrożenie: Supabase → Edge Functions → Deploy (albo `supabase functions deploy pv-konta`);
- „Verify JWT” ma być **wyłączone**, bo funkcja sama sprawdza, czy woła ją administrator.
