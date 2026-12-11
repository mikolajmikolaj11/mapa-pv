r"""Scala strony do oceniania jednego powiatu w jedną: domy (i ich ISTNIEJĄCE oceny) z partii-dodatków
(domyślnie pot_pow14d_X i pot_pow14n_X) przechodzą do partii głównej pot_pow14_X. Zadanie 11.12.2026.

Jak (wszystko albo nic):
  1. obrazki: paski dodatków są KOPIOWANE (nie przenoszone) w koszu 'ocena' pod nowe numery w folderze partii głównej
     (dodatek d: s{max_sp_główna+1+sp}, dodatek n: dalej) – stare paski zostają nietknięte;
  2. baza, jedna transakcja (blokada zapisu tabel ocen na czas transakcji):
     ocena_pinezki: wiersze dodatków wstawione do partii głównej z nowym nr (dalej po głównej: najpierw d, potem n,
     kolejność wewnątrz dodatku bez zmian) i nowym sp; reszta kolumn 1:1; ocena_oceny: każda ocena skopiowana 1:1
     (o, s, kto, czas, powod) pod nową partię; potem stare wiersze ocen i domów dodatków usunięte.
  3. sumy kontrolne w tej samej transakcji (każda niezgodność = ROLLBACK, nic nie zapisane):
     - pins, historia, pin_admin: liczba wierszy i md5 całości bez zmian;
     - wszystkie inne partie (ocena_pinezki, ocena_oceny, ocena_ramki): md5 bez zmian;
     - per powiat: liczba domów i ocen (główna+dodatki) przed = główna po; md5 treści domów (bez partia/nr/sp)
       i md5 ocen (bez partia) przed = po, czyli każda ocena zachowana 1:1;
     - kolejność domów po = główna, potem d, potem n (jak dziś); nr i (sp, si) unikalne;
     - każdy dom ma swój pasek w koszu, a przeniesiony dom ma pasek o tym samym eTag i rozmiarze co przed;
     - dodatki po: 0 domów, 0 ocen; ocena_ramki dla tych partii: 0 (inaczej odmowa).
Bez --zapisz = próba na sucho: obrazki tylko sprawdzane (nic nie kopiowane), transakcja wykonana i COFNIĘTA.

użycie:
  python ocena_scal_partie.py                                  -> lista powiatów z dodatkami i ich stan (nic nie robi)
  python ocena_scal_partie.py --powiaty X Y ... [--raport PLIK]                       -> próba na sucho
  python ocena_scal_partie.py --powiaty X Y ... --kopia KATALOG --zapisz [--raport PLIK]  -> zapis
  --glowna pot_pow14_  --dodatki pot_pow14d_ pot_pow14n_   (domyślne prefiksy)
--kopia: katalog z kopia_tabel.py (ocena_pinezki.csv, ocena_oceny.csv); liczby wierszy muszą zgadzać się z bazą.
"""
import argparse
import csv
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import psycopg  # noqa: E402
from zrzut_schematu import HOSTS, REF, env  # noqa: E402

csv.field_size_limit(10**9)
OUT = []


def say(t=''):
    print(t)
    OUT.append(t)


def polacz():
    pw = env()['SUPABASE_DB_PASSWORD']
    for h in HOSTS:
        try:
            return psycopg.connect(host=h, port=5432, dbname='postgres', user=f'postgres.{REF}', password=pw,
                                   sslmode='require', connect_timeout=15)
        except psycopg.OperationalError:
            continue
    raise SystemExit('Nie udało się połączyć z bazą.')


def q(cur, sql, *a):
    cur.execute(sql, a)
    return cur.fetchall()


