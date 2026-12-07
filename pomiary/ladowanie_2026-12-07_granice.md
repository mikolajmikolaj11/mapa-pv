# Pomiar ładowania – granice województw i mały zbiór dla całej Polski (7.12.2026)

## Sposób pomiaru
- `narzedzia/pomiar_ladowania.py` (Chrome bez okna, ekran telefonu 412×915, pamięć podręczna wyłączona, kafelki
  Geoportalu i usługi GUGiK zablokowane), konto administratora, sieć „4g” (100 ms, 750 kB/s w dół, 250 kB/s w górę),
  2 powtórzenia. „Przed” = commit 0862137 (`git archive HEAD`), „po” = kopia robocza.
- Nowe pole `czas_pierwsze_pinezki_s`: od rozpoczęcia ładowania strony do chwili, gdy w aplikacji jest co najmniej jedna
  rysowana pinezka (sprawdzane co ok. 0,1 s). `czas_pinezki_s` = koniec ostatniego zapytania do `pins`/`pin_admin`.
- „po, zimny” = przed każdym scenariuszem skasowane `pv_pincache` i `pv_cnt` (pierwsze uruchomienie na telefonie);
  „po, ciepły” = zapamiętane pinezki i liczniki z poprzedniego wejścia (zwykłe wejście do aplikacji). Pierwszy wiersz
  „ciepły” (potencjal_z2, powt. 1) był jeszcze bez zapamiętanych pinezek (świeży profil przeglądarki).
- Widok 50.80 N, 20.50 E; plik granic (161 kB) ładuje się po pinezkach i nie wchodzi do czasu pinezek.
- Zbiór pinezek porównany z bazą narzędziem `narzedzia/porownaj_rysowane.py` (tylko odczyt, sesja read only;
  kategoria liczona jak `pv_liczniki()`).

## Wyniki (sekundy; powt. 1 / powt. 2)
| Scenariusz | Przed: pierwsze pinezki | Po, zimny | Po, ciepły | Przed: koniec pinezek | Po zimny / ciepły: koniec | Rysowane przed → po | Zgodność z bazą (po) |
|---|---|---|---|---|---|---|---|
| tylko „potencjał”, przybl. 2 | brak (napis „Przybliż”) | 2,50 / 2,76 | 2,25* / 1,38 | 1,71 / 1,86 | 2,36–2,66 / 2,11–2,28 | 0 → 292 | 292 = 292, różnic 0 |
| tylko „potencjał”, przybl. 3 | brak | 2,62 / 2,60 | 1,32 / 1,40 | 1,71 / 1,69 | 2,46–2,48 / 2,22–2,25 | 0 → 292 | 292 = 292 |
| tylko „potencjał”, przybl. 4 | 2,01 / 1,80 | 2,47 / 2,53 | 1,38 / 1,39 | 1,78 / 1,78 | 2,33–2,40 / 2,15 | 172 → 292 | 292 = 292 (przed: 172 z 292, tylko obszar) |
| domyślne filtry, przybl. 6 (duży zbiór – obszar jak dawniej) | 1,91 / 1,89 | 2,07 / 2,08 | 1,96 / 1,96 | 1,88 / 1,86 | 2,02–2,05 / 1,80–1,81 | 2 825 → 2 825 | identyczne id przed i po |

\* bez zapamiętanych pinezek (pierwsze wejście w tym profilu).

Wnioski: przy „tylko potencjał” pinezki widać teraz przy każdym przybliżeniu (cała Polska, 292 = wszystkie w bazie).
Zwykłe wejście (ciepłe): pierwsze pinezki po ok. 1,4 s zamiast 1,8–2,0 s (z pamięci telefonu, potem odświeżone z bazy).
Pierwsze wejście na nowym telefonie (zimne): ok. 0,5–0,7 s dłużej niż dawniej przy przybliżeniu 4 – dodatkowe zapytanie
o liczniki przed pobraniem i 292 zamiast 172 pinezek (68 kB zamiast 54–63 kB). Duże zbiory: bez zmian (zimny +0,15 s
przez to samo zapytanie o liczniki; ciepły jak dawniej).

## Konto handlowca
Konto testowe (bez terenu, 0 pinezek): koniec pinezek 7,34 s (dawniej 6,5–7,8 s), granice i nazwy województw widoczne,
brak błędów zapytań. Ścieżka ładowania zespołu bez zmian.

## Pliki
- Wyniki: `pomiary/dane/{przed,po_zimny,po_cieply}_admin_4g_scen_granice.json` (poza git – id to współrzędne domów).
- Scenariusze: `pomiary/scen_granice.json`, `pomiary/scen_zrzuty.json`.
- Zrzuty (bez ortofotomapy – zablokowana w teście, ciemne tło): `pomiary/zrzuty_granice/handlowiec_zrzut_polska_z0.png`
  (w git), `po_zrzut_polska_z0.png`, `po_zrzut_swietokrzyskie_z2.png`, `po_zrzut_swietokrzyskie_z3.png` (z pinezkami –
  poza git, bo repo jest publiczne).
