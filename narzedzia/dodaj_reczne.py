"""Dodanie pinezek ręcznych (zrodlo='reczne', pv='jest') ze statusem administratora – jedna transakcja.

Dwa warianty (wg pól w pliku):
  • "status": "potencjal"  – jak przycisk „Potencjał” na karcie domu: pins.status='potencjal', BEZ wiersza pin_admin;
    RLS pins_select ukrywa dom przed menedżerem i handlowcem (widzi go tylko administrator);
  • "status_admin"/"pv_admin" – prywatny status w pin_admin (zespół nadal widzi dom).
Zapis idzie „jako administrator” (auth.uid() = konto admina w transakcji), więc triggery robią to samo co aplikacja:
autor_statusu i zmienil = admin, historia: „dodano” (Dodano dom ręcznie) + „status” (→ potencjal), user_id = admin.
Test RLS (w punkcie zapisu, cofany): jako handlowiec testowy (HANDLOWIEC_EMAIL z .env) dodanych domów nie widać,
także gdy są mu przypisane (kontrola: po zdjęciu statusu widać wszystkie); jako admin widać wszystkie.

Po co: domy ocenione na /ocena/ jako „Jest PV + potencjał”, które nie mają pinezki na mapie
(model ich nie wskazał). Wzór: zmien_obszar.py / wgraj_powiaty.py.

Dwa kroki:
  1) przygotowanie (tylko odczyt bazy): z tabeli ocena_pinezki bierze środek domu (lat/lon z BDOT), adres,
     miejscowość, gminę i kod powiatu `t`; etykietę `obszar` z wojewodztwa/*/powiaty_WW.json (pole „label”).
       dodaj_reczne.py --przygotuj LISTA.txt --wyjscie PLIK.json
     LISTA.txt: wiersze „partia;id” (nagłówek i # pomijane).
  2) dodanie (domyślnie próba na sucho – na końcu cofa; z --zapisz zapisuje):
       dodaj_reczne.py --plik PLIK.json [--zapisz]

Sprawdzenia (każde niespełnione → dom pominięty albo STOP):
  • id = d{round(lat*1e5)}_{round(lon*1e5)} zgodne z lat/lon; id nie istnieje w pins (inaczej STOP);
  • brak pinezki w 15 m i pinezki „z działaniem” w 30 m (te same promienie co „Aktualizuj powiat”) – inaczej pominięty;
  • etykieta obszaru: ile pinezek ma ją w bazie i jaka etykieta przeważa w promieniu 3 km (ostrzeżenie, gdy inna).
Sumy kontrolne (muszą być identyczne przed i po, inaczej wszystko cofnięte):
  • pins – md5 wszystkich wierszy oprócz dodanych; liczba = przed + dodane;
  • historia – md5 wierszy oprócz wpisów dodanych pinezek; nowe wpisy tylko „dodano” (trigger pv_historia_zapis);
  • pin_admin – md5 wierszy oprócz dodanych; ocena_pinezki, ocena_oceny – md5 całych tabel;
  • dodane wiersze pins i pin_admin odczytane z bazy = plik.
"""
import argparse
import json
import math
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from wgraj_powiaty import polacz, dist, js_round, env  # noqa: E402

WOJ = Path(r'C:\MapaPV\wojewodztwa')
PIN_COLS = ['id', 'adres', 'miejscowosc', 'gmina', 'lat', 'lon', 'zrodlo', 'pewnosc', 'wynik', 'obszar', 'pv']

SUMY = {
    'pins_bez_dodanych': "select count(*)::text || ':' || md5(coalesce(string_agg(p::text, '|' order by p.id), '')) "
                         "from public.pins p where not (p.id = any(%(ids)s))",
    'historia_bez_dodanych': "select count(*)::text || ':' || md5(coalesce(string_agg(h::text, '|' order by h.id), '')) "
                             "from public.historia h where not (h.pin_id = any(%(ids)s))",
    'pin_admin_bez_dodanych': "select count(*)::text || ':' || md5(coalesce(string_agg(a::text, '|' order by a.pin_id), '')) "
                              "from public.pin_admin a where not (a.pin_id = any(%(ids)s))",
    'ocena_pinezki': "select count(*)::text || ':' || md5(coalesce(string_agg(o::text, '|' order by o.partia, o.id), '')) from public.ocena_pinezki o",
    'ocena_oceny': "select count(*)::text || ':' || md5(coalesce(string_agg(o::text, '|' order by o.partia, o.id), '')) from public.ocena_oceny o",
}


