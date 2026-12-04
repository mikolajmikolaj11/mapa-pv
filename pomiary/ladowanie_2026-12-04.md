# Pomiar ładowania pinezek – 4.12.2026 (przed / po zmianie)

## Sposób pomiaru
- Narzędzie `narzedzia/pomiar_ladowania.py`: prawdziwa aplikacja w Chrome 158 bez okna (ekran telefonu 412×915),
  serwowana lokalnie; „przed” = commit 4def553 (`git archive HEAD`), „po” = kopia robocza z tym commitem.
  Logowanie jak użytkownik (formularz), pamięć podręczna wyłączona, kafelki Geoportalu zablokowane (żeby mierzyć tylko bazę).
- Czas = od rozpoczęcia ładowania strony do końca ostatniego zapytania do `pins` / `pin_admin` (po 2,5 s ciszy w sieci).
- Sieć: „brak” = łącze stacjonarne bez ograniczeń; „4g” = emulacja Chrome: opóźnienie 100 ms, pobieranie 750 kB/s, wysyłanie 250 kB/s.
- Widok: środek 50.80 N, 20.50 E (świętokrzyskie); przybliżenie 4 (najdalsze, przy którym admin widzi pinezki, ok. 50 km) i 6.
- Zbiór rysowanych pinezek = pinezki z P, których kategoria (`cat()`) jest włączona w filtrach – listy id w `pomiary/dane/*.json`
  (pole `rysowane`; folder poza git, bo id to współrzędne domów).
- Zapisy (PATCH/POST) w teście edycji przechwytywane w przeglądarce i NIE trafiały do bazy (sprawdzone w bazie: obie testowe
  pinezki bez zmian, 0 wpisów historii, 0 notatek „TEST”).

## Czas – administrator (sekundy, 2 powtórzenia)
| Scenariusz | Sieć | Przed | Po | Zapytania pins przed → po | kB przed → po | Pinezek w pamięci przed → po | Rysowane (identyczne) |
|---|---|---|---|---|---|---|---|
| tylko „potencjał”, przybl. 4 | 4g | 14,5 / 10,3 | 1,8 / 2,5 | 56 → 6 | 1017 → 59 | 26 319 → 195 | 179 = 179 tak |
| tylko „potencjał”, przybl. 4 | brak | 9,7 / 7,5 | 0,6 / 1,1 | 56 → 6 | 1017 → 59 | 26 319 → 195 | tak |
| tylko „potencjał”, przybl. 6 | 4g | 3,4 / 3,3 | 1,7 / 1,7 | 10 → 6 | 143 → 52 | 3 036 → 10 | 10 = 10 tak |
| domyślne filtry, przybl. 6 | 4g | 3,3 / 3,2 | 1,8 / 1,9 | 10 → 12 | 143 → 125 | 3 036 → 3 036 | 2 825 = 2 825 tak |
| wszystkie filtry, przybl. 4 | 4g | 10,1 / 9,9 | 3,4 / 3,7 | 56 → 56 | 1017 → 764 | 26 319 → 26 319 | 26 319 = 26 319 tak |
| wszystkie filtry, przybl. 4 | brak | 8,2 / 7,7 | 1,9 / 1,9 (po poprawce zespołu: 2,1) | 56 → 56 | 1017 → 764 | – | tak |

(„zapytania” liczą też zapytania wstępne przeglądarki (preflight); `pin_admin`: 14 zapytań przy starcie w obu wersjach, ale po
zmianie równolegle i nie przy każdym przesunięciu mapy.)
Pliki: `dane/{przed,po}_admin_{brak,4g}_scen_czas.json`. Plik `po_admin_brak_scen_czas.json` nadpisany po poprawce dla zespołu
(1 powtórzenie; ścieżka administratora bez zmian).

Włączenie filtra po starcie (tylko „potencjał” → + „Nowe – pewne” + „Usunięte”, przybl. 5): dociągnięcie 0,65 s, wynik identyczny
z wczytaniem od zera w starej wersji (10 814 = 10 814).

## Poprawność – zbiory rysowanych pinezek (przed = po, bez sieci ograniczonej)
17 zestawów filtrów, dwa obszary (50.80/20.50 i 51.15/20.30), przybliżenia 3–6, w tym przełączanie filtrów po starcie –
**wszystkie identyczne** (zero id tylko w jednej wersji). Pliki `dane/{przed,po}_admin_brak_scen_poprawnosc{,2}.json`.
Uwaga: w bazie prawie nie ma kategorii „Nowe – prawdopodobne” (1), „Dodane ręcznie” (1) ani leadów/spotkań/umów (0) poza
ukrytymi – te ścieżki sprawdzone na zbiorach pustych i przez pełne pobranie (nadzbiór filtrowany jak dawniej).

## Handlowiec (konto testowe)
Konto testowe nie ma terenu → widzi 0 pinezek. Czas: przed 7,2 / 6,9 s (brak) i 8,0 / 7,6 s (4g); po 7,4 / 6,5 s i 7,9 / 7,8 s.
Pierwsza wersja zmiany (lżejsze kolumny + równoległe paczki + osobne zapytanie o umowy) dawała u zespołu 8,7–9,9 s, bo każde
zapytanie zespołu kosztuje w bazie ok. 5 s (EXPLAIN tylko do odczytu: reguła RLS liczy `pv_widzi(lat, lon)` dla wszystkich
179 029 pinezek, 5,18 s przy 0 wynikach) – dlatego zespół ładuje **dokładnie jak dawniej** (jedno zapytanie, pełne wiersze).

## Test edycji (konto administratora; zapisy przechwycone)
- Pinezka A, online, karta otwarta: pełny wiersz dociągnięty przy otwarciu, zapis statusu „Odwiedzić ponownie” + notatki – treść
  zapytania taka sama jak w starej wersji (wszystkie pola).
- Pinezka B, bez internetu, karta otwarta bez pełnego wiersza: status + notatka trafiają do kolejki w telefonie **bez** pól
  danych klienta i przekazania (`{status, notatka, pv, zmieniono, ukryta_admin}`), po powrocie sieci wysłane, kolejka pusta.
  Stara wersja wysyłała w tym miejscu wszystkie pola (miała pełne wiersze).
- Test na koncie handlowca niemożliwy (0 widocznych pinezek); ścieżka zapisu zespołu się nie zmieniła (pełne wiersze jak dawniej).
Pliki: `dane/{przed,po}_edycja_admin_brak_scen_edycja.json`.
