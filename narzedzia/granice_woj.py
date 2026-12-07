"""Buduje lekki plik granic 16 województw do mapy aplikacji: aplikacja/granice_woj.json.

Źródło: repozytorium ppatrzyk/polska-geojson (licencja MIT; dane z PRG GUGiK – dane bez opłat),
plik wojewodztwa/wojewodztwa-medium.geojson, przypięty do commitu 74a22f9 (pobierany przez cdn.jsdelivr.net,
nie z serwerów GUGiK).

Co robi (bez dodatkowych bibliotek – tylko pyproj):
- przelicza punkty do PUWG 1992 (EPSG:2180, metry – układ mapy w app.js),
- dzieli obwody na odcinki wspólne dla dwóch województw i zewnętrzne; każdy wspólny odcinek zapisuje RAZ
  (granica nie jest rysowana podwójnie, a sąsiednie województwa po uproszczeniu nie rozjeżdżają się),
- upraszcza każdą linię algorytmem Douglasa-Peuckera (domyślnie 150 m, końce linii zostają),
- zapisuje współrzędne [lat, lon] z 4 miejscami po przecinku (ok. 10 m) + punkt podpisu każdego województwa.

Użycie: granice_woj.py [--zrodlo plik.geojson] [--tolerancja 150] [--wynik ../granice_woj.json]
"""
import argparse
import json
import math
import urllib.request
from pathlib import Path

from pyproj import Transformer

URL = ('https://cdn.jsdelivr.net/gh/ppatrzyk/polska-geojson@74a22f97cf822aa1cb49802c1700ccb8b6340eca/'
       'wojewodztwa/wojewodztwa-medium.geojson')
DO92 = Transformer.from_crs(4326, 2180, always_xy=True)
Z92 = Transformer.from_crs(2180, 4326, always_xy=True)


def dp(pts, tol):
    """Douglas-Peucker (iteracyjnie), pts – lista (x, y) w metrach; końce zostają."""
    if len(pts) < 3:
        return pts
    keep = [False] * len(pts)
    keep[0] = keep[-1] = True
    stack = [(0, len(pts) - 1)]
    while stack:
        a, b = stack.pop()
        (x1, y1), (x2, y2) = pts[a], pts[b]
        dx, dy = x2 - x1, y2 - y1
        L = math.hypot(dx, dy)
        best, bi = -1.0, -1
        for i in range(a + 1, b):
            x, y = pts[i]
            d = abs(dy * (x - x1) - dx * (y - y1)) / L if L else math.hypot(x - x1, y - y1)
            if d > best:
                best, bi = d, i
        if best > tol:
            keep[bi] = True
            stack += [(a, bi), (bi, b)]
    return [p for p, k in zip(pts, keep) if k]


def obwody(geom):
    polys = geom['coordinates'] if geom['type'] == 'MultiPolygon' else [geom['coordinates']]
    return [ring for poly in polys for ring in poly], [poly[0] for poly in polys]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--zrodlo')
    ap.add_argument('--tolerancja', type=float, default=150.0)
    ap.add_argument('--wynik', default=str(Path(__file__).resolve().parent.parent / 'granice_woj.json'))
    a = ap.parse_args()
    if a.zrodlo:
        src = json.loads(Path(a.zrodlo).read_text(encoding='utf-8'))
    else:
        with urllib.request.urlopen(URL, timeout=60) as r:
            src = json.load(r)
    feats = src['features']
    assert len(feats) == 16, len(feats)

    # klucz punktu = współrzędne źródłowe (wspólne granice mają w źródle te same wierzchołki)
    key = lambda p: (round(p[0], 7), round(p[1], 7))
    seg_owner = {}   # odcinek -> zbiór województw
    rings_all = []   # (indeks województwa, obwód)
    labels = []
    for i, f in enumerate(feats):
        rings, outers = obwody(f['geometry'])
        for ring in rings:
            rings_all.append((i, ring))
            for p, q in zip(ring, ring[1:]):
                s = frozenset((key(p), key(q)))
                seg_owner.setdefault(s, set()).add(i)
        # punkt podpisu: środek ciężkości największego obwodu zewnętrznego (w metrach)
        best = None
        for ring in outers:
            xy = [DO92.transform(x, y) for x, y in ring]
            A = cx = cy = 0.0
            for (x1, y1), (x2, y2) in zip(xy, xy[1:]):
                c = x1 * y2 - x2 * y1
                A += c; cx += (x1 + x2) * c; cy += (y1 + y2) * c
            if A and (best is None or abs(A) > abs(best[0])):
                best = (A, cx / (3 * A), cy / (3 * A))
        lon, lat = Z92.transform(best[1], best[2])
        labels.append({'n': f['properties']['nazwa'], 'p': [round(lat, 4), round(lon, 4)]})

    # podział obwodów na ciągi odcinków o tym samym zbiorze właścicieli; wspólne zapisujemy raz
    done, lines = set(), []
    for i, ring in rings_all:
        segs = list(zip(ring, ring[1:]))
        if not segs:
            continue
        own = [frozenset(seg_owner[frozenset((key(p), key(q)))]) for p, q in segs]
        # zaczynamy od miejsca zmiany właścicieli (żeby nie ciąć linii w środku)
        start = next((k for k in range(len(segs)) if own[k] != own[k - 1]), 0)
        segs, own = segs[start:] + segs[:start], own[start:] + own[:start]
        cur, cur_own = [], None
        def flush():
            if cur:
                lines.append(cur[:])
        for (p, q), o in zip(segs, own):
            s = frozenset((key(p), key(q)))
            if s in done:
                flush(); cur.clear(); cur_own = None
                continue
            done.add(s)
            if o != cur_own and cur:
                flush(); cur.clear()
            if not cur:
                cur.append(p)
            cur.append(q)
            cur_own = o
        flush()

    out_lines, npts0, npts1 = [], 0, 0
    for ln in lines:
        xy = [DO92.transform(x, y) for x, y in ln]
        npts0 += len(xy)
        s = dp(xy, a.tolerancja)
        npts1 += len(s)
        ll = []
        for x, y in s:
            lon, lat = Z92.transform(x, y)
            pt = [round(lat, 4), round(lon, 4)]
            if not ll or ll[-1] != pt:
                ll.append(pt)
        if len(ll) >= 2:
            out_lines.append(ll)
    wynik = {'zrodlo': 'PRG GUGiK przez github.com/ppatrzyk/polska-geojson (MIT), commit 74a22f9, wojewodztwa-medium',
             'tolerancja_m': a.tolerancja, 'linie': out_lines, 'podpisy': labels}
    t = json.dumps(wynik, ensure_ascii=False, separators=(',', ':'))
    Path(a.wynik).write_text(t, encoding='utf-8')
    print(f'linii {len(out_lines)}, punktów {npts0} -> {npts1}, plik {len(t.encode()) / 1024:.0f} kB -> {a.wynik}')


if __name__ == '__main__':
    main()