def etykiety():
    m = {}
    for f in WOJ.glob('*/powiaty_*.json'):
        for r in json.loads(f.read_text(encoding='utf-8')):
            m[r['T']] = r['label']
    return m


def przygotuj(lista, wyjscie):
    pary = []
    for w in Path(lista).read_text(encoding='utf-8').splitlines():
        w = w.strip()
        if not w or w.startswith('#') or w.lower().startswith('partia'):
            continue
        p, i = [x.strip() for x in w.split(';')[:2]]
        pary.append((p, i))
    lab = etykiety()
    con = polacz()
    out = []
    with con:
        cur = con.cursor()
        cur.execute('set transaction read only')
        for p, i in pary:
            cur.execute("""select o.lat, o.lon, o.adres, o.miejscowosc, o.gmina, o.t, e.o, e.s
                           from public.ocena_pinezki o left join public.ocena_oceny e using (partia, id)
                           where o.partia = %s and o.id = %s""", (p, i))
            r = cur.fetchone()
            if not r:
                raise SystemExit(f'STOP: brak {p};{i} w ocena_pinezki')
            lat, lon, adres, miejsc, gmina, t, ocena, s = r
            if (ocena, s) != ('jest', 'potencjal'):
                raise SystemExit(f'STOP: {p};{i} ma ocenę {ocena}/{s}, a nie jest/potencjal')
            if t not in lab:
                raise SystemExit(f'STOP: {p};{i}: kod powiatu {t} nie ma etykiety w powiaty_WW.json')
            out.append({'id': i, 'adres': adres, 'miejscowosc': miejsc, 'gmina': gmina, 'lat': lat, 'lon': lon,
                        'zrodlo': 'reczne', 'pewnosc': None, 'wynik': None, 'obszar': lab[t], 'pv': 'jest',
                        'status_admin': 'potencjal', 'pv_admin': 'jest', '_partia': p, '_t': t})
        con.rollback()
    Path(wyjscie).write_text(json.dumps(out, ensure_ascii=False, indent=1), encoding='utf-8')
    print(f'Zapisano {len(out)} domów do {wyjscie}')


def sumy(cur, ids):
    w = {}
    for k, q in SUMY.items():
        cur.execute(q, {'ids': ids})
        w[k] = cur.fetchone()[0]
    return w


def okolica(cur, r, m=200):
    dlat = m / 111320
    dlon = m / (111320 * math.cos(math.radians(r['lat'])))
    cur.execute("""select p.id, p.lat, p.lon, p.obszar, p.adres, p.zrodlo,
                     (p.status is not null or p.pv is not null or coalesce(p.notatka, '') <> '' or p.zrodlo = 'reczne'
                      or p.ukryta_admin or a.status is not null or p.przypisany is not null) as dzialanie
                   from public.pins p left join public.pin_admin a on a.pin_id = p.id
                   where p.lat between %s and %s and p.lon between %s and %s""",
                (r['lat'] - dlat, r['lat'] + dlat, r['lon'] - dlon, r['lon'] + dlon))
    w = [dict(zip(['id', 'lat', 'lon', 'obszar', 'adres', 'zrodlo', 'dzialanie'], x)) for x in cur.fetchall()]
    for x in w:
        x['d'] = dist(r, x)
    return sorted(w, key=lambda x: x['d'])


def obszar_okolicy(cur, r, km=3):
    dlat = km * 1000 / 111320
    dlon = km * 1000 / (111320 * math.cos(math.radians(r['lat'])))
    cur.execute("""select obszar, count(*) from public.pins where lat between %s and %s and lon between %s and %s
                   group by obszar order by 2 desc""", (r['lat'] - dlat, r['lat'] + dlat, r['lon'] - dlon, r['lon'] + dlon))
    return cur.fetchall()


def jako(cur, uid):
    """auth.uid() = uid do końca transakcji (jak zapytanie z aplikacji zalogowanego użytkownika)."""
    cur.execute("select set_config('request.jwt.claims', %s, true)",
                (json.dumps({'sub': str(uid), 'role': 'authenticated'}),))