def stan_partii(cur, prefiksy):
    """{partia: (domy, oceny, max_nr, max_sp, min_sp, ramki)} dla partii o podanych prefiksach."""
    wz = ' or '.join(['partia like %s'] * len(prefiksy))
    par = [p.replace('_', r'\_') + '%' for p in prefiksy]
    rows = q(cur, f"""select p.partia, p.d, coalesce(o.o,0), p.mx, p.msp, p.minsp, coalesce(r.r,0)
        from (select partia, count(*) d, max(nr) mx, max(sp) msp, min(sp) minsp from ocena_pinezki where {wz} group by 1) p
        left join (select partia, count(*) o from ocena_oceny where {wz} group by 1) o using (partia)
        left join (select partia, count(*) r from ocena_ramki where {wz} group by 1) r using (partia)""",
             *(par * 3))
    return {r[0]: tuple(r[1:]) for r in rows}


def kontrola_chronionych(cur):
    return q(cur, """select (select count(*) from public.pins),
                            (select md5(coalesce(string_agg(p::text, '|' order by p.id), '')) from public.pins p),
                            (select count(*) from public.historia),
                            (select md5(coalesce(string_agg(h::text, '|' order by h.id), '')) from public.historia h),
                            (select count(*) from public.pin_admin),
                            (select md5(coalesce(string_agg(a::text, '|' order by a.pin_id), '')) from public.pin_admin a)""")[0]


def kontrola_innych(cur, dotkniete):
    """md5 wszystkich wierszy tabel ocen poza partiami scalanych powiatów + liczby całości."""
    return q(cur, """select (select md5(coalesce(string_agg(p::text, '|' order by p.partia, p.id), '')) from ocena_pinezki p where not (p.partia = any(%s))),
                            (select md5(coalesce(string_agg(oo::text, '|' order by oo.partia, oo.id), '')) from ocena_oceny oo where not (oo.partia = any(%s))),
                            (select md5(coalesce(string_agg(r::text, '|' order by r.partia, r.id), '')) from ocena_ramki r where not (r.partia = any(%s))),
                            (select count(*) from ocena_pinezki), (select count(*) from ocena_oceny), (select count(*) from ocena_ramki)""",
             dotkniete, dotkniete, dotkniete)[0]


def odcisk_przed(cur, partie):
    """Odcisk powiatu z partii [główna, d, n] (w tej kolejności)."""
    return q(cur, """with x as (select p.*, array_position(%s::text[], p.partia) k from ocena_pinezki p where p.partia = any(%s))
        select count(*),
               md5(coalesce(string_agg((to_jsonb(x) - 'partia' - 'nr' - 'sp' - 'k')::text, '|' order by x.id), '')),
               md5(coalesce(string_agg(x.id, '|' order by x.k, x.nr), '')),
               (select count(*) from ocena_oceny o where o.partia = any(%s)),
               (select md5(coalesce(string_agg((to_jsonb(oo) - 'partia')::text, '|' order by oo.id), '')) from ocena_oceny oo where oo.partia = any(%s)),
               md5(coalesce(string_agg(x.id || ':' || coalesce(so.metadata->>'eTag','BRAK') || ':' || coalesce(so.metadata->>'size','?') || ':' || x.si, '|' order by x.id), ''))
        from x left join storage.objects so on so.bucket_id = 'ocena' and so.name = x.partia || '/s' || lpad(x.sp::text, 3, '0') || '.jpg'""",
             partie, partie, partie, partie)[0]


def odcisk_po(cur, glowna, z_planu=False):
    """z_planu=True (próba na sucho): pasek domu = źródło z plan_obr, jeśli jego cel nie jest jeszcze skopiowany."""
    klucz = ("coalesce((select po.src from plan_obr po where po.dst = x.partia || '/s' || lpad(x.sp::text, 3, '0') || '.jpg'), "
             "x.partia || '/s' || lpad(x.sp::text, 3, '0') || '.jpg')") if z_planu else "x.partia || '/s' || lpad(x.sp::text, 3, '0') || '.jpg'"
    return q(cur, """with x as (select p.* from ocena_pinezki p where p.partia = %s)
        select count(*),
               md5(coalesce(string_agg((to_jsonb(x) - 'partia' - 'nr' - 'sp')::text, '|' order by x.id), '')),
               md5(coalesce(string_agg(x.id, '|' order by x.nr), '')),
               (select count(*) from ocena_oceny o where o.partia = %s),
               (select md5(coalesce(string_agg((to_jsonb(oo) - 'partia')::text, '|' order by oo.id), '')) from ocena_oceny oo where oo.partia = %s),
               md5(coalesce(string_agg(x.id || ':' || coalesce(so.metadata->>'eTag','BRAK') || ':' || coalesce(so.metadata->>'size','?') || ':' || x.si, '|' order by x.id), ''))
        from x left join storage.objects so on so.bucket_id = 'ocena' and so.name = """ + klucz,
             glowna, glowna, glowna)[0]


