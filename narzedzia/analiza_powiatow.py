"""Szczegóły próby „Aktualizuj powiat” per powiat – TYLKO ODCZYT (żadnych zapisów, transakcja tylko do odczytu).

Odtwarza w pamięci dokładnie logikę wgraj_powiaty.aktualizuj_powiat (pliki po kolei, jak w aplikacji) i podaje
per plik: pinezek obszaru w bazie, w pliku, usunięte, dodane, bez zmian (id z pliku już w bazie – zostają, bez
aktualizacji pól), pominięte z pliku (blisko obsłużonej <30 m lub istniejącej <15 m), chronione obszaru
(z działaniem użytkownika albo przypisane) – w tym zostające mimo braku w pliku, przypisane nieruszone do usunięcia.
Uruchomienie: python narzedzia/analiza_powiatow.py P1.json P2.json ... [--json wynik.json]
"""
import argparse
import json
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from wgraj_powiaty import polacz, wszystkie, adm, touched_f, normalize, Siatka  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('pliki', nargs='+')
    ap.add_argument('--json')
    a = ap.parse_args()
    con = polacz()
    con.read_only = True
    with con:
        cur = con.cursor()
        # jawnie: przez pośrednika (Supavisor) default_transaction_read_only nie działa (uwaga kontrolera 11.12.2026)
        cur.execute('set transaction read only')
        ALL = wszystkie(cur)
        ADM = adm(cur)
    touched = touched_f(ADM)
    print(f'Baza: pinezek {len(ALL)}, prywatnych statusów {len(ADM)}')
    wyniki = []
    for plik in a.pliki:
        rows = [x for x in map(normalize, json.loads(Path(plik).read_text(encoding='utf-8'))) if x]
        areas = list(dict.fromkeys(r['obszar'] for r in rows if r['obszar']))
        byAll = {p['id'] for p in ALL}
        inArea = [p for p in ALL if p['obszar'] in areas]
        newIds = {r['id'] for r in rows}
        toDelete = {p['id'] for p in inArea if not touched(p) and p['id'] not in newIds}
        keep = [p for p in ALL if p['id'] not in toDelete]
        handled = Siatka([p for p in keep if touched(p)])
        keepS = Siatka(keep)
        toAdd, pom30, pom15 = [], 0, 0
        for r in rows:
            if r['id'] in byAll:
                continue
            if handled.near(r, 30):
                pom30 += 1
            elif keepS.near(r, 15):
                pom15 += 1
            else:
                toAdd.append(r)
        chron = [p for p in inArea if touched(p) or p.get('przypisany')]
        w = {
            'plik': Path(plik).name, 'obszar': ', '.join(areas),
            'w_bazie_przed': len(inArea), 'w_pliku': len(rows),
            'usuniete': len(toDelete), 'dodane': len(toAdd),
            'bez_zmian': sum(1 for p in inArea if p['id'] in newIds),
            'z_pliku_juz_w_bazie_poza_obszarem': sum(1 for r in rows if r['id'] in byAll) - sum(1 for p in inArea if p['id'] in newIds),
            'pominiete_30m_obsluzone': pom30, 'pominiete_15m_istniejace': pom15,
            'chronione_w_obszarze': len(chron),
            'chronione_zostaja_mimo_braku_w_pliku': sum(1 for p in chron if p['id'] not in newIds),
            'pin_admin_w_obszarze': sum(1 for p in inArea if p['id'] in ADM),
            'przypisane_nieruszone_do_usuniecia': sum(1 for p in inArea if p['id'] in toDelete and p.get('przypisany')),
        }
        w['w_bazie_po'] = w['w_bazie_przed'] - w['usuniete'] + w['dodane']
        wyniki.append(w)
        ALL = keep + [dict(r, status=None, pv=None, notatka=None, ukryta_admin=None, przypisany=None) for r in toAdd]
    kol = ['w_bazie_przed', 'w_pliku', 'usuniete', 'dodane', 'bez_zmian', 'pominiete_30m_obsluzone', 'pominiete_15m_istniejace',
           'chronione_w_obszarze', 'chronione_zostaja_mimo_braku_w_pliku', 'pin_admin_w_obszarze', 'przypisane_nieruszone_do_usuniecia', 'w_bazie_po']
    skr = ['baza_przed', 'plik', 'usun', 'doda', 'bez_zm', 'pom30', 'pom15', 'chron', 'chr_poza', 'pin_adm', 'przyp_usun', 'baza_po']
    print(f'{"obszar":26s} ' + ' '.join(f'{s:>9s}' for s in skr))
    for w in wyniki:
        print(f'{w["obszar"]:26s} ' + ' '.join(f'{w[k]:9d}' for k in kol))
    print(f'{"RAZEM":26s} ' + ' '.join(f'{sum(w[k] for w in wyniki):9d}' for k in kol))
    print(f'Baza po (symulacja): pinezek {len(ALL)}')
    if a.json:
        Path(a.json).write_text(json.dumps({'baza_przed': None, 'wyniki': wyniki, 'pinezek_po': len(ALL)}, ensure_ascii=False, indent=1), encoding='utf-8')


if __name__ == '__main__':
    main()