def test_rls(cur, ids, han_email, admin_id):
    """W punkcie zapisu (cofany): co widzi handlowiec i admin przez politykę pins_select. Zwraca listę błędów."""
    cur.execute('select id, rola, zablokowany from public.profiles where lower(email) = lower(%s)', (han_email,))
    h = cur.fetchall()
    if len(h) != 1 or h[0][1] != 'handlowiec' or h[0][2]:
        return [f'konto testowe handlowca nie znalezione / nie jest aktywnym handlowcem: {[(x[1], x[2]) for x in h]}']
    han_id = h[0][0]
    n = len(ids)
    bledy = []

    def widzi(uid):
        jako(cur, uid)
        cur.execute('set local role authenticated')
        cur.execute('select count(*) from public.pins where id = any(%s)', (ids,))
        k = cur.fetchone()[0]
        cur.execute('reset role')
        return k

    cur.execute('savepoint rls')
    try:
        k1 = widzi(han_id)                                   # domy jak do zapisu
        cur.execute("select set_config('request.jwt.claims', '', true)")   # bez tożsamości – strażnik nie blokuje (cofane)
        cur.execute('update public.pins set przypisany = %s where id = any(%s)', (han_id, ids))
        k2 = widzi(han_id)                                   # przypisane do niego – warunek terenu spełniony
        cur.execute("select set_config('request.jwt.claims', '', true)")
        cur.execute('update public.pins set status = null where id = any(%s)', (ids,))
        k3 = widzi(han_id)                                   # kontrola: przypisane, bez statusu → muszą być widoczne
        cur.execute('rollback to savepoint rls')
        k4 = widzi(admin_id)
        print('\nTest RLS (polityka pins_select, w transakcji, cofnięty):')
        print(f'  handlowiec testowy, domy jak do zapisu:              widzi {k1} z {n}  (oczekiwane 0)')
        print(f'  handlowiec, domy przypisane do niego:                widzi {k2} z {n}  (oczekiwane 0)')
        print(f'  kontrola: przypisane do niego i BEZ statusu:         widzi {k3} z {n}  (oczekiwane {n})')
        print(f'  administrator:                                       widzi {k4} z {n}  (oczekiwane {n})')
        if (k1, k2, k3, k4) != (0, 0, n, n):
            bledy.append(f'test RLS nie przeszedł: {(k1, k2, k3, k4)}')
    finally:
        cur.execute('rollback to savepoint rls')
        cur.execute('release savepoint rls')
        cur.execute('reset role')
        jako(cur, admin_id)
    return bledy