def plan_powiatu(S, glowna, dodatki):
    """Przesunięcia nr i sp dla każdego dodatku: [(partia_dodatku, off_nr, off_sp)]."""
    _, _, mx, msp, minsp, _ = S[glowna]
    if minsp != 0:
        raise SystemExit(f'{glowna}: sp nie zaczyna się od 0 – przerwane')
    off_nr, off_sp, plan = mx, msp + 1, []
    for d in dodatki:
        if d not in S:
            continue
        _, _, dmx, dmsp, dminsp, _ = S[d]
        if dminsp != 0:
            raise SystemExit(f'{d}: sp nie zaczyna się od 0 – przerwane')
        plan.append((d, off_nr, off_sp))
        off_nr += dmx
        off_sp += dmsp + 1
    return plan


def plan_obrazkow(cur, glowna, plan):
    """Lista (źródło, cel, eTag_źródła, rozmiar_źródła, stan_celu) dla każdego paska dodatków."""
    wynik = []
    for d, _, off_sp in plan:
        for (sp,) in q(cur, 'select distinct sp from ocena_pinezki where partia = %s order by 1', d):
            src = f'{d}/s{sp:03d}.jpg'
            dst = f'{glowna}/s{sp + off_sp:03d}.jpg'
            s = q(cur, "select metadata->>'eTag', metadata->>'size' from storage.objects where bucket_id='ocena' and name=%s", src)
            t = q(cur, "select metadata->>'eTag', metadata->>'size' from storage.objects where bucket_id='ocena' and name=%s", dst)
            if not s:
                raise SystemExit(f'Brak paska źródłowego {src} – przerwane')
            stan = 'brak' if not t else ('taki_sam' if t[0] == s[0] else 'INNY')
            wynik.append((src, dst, s[0][0], s[0][1], stan))
    return wynik


