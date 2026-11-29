"""Pełna kopia wybranych tabel (wszystkie wiersze i kolumny) do plików CSV, tylko odczyt.

Uruchomienie:  C:\\MapaPV\\venv\\Scripts\\python.exe narzedzia\\kopia_tabel.py <folder> pins historia
Każda tabela → <folder>\\<tabela>.csv (format COPY CSV z nagłówkiem, wierne odtworzenie przez COPY FROM).
Po zapisie plik jest wczytywany ponownie i liczba wierszy porównywana z bazą.
"""
import csv
import hashlib
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from zrzut_schematu import connect  # noqa: E402

csv.field_size_limit(10**9)


def main():
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    tabele = sys.argv[2:]
    raport = []
    with connect() as con, con.cursor() as cur:
        for t in tabele:
            cur.execute(f'select count(*) from public.{t}')
            n_baza = cur.fetchone()[0]
            plik = folder / f'{t}.csv'
            with open(plik, 'wb') as f, cur.copy(f'copy (select * from public.{t} order by id) to stdout with (format csv, header true)') as cp:
                for chunk in cp:
                    f.write(chunk)
            with open(plik, encoding='utf-8', newline='') as f:
                n_plik = sum(1 for _ in csv.reader(f)) - 1
            sha = hashlib.sha256(plik.read_bytes()).hexdigest()
            ok = 'ZGADZA SIĘ' if n_plik == n_baza else 'NIE ZGADZA SIĘ!'
            line = f'{t}: w bazie {n_baza}, w kopii {n_plik} → {ok}  ({plik.name}, {plik.stat().st_size} B, sha256 {sha[:16]}…)'
            print(line)
            raport.append(line)
            if n_plik != n_baza:
                raise SystemExit(1)
    (folder / 'KONTROLA.txt').write_text('\n'.join(raport) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