def dodaj(plik, zapisz):
    rows = json.loads(Path(plik).read_text(encoding='utf-8'))
    for r in rows:
        if r.get('status') not in (None, 'potencjal'):
            raise SystemExit(f'STOP: {r["id"]}: status {r.get("status")!r} – narzędzie dodaje tylko „potencjal”')
        if r.get('status') and r.get('status_admin'):
            raise SystemExit(f'STOP: {r["id"]}: albo status (pins), albo status_admin (pin_admin), nie oba')
    con = polacz()
    with con:
        cur = con.cursor()
        cur.execute("select id from public.profiles where rola = 'admin' and not zablokowany")
        adm_ids = [x[0] for x in cur.fetchall()]
        if len(adm_ids) != 1:
            con.rollback()
            raise SystemExit(f'STOP: oczekiwano jednego konta administratora, jest {len(adm_ids)}')
        admin_id = adm_ids[0]
        jako(cur, admin_id)
        cur.execute('select auth.uid()')
        if cur.fetchone()[0] != admin_id:
            con.rollback()
            raise SystemExit('STOP: nie udało się ustawić auth.uid() na konto administratora')
        print('Zapis jako administrator (auth.uid() w transakcji) – jak kliknięcie w aplikacji.')
        if zapisz:
            cur.execute('lock table public.pins, public.pin_admin in share row exclusive mode')
        wszystkie_ids = [r['id'] for r in rows]
        cur.execute('select id from public.pins where id = any(%s)', (wszystkie_ids,))
        juz = [x[0] for x in cur.fetchall()]
        if juz:
            con.rollback()
            raise SystemExit(f'STOP: te id już są w pins: {juz}')
        cur.execute('select pin_id from public.pin_admin where pin_id = any(%s)', (wszystkie_ids,))
        if cur.fetchall():
            con.rollback()
            raise SystemExit('STOP: pin_admin ma już wiersze dla tych id')
        cur.execute('select count(*) from public.pins'); n_pins = cur.fetchone()[0]
        cur.execute('select count(*) from public.historia'); n_hist = cur.fetchone()[0]
        cur.execute('select count(*) from public.pin_admin'); n_adm = cur.fetchone()[0]
        print(f'Przed: pinezek {n_pins}, wpisów historii {n_hist}, prywatnych statusów {n_adm}\n')

        dodac, pominiete = [], []
        print(f'{"partia":12s} {"id":18s} {"adres":30s} {"obszar":34s} {"w bazie z tą etyk.":>18s}  najbliższa pinezka')
        for r in rows:
            # id z partii liczone ze środka domu w pełnej dokładności; lat/lon w ocena_pinezki ma 6 miejsc po przecinku,
            # więc na połówkach zaokrąglenie może różnić się o 1 w ostatniej cyfrze – dopuszczamy ±1
            oczek = f'd{js_round(r["lat"] * 1e5)}_{js_round(r["lon"] * 1e5)}'
            try:
                a_, b_ = (int(x) for x in r['id'][1:].split('_'))
                zgodne = abs(a_ - js_round(r['lat'] * 1e5)) <= 1 and abs(b_ - js_round(r['lon'] * 1e5)) <= 1
            except ValueError:
                zgodne = False
            if not zgodne:
                con.rollback()
                raise SystemExit(f'STOP: id {r["id"]} niezgodne z lat/lon ({oczek})')
            ok = okolica(cur, r)
            cur.execute('select count(*) from public.pins where obszar = %s', (r['obszar'],))
            n_ob = cur.fetchone()[0]
            ob3 = obszar_okolicy(cur, r)
            near = (f'{ok[0]["d"]:.0f} m ({ok[0]["id"]}, {ok[0]["adres"]}, {"z działaniem" if ok[0]["dzialanie"] else "bez działania"})'
                    if ok else '> 200 m')
            print(f'{r.get("_partia", ""):12s} {r["id"]:18s} {str(r["adres"]):30s} {r["obszar"]:34s} {n_ob:18d}  {near}')
            uw = []
            if ob3 and ob3[0][0] != r['obszar']:
                uw.append(f'w promieniu 3 km przeważa etykieta „{ob3[0][0]}” ({ob3[0][1]} pinezek): {ob3[:3]}')
            if n_ob == 0:
                uw.append('tej etykiety nie ma jeszcze w bazie (powiat niewgrany)')
            blisko15 = [x for x in ok if x['d'] < 15]
            blisko30 = [x for x in ok if x['d'] < 30 and x['dzialanie']]
            if blisko15 or blisko30:
                x = (blisko15 or blisko30)[0]
                pominiete.append((r, f'pinezka {x["id"]} ({x["adres"]}) w {x["d"]:.1f} m – może to ten sam dom pod innym id'))
                uw.append('POMINIĘTY: ' + pominiete[-1][1])
            else:
                dodac.append(r)
            for u in uw:
                print(f'{"":31s}  ! {u}')

        ids = [r['id'] for r in dodac]
        przed = sumy(cur, ids)
        print('\nSumy kontrolne przed:')
        for k, v in przed.items():
            print(f'  {k:24s} {v}')

        cols = PIN_COLS + ['status']
        cur.executemany(f'insert into public.pins ({", ".join(cols)}) values ({", ".join(["%s"] * len(cols))})',
                        [tuple(r.get(c) for c in cols) for r in dodac])
        z_adm = [r for r in dodac if r.get('status_admin')]
        cur.executemany('insert into public.pin_admin (pin_id, status, pv) values (%s, %s, %s)',
                        [(r['id'], r['status_admin'], r['pv_admin']) for r in z_adm])

        z_st = [r['id'] for r in dodac if r.get('status')]
        bledy = test_rls(cur, z_st, env()['HANDLOWIEC_EMAIL'], admin_id) if z_st else []

        po = sumy(cur, ids)
        bledy += [f'suma „{k}” inna po zmianie' for k in przed if przed[k] != po[k]]
        cur.execute('select count(*) from public.pins'); n_pins2 = cur.fetchone()[0]
        cur.execute('select count(*) from public.historia'); n_hist2 = cur.fetchone()[0]
        cur.execute('select count(*) from public.pin_admin'); n_adm2 = cur.fetchone()[0]
        if (n_pins2, n_adm2, n_hist2) != (n_pins + len(dodac), n_adm + len(z_adm), n_hist + len(dodac) + len(z_st)):
            bledy.append('liczby pins / pin_admin / historia po zmianie niezgodne')
        cur.execute('select pin_id, rodzaj, opis, status_przed, status_po, user_id from public.historia '
                    'where pin_id = any(%s)', (ids,))
        hist = cur.fetchall()
        oczek_h = [(r['id'], 'dodano', 'Dodano dom ręcznie', None, None, admin_id) for r in dodac] + \
                  [(r['id'], 'status', None, None, r['status'], admin_id) for r in dodac if r.get('status')]
        if sorted(hist, key=lambda h: (h[0], h[1])) != sorted(oczek_h, key=lambda h: (h[0], h[1])):
            bledy.append(f'nieoczekiwane wpisy historii: {hist}')
        n_hd = sum(1 for h in hist if h[1] == 'dodano')
        n_hs = sum(1 for h in hist if h[1] == 'status')
        cur.execute(f'select {", ".join(PIN_COLS)}, status, notatka, ukryta_admin, przypisany, autor_statusu, zmienil '
                    'from public.pins where id = any(%s) order by id', (ids,))
        for x in cur.fetchall():
            d = dict(zip(PIN_COLS + ['status', 'notatka', 'ukryta_admin', 'przypisany', 'autor_statusu', 'zmienil'], x))
            r = next(y for y in dodac if y['id'] == d['id'])
            if any(d[c] != r[c] for c in PIN_COLS) or d['status'] != r.get('status') or d['notatka'] \
                    or d['ukryta_admin'] or d['przypisany'] \
                    or d['autor_statusu'] != (admin_id if r.get('status') else None) or d['zmienil'] != admin_id:
                bledy.append(f'wiersz pins {d["id"]} niezgodny z plikiem')
        cur.execute('select pin_id, status, pv from public.pin_admin where pin_id = any(%s)', (ids,))
        adm = {x[0]: (x[1], x[2]) for x in cur.fetchall()}
        for r in dodac:
            if adm.get(r['id']) != ((r['status_admin'], r['pv_admin']) if r.get('status_admin') else None):
                bledy.append(f'pin_admin {r["id"]} niezgodny z plikiem')

        print(f'\nDodano (w transakcji): pinezek {len(dodac)} (w tym pins.status=potencjal: {len(z_st)}), '
              f'prywatnych statusów pin_admin {len(z_adm)}, wpisów historii „dodano” {n_hd}, „status” {n_hs}; '
              f'pominięto {len(pominiete)}')
        print(f'Po: pinezek {n_pins2}, wpisów historii {n_hist2}, prywatnych statusów {n_adm2}')
        if bledy:
            con.rollback()
            raise SystemExit('UWAGA – WSZYSTKO COFNIĘTE:\n  ' + '\n  '.join(bledy))
        print('Sumy kontrolne po: identyczne ✔ (pins bez dodanych – w tym wszystkie z działaniem użytkownika, historia bez dodanych, '
              'pin_admin bez dodanych, ocena_pinezki, ocena_oceny)')
        print('Dodane wiersze pins i pin_admin zgodne z plikiem ✔ '
              '(autor_statusu i zmienil = administrator, wpisy historii z user_id administratora)')
        print('Lista id dodanych: ' + ', '.join(sorted(ids)))
        if zapisz:
            con.commit()
            print('ZAPISANO w bazie.')
        else:
            con.rollback()
            print('PRÓBA NA SUCHO – cofnięto, nic nie zapisano. Dodaj --zapisz, żeby zapisać.')


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    ap = argparse.ArgumentParser()
    ap.add_argument('--przygotuj', metavar='LISTA')
    ap.add_argument('--wyjscie')
    ap.add_argument('--plik')
    ap.add_argument('--zapisz', action='store_true')
    a = ap.parse_args()
    if a.przygotuj:
        przygotuj(a.przygotuj, a.wyjscie)
    elif a.plik:
        dodaj(a.plik, a.zapisz)
    else:
        ap.error('podaj --przygotuj LISTA --wyjscie PLIK albo --plik PLIK')


if __name__ == '__main__':
    main()
