// Dwie warstwy mapy włączane w menu (28.12.2026, życzenie użytkownika): „Radar wyłączeń prądu” i „Dużo paneli na ulicy”.
// Plik pobiera się dopiero po włączeniu którejś z nich (app.js: warstwyPlik), więc start aplikacji od niego nie zależy. Nic nie zapisuje w bazie.
//  * Radar: dane PGE Dystrybucja (planowane wyłączenia i trwające awarie) czyta telefon, najwyżej raz na 30 minut, także po błędzie (przycisk: raz na minutę) i tylko przy włączonej warstwie.
//    Do PGE idzie wyłącznie zakres dat, taki sam dla każdego: bez położenia, adresów i danych domów. PGE widzi, jak każda strona, adres IP telefonu i adres naszej strony (nagłówek Origin). Energa, Tauron i Enea: brak danych (mówi o tym opis).
//  * Ulice: przebieg z OpenStreetMap (folder ulice/, kwadraty 8 km), a kolor liczy telefon z domów z panelami. W plikach nie ma niczego o domach
//    (repozytorium jest publiczne). Ulica, której okolicy telefon nie ma w całości, jest szara („brak danych”), nigdy zielona.
window.PVW = A => {
  'use strict';
  const { map, L, esc, msg, wersja } = A, $ = i => document.getElementById(i), E = [];
  const proj = ll => map.options.crs.projection.project(ll), odproj = (x, y) => map.options.crs.projection.unproject(L.point(x, y));
  const naraz = { rad: false, ul: false };
  const pane = (n, z, op) => { const p = map.createPane(n); p.style.zIndex = z; p.style.pointerEvents = 'none'; if (op) p.style.opacity = op; };
  pane('radarpole', 332); pane('natez', 336); pane('radardomy', 405); map.createPane('radarznaki').style.zIndex = 655;   // nad podpisami terenów, żeby godzina była czytelna

  // ---------- Domy do liczenia ----------
  // Pinezki na mapie to nie zawsze wszystkie domy (filtry administratora, wczytywanie po kawałku). Gdzie ich brakuje, warstwa sama dociąga domy z tego miejsca:
  // kafelkami ok. 5,5 km, do własnej pamięci, bez dokładania pinezek i bez zapisu. Dom, który jest też wśród pinezek, bierzemy z pinezek (świeższy).
  // Miejsce bez kompletu domów albo poza terenem konta = „brak danych”.
  const KLA = .05, KLO = .08, DWAZ = 30 * 60e3, DMAX = 40000, dKaf = new Map(), dDom = new Map(), dLeci = new Set(); let dKto = null, dBlad = 0, dL = null, dZ = null;
  // Handlowiec: baza daje mu domy tylko z części wspólnej jego terenu i terenu menedżera, a granic menedżera telefon nie zna. Kawałek poza nią wyglądałby jak ulice bez paneli.
  // Dlatego w kratkach ok. 1 km: jest w niej dom z bazy = miejsce w zasięgu konta; pusta = jedno pytanie do bazy (funkcja pv_widzi). Odpowiedź „nie” zamyka też 8 kratek obok.
  const WA = .01, WO = .015, WMAX = 24, wOdp = new Map(), wLeci = new Set(); let wS = null, wL = null;
  const wK = (a, o) => Math.floor(a / WA) + ':' + Math.floor(o / WO), wNie = k => { const o = wOdp.get(k); return !!o && !o.ok && Date.now() - o.t < DWAZ; };
  function widac(ll) {   // true / false / undefined = jeszcze nie wiadomo
    if (!A.niepewny()) return true; const l = domy(); if (wL !== l) { wL = l; wS = new Set(l.filter(p => !A.mojDom(p)).map(p => wK(p.lat, p.lon))); }
    const i = Math.floor(ll.lat / WA), j = Math.floor(ll.lng / WO); for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) if (wNie(a + ':' + b)) return false;
    const k = i + ':' + j, o = wOdp.get(k); return wS.has(k) || (o && Date.now() - o.t < DWAZ) ? true : undefined;
  }
  async function spytaj(pkt) {   // true = przyszły odpowiedzi; błąd = „brak danych”, następna próba najwcześniej po 10 s
    const m = new Map(); if (!dMoje() || Date.now() - dBlad < 1e4) return false;
    for (const ll of pkt) { const k = wK(ll.lat, ll.lng); if (m.size < WMAX && !m.has(k) && !wLeci.has(k) && maKaf(ll) && widac(ll) === undefined) m.set(k, ll); }
    if (!m.size) return false; const kto = dKto; for (const k of m.keys()) wLeci.add(k);
    try { const o = await Promise.all([...m.values()].map(A.widzi)); if (dMoje() !== kto) return false; let i = 0; for (const k of m.keys()) wOdp.set(k, { ok: o[i++], t: Date.now() }); dBlad = 0; return true; }
    catch (e) { dBlad = Date.now(); return false; }
    finally { for (const k of m.keys()) wLeci.delete(k); }
  }
  const dK = (a, o) => Math.floor(a / KLA) + ':' + Math.floor(o / KLO), dMoje = () => { const k = A.kto(); if (k !== dKto) { dKto = k; dKaf.clear(); dDom.clear(); dLeci.clear(); dL = null; wOdp.clear(); wLeci.clear(); } return k; };
  const maKaf = ll => !!dMoje() && (A.maDomy(ll) || (dKaf.has(dK(ll.lat, ll.lng)) && A.wMoim(ll))), maDomy = ll => maKaf(ll) && widac(ll) === true;
  function domy() { dMoje(); const q = A.domy(); if (!dL || dZ !== q) { dZ = q; dL = q.concat([...dDom.values()].filter(p => !A.swoj(p.id) && A.liczy(p))); } return dL; }
  function dBrak(pkt) {   // kafelki, których brakuje, żeby znać wszystkie domy w tych punktach
    const s = new Set(), n = Date.now(); if (!dMoje()) return s;
    for (const ll of pkt) { const k = dK(ll.lat, ll.lng); if (!s.has(k) && !(n - (dKaf.get(k) || 0) < DWAZ) && A.wMoim(ll) && !A.maDomy(ll)) s.add(k); }
    return s;
  }
  async function dociag(kl) {   // true = przyszły nowe domy; błąd = zostaje „brak danych”, następna próba najwcześniej po 10 s
    kl = [...kl].filter(k => !dLeci.has(k)); if (!kl.length || A.laduje() || Date.now() - dBlad < 1e4) return false;
    const kto = dKto, pasy = [], pr = []; kl.forEach(k => dLeci.add(k));
    for (const [i, j] of kl.map(k => k.split(':').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1])) { const o = pasy[pasy.length - 1]; if (o && o.s === i && o.e === j - 1) o.e = j; else pasy.push({ s: i, n: i, w: j, e: j }); }
    for (const q of pasy) { const o = pr.find(o => o.n === q.s - 1 && o.w === q.w && o.e === q.e); if (o) o.n = q.n; else pr.push(q); }
    try {
      const l = (await Promise.all(pr.map(q => A.pobierz(q.s * KLA, (q.n + 1) * KLA, q.w * KLO, (q.e + 1) * KLO)))).flat();
      if (dMoje() !== kto) return false;
      if (dDom.size > DMAX) { dKaf.clear(); dDom.clear(); }
      const s = new Set(kl); for (const [i, p] of dDom) if (s.has(dK(p.lat, p.lon))) dDom.delete(i);   // świeże zamiast dawnych
      for (const p of l) dDom.set(p.id, p); const n = Date.now(); kl.forEach(k => dKaf.set(k, n)); dL = null; dBlad = 0; return true;
    } catch (e) { dBlad = Date.now(); return false; }
    finally { kl.forEach(k => dLeci.delete(k)); }
  }

  // ---------- Ulice ----------
  const BOK = 8000, UZ = 7, OKNO = 150, KROK = 100, ZAP = 500;   // UZ – od tego przybliżenia (ok. 5 km szerokości telefonu); kolor = domy z PV na ok. 300 m tej samej ulicy
  // ZAP – zapas ulic i domów wokół ekranu, w metrach: odcinek liczy domy do 310 m od siebie, a dom szuka ulicy do 160 m (ułamek ekranu przy dużym zbliżeniu nie wystarcza)
  const PROGI = [[6, '#dc2626'], [4, '#f97316'], [3, '#facc15'], [2, '#a3e635'], [1, '#22c55e']], SZARY = '#94a3b8';
  const nazwa = s => (s || '').toLowerCase().replace(/^(ulica|ul\.|aleja|aleje|al\.|plac|pl\.|osiedle|os\.)\s*/, '').replace(/\s+/g, ' ').trim();
  const kafle = new Map(), kaflK = (x, y) => x + '_' + y, ulW = L.layerGroup(), ulR = L.canvas({ pane: 'natez', padding: .3 });
  let ulStan = '', ulH = null;
  function kafel(k) {   // { czesci: [{ u: nazwa, x, y, p: [[x,y],…] }] }; null = brak pliku (kwadrat bez ulic albo poza Polską)
    if (kafle.has(k)) return kafle.get(k);
    const f = fetch('ulice/' + k + '.json?v=1').then(r => r.status === 404 ? null : r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))).then(d => {
      const [kx, ky] = k.split('_').map(v => v * BOK), czesci = [];
      if (d) d.d.forEach(q => {
        let x = kx, y = ky; const p = []; for (let i = 1; i < q.length; i += 2) p.push([x += q[i], y += q[i + 1]]);
        const u = nazwa(d.n[q[0]]), s = [0]; for (let i = 1; i < p.length; i++) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
        const dl = s[s.length - 1]; if (!dl) return; const n = Math.max(1, Math.round(dl / KROK));
        const w = m => { let i = 1; while (i < s.length - 1 && s[i] < m) i++; const t = (m - s[i - 1]) / (s[i] - s[i - 1] || 1); return [p[i - 1][0] + t * (p[i][0] - p[i - 1][0]), p[i - 1][1] + t * (p[i][1] - p[i - 1][1])]; };
        for (let j = 0; j < n; j++) { const a = dl * j / n, b = dl * (j + 1) / n, c = w((a + b) / 2);
          czesci.push({ u, x: c[0], y: c[1], p: [w(a), ...p.filter((_, i) => s[i] > a && s[i] < b), w(b)] }); }
      });
      const o = { czesci }; kafle.set(k, o); return o;
    }).catch(e => { kafle.delete(k); throw e; });
    kafle.set(k, f); return f;
  }
  const kl = (x, y) => Math.floor(x / 150) + ':' + Math.floor(y / 150);
  const wkolo = (S, x, y, n, f) => { const a = Math.floor(x / 150), b = Math.floor(y / 150); for (let i = a - n; i <= a + n; i++) for (let j = b - n; j <= b + n; j++) { const l = S.get(i + ':' + j); if (l) for (const e of l) f(e); } };
  const doS = (S, k, e) => { const l = S.get(k); if (l) l.push(e); else S.set(k, [e]); };
  function policz(czesci, domy) {   // dom → jego ulica (po nazwie z adresu, a na wsi bez nazw najbliższa droga) → ile domów ma każdy odcinek w zasięgu 150 m w obie strony
    const S = new Map(), D = new Map(); czesci.forEach(c => doS(S, kl(c.x, c.y), c));
    for (const p of domy) {
      const q = proj(L.latLng(p.lat, p.lon)), a = (p.adres || '').replace(/\s+\S*\d.*$/, ''), u = a && a !== p.miejscowosc ? nazwa(a) : '';
      let n = null, nd = 160, z = null, zd = 160;
      wkolo(S, q.x, q.y, 2, c => { const d = Math.hypot(c.x - q.x, c.y - q.y); if (d < nd) { nd = d; n = c; } if (u && c.u === u && d < zd) { zd = d; z = c; } });
      const c = z || n; if (c) doS(D, kl(c.x, c.y), { x: c.x, y: c.y, u: c.u });
    }
    for (const c of czesci) { let i = 0; wkolo(D, c.x, c.y, 1, d => { if (d.u === c.u && Math.hypot(d.x - c.x, d.y - c.y) <= OKNO) i++; }); c.n = i; }
  }
  async function ulice() {
    if (!naraz.ul) return; const cz = performance.now();
    if (map.getZoom() < UZ) { ulW.clearLayers(); ulStan = 'daleko'; legenda(); return; }
    const b = map.getBounds().pad(.15), r = [b.getSouthWest(), b.getNorthEast(), b.getNorthWest(), b.getSouthEast()].map(proj), t = ulice.t = {}, K = [];
    const x0 = Math.min(...r.map(q => q.x)), x1 = Math.max(...r.map(q => q.x)), y0 = Math.min(...r.map(q => q.y)), y1 = Math.max(...r.map(q => q.y));
    // kwadraty z zapasem: ulica przy krawędzi kwadratu liczy domy także z sąsiedniego
    for (let i = Math.floor((x0 - ZAP) / BOK); i <= Math.floor((x1 + ZAP) / BOK); i++) for (let j = Math.floor((y0 - ZAP) / BOK); j <= Math.floor((y1 + ZAP) / BOK); j++) K.push(kaflK(i, j));
    let T; try { T = await Promise.all(K.map(kafel)); } catch (e) { if (ulice.t !== t) return; ulStan = 'blad'; ulW.clearLayers(); legenda(); return; }
    if (ulice.t !== t || !naraz.ul) return;
    const z = ZAP, wR = c => c.x > x0 - z && c.x < x1 + z && c.y > y0 - z && c.y < y1 + z, czesci = T.flatMap(k => k ? k.czesci.filter(wR) : []);
    const pb = L.latLngBounds([[x0 - z, y0 - z], [x1 + z, y0 - z], [x0 - z, y1 + z], [x1 + z, y1 + z]].map(q => odproj(q[0], q[1]))), wid = domy().filter(p => pb.contains([p.lat, p.lon])), bezD = [];
    policz(czesci, wid);
    const gr = PROGI.map(() => []), brak = [], pam = new Map(), wids = []; let sz = 0;
    for (const c of czesci) {
      if (c.x < x0 || c.x > x1 || c.y < y0 || c.y > y1) continue;
      wids.push(c);
      // liczą się domy do 310 m od odcinka (150 m ulicą + 160 m od ulicy): 4 rogi takiego kwadratu muszą leżeć w miejscu, z którego telefon ma wszystkie domy
      const kk = Math.round(c.x / 50) + ':' + Math.round(c.y / 50); let ok = pam.get(kk);
      if (ok === undefined) pam.set(kk, ok = [[-310, -310], [310, -310], [-310, 310], [310, 310]].map(([dx, dy]) => { const p = odproj(c.x + dx, c.y + dy); bezD.push(p); return maDomy(p) ? 1 : widac(p) === false ? -1 : 0; }).reduce((a, b) => Math.min(a, b)));
      const ll = () => c.p.map(q => odproj(q[0], q[1]));
      if (ok > 0) c.w = c.n; else if (ok < 0) c.w = undefined;   // baza mówi „nie Twoje” = brak danych; bez kompletu domów zostaje ostatni pełny wynik tego odcinka
      if (c.w === undefined) { brak.push(ll()); sz++; } else if (c.w) gr[PROGI.findIndex(q => c.w >= q[0])].push(ll());
    }
    ulW.clearLayers();
    const g = map.getZoom(), w = g >= 12 ? 11 : g >= 10 ? 9 : g >= 9 ? 8 : 6, o = { renderer: ulR, pane: 'natez', interactive: false, lineCap: 'round' };
    if (brak.length) L.polyline(brak, { ...o, color: SZARY, weight: w / 2, opacity: .55, dashArray: '2 8' }).addTo(ulW);
    gr.forEach(l => l.length && L.polyline(l, { ...o, color: '#0f172a', weight: w + 3, opacity: .55 }).addTo(ulW));
    for (let i = gr.length - 1; i >= 0; i--) if (gr[i].length) L.polyline(gr[i], { ...o, color: PROGI[i][1], weight: w, opacity: .95 }).addTo(ulW);
    ulStan = !czesci.length ? 'pusto' : sz && !gr.some(l => l.length) ? 'brak' : sz ? 'czesc' : 'ok';
    ulice.wids = wids; ulice.ost = { ile: gr.map(l => l.length), brak: sz, domy: wid.length, ms: Math.round(performance.now() - cz) };
    spytaj(bezD).then(ok => { if (ok) { ulice(); if (naraz.rad) radar(); } else legenda(); });
    const kl = dBrak(bezD); if (kl.size) { dociag(kl).then(ok => { if (ok) { ulice(); if (naraz.rad) radar(); } else legenda(); }); }
    legenda();
  }
  const uliceZa = ms => { if (!naraz.ul) return; clearTimeout(ulH); ulH = setTimeout(ulice, ms); };

  // ---------- Radar wyłączeń ----------
  const PGE = 'https://power-outage.gkpge.pl/api/power-outage', PK = 'pv_radar', PRK = 'pv_radar_pr', CO = 30 * 60e3, DNI = 14, DZ = 864e5;
  const swieze = () => RAD.t > 0 && Date.now() - RAD.t < DZ;   // PGE nie odpowiada od doby (albo zamknęło dostęp): mapa pokazuje „Brak danych”, nie dawne wyłączenia
  const KOL = { teraz: '#db2777', jutro: '#7c3aed', tydzien: '#2563eb', dalej: '#0891b2', bylo: '#475569' };
  const OPIS = { teraz: 'teraz', jutro: 'do jutra', tydzien: 'do 7 dni', dalej: 'później', bylo: 'było (3 dni)' };
  let RAD = { t: 0, l: [] }, radBlad = '', radLeci = null, radH = null, wybr = null; const radP = L.layerGroup(), radD = L.layerGroup(), radE = L.layerGroup();
  const rR = L.canvas({ pane: 'radarpole', padding: .3 }), rD = L.canvas({ pane: 'radardomy', padding: .3 });
  try { const r = JSON.parse(localStorage.getItem(PK) || 'null'); if (r && Array.isArray(r.l)) RAD = r; } catch (e) {}
  const czasPL = s => new Date(s.replace(' ', 'T')).getTime(), dz = d => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x.getTime(); };
  const ymd = d => { const x = new Date(d); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  const godz = t => new Date(t).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
  function chudy(x) {   // tylko to, co pokazujemy; wpis bez numeru albo z niezrozumiałą datą = wyjątek
    const o = { i: x.uuid, a: x.type === 1 ? 1 : 0, r: x.regionName || '', z: (x.dateRanges && x.dateRanges.length ? x.dateRanges : [x]).map(d => [czasPL(d.startAt), czasPL(d.stopAt)]),
      m: (x.addresses || []).filter(a => a && a.teryt).map(a => [a.teryt.communeName, a.teryt.cityName, a.teryt.streetName, a.numbers].map(v => v == null ? '' : String(v))),
      p: (x.coordinates || []).filter(Boolean).map(c => [+(+c.latitude).toFixed(4), +(+c.longitude).toFixed(4)]).filter((c, i, l) => c[0] && c[1] && l.findIndex(d => d[0] === c[0] && d[1] === c[1]) === i) };
    if (!o.i || typeof o.i !== 'string' || typeof o.r !== 'string' || !o.z.every(q => q[0] > 0 && q[1] > 0)) throw new Error('wpis'); return o;
  }
  const koniec = o => Math.max(...o.z.map(z => z[1]));
  function kiedy(o, n) {   // najpilniejszy z terminów
    n = n || Date.now(); if (o.z.some(z => z[0] <= n && z[1] > n)) return 'teraz';
    const p = Math.min(...o.z.filter(z => z[0] > n).map(z => z[0])); if (p === Infinity) return 'bylo';
    const d = Math.round((dz(p) - dz(n)) / DZ); return d <= 1 ? 'jutro' : d <= 7 ? 'tydzien' : 'dalej';
  }
  function termin(o) {
    const n = Date.now(), z = o.z.find(q => q[1] > n) || o.z[o.z.length - 1], d = Math.round((dz(z[0]) - dz(n)) / DZ);
    const dn = d === 0 ? 'dziś' : d === 1 ? 'jutro' : d === -1 ? 'wczoraj' : new Date(z[0]).toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'numeric' });
    return dn + ' ' + godz(z[0]) + '–' + (dz(z[0]) === dz(z[1]) ? '' : new Date(z[1]).toLocaleDateString('pl-PL', { day: 'numeric', month: 'numeric' }) + ' ') + godz(z[1]);
  }
  // Sam: najwyżej raz na 30 min, także po błędzie i po ponownym otwarciu aplikacji (chwila ostatniej próby jest w telefonie). Przycisk „Odśwież”: raz na minutę.
  let radPr = 0; try { radPr = +localStorage.getItem(PRK) || 0; } catch (e) {}
  const radOd = () => { const n = Date.now(), o = t => t > n ? Infinity : n - t; return Math.min(o(RAD.t), o(radPr)); };
  async function radPobierz(sila) {
    const n = Date.now(); if (radLeci || !naraz.rad || radOd() < (sila ? 6e4 : CO)) return;
    if (!navigator.onLine) { radBlad = 'Brak internetu'; legenda(); return; }   // nic nie wysyłamy, więc to nie jest próba
    radPr = n; try { localStorage.setItem(PRK, String(n)); } catch (e) {}
    const u = PGE + '?startAtTo=' + ymd(n + DNI * DZ) + '%2023:59:59&stopAtFrom=' + ymd(n) + '%2000:00:00&types%5B%5D=1&types%5B%5D=2';
    const st = new AbortController(), h = setTimeout(() => st.abort(), 25000);
    radLeci = fetch(u, { signal: st.signal, credentials: 'omit', referrerPolicy: 'no-referrer' }).then(r => r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))).then(d => {
      if (!Array.isArray(d)) throw new Error('zła odpowiedź');
      const l = [], id = new Set(d.map(x => x && x.uuid)); let zle = 0;
      for (const x of d) { if (x && x.revoked) continue; try { l.push(chudy(x)); } catch (e) { zle++; } }   // odwołane znikają; pojedynczy nietypowy wpis pomijamy
      if (zle && !l.length) throw new Error('zła odpowiedź');
      // PGE usuwa zakończone po kilku godzinach; te, które telefon widział, zostają 3 dni jako „było”
      const st = RAD.l.filter(o => !id.has(o.i) && koniec(o) <= n && koniec(o) > n - 3 * DZ && koniec(o) <= RAD.t + CO);
      RAD = { t: n, l: l.concat(st) }; radBlad = ''; try { localStorage.setItem(PK, JSON.stringify(RAD)); } catch (e) { try { localStorage.removeItem(PK); } catch (_) {} }
    }).catch(() => { radBlad = navigator.onLine ? 'PGE teraz nie odpowiada' : 'Brak internetu'; }).finally(() => { clearTimeout(h); radLeci = null; radar(); });
    legenda();
  }
  const nr = s => (s || '').toLowerCase().replace(/\s/g, '');
  function numery(s) {   // PGE pisze różnie: „2, 4a, 12 A”, „5 8”, „2-35”, „nr 96-137”, „od nr 111 do 151”; działki pomijamy
    const w = new Set(), t = (s || '').toLowerCase().replace(/dz\.?\s*(nr)?\s*[\d/. ]+/g, ',').replace(/\bod\b|\bnr\b/g, ' ').replace(/(\d+)\s*(?:-|–|\bdo\b)\s*(\d+)/g, (m, a, b) => {
      if (+b > +a && b - a <= 400) { for (let i = +a; i <= +b; i++) w.add(String(i)); return ','; } return a + ',' + b; });
    for (const m of t.matchAll(/\d+(?:\/\d+)?(?:\s?[a-z](?![a-z]))?/g)) w.add(m[0].replace(/\s/g, ''));
    return w;
  }
  function radDomy(o) {   // wczytane domy z PV: adres z listy wyłączenia albo do 25 m od punktu podanego przez PGE (przy części adresów nie ma numerów). To szacunek
    if (radDomy.w !== domy() || radDomy.n !== domy().length) { radDomy.w = domy(); radDomy.n = radDomy.w.length; radDomy.m = new Map(); radDomy.k = new Map(); radDomy.s = new Map();
      for (const p of radDomy.w) { doS(radDomy.s, Math.floor(p.lat * 1000) + ':' + Math.floor(p.lon * 1000), p); const q = /^(.*?)\s+(\S*\d\S*(?:\s?[a-zA-Z])?)$/.exec((p.adres || '').trim()); if (!q) continue; const u = q[1] === p.miejscowosc ? '' : nazwa(q[1]); doS(radDomy.m, nazwa(p.miejscowosc) + '|' + u + '|' + nr(q[2]), p); } }
    if (radDomy.k.has(o.i)) return radDomy.k.get(o.i); const S = new Set();
    for (const a of o.m) for (const n of numery(a[3])) for (const p of radDomy.m.get(nazwa(a[1]) + '|' + nazwa(a[2]) + '|' + n) || [])
      if (!o.p.length || o.p.some(c => Math.abs(c[0] - p.lat) < .05 && Math.abs(c[1] - p.lon) < .08)) S.add(p);   // ta sama nazwa wsi bywa w innej gminie
    for (const c of o.p) { const i = Math.floor(c[0] * 1000), j = Math.floor(c[1] * 1000);
      for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) for (const p of radDomy.s.get(a + ':' + b) || []) if (Math.hypot((p.lat - c[0]) * 111320, (p.lon - c[1]) * 111320 * Math.cos(c[0] * Math.PI / 180)) <= 25) S.add(p); }
    const l = [...S]; radDomy.k.set(o.i, l); return l;
  }
  const srodek = o => { const s = o.p.map(c => c[0]).sort((a, b) => a - b), w = o.p.map(c => c[1]).sort((a, b) => a - b), i = s.length >> 1; return [s[i], w[i]]; };
  const domow = n => n + ' ' + (n === 1 ? 'dom' : n % 10 >= 2 && n % 10 <= 4 && !(n % 100 >= 12 && n % 100 <= 14) ? 'domy' : 'domów');
  const DRAD = 12;   // najwyżej tyle kafelków domów naraz dla radaru
  const punkty = l => l.map(c => L.latLng(c));
  function radDomyDociag(pkt) { const po = ok => { if (ok) { radar(); uliceZa(50); } else if (wybr) { const o = RAD.l.find(x => x.i === wybr); if (o && !dBrakLeci(o)) karta(o, true); } }; if (pkt.some(p => widac(p) === undefined && maKaf(p))) spytaj(pkt).then(po);
    const kl = dBrak(pkt); if (!kl.size || kl.size > DRAD) return; dociag(kl).then(po); }
  const dBrakLeci = o => o.p.some(c => dLeci.has(dK(c[0], c[1])) || wLeci.has(wK(c[0], c[1])));
  function radar() {
    if (!naraz.rad) return; radP.clearLayers(); radD.clearLayers(); radE.clearLayers(); map.getPane('radarpole').style.opacity = map.getZoom() < 6 ? .85 : map.getZoom() < 9 ? .55 : .38;
    const z = map.getZoom(), b = map.getBounds().pad(.3), KO = ['bylo', 'dalej', 'tydzien', 'jutro', 'teraz'], zaj = [];
    const l = (swieze() ? RAD.l : []).filter(o => o.p.length).map(o => ({ o, k: kiedy(o) })).filter(x => x.k !== 'bylo' || koniec(x.o) > Date.now() - 3 * DZ).sort((a, c) => KO.indexOf(a.k) - KO.indexOf(c.k));
    const r = Math.max(9, 90 / (map.options.crs.options.resolutions[z] || 1));   // plama ok. 90 m wokół punktu, z daleka stała wielkość
    for (const { o, k } of l) {
      const w = o.p.filter(c => b.contains(c)); if (!w.length) continue;
      for (const c of z < 6 ? [srodek(o)] : w) L.circleMarker(c, { renderer: rR, pane: 'radarpole', interactive: false, radius: r, stroke: false, fillColor: KOL[k], fillOpacity: 1 }).addTo(radP);
      if (z >= 9) for (const p of radDomy(o)) L.circleMarker([p.lat, p.lon], { renderer: rD, pane: 'radardomy', interactive: false, radius: 14, color: KOL[k], weight: 4, fill: false }).addTo(radD);
    }
    if (z >= 9) radDomyDociag(punkty(l.filter(x => x.k !== 'bylo').flatMap(x => x.o.p.filter(c => b.contains(c)))));
    if (z >= 4) for (const { o, k } of l.slice().reverse()) {   // podpisy: najpilniejsze pierwsze, nachodzące pomijamy
      const w = o.p.filter(c => map.getBounds().contains(c)); if (!w.length) continue; const c = b.contains(srodek(o)) && map.getBounds().contains(srodek(o)) ? srodek(o) : w[0], q = map.latLngToContainerPoint(c);
      if (zaj.some(e => Math.abs(e.x - q.x) < 128 && Math.abs(e.y - q.y) < 40)) continue; zaj.push(q);
      L.marker(c, { pane: 'radarznaki', icon: L.divIcon({ className: 'radpin', iconSize: [0, 0], html: `<button type="button" style="--k:${KOL[k]}"><svg viewBox="0 0 24 24"><path d="M13 2 5 14h6l-1 8 8-12h-6z"/></svg>${esc(k === 'teraz' ? (o.a ? 'awaria, do ' : 'teraz, do ') + godz(o.z.find(z => z[1] > Date.now())[1]) : (k === 'bylo' ? 'było ' : '') + termin(o))}</button>` }), keyboard: false, zIndexOffset: 500 })
        .on('click', e => { L.DomEvent.stop(e); pokaz(o); }).addTo(radE);
    }
    radar.ost = l.length; legenda(); if (wybr) { const o = RAD.l.find(x => x.i === wybr); if (o && swieze()) karta(o); else zamknij(); }
  }
  // ---------- Okienko wyłączenia i lista ----------
  const okno = document.createElement('div'); okno.id = 'radkarta'; okno.hidden = true; document.body.append(okno);
  const zamknij = () => { okno.hidden = true; wybr = null; okno.lista = false; legenda(); };
  const miejsca = o => { const m = new Map(); for (const a of o.m) { if (!m.has(a[1])) m.set(a[1], new Set()); if (a[2]) m.get(a[1]).add(a[2]); } const l = [...m].map(([w, u]) => w + (u.size ? ': ' + [...u].slice(0, 4).join(', ') + (u.size > 4 ? ` i ${u.size - 4} in.` : '') : '')); return l.slice(0, 3).join('; ') + (l.length > 3 ? ` oraz ${l.length - 3} ${l.length === 4 ? 'inne miejsce' : l.length < 8 ? 'inne miejsca' : 'innych miejsc'}` : ''); };
  function karta(o, bezD) {
    const pk = punkty(o.p), br = dBrak(pk); if (!bezD) radDomyDociag(pk);
    const k = kiedy(o), d = radDomy(o), pewne = pk.every(maDomy), leci = dBrakLeci(o);
    okno.innerHTML = `<button type="button" class="rx" aria-label="Zamknij">✕</button><div class="rt" style="--k:${KOL[k]}">${o.a ? 'Awaria' : 'Planowane wyłączenie'}</div><b class="rc">${esc(termin(o))}</b>` +
      `<div class="rm">${esc(miejsca(o) || o.r)}</div><div class="rd">${d.length ? `Bez prądu ${k === 'bylo' ? 'było' : k === 'teraz' ? 'jest' : 'będzie'} ${pewne ? 'ok.' : 'co najmniej'} <b>${domow(d.length)}</b> z panelami z mapy` : pewne ? 'Na mapie nie ma tu domów z panelami' : leci ? 'Liczę domy z panelami…' : !pk.some(A.wMoim) ? 'To miejsce jest poza Twoim terenem' : !dBlad && (br.size || pk.some(p => widac(p) === false)) ? 'Brak danych o domach w tym miejscu' : 'Nie udało się policzyć domów z panelami'}</div>` +
      `<div class="rb"><button type="button" data-rp>Pokaż na mapie</button><button type="button" data-rl>Wszystkie wyłączenia</button></div>`;
    okno.hidden = false; okno.lista = false; legenda();
  }
  function pokaz(o) { wybr = o.i; A.zamknijKarty(); karta(o); }
  function doMapy(o) { const b = L.latLngBounds(o.p); map.fitBounds(b, { maxZoom: 10, paddingTopLeft: [30, A.gora() + 30], paddingBottomRight: [30, okno.offsetHeight + 40] }); }
  function lista() {
    wybr = null; const c = map.getCenter(), l = (swieze() ? RAD.l : []).filter(o => o.p.length).map(o => ({ o, k: kiedy(o), km: map.options.crs.distance ? L.CRS.Earth.distance(c, L.latLng(srodek(o))) / 1000 : 0 }))
      .filter(x => x.k !== 'bylo').sort((a, b) => a.km - b.km).slice(0, 40);
    okno.innerHTML = '<button type="button" class="rx" aria-label="Zamknij">✕</button><b class="rc">Najbliższe wyłączenia</b><div class="rm">Od środka mapy, następne 14 dni. Tylko teren PGE</div><div class="rl">' +
      (l.map(x => `<button type="button" data-ro="${esc(x.o.i)}" style="--k:${KOL[x.k]}"><span><b>${esc(termin(x.o))}</b><small>${esc(miejsca(x.o) || x.o.r)}</small></span><em>${x.km < 10 ? x.km.toFixed(1).replace('.', ',') : Math.round(x.km)} km</em></button>`).join('') || `<div class="rm">${swieze() ? 'Brak wyłączeń w danych PGE.' : 'Brak danych z PGE. Spróbuj później.'}</div>`) + '</div>';
    okno.hidden = false; okno.lista = true; legenda();
  }
  okno.addEventListener('click', e => {
    const o = RAD.l.find(x => x.i === (e.target.closest('[data-ro]') ? e.target.closest('[data-ro]').dataset.ro : wybr));
    if (e.target.closest('.rx')) zamknij(); else if (e.target.closest('[data-rl]')) lista(); else if (e.target.closest('[data-ro]') && o) { pokaz(o); doMapy(o); } else if (e.target.closest('[data-rp]') && o) doMapy(o);
  });
  L.DomEvent.disableClickPropagation(okno); L.DomEvent.disableScrollPropagation(okno);

  // ---------- Opis kolorów na mapie ----------
  const leg = document.createElement('div'); leg.id = 'warleg'; leg.hidden = true; document.body.append(leg);
  const zwiniete = () => { try { return localStorage.getItem('pv_warleg') === '1'; } catch (e) { return false; } };
  function legenda() {
    const h = [];
    if (naraz.ul) h.push('<div class="wl"><b>Domy z panelami z mapy</b><div class="ws">' + (ulStan === 'daleko' ? 'Przybliż mapę, żeby zobaczyć ulice' : ulStan === 'blad' ? 'Nie udało się pobrać ulic. Porusz mapą, żeby spróbować znowu'
      : ulStan === 'brak' ? (dLeci.size || wLeci.size || A.laduje() ? 'Wczytuję domy…' : dBlad ? 'Nie udało się wczytać domów. Porusz mapą, żeby spróbować znowu' : 'Brak danych o domach w tym miejscu') : '<span class="wg">' + PROGI.slice().reverse().map(([n, k]) => `<i style="background:${k}">${n === 6 ? '6+' : n === 4 ? '4–5' : n}</i>`).join('') + '</span> na 300 m<br>Mapa nie zna wszystkich paneli') + (ulStan === 'czesc' ? dLeci.size || wLeci.size ? '<br>Wczytuję domy…' : '<br>Szare: brak danych' : '') + '</div></div>');
    if (naraz.rad) { const st = RAD.t && Date.now() - RAD.t > 2 * CO;
      h.push('<div class="wl"><b>Wyłączenia prądu</b><div class="ws">' + ['teraz', 'jutro', 'tydzien', 'dalej'].map(k => `<span class="wk"><i style="background:${KOL[k]}"></i>${OPIS[k]}</span>`).join('') +
        `</div><div class="ws${radBlad || st ? ' wz' : ''}">${radLeci ? 'Sprawdzam w PGE…' : (radBlad ? esc(radBlad) + '. ' : '') + (swieze() ? 'PGE, stan z ' + (dz(RAD.t) === dz(Date.now()) ? '' : new Date(RAD.t).toLocaleDateString('pl-PL') + ' ') + godz(RAD.t) : 'Brak danych')}</div><div class="ws">Poza terenem PGE brak danych</div>` +
        '<div class="wp"><button type="button" data-wl>Lista wyłączeń</button><button type="button" data-wo aria-label="Odśwież wyłączenia"><svg class="ic"><use href="#i-refresh"/></svg></button></div></div>'); }
    const zw = zwiniete();
    leg.innerHTML = `<button type="button" class="wzw" data-wz aria-expanded="${!zw}">${zw ? (naraz.ul ? 'Ulice' : '') + (naraz.ul && naraz.rad ? ' i ' : '') + (naraz.rad ? (naraz.ul ? 'wyłączenia' : 'Wyłączenia') + (radBlad ? ' (!)' : '') : '') + ' ▴' : '▾'}</button>` + (zw ? '' : h.join('')); leg.classList.toggle('zw', zw); leg.hidden = !h.length || !okno.hidden;
    if (map.attributionControl && legenda.zr !== naraz.ul && (naraz.ul || legenda.zr)) map.attributionControl[naraz.ul ? 'addAttribution' : 'removeAttribution']('ulice © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>'); legenda.zr = naraz.ul;
  }
  leg.addEventListener('click', e => { if (e.target.closest('[data-wz]')) { try { localStorage.setItem('pv_warleg', zwiniete() ? '0' : '1'); } catch (_) {} legenda(); } else if (e.target.closest('[data-wl]')) lista(); else if (e.target.closest('[data-wo]')) { if (radOd() < 6e4) msg(radBlad ? 'PGE było pytane przed chwilą. Spróbuj za minutę.' : 'Dane są sprzed chwili.', 2500); else radPobierz(true); } });

  // ---------- Włączanie ----------
  function ustaw(k, on) {
    naraz[k] = on;
    if (k === 'ul') { if (on) { ulW.addTo(map); ulStan = ''; ulice(); } else { ulice.t = null; ulW.remove(); } }
    else if (on) { [radP, radD, radE].forEach(w => w.addTo(map)); radar(); radPobierz(); clearInterval(radH); radH = setInterval(() => { if (document.visibilityState === 'visible') { radPobierz(); radar(); } }, 6e4); }
    else { clearInterval(radH); [radP, radD, radE].forEach(w => w.remove()); zamknij(); }
    legenda();
  }
  map.on('moveend', () => { uliceZa(120); if (naraz.rad) radar(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && naraz.rad) { radar(); radPobierz(); } });
  return { ustaw, dane() { uliceZa(250); if (naraz.rad) { clearTimeout(radar.h); radar.h = setTimeout(radar, 300); } }, karta() { if (!okno.hidden) zamknij(); },
    _t: { rad: () => RAD, ul: () => ulice.ost, stan: () => ulStan, kiedy, policz, chudy, radDomy, numery, pokaz, lista, PROGI, maDomy, domy, wids: () => ulice.wids, czesci: () => [...kafle.values()].flatMap(k => k && k.czesci || []), kaf: () => dKaf.size } };
};