def kopiuj_obrazki(obrazki):
    from test_pin_admin import E, http, login
    tok, _ = login(E['ADMIN_EMAIL'], E['ADMIN_PASSWORD'])
    n = 0
    for src, dst, _, _, stan in obrazki:
        if stan == 'taki_sam':
            continue
        s, d = http('POST', '/storage/v1/object/copy', tok, {'bucketId': 'ocena', 'sourceKey': src, 'destinationKey': dst})
        if s >= 300:
            raise SystemExit(f'Błąd kopiowania {src} -> {dst}: HTTP {s} {d} (baza NIE była zmieniana)')
        n += 1
    return n


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--powiaty', nargs='*')
    ap.add_argument('--glowna', default='pot_pow14_')
    ap.add_argument('--dodatki', nargs='+', default=['pot_pow14d_', 'pot_pow14n_'])
    ap.add_argument('--kopia')
    ap.add_argument('--zapisz', action='store_true')
    ap.add_argument('--raport')
    a = ap.parse_args()

    con = polacz()
    cur = con.cursor()
    S = stan_partii(cur, [a.glowna] + a.dodatki)
    con.rollback()

    if not a.powiaty:
        say('Powiaty z dodatkami (oceny/domy: główna | ' + ' | '.join(a.dodatki) + '):')
        for g in sorted(p for p in S if p.startswith(a.glowna)):
            x = g[len(a.glowna):]
            ps = [g] + [d + x for d in a.dodatki if d + x in S]
            if len(ps) == 1:
                continue
            kon = all(S[p][0] == S[p][1] for p in ps)
            say(f'  {x:22s} ' + ' | '.join(f'{S[p][1]}/{S[p][0]}' if p in S else '-' for p in [g] + [d + x for d in a.dodatki])
                + ('   ZAKOŃCZONY' if kon else ''))
        return

    zle = [x for x in a.powiaty if a.glowna + x not in S]
    if zle:
        raise SystemExit(f'Nie ma partii głównej dla: {zle}')
    if a.zapisz:
        if not a.kopia:
            raise SystemExit('--zapisz wymaga --kopia KATALOG (kopia_tabel.py ... ocena_pinezki ocena_oceny)')
        for t in ('ocena_pinezki', 'ocena_oceny'):
            f = Path(a.kopia) / f'{t}.csv'
            if not f.exists():
                raise SystemExit(f'Brak kopii {f}')
            with open(f, encoding='utf-8', newline='') as fh:
                n = sum(1 for _ in csv.reader(fh)) - 1
            nb = q(cur, f'select count(*) from {t}')[0][0]
            con.rollback()
            if n != nb:
                raise SystemExit(f'Kopia {t} nieaktualna: w kopii {n}, w bazie {nb} – zrób świeżą kopię')
        say(f'Kopia sprawdzona: {a.kopia} (liczby wierszy = baza)')

    PLAN, DOTK = {}, []
    for x in a.powiaty:
        g = a.glowna + x
        dod = [d + x for d in a.dodatki]
        for p in [g] + dod:
            if p in S and S[p][5]:
                raise SystemExit(f'{p}: ma wiersze w ocena_ramki – takiej partii ten skrypt nie scala')
        PLAN[x] = (g, [p for p in dod if p in S], plan_powiatu(S, g, dod))
        DOTK += [g] + [p for p in dod if p in S]

    # obrazki: plan + stan celów
    OBR = {}
    for x, (g, _, plan) in PLAN.items():
        OBR[x] = plan_obrazkow(cur, g, plan)
    con.rollback()
    inne = [o for x in OBR for o in OBR[x] if o[4] == 'INNY']
    if inne:
        raise SystemExit(f'W folderze partii głównej są już INNE pliki pod docelowymi nazwami: {[(o[1]) for o in inne][:10]} – przerwane')

    say(f'{"ZAPIS" if a.zapisz else "PRÓBA NA SUCHO"} – scalenie stron: {a.glowna}X <- ' + ', '.join(d + 'X' for d in a.dodatki))
    say(f'Powiatów: {len(PLAN)}: {", ".join(PLAN)}')
    n_obr = sum(len(v) for v in OBR.values())
    juz = sum(1 for v in OBR.values() for o in v if o[4] == 'taki_sam')
    if a.zapisz:
        k = kopiuj_obrazki([o for v in OBR.values() for o in v])
        say(f'Obrazki: skopiowano {k}, już były identyczne {juz}, razem {n_obr} pasków (stare paski zostają)')
        OBR = {x: plan_obrazkow(cur, PLAN[x][0], PLAN[x][2]) for x in PLAN}
        con.rollback()
        zle = [o for v in OBR.values() for o in v if o[4] != 'taki_sam']
        if zle:
            raise SystemExit(f'Po kopiowaniu {len(zle)} pasków nie zgadza się (np. {zle[0]}) – baza NIE była zmieniana')
        say('Obrazki po kopiowaniu: wszystkie cele mają eTag i rozmiar źródła ✔')
    else:
        say(f'Obrazki: do skopiowania {n_obr - juz} pasków (cel wolny), już identycznych {juz}; '
            'w próbie nic nie kopiowano – odcisk pasków po scaleniu liczony wg planu')

    # ---------- transakcja ----------
    cur.execute("set local lock_timeout = '15s'")
    cur.execute('lock table ocena_pinezki, ocena_oceny, ocena_ramki in exclusive mode')
    S2 = stan_partii(cur, [a.glowna] + a.dodatki)
    for p in DOTK:
        if S2.get(p) != S.get(p):
            con.rollback()
            raise SystemExit(f'{p}: stan zmienił się od planu ({S.get(p)} -> {S2.get(p)}) – uruchom ponownie')
    CH0 = kontrola_chronionych(cur)
    IN0 = kontrola_innych(cur, DOTK)
    ODC0 = {x: odcisk_przed(cur, [g] + dod) for x, (g, dod, _) in PLAN.items()}

    kol_p = [r[0] for r in q(cur, """select column_name from information_schema.columns
        where table_schema='public' and table_name='ocena_pinezki' order by ordinal_position""")]
    kol_o = [r[0] for r in q(cur, """select column_name from information_schema.columns
        where table_schema='public' and table_name='ocena_oceny' order by ordinal_position""")]
    cur.execute('create temp table plan_obr (src text, dst text) on commit drop')
    for v in OBR.values():
        for o in v:
            if o[4] == 'brak':
                cur.execute('insert into plan_obr values (%s,%s)', (o[0], o[1]))
    cur.execute('create temp table mapa_scal (stara text, nowa text, off_nr int, off_sp int) on commit drop')
    for x, (g, _, plan) in PLAN.items():
        for d, off_nr, off_sp in plan:
            cur.execute('insert into mapa_scal values (%s,%s,%s,%s)', (d, g, off_nr, off_sp))
    sel_p = ', '.join('m.nowa' if c == 'partia' else 'p.nr + m.off_nr' if c == 'nr' else 'p.sp + m.off_sp' if c == 'sp'
                      else f'p.{c}' for c in kol_p)
    cur.execute(f'insert into ocena_pinezki ({", ".join(kol_p)}) select {sel_p} from ocena_pinezki p join mapa_scal m on m.stara = p.partia')
    n_ins_p = cur.rowcount
    sel_o = ', '.join('m.nowa' if c == 'partia' else f'o.{c}' for c in kol_o)
    cur.execute(f'insert into ocena_oceny ({", ".join(kol_o)}) select {sel_o} from ocena_oceny o join mapa_scal m on m.stara = o.partia')
    n_ins_o = cur.rowcount
    cur.execute('delete from ocena_oceny o using mapa_scal m where o.partia = m.stara')
    n_del_o = cur.rowcount
    cur.execute('delete from ocena_pinezki p using mapa_scal m where p.partia = m.stara')
    n_del_p = cur.rowcount

    CH1 = kontrola_chronionych(cur)
    IN1 = kontrola_innych(cur, DOTK)
    bledy = []
    if CH0 != CH1:
        bledy.append('pins/historia/pin_admin ZMIENIONE')
    if IN0 != IN1:
        bledy.append(f'inne partie lub liczby całości zmienione: {IN0} -> {IN1}')
    if (n_ins_p, n_ins_o) != (n_del_p, n_del_o):
        bledy.append(f'wstawione {n_ins_p}/{n_ins_o} != usunięte {n_del_p}/{n_del_o}')

    say('')
    say('powiat                 | główna dom/oc | d dom/oc | n dom/oc | PRZED razem dom/oc | PO dom/oc | nieocenione po | paski +  | sumy kontrolne')
    tot = [0, 0, 0, 0]
    for x, (g, dod, plan) in PLAN.items():
        po = odcisk_po(cur, g, z_planu=not a.zapisz)
        dup = q(cur, """select (select count(*) - count(distinct nr) from ocena_pinezki where partia=%s),
                               (select count(*) - count(distinct (sp, si)) from ocena_pinezki where partia=%s),
                               (select count(*) from ocena_pinezki where partia = any(%s)),
                               (select count(*) from ocena_oceny where partia = any(%s))""", g, g, dod, dod)[0]
        przed = ODC0[x]
        ok_img = po[5] == przed[5]   # próba: paski przeniesionych domów czytane z kluczy źródłowych wg planu (tabela plan_obr)
        spr = {
            'domy': przed[0] == po[0], 'treść domów': przed[1] == po[1], 'kolejność': przed[2] == po[2],
            'oceny': przed[3] == po[3], 'oceny 1:1': przed[4] == po[4], 'paski': ok_img,
            'nr/sp unikalne': dup[0] == 0 and dup[1] == 0, 'dodatki puste': dup[2] == 0 and dup[3] == 0,
        }
        zle = [k for k, v in spr.items() if not v]
        if zle:
            bledy.append(f'{x}: {", ".join(zle)}')
        st = {p: S[p] for p in [g] + dod}
        dd = lambda p: f'{st[p][0]}/{st[p][1]}' if p in st else '-'   # noqa: E731
        dlist = [d + x for d in a.dodatki]
        say(f'{x:22s} | {st[g][0]:>5}/{st[g][1]:<6} | {dd(dlist[0]):>8} | {dd(dlist[1]) if len(dlist) > 1 else "-":>8} | '
            f'{przed[0]:>9}/{przed[3]:<8} | {po[0]:>4}/{po[3]:<4} | {po[0] - po[3]:>14} | {len(OBR[x]):>7}  | '
            + ('OK' if not zle else 'BŁĄD: ' + ', '.join(zle)))
        tot = [tot[0] + przed[0], tot[1] + przed[3], tot[2] + po[0], tot[3] + po[3]]
    say(f'{"RAZEM":22s}   przed: domów {tot[0]}, ocen {tot[1]}   po: domów {tot[2]}, ocen {tot[3]}')
    say(f'Wiersze: ocena_pinezki przeniesione {n_ins_p} (wstawione = usunięte {n_del_p}), ocena_oceny przeniesione {n_ins_o} (= usunięte {n_del_o})')
    say(f'Całość: ocena_pinezki {IN0[3]} -> {IN1[3]}, ocena_oceny {IN0[4]} -> {IN1[4]}, ocena_ramki {IN0[5]} -> {IN1[5]}; inne partie md5 bez zmian: {IN0[:3] == IN1[:3]}')
    say(f'pins {CH0[0]} -> {CH1[0]}, historia {CH0[2]} -> {CH1[2]}, pin_admin {CH0[4]} -> {CH1[4]}; md5 identyczne: {CH0 == CH1}')
    S3 = stan_partii(cur, [a.glowna] + a.dodatki)
    say(f'Partii {a.glowna}*/dodatków w bazie: przed {len(S)}, po {len(S3)} (usunięte nazwy: {len(set(S) - set(S3))})')
    for x, (g, dod, plan) in PLAN.items():
        say(f'  {x}: ' + '; '.join(f'{d} -> {g}: nr +{on}, sp +{osp}' for d, on, osp in plan))

    if bledy:
        con.rollback()
        say('BŁĘDY: ' + ' | '.join(bledy))
        say('Wszystko COFNIĘTE – nic nie zapisano w bazie.')
        zapisz_raport(a)
        raise SystemExit(1)
    if a.zapisz:
        con.commit()
        say('ZAPISANO w bazie (wszystkie sumy kontrolne zgodne).')
        c2 = polacz()
        k2 = c2.cursor()
        k2.execute('set transaction read only')
        po_ok = all(odcisk_po(k2, g) == ODC0[x] for x, (g, _, _) in PLAN.items())
        ch_ok = kontrola_chronionych(k2) == CH0
        say(f'Sprawdzenie po zapisie (nowe połączenie): odciski powiatów zgodne: {po_ok}; pins/historia/pin_admin bez zmian: {ch_ok}')
        c2.rollback()
    else:
        con.rollback()
        say('PRÓBA NA SUCHO – wszystkie sumy kontrolne zgodne; transakcja COFNIĘTA, nic nie zapisano, obrazków nie kopiowano.')
    zapisz_raport(a)


def zapisz_raport(a):
    if a.raport:
        Path(a.raport).write_text('\n'.join(OUT) + '\n', encoding='utf-8')
        print(f'(raport: {a.raport})')


if __name__ == '__main__':
    main()
