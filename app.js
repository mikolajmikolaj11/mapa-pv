(function () {
'use strict';
// Zgodność wersji (incydent 14.12): GitHub Pages ignoruje ?v= i zawsze podaje najnowszy app.js (i config.js), a index.html
// bywa z pamięci podręcznej (do 10 min). Stary index.html + nowy app.js = błąd i wieczne „Ładowanie…”. Dlatego app.js
// sprawdza znacznik wersji w index.html; gdy się różni – do 2 przeładowań z pominięciem pamięci podręcznej, potem komunikat.
// PRZY KAŻDEJ PUBLIKACJI: WERSJA_APP = <meta name="pv-wersja"> = ?v= przy app.js (sprawdza narzedzia/sprawdz_wersje.py).
const WERSJA_APP = '2027010201';
{
  const m = document.querySelector('meta[name="pv-wersja"]'), k = 'pv_wersja_odswiez';
  if (!m || m.content !== WERSJA_APP) {
    // licznik w adresie (?odswiez=N.czas) – działa także bez sessionStorage (uwaga audytora 14.12: bez niego groziła pętla)
    const zAdresu = +((location.search.match(/[?&]odswiez=(\d+)\./) || [])[1] || 0);
    let n = zAdresu; try { n = Math.max(n, +sessionStorage.getItem(k) || 0); sessionStorage.setItem(k, n + 1); } catch (e) {}
    if (n < 2) { location.replace(location.pathname + '?odswiez=' + (n + 1) + '.' + Date.now()); return; }
    const st = document.getElementById('stats'); if (st) st.innerHTML = '<div class="glow"><span class="chip">Aplikacja się zaktualizowała. Zamknij ją i otwórz ponownie.</span></div>';
    return;
  }
  try { sessionStorage.removeItem(k); } catch (e) {}
  if (/[?&]odswiez=/.test(location.search)) history.replaceState(null, '', location.pathname);
}
// Błędy (P2 po incydencie 14.12): każdy błąd zapisujemy w telefonie (localStorage pv_bledy, ostatnie 20). Gdy błąd zdarzy się,
// zanim aplikacja wystartuje, zamiast wiecznego „Ładowanie…” pokazujemy komunikat z krótkim opisem (widać go na zrzucie ekranu).
let GOTOWE = false;
const zapiszBlad = (co, e) => {
  try {
    const t = { czas: new Date().toISOString(), wersja: WERSJA_APP, co, opis: String((e && (e.stack || e.message)) || e).slice(0, 400) };
    const a = JSON.parse(localStorage.getItem('pv_bledy') || '[]'); a.push(t); localStorage.setItem('pv_bledy', JSON.stringify(a.slice(-20)));
  } catch (x) {}
  if (!GOTOWE) {
    const st = document.getElementById('stats');
    if (st && /Ładowanie/.test(st.textContent)) st.innerHTML = '<div class="glow"><span class="chip">Coś poszło nie tak przy uruchamianiu. Zamknij aplikację i otwórz ją ponownie. (' +
      String((e && e.message) || e).slice(0, 80).replace(/[&<>"]/g, '') + ')</span></div>';
  }
};
window.addEventListener('error', ev => zapiszBlad('błąd', ev.error || ev.message));
window.addEventListener('unhandledrejection', ev => zapiszBlad('obietnica', ev.reason));
// Brakujący element strony nie zatrzymuje już całego skryptu: $ zwraca pusty, niepodpięty element i zapisuje brak.
const BRAKI = new Set();
const $ = id => {
  const el = document.getElementById(id); if (el) return el;
  if (!BRAKI.has(id)) { BRAKI.add(id); zapiszBlad('brak elementu', 'brak #' + id + ' w index.html'); }
  return document.createElement('div');
};
// Pliki aplikacji, które nie pobrały się mimo drugiej próby z index.html (23.12): zamiast błędu – trzy samoczynne otwarcia od nowa, potem przycisk
{
  const PL = /[?&]pliki=(\d+)/, brak = [['mapa', window.L && window.L.Proj && window.proj4], ['baza', window.supabase], ['ustawienia', window.PV_CONFIG]].filter(x => !x[1]).map(x => x[0]);
  if (brak.length) {
    const n = +((location.search.match(PL) || [])[1] || 0), od = i => location.replace(location.pathname + '?pliki=' + i), sam = n < 3 && navigator.onLine;
    $('stats').innerHTML = '<div class="glow"><button type="button" class="chip" id="plikiod" style="white-space:normal;text-align:left">Nie pobrały się wszystkie pliki aplikacji. ' +
      (sam ? 'Próbuję jeszcze raz…' : 'Sprawdź internet i dotknij tutaj, aby spróbować ponownie.') + '</button></div>';
    $('plikiod').onclick = () => od(0);
    zapiszBlad('brak pliku', brak.join(', ') + ', próba ' + (n + 1));
    if (sam) setTimeout(() => od(n + 1), [1000, 3000, 8000][n]); else window.addEventListener('online', () => setTimeout(() => od(0), 1000), { once: true });
    return;
  }
  if (PL.test(location.search)) history.replaceState(null, '', location.pathname);
}
const cfg = window.PV_CONFIG || {};
// Limit czasu każdego zapytania (C3, 21.12.2026): przy słabym zasięgu zapytanie nie może wisieć bez końca – po limicie
// kończy się jak brak internetu (zapisy czekają wtedy w kolejce telefonu i wysyłają się same).
const LIMIT_MS = (url, m) => /\/storage\/v1\//.test(url) ? 120000 : /\/auth\/v1\//.test(url) ? 15000
  : /\/rest\/v1\/(?!rpc\/)/.test(url) && m !== 'GET' && m !== 'HEAD' ? 12000 : 60000;
function pvFetch(input, init) {
  init = init || {}; const url = typeof input === 'string' ? input : String((input && input.url) || ''), m = String(init.method || (input && input.method) || 'GET').toUpperCase();
  const ac = new AbortController(), h = setTimeout(() => ac.abort(new DOMException('timeout – brak odpowiedzi serwera', 'TimeoutError')), LIMIT_MS(url, m));
  if (init.signal) { if (init.signal.aborted) ac.abort(init.signal.reason); else init.signal.addEventListener('abort', () => ac.abort(init.signal.reason), { once: true }); }
  return fetch(input, { ...init, signal: ac.signal }).finally(() => clearTimeout(h));
}
const sb = window.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true }, global: { fetch: pvFetch } });
const ic = (n, cls) => `<svg class="ic${cls ? ' ' + cls : ''}"><use href="#i-${n}"/></svg>`;

// ---------- Konto i rola (ustawiane po zalogowaniu) ----------
// ME – profil zalogowanego (rola: admin | manager | handlowiec), USERS – widoczne konta, TER – widoczne tereny.
// Uprawnienia pilnuje baza (RLS); tutaj tylko ukrywamy to, czego dana rola i tak nie może zrobić.
let ME = null, USERS = {}, TER = [];
const ROLE_LBL = { admin: 'Administrator', manager: 'Menedżer', handlowiec: 'Handlowiec' };
const isAdmin = () => !!ME && ME.rola === 'admin';
const uname = id => !id ? '' : ME && id === ME.id ? 'Ty' : (USERS[id] && (USERS[id].imie || USERS[id].email)) || 'inny użytkownik';
const fullName = u => u ? (u.imie || u.email || '') : '';

// ---------- Statusy i kolory ----------
// who: 'admin' – widzi tylko administrator; 'team' – tylko menedżer i handlowiec; brak – wszyscy.
// Od 23.12 (życzenie użytkownika) wszyscy, także administrator, mają jedną grupę „Do odwiedzenia”. Baza liczy ją dalej w dwóch
// częściach (nowe_p – pewne i dawne pinezki, nowe_m – prawdopodobne) – sumuje je cntRazem.
// „usun” to pinezki ukryte przez administratora (kolumna ukryta_admin) – tylko u niego, zespół dalej je widzi.
const STAT = {
  nowe:     { label: 'Do odwiedzenia',        color: '#16a34a', on: true },
  reczne:   { label: 'Dodane ręcznie',        color: '#9333ea', on: true },
  ponownie: { label: 'Odwiedzić ponownie',    short: 'Ponownie',  color: '#f59e0b', on: true, icon: 'again', big: true },
  lead:     { label: 'Lead zebrany',          short: 'Leady',     color: '#0d9488', on: true, icon: 'lead',  big: true },
  spotkanie:{ label: 'Spotkanie umówione',    short: 'Spotkania', color: '#7c3aed', on: true, icon: 'meet',  big: true },
  umowa:    { label: 'Umowa',                 short: 'Umowy',     color: '#2563eb', on: true, icon: 'deal',  big: true },
  potencjal:{ label: 'Potencjał',             short: 'Potencjał', color: '#db2777', on: true, icon: 'star',  big: true, who: 'admin' },
  // C9 (21.12.2026): domy, które właściciel oznaczył u siebie jako „potencjał” – widzi je tylko konto, któremu administrator
  // włączył „Widzi najlepsze domy”. To nie jest status do ustawienia: lista przychodzi z bazy (funkcja pv_potencjal).
  polecane: { label: 'Najlepsze domy',        short: 'Najlepsze', color: '#db2777', on: true, icon: 'star',  big: true, who: 'polecane' },
  nie:      { label: 'Nie zainteresowany',    color: '#dc2626', on: false, icon: 'no' },
  // BZK/BIK (17.12.2026): brak zdolności kredytowej albo wpis w BIK – z obowiązkową notatką; brązowy, ikona karty
  bzk:      { label: 'BZK/BIK',               short: 'BZK/BIK',   color: '#92400e', on: true, icon: 'bzk' },
  usun:     { label: 'Usunięte (tylko u mnie)', color: '#374151', on: false, who: 'admin' }
};
let POT = new Set();   // id domów „najlepszych” dla tego konta (puste, gdy konto nie ma włączonego podglądu)
const widziPot = () => !!ME && !isAdmin() && ME.widzi_potencjal === true;
const forMe = k => STAT[k].who === 'polecane' ? widziPot() : !STAT[k].who || (STAT[k].who === 'admin') === isAdmin();
// kolejność na karcie domu; 'nikogo' to nie status w bazie, tylko skrót: „Odwiedzić ponownie” + dopisek w notatce (jak w kole)
const TILES = ['nikogo', 'nie', 'ponownie', 'spotkanie', 'lead', 'umowa', 'potencjal', 'bzk'];   // od najczęstszych pod drzwiami (ux 23.12)
const NIKOGO = { label: 'Nikogo nie ma', color: '#f59e0b', icon: 'home' };
// Podświetlony kafelek (31.12): po „Nikogo nie ma” właśnie on, choć w bazie to „Odwiedzić ponownie”. Poznajemy po dopisku w notatce: dzisiejszym albo ostatnim.
let nikPon = null;   // na tej karcie wybrano potem „Odwiedzić ponownie” (id domu)
function kafOn(p) {
  if (p.status !== 'ponownie' || nikPon === p.id) return p.status;
  const d = new Date(), z = n => String(n).padStart(2, '0'), dzis = z(d.getDate()) + '.' + z(d.getMonth() + 1), l = String(p.notatka || '').trim().split(/\r?\n/);
  return l.some((t, i) => { const m = t.match(/^Nikogo nie było (\d\d\.\d\d) \d\d:\d\d/); return m && (i === l.length - 1 || m[1] === dzis); }) ? 'nikogo' : p.status;
}
const kafRys = p => { const k = kafOn(p); document.querySelectorAll('.st').forEach(b => b.classList.toggle('on', b.dataset.s === k)); };
// Włączone grupy pamiętane osobno dla konta (23.12) – na jednym telefonie bywa handlowiec i administrator. Konto bez własnych
// ustawień zaczyna od dawnych, wspólnych. Przed zalogowaniem konto nie jest znane, więc ustawia je loadMe.
const STAT_ON = Object.fromEntries(Object.entries(STAT).map(([k, v]) => [k, v.on]));
const filtrKl = () => 'pv_filters' + (ME ? '_' + ME.id : '');
function filtryWczytaj() {
  for (const k in STAT) STAT[k].on = STAT_ON[k];
  try {
    const f = JSON.parse(localStorage.getItem(filtrKl()) || localStorage.getItem('pv_filters') || 'null'); if (!f) return;
    for (const k in f) if (STAT[k]) STAT[k].on = f[k];
  } catch (e) {} finally { STAT.nowe.on = false; }   // „Do odwiedzenia” przy każdym starcie wyłączone (użytkownik 23.12); włącza się w Filtrach
}
filtryWczytaj();

// ---------- Mapa: ortofotomapa Geoportalu na żywo (układ PUWG 1992) ----------
// RES[z] = rozdzielczość TILEMATRIX EPSG:2180:(z+2) z GetCapabilities GUGiK (ScaleDenominator × 0,00028), dokładnie.
// Do 21.12.2026 wartości były ucięte do 6 miejsc (np. 0.264583 zamiast 0.2645838625): ortofotomapa przesuwała się
// względem pinezek i warstw WMS do ok. 15 m przy największym przybliżeniu na wschodzie i południu Polski.
// Ostatnia (z 15) – powiększenie kafelka 16 (połowa RES[14]). Sprawdza narzedzia/test_res_orto.py.
const RES = [2116.6709, 1058.33545, 529.167725, 264.5838625, 132.29193125, 66.145965625, 26.45838625, 13.229193125,
             6.6145965625, 2.645838625, 1.3229193125, 0.529167725, 0.2645838625, 0.13229193125, 0.066145965625, 0.0330729828125];
const crs = new L.Proj.CRS('EPSG:2180',
  '+proj=tmerc +lat_0=0 +lon_0=19 +k=0.9993 +x_0=500000 +y_0=-5300000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs',
  { resolutions: RES, origin: [100000, 850000] });
let view = { c: [51.75, 19.45], z: 4 };
try { const v = JSON.parse(localStorage.getItem('pv_view') || 'null'); if (v) view = v; } catch (e) {}
// minZoom 0 – na telefonie widać całą Polskę (z granicami województw); wcześniej 2 (ok. 200 km szerokości)
const map = L.map('map', { crs, zoomControl: false, minZoom: 0, maxZoom: 15, preferCanvas: true }).setView(view.c, view.z);
// Podwójne stuknięcie na największym powiększeniu prosiło o poziom, którego nie ma, i kończyło się błędem „coordinates must be finite numbers”
{ const zz = map.setZoomAround; map.setZoomAround = function (p, z, o) { return zz.call(this, p, this._limitZoom(z), o); }; }
L.control.zoom({ position: 'bottomleft' }).addTo(map);
const ORTO = 'https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMTS/StandardResolution?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTOFOTOMAPA&STYLE=default&FORMAT=image/jpeg&TILEMATRIXSET=EPSG:2180';
const Orto = L.TileLayer.extend({ getTileUrl: c => `${ORTO}&TILEMATRIX=EPSG:2180:${c.z + 2}&TILEROW=${c.y}&TILECOL=${c.x}` });
const orto = new Orto('', { tileSize: 512, maxNativeZoom: 14, maxZoom: 15, attribution: 'Ortofotomapa, adresy, granice © GUGiK' }).addTo(map);
// „Cechy mapy” (17.12.2026): warstwy WMS GUGiK rysowane przez przeglądarkę – zero zapytań do Supabase.
// Numery domów i ulice osobno (dawniej jedna „Numery domów i ulice”, pv_addr), granice gmin i powiatów z PRG z nazwami.
const KIN = 'https://mapy.geoportal.gov.pl/wss/ext/KrajowaIntegracjaNumeracjiAdresowej', PRG = 'https://mapy.geoportal.gov.pl/wss/service/PZGIK/PRG/WMS/AdministrativeBoundaries';
const wms = (url, layers, minZoom, zIndex) => L.tileLayer.wms(url, { layers, format: 'image/png', transparent: true, version: '1.1.1', tileSize: 512, minZoom, maxZoom: 15, zIndex });
const CMAP = [   // [id przełącznika, klucz w telefonie, warstwa, domyślnie]
  ['addrLayer', 'pv_cm_nr', wms(KIN, 'A07_Punkty_adresowe', 11, 6), 1],
  ['ulLayer', 'pv_cm_ul', wms(KIN, 'A08_Ulice_Linie', 11, 5), 1],
  ['gmLayer', 'pv_cm_gm', wms(PRG, 'A03_Granice_gmin', 6, 4), 0],
  ['pwLayer', 'pv_cm_pw', wms(PRG, 'A02_Granice_powiatow', 6, 3), 0]];
function cmapSum() { const n = [...document.querySelectorAll('#cmapgrp input.sw')].filter(x => x.checked).length; $('cmapsum').textContent = n ? 'włączone: ' + n : ''; }
for (const [id, key, lyr, def] of CMAP) {
  let on = !!def;
  try { const v = localStorage.getItem(key), old = localStorage.getItem('pv_addr');
    on = v != null ? v === '1' : old != null && (id === 'addrLayer' || id === 'ulLayer') ? old !== '0' : !!def; } catch (e) {}
  $(id).checked = on; if (on) lyr.addTo(map);
  $(id).onchange = e => { e.target.checked ? lyr.addTo(map) : map.removeLayer(lyr); try { localStorage.setItem(key, e.target.checked ? '1' : '0'); } catch (_) {} cmapSum(); };
}
// ---------- Radar wyłączeń prądu i natężenie paneli na ulicach (28.12.2026) ----------
// Cały kod w warstwy.js, pobieranym dopiero po włączeniu którejś warstwy; domyślnie obie wyłączone. Tu tylko przełączniki i odczyt wczytanych domów.
const WARST = [['radLayer', 'pv_cm_rad', 'rad'], ['natLayer', 'pv_cm_nat', 'ul']]; let WAR = null, warP = null; const warWl = () => !!WAR && WARST.some(([id]) => $(id).checked);
const warstwyPlik = () => warP || (warP = new Promise((ok, nie) => { const s = document.createElement('script'); s.src = 'warstwy.js?v=' + WERSJA_APP; s.onload = ok; s.onerror = () => { s.remove(); warP = null; nie(new Error('plik')); }; document.head.append(s); })
  .then(() => { WAR = WAR || window.PVW({ map, L, esc, msg, wersja: WERSJA_APP, domy: () => warDomy(), maDomy: ll => maDomy(ll), wMoim: ll => wMoim(ll), niepewny: () => bezMen(), mojDom: p => p.przypisany === ME.id, widzi: async ll => { const { data, error } = await sb.rpc('pv_widzi', { p_lat: ll.lat, p_lon: ll.lng }); if (error) throw error; return data === true; }, liczy: p => warLiczy(p), swoj: id => byId[id], kto: () => ME && ME.id, laduje: () => LOADING && !viewMode(),
    pobierz: (s, n, w, e) => fetchWhere(q => q.is('ukryta_admin', false).gte('lat', s).lte('lat', n).gte('lon', w).lte('lon', e), LITE + ',przypisany'), gora: () => dolNagl(), zamknijKarty: () => closeSheets() }); }));
async function warstwa(id, k) {
  const on = $(id).checked; if (!on && !WAR) return;
  try { await warstwyPlik(); } catch (e) { msg('Nie udało się włączyć warstwy – sprawdź internet i spróbuj ponownie.', 4000); $(id).checked = false; cmapSum(); return; }
  WAR.ustaw(k, $(id).checked); zespWidok();
}
function warstwyStart() { for (const [id, , k] of WARST) if ($(id).checked) warstwa(id, k); }
for (const [id, key, k] of WARST) {
  try { $(id).checked = localStorage.getItem(key) === '1'; } catch (e) {}
  $(id).onchange = e => { try { localStorage.setItem(key, e.target.checked ? '1' : '0'); } catch (_) {} warstwa(id, k); if (e.target.checked) $('panel').classList.remove('open'); };
}
// Domy z panelami, które telefon ma wczytane, niezależnie od włączonych grup i filtrów (bez „Nie ma PV” i usuniętych). Pamiętane do następnego rysowania pinezek.
const warLiczy = p => { const a = isAdmin() && ADM[p.id]; return p.pv !== 'nie' && !p.ukryta_admin && p.status !== 'usun' && !(a && (a.pv === 'nie' || a.status === 'ukryj')); };
// Domy dochodzą też bez pełnego render() (tło handlowca, okolica): bez warNowe warstwa miałaby okolicę za wczytaną, a jej domów by nie widziała
const warNowe = () => { warD = null; if (WAR) WAR.dane(); };
let warD = null; function warDomy() { return warD || (warD = P.filter(warLiczy)); }
// Najpierw prostokąt wokół granicy (liczony raz na pobraną granicę): prawdziwy powiat ma ok. 1200 punktów, a menedżer może mieć ich kilkadziesiąt
const PROST = new WeakMap();
const prost = r => { let b = PROST.get(r); if (!b) { b = [Infinity, -Infinity, Infinity, -Infinity]; for (const [a, o] of r) { if (a < b[0]) b[0] = a; if (a > b[1]) b[1] = a; if (o < b[2]) b[2] = o; if (o > b[3]) b[3] = o; } PROST.set(r, b); } return b; };
const wProst = (ll, r) => { const b = prost(r); return ll.lat >= b[0] && ll.lat <= b[1] && ll.lng >= b[2] && ll.lng <= b[3]; };
const wTerenie = (ll, t) => { let w = false; for (const r of rings(t.poly)) if (wProst(ll, r)) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][0] > ll.lat) !== (r[j][0] > ll.lat) && ll.lng < (r[j][1] - r[i][1]) * (ll.lat - r[i][0]) / (r[j][0] - r[i][0]) + r[i][1]) w = !w; return w; };
// Czy konto widzi domy w tym miejscu: administrator wszędzie, zespół na własnym terenie (handlowiec: część wspólna z terenem menedżera).
// Baza nie daje handlowcowi terenu menedżera (reguła tereny_select): wtedy wystarcza własny, a wystające kawałki warstwa sprawdza pytaniem do bazy (niepewny, widzi)
const bezMen = () => !!ME && ME.rola === 'handlowiec' && !TER.some(t => t.user_id === ME.manager_id);
function wMoim(ll) { if (!ME) return false; if (viewMode()) return true; const w = u => TER.some(t => t.user_id === u && wTerenie(ll, t)); return w(ME.id) && (ME.rola !== 'handlowiec' || !!ME.manager_id && (bezMen() || w(ME.manager_id))); }
// Czy wśród pinezek w telefonie są wszystkie domy z tego miejsca. Administrator ma tylko grupy włączone w „Pokaż na mapie”, więc nigdy: warstwa dociąga domy sama (warstwy.js)
let PKTO = null;   // konto, dla którego P wczytało się do końca
function maDomy(ll) {
  if (!ME || LOADING || viewMode() || PKTO !== ME.id) return false;
  if (typeof KAF !== 'undefined' && !CALY && !KAF.has(kafK(Math.floor(ll.lat / KLAT), Math.floor(ll.lng / KLON)))) return false;   // wczytywanie kafelkami (gałąź „skala”)
  return wMoim(ll);
}
map.on('moveend', () => { try { const c = map.getCenter(); localStorage.setItem('pv_view', JSON.stringify({ c: [c.lat, c.lng], z: map.getZoom() })); } catch (e) {} });

// ---------- Wygląd mapy: granice i pinezki (wariant C „kontrastowy na ortofoto”, decyzja użytkownika 13.12.2026) ----------
// woj/pow – kolejne linie rysowane jedna na drugiej (obwódka, linia); powZ – przybliżenia, przy których widać granice
// powiatów; pin – kształt i wielkość pinezek (r – zwykła, rb – status). Warianty A i B: commit 32fbdff (gałąź wyglad-mapy).
const WYG = {
  woj: [{ color: '#111827', weight: 6.5, opacity: 0.55 }, { color: '#facc15', weight: 2.8, opacity: 1 }],
  pow: [{ color: '#111827', weight: 2.6, opacity: 0.3 }, { color: '#fde68a', weight: 1.2, opacity: 0.85, dashArray: '6 4' }], powZ: [3, 8],
  pin: { ksztalt: 'kropla', r: 5, rb: 6.5, obw: 1.8, cien: true }
};
try { localStorage.removeItem('pv_wyglad'); } catch (e) {}   // pozostałość po porównaniu wariantów

// ---------- Granice województw i powiatów (orientacja przy oddalonej mapie) ----------
// Pliki statyczne z PRG GUGiK: granice_woj.json (uproszczony do 150 m, narzedzia/granice_woj.py) – pobierany raz po
// wczytaniu pinezek; granice_pow.json (granice powiatów wewnątrz województw, 60 m, narzedzia/granice_pow.py) – dopiero
// gdy mapa jest w przybliżeniach WYG.powZ. Osobne warstwy pod pinezkami i terenami, nie łapią stuknięć. Linie do
// przybliżenia 8 (dalej uproszczenie byłoby widoczne), nazwy województw do przybliżenia 5.
const GRAN_V = '2026120701', POW_V = '2026121301', GRAN_MAXZ = 8, GRAN_LBLZ = 5;
map.createPane('granice'); map.getPane('granice').style.zIndex = 340; map.getPane('granice').style.pointerEvents = 'none';
map.createPane('granice_pow'); map.getPane('granice_pow').style.zIndex = 335; map.getPane('granice_pow').style.pointerEvents = 'none';
const granLines = L.layerGroup(), granLbls = L.layerGroup(), powLines = L.layerGroup();
let granOk = false, powOk = false;
const powIn = z => z >= WYG.powZ[0] && z <= WYG.powZ[1];
function granUpd() {
  if (!granOk) return; const z = map.getZoom(), dyr = powWidac(); miastaUpd();   // dyr – mapa dyrektora: jej liczby i nazwy powiatów zamiast nazw miast i kresek
  const sh = (l, on) => on ? (map.hasLayer(l) || l.addTo(map)) : (map.hasLayer(l) && map.removeLayer(l));
  sh(granLines, z <= GRAN_MAXZ); sh(granLbls, z <= GRAN_LBLZ && (!dyr || z === POWZ_WOJ));
  if (powOk) sh(powLines, powIn(z) && !dyr); else if (powIn(z) && !dyr) loadPow();
}
// Linia granic z zapamiętanym rzutowaniem: przeliczenie stopni na układ PUWG 1992 (proj4) robione RAZ, przy każdej
// zmianie przybliżenia już tylko mnożenie. Bez tego 55 tys. punktów granic powiatów blokowało telefon ok. 2 s na zoom.
// options.pp – punkty już przeliczone (wspólne dla obwódki i linii, liczone w kawałkach, żeby nie zamrozić ekranu).
const GPoly = L.Polyline.extend({
  _projectLatlngs(latlngs, result, pb) {
    const m = this._map, crs = m.options.crs, s = crs.scale(m.getZoom()), po = m.getPixelOrigin(), T = crs.transformation;
    if (!this._pp) this._pp = this.options.pp || (latlngs[0] instanceof L.LatLng ? [latlngs] : latlngs).map(r => r.map(ll => crs.projection.project(ll)));
    for (const ring of this._pp) {
      const o = new Array(ring.length);
      for (let i = 0; i < ring.length; i++) { const q = T.transform(ring[i], s)._round()._subtract(po); o[i] = q; pb.extend(q); }
      result.push(o);
    }
  },
  setLatLngs(l) { this._pp = null; return L.Polyline.prototype.setLatLngs.call(this, l); }
});
async function loadGranice() {
  if (granOk || loadGranice.busy) return; loadGranice.busy = true;
  try {
    const d = await (await fetch('granice_woj.json?v=' + GRAN_V)).json();
    const GRR = L.svg({ pane: 'granice' });
    const o = { renderer: GRR, pane: 'granice', interactive: false, smoothFactor: 1.5, lineJoin: 'round' };
    for (const s of WYG.woj) new GPoly(d.linie, { ...o, ...s }).addTo(granLines);   // obwódka, potem linia
    for (const w of d.podpisy) L.marker(w.p, { pane: 'granice', interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'wojlbl', html: `<span>${esc(w.n)}</span>`, iconSize: [0, 0] }) }).addTo(granLbls);
    granOk = true; granUpd();
  } catch (e) { /* bez granic aplikacja działa jak dawniej */ }
  finally { loadGranice.busy = false; }
}
async function loadPow() {
  if (powOk || loadPow.busy) return; loadPow.busy = true;
  try {
    const d = await (await fetch('granice_pow.json?v=' + POW_V)).json();
    // zapis zwarty: [lat0, lon0, dlat1, dlon1, …] w 1/10000 stopnia
    const ll = d.linie.map(f => { const o = []; let a = 0, b = 0;
      for (let i = 0; i < f.length; i += 2) { a += f[i]; b += f[i + 1]; o.push([a / 1e4, b / 1e4]); } return o; });
    // przeliczenie na PUWG 1992 raz, w kawałkach po ok. 4 tys. punktów (między nimi ekran reaguje na palec)
    const prj = map.options.crs.projection, pp = []; let n = 0;
    for (const r of ll) { pp.push(r.map(q => prj.project(L.latLng(q)))); n += r.length;
      if (n > 4000) { n = 0; await new Promise(res => setTimeout(res, 0)); } }
    const PR = L.svg({ pane: 'granice_pow' });
    const o = { renderer: PR, pane: 'granice_pow', interactive: false, smoothFactor: 1.5, lineJoin: 'round', pp };
    for (const s of WYG.pow) new GPoly(ll, { ...o, ...s }).addTo(powLines);
    powOk = true; granUpd();
  } catch (e) { /* bez granic powiatów aplikacja działa jak dawniej */ }
  finally { loadPow.busy = false; }
}
// ---------- Siedziby powiatów (punkt odniesienia, zlecenie 17.12.2026) ----------
// Plik statyczny miasta_pow.json (ok. 11 kB, gzip ok. 5 kB; narzedzia/miasta_pow.py, Wikidata CC0): 335 miast – każda
// siedziba powiatu i każde miasto na prawach powiatu, [lat, lon, nazwa, klasa] (2 wojewódzkie, 1 na prawach powiatu,
// 0 siedziba powiatu). Bez zapytań do bazy. Pobierany raz, dopiero gdy mapa jest w przybliżeniach MIASTA_Z (po granicach).
// Osobna warstwa POD pinezkami (pinezka zawsze przykrywa napis), nie łapie stuknięć. Napisy, które by na siebie
// zachodziły, są chowane (zostaje kropka) – najpierw ustępują mniejsze miasta; wynik liczony raz na przybliżenie.
const MIASTA_V = '2026121701', MIASTA_Z = [2, 9], MIASTA_Z0 = 3;   // klasa 2 od przybliżenia 2, pozostałe od 3
map.createPane('miasta'); map.getPane('miasta').style.zIndex = 345; map.getPane('miasta').style.pointerEvents = 'none';
const miastaLyr = [L.layerGroup(), L.layerGroup()];   // [0] wojewódzkie, [1] pozostałe
let MIASTA = null; const miastaUkr = {};
function miastaUpd() {
  const z = map.getZoom(), dyr = powWidac(), w = z >= MIASTA_Z[0] && z <= MIASTA_Z[1] && (!dyr || z === POWZ_WOJ + 1);
  if (!MIASTA) { if (w) loadMiasta(); return; }
  const sh = (l, on) => on ? (map.hasLayer(l) || l.addTo(map)) : (map.hasLayer(l) && map.removeLayer(l));
  sh(miastaLyr[0], w); sh(miastaLyr[1], w && z >= MIASTA_Z0 && !dyr);
  if (!w) return;
  if (!miastaUkr[z]) {   // które napisy schować przy tym przybliżeniu (zachodzą na większe albo wcześniejsze)
    const zaj = [], ukr = new Set();
    for (const m of MIASTA) {
      if (m.k < 2 && z < MIASTA_Z0) continue;
      const q = map.project(m.ll, z), sz = m.k === 2 ? 7.4 : 6.6;
      const b = [q.x - 5, q.y - 9, q.x + 8 + m.n.length * sz, q.y + 9];
      if (zaj.some(o => b[0] < o[2] && o[0] < b[2] && b[1] < o[3] && o[1] < b[3])) ukr.add(m); else zaj.push(b);
    }
    miastaUkr[z] = ukr;
  }
  for (const m of MIASTA) { const el = m.mk.getElement(); if (el) el.classList.toggle('bez', miastaUkr[z].has(m)); }
}
async function loadMiasta() {
  if (MIASTA || loadMiasta.busy) return; loadMiasta.busy = true;
  try {
    const d = await (await fetch('miasta_pow.json?v=' + MIASTA_V)).json();
    const lista = d.miasta.map(([lat, lon, n, k]) => ({ ll: L.latLng(lat, lon), n, k }))
      .sort((a, b) => b.k - a.k || b.n.length - a.n.length);   // większe miasta mają pierwszeństwo napisu
    for (const m of lista) m.mk = L.marker(m.ll, { pane: 'miasta', interactive: false, keyboard: false,
      icon: L.divIcon({ className: 'mpow k' + m.k, html: `<i></i><span>${esc(m.n)}</span>`, iconSize: [0, 0] }) }).addTo(miastaLyr[m.k === 2 ? 0 : 1]);
    MIASTA = lista; miastaUpd();
  } catch (e) { /* bez miast aplikacja działa jak dawniej */ }
  finally { loadMiasta.busy = false; }
}
map.on('zoomend', granUpd);

// ---------- Pinezki: rysowanie na płótnie (kółko albo kropla) ----------
// Wielkość obrazka zależy od wariantu, ale pole dotyku zostaje jak dawniej (promień 19 px, status 21 px),
// żeby mniejszą pinezkę dalej łatwo trafić palcem. Kropla: czubek w miejscu domu, główka nad nim (dach widać).
const Pin = L.CircleMarker.extend({
  _head() { return this.options.kropla ? this._point.subtract([0, this._radius * 2]) : this._point; },
  _updateBounds() {
    const h = this.options.hitR + 2, up = this.options.kropla ? this._radius * 3.4 + 4 : 0;
    this._pxBounds = new L.Bounds(this._point.subtract([h, Math.max(h, up)]), this._point.add([h, h]));
  },
  _containsPoint(p) {
    if (p.distanceTo(this._head()) <= this.options.hitR) return true;
    return this.options.kropla && p.distanceTo(this._point) <= this.options.hitR;
  },
  _updatePath() {
    const rn = this._renderer; if (!rn._drawing || this._empty()) return;
    const c = rn._ctx, o = this.options, r = this._radius, w = o.weight, x = this._point.x, y = this._point.y;
    const shape = (R, lift) => {
      c.beginPath();
      if (!o.kropla) { c.arc(x, y, R, 0, 2 * Math.PI); return; }
      const hy = y - r * 2, d = r * 2 - lift, b = Math.acos(Math.min(R / d, 0.99));
      c.moveTo(x, hy + d); c.arc(x, hy, R, Math.PI / 2 + b, Math.PI / 2 - b); c.closePath();
    };
    c.globalAlpha = 1; c.setLineDash && c.setLineDash([]);
    if (o.cien) { shape(r + w + 1.2, -1.5); c.fillStyle = 'rgba(17,24,39,.55)'; c.fill(); }
    shape(r + w, 0); c.fillStyle = o.color; c.fill();
    shape(r, w * 1.6); c.fillStyle = o.fillColor; c.fill();
  }
});

// ---------- Pomocnicze ----------
// msg.brak (22.12): w pamięci telefonu nie ma miejsca na kolejkę zmian – zmiana jest tylko w otwartej aplikacji (oqSave). Dopóki tak
// jest, żaden komunikat nie mówi „zapisano” i każdy ostrzega przed zamknięciem aplikacji.
const BRAK = 'Telefon nie ma miejsca na zapis zmian – nie zamykaj aplikacji, dopóki się nie wyślą.';
function msg(t, ms) {
  if (msg.brak) { t = t === BRAK || /^(Zapisano|Notatka zapisana|Dodano|Status wyczyszczony|Wyczyszczono|Czeka na internet)/.test(t) ? BRAK : t + ' ' + BRAK; ms = ms === 0 ? 0 : Math.max(ms || 0, 8000); }
  const m = $('msg'); m.textContent = t; m.style.display = 'block'; clearTimeout(msg.h); if (ms !== 0) msg.h = setTimeout(() => m.style.display = 'none', ms || 2500);
}
const esc = t => String(t ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// Nawigacja: autem (13.12); pieszo, gdy telefon zna pozycję, a dom jest bliżej niż NAV_PIESZO metrów (21.12 – między domami na jednej ulicy).
const NAV_PIESZO = 400;
const pieszo = p => !!me && dist(me, p) < NAV_PIESZO;
const navUrl = p => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lon}&travelmode=${pieszo(p) ? 'walking' : 'driving'}`;
// Kod pocztowy (pins.kod_pocztowy z PRG, sql/25, 17.12): „ul. X 5, 26-200 Końskie”; wieś „Niziny 159, 28-142”. Bez kodu – jak dawniej.
// Kod jest w pełnym wierszu (handlowcy, umowy, karta domu po otwarciu); lekkie kolumny administratora (LITE) go nie mają – egress.
const kodP = p => /^\d{2}-\d{3}$/.test(p.kod_pocztowy || '') ? p.kod_pocztowy : '';
const title = p => p.adres ? p.adres + (p.miejscowosc && !p.adres.includes(p.miejscowosc) ? ', ' + (kodP(p) ? kodP(p) + ' ' : '') + p.miejscowosc : kodP(p) ? ', ' + kodP(p) : '') : 'Dom z PV (bez adresu)';
function cat(p) {
  const a = isAdmin() ? ADM[p.id] : null;            // prywatny status administratora (tabela pin_admin)
  if (isAdmin() && (p.ukryta_admin || (a && a.status === 'ukryj'))) return 'usun';
  if (p.status && STAT[p.status]) return p.status;
  if (a && a.status === 'potencjal') return 'potencjal';
  if (POT.has(p.id) && widziPot()) return 'polecane';
  if (p.zrodlo === 'reczne') return 'reczne';
  return 'nowe';
}
function dist(a, b) { const R = 6371000, r = Math.PI / 180, dl = (b.lat - a.lat) * r, dn = (b.lon - a.lon) * r;
  const x = Math.sin(dl / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dn / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(x)); }
const fmtDist = m => m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km';

// ---------- Dane ----------
let P = [], byId = {}, cur = null, me = null, meMarker = null;
// ADM – prywatne statusy administratora z ocen zza biurka: { pin_id: { status: 'potencjal'|'ukryj'|null, pv } }.
// Tabela pin_admin jest dostępna tylko dla administratora (RLS) – zespół jej nie pobiera i widzi pinezki bez zmian.
// Pobieramy go raz przy starcie, po „Odśwież dane”, po wczytaniu statusów z pliku i po powrocie do aplikacji –
// nie przy każdym przesunięciu mapy.
let ADM = {}, ADM_OK = false;
async function loadAdm() {
  if (!isAdmin()) { ADM = {}; return; }
  const rows = await fetchPaged('pin_admin', 'pin_id,status,pv', q => q, 'pin_id');
  ADM = Object.fromEntries(rows.map(r => [r.pin_id, r])); ADM_OK = true;
}
// Pobieranie paczkami po 1000 (limit bazy): pierwsza paczka podaje liczbę wierszy, resztę pobieramy po kilka naraz.
const PG = 1000, PAR = 6;
// seq = true: bez liczenia i po kolei (zespół – tam koszt to sprawdzanie terenu w bazie dla każdego zapytania). Następna paczka zaczyna się
// za ostatnim numerem poprzedniej, nie od miejsca w kolejce: gdy ktoś w trakcie zmieni status, kolejka się przesuwa i inny dom by wypadł (31.12).
async function fetchPaged(table, cols, fn, key, seq) {
  if (seq) {
    for (let out = [], ost = null; ;) {
      let q = fn(sb.from(table).select(cols)); if (ost !== null) q = q.gt(key, ost);
      const r = await q.order(key).limit(PG); if (r.error) throw r.error;
      out = out.concat(r.data); if (r.data.length < PG) return out;
      ost = r.data[PG - 1][key];
    }
  }
  const page = (from, count) => fn(sb.from(table).select(cols, count ? { count: 'exact' } : undefined)).order(key).range(from, from + PG - 1);
  const r0 = await page(0, true); if (r0.error) throw r0.error;
  const parts = [r0.data];
  if (r0.data.length === PG) {
    const starts = []; for (let f = PG; f < (r0.count || 0); f += PG) starts.push(f);
    const res = new Array(starts.length); let i = 0;
    await Promise.all(Array.from({ length: Math.min(PAR, starts.length) }, async () => {
      while (i < starts.length) { const k = i++; const r = await page(starts[k]); if (r.error) throw r.error; res[k] = r.data; }
    }));
    parts.push(...res);
    // ostatnia paczka pełna (ktoś dopisał wiersze w międzyczasie albo baza nie podała liczby) – dociągamy dalej po kolei
    let next = PG * parts.length;
    while (parts[parts.length - 1].length === PG) { const r = await page(next); if (r.error) throw r.error; parts.push(r.data); next += PG; }
  }
  const m = new Map(); for (const d of parts) for (const r of d) m.set(r[key], r);   // bez powtórek na styku paczek
  return [...m.values()];
}
const R = L.canvas({ tolerance: 10 });
const layer = L.layerGroup().addTo(map);

async function loadMe() {
  const { data: s } = await sb.auth.getSession(); const user = s && s.session && s.session.user;
  if (!user) throw new Error('brak sesji');
  const { data, error } = await sb.from('profiles').select('*').eq('id', user.id).maybeSingle();
  if (error) throw error;
  ME = data || { id: user.id, email: user.email, rola: null };
  filtryWczytaj();
  document.body.classList.remove('role-admin', 'role-manager', 'role-handlowiec');
  if (ME.rola) document.body.classList.add('role-' + ME.rola);
  const n = fullName(ME);
  const rola = ROLE_LBL[ME.rola] || 'Brak roli';   // konto bez imienia: tytułem jest rola, nie długi adres e-mail
  $('who').innerHTML = `<div class="ava">${esc((n || '?').trim().charAt(0).toUpperCase())}</div><div class="kto"><div class="wt"><div class="n">${esc(ME.imie || rola)}</div>` +
    (ME.imie ? `<span class="badge ${esc(ME.rola || '')}">${esc(rola)}</span>` : '') + `</div><small>${esc(ME.email || '')}</small></div>`;
  updTrackInfo(); flushTrack();
  renderTiles();
  if (OQ.some(x => !x.uid)) { OQ.forEach(x => { x.uid = x.uid || ME.id; }); oqSave(); }   // kolejka z dawnej wersji nie miała konta
}
// ---------- Termin powrotu „Wróć o…” (C4, 21.12.2026) ----------
// Kolumna pins.powrot (sql/31). Bez niej (baza przed zmianą schematu) wybór terminu i lista „Powroty” są ukryte,
// a zapis nie wysyła pola. Wynik sprawdzenia zapamiętany w telefonie na następny start.
let POWROT = localStorage.getItem('pv_powrot') === '1';
async function wykryjPowrot() {
  try {
    const r = await sb.from('pins').select('id,powrot').limit(1);
    if (!r.error) POWROT = true;
    else if (r.error.code === '42703' || /powrot/.test(r.error.message || '')) POWROT = false;
    else return;
    localStorage.setItem('pv_powrot', POWROT ? '1' : '0');
  } catch (e) {}
}
// ---------- Data umowy (23.12.2026) ----------
// Kolumna pins.data_umowy (sql/32, sam dzień RRRR-MM-DD): kiedy umowę podpisano, a nie kiedy wpisano ją do aplikacji.
// Bez kolumny (baza przed zmianą schematu) pole i dopiski są ukryte, zapis nie wysyła pola, daty liczą się jak dawniej.
let DATAU = localStorage.getItem('pv_dataum') === '1';
async function wykryjDateUmowy() {
  try {
    const r = await sb.from('pins').select('id,data_umowy').limit(1);
    if (!r.error) DATAU = true;
    else if (r.error.code === '42703' || /data_umowy/.test(r.error.message || '')) DATAU = false;
    else return;
    localStorage.setItem('pv_dataum', DATAU ? '1' : '0');
  } catch (e) {}
}
const umDnia = p => (DATAU && p.data_umowy) || ymd(new Date(p.zmieniono));   // dzień umowy; bez wpisanej daty – ostatnia zmiana
const umBezDaty = p => DATAU && p.status === 'umowa' && !p.data_umowy;
const fmtDzien = d => new Date(d + 'T12:00:00').toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' });
const dniTemu = n => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
// Administrator widzi tereny wszystkich (setki powiatów, w pomiarze ok. 5,6 MB): przy starcie bierze same nazwy i prostokąty, a dokładne granice
// tylko z miejsca na ekranie (terGran). Zespół dostaje swoje granice od razu, bo według nich pyta o domy.
const TERPOLY = new Map(), terLeci = new Set();   // granice już pobrane i te w drodze, po numerze terenu
const terRamka = t => t.poly ? L.latLngBounds(rings(t.poly).flat()) : [t.min_lat, t.max_lat, t.min_lon, t.max_lon].every(Number.isFinite) ? L.latLngBounds([t.min_lat, t.min_lon], [t.max_lat, t.max_lon]) : null;
async function terGran() {
  if (!GOTOWE || !isAdmin() || !$('terLayer').checked || powTu()) return;   // przy starcie dopiero po ustawieniu mapy
  const b = map.getBounds().pad(0.3), l = TER.filter(t => !t.poly && !terLeci.has(t.id) && (r => !r || r.intersects(b))(terRamka(t))).map(t => t.id); if (!l.length) return;
  l.forEach(i => terLeci.add(i)); const cz = []; for (let i = 0; i < l.length; i += 40) cz.push(l.slice(i, i + 40));
  await Promise.all(Array.from({ length: Math.min(4, cz.length) }, async () => { for (let c; (c = cz.shift());) {
    try { const { data, error } = await sb.from('tereny').select('id,poly').in('id', c); if (error) throw error; for (const x of data) TERPOLY.set(x.id, x.poly); } catch (e) {}   // bez sieci: ponowi następny ruch mapy
    c.forEach(i => terLeci.delete(i)); } }));
  let n = 0; for (const t of TER) if (!t.poly && TERPOLY.has(t.id)) { t.poly = TERPOLY.get(t.id); n++; }
  if (n) renderTer();
}
async function loadTeam() {
  const adm = isAdmin();
  const [u, t] = await Promise.all([sb.from('profiles').select('*'), sb.from('tereny').select(adm ? 'id,user_id,nazwa,teryt,min_lat,max_lat,min_lon,max_lon' : 'id,user_id,nazwa,poly,teryt').order('id')]);
  if (u.error) throw u.error; if (t.error) throw t.error;
  USERS = Object.fromEntries(u.data.map(x => [x.id, x])); TER = t.data; if (adm) for (const x of TER) if (TERPOLY.has(x.id)) x.poly = TERPOLY.get(x.id);
  renderTer(); if ($('team').classList.contains('open')) fillTeam();
}
// Widoczność (użytkownik 31.12.2026): wszystkie włączone grupy widać przy każdym przybliżeniu, także przy całej Polsce. Wyjątek: bardzo duży,
// zielony zbiór „Do odwiedzenia” – dopiero od ZDOMY (ok. 10 × 21 km). Ten sam próg działa przy pobieraniu i przy rysowaniu.
// Poniżej MINZ (ok. 20 × 40 km) pinezki są małymi punktami, a administrator widzi pod nimi mapę dyrektora.
const MINZ = 5, ZDOMY = 6;
const widacKat = () => map.getZoom() >= ZDOMY ? () => true : k => k !== 'nowe';
// Dom przekazany temu kontu („idź tam”), jeszcze bez statusu: widać go od razu po starcie, także przy wyłączonym „Do odwiedzenia” (użytkownik 28.12),
// przy każdym przybliżeniu, tak jak „Odwiedzić ponownie”. Administratora nie dotyczy.
const przekMi = p => !viewMode() && !!ME && !p.status && p.przypisany === ME.id;
const wlaczony = p => { const s = STAT[cat(p)]; return !!s && (s.on || przekMi(p)); };   // grupa włączona w Filtrach albo dom przekazany mnie
let CNT_STALE = false;   // ostatnie pobranie liczników z bazy nie udało się (pokazujemy zapamiętane)
// Administrator: małe grupy pobieramy zawsze z całej bazy (LOADED – które już są), więc przesuwanie mapy nic nie kosztuje i żadna nie znika.
// „Do odwiedzenia” (ponad 700 tys.) tylko dla obszaru ekranu z bliska: VIEWB – obszar wczytany, VIEWL – w drodze.
let dociaga = 0;   // ile pobrań włączonych właśnie grup trwa (LOADED ma je już na liście)
let VIEWB = null, VIEWL = null, CNT = null, LOADED = null, GEN = 0, LOADING = false;
const viewMode = () => isAdmin();
const cntRazem = c => { if (c && ('nowe_p' in c || 'nowe_m' in c)) { c.nowe = (c.nowe_p || 0) + (c.nowe_m || 0); delete c.nowe_p; delete c.nowe_m; } return c; };
try { CNT = cntRazem(JSON.parse(localStorage.getItem('pv_cnt') || 'null')); } catch (e) {}   // ostatnie liczniki – od razu na ekranie
// Szybki start: ostatni zestaw pinezek pobrany dla całej Polski (te same filtry, to samo konto) zapisany w telefonie,
// rysowany od razu po zalogowaniu i zastępowany świeżymi danymi z bazy. Tylko lekkie kolumny (LITE).
// Wiersz to lista wartości w kolejności LITE (połowa miejsca), na końcu prywatny status administratora.
const PCACHE = 'pv_pincache', pcols = () => LITE.split(',');
const catKey = cats => [...cats].sort().join(',');
function cacheSave() {
  try {
    if (!viewMode() || !LOADED || !ME) { localStorage.removeItem(PCACHE); return; }
    const keys = pcols(), rows = P.filter(p => cat(p) !== 'nowe').map(p => { const a = ADM[p.id] || {}; return [...keys.map(k => p[k] ?? null), a.status ?? null, a.pv ?? null]; });
    const s = JSON.stringify({ uid: ME.id, cats: catKey(LOADED), t: Date.now(), k: LITE, R: rows });
    if (s.length > 2e6) localStorage.removeItem(PCACHE); else localStorage.setItem(PCACHE, s);
  } catch (e) { try { localStorage.removeItem(PCACHE); } catch (_) {} }
}
document.addEventListener('visibilitychange', () => { if (document.hidden && LOADED && !LOADING && !dociaga) cacheSave(); });   // zmiany z tej sesji też mają być widoczne od razu po następnym otwarciu
function cacheShow() {   // zwraca true, jeśli coś narysowano z pamięci telefonu
  try {
    if (!viewMode() || P.length) return false;
    const c = JSON.parse(localStorage.getItem(PCACHE) || 'null');
    const cc = new Set(c && typeof c.cats === 'string' ? c.cats.split(',') : []);
    if (!c || c.uid !== ME.id || c.k !== LITE || !Array.isArray(c.R) || ![...rzadkie()].every(k => cc.has(k))) return false;
    const keys = pcols(), n = keys.length;
    P = c.R.map(r => asLite(Object.fromEntries(keys.map((k, i) => [k, r[i]])))); byId = Object.fromEntries(P.map(p => [p.id, p]));
    if (!ADM_OK) ADM = Object.fromEntries(c.R.filter(r => r[n] || r[n + 1]).map(r => [r[0], { pin_id: r[0], status: r[n], pv: r[n + 1] }]));
    LOADED = cc; VIEWB = null;
    applyQueue(); render(); return true;
  } catch (e) { return false; }
}
// Do mapy, filtrów i list wystarczą te kolumny. Pełny wiersz (dane klienta, termin, kto zmienił…) dociągamy
// po otwarciu karty domu (ensureFull). Leady/spotkania/umowy zawsze pobieramy w całości (listy, grafik, eksport).
// zmieniono (P1, 21.12) – wersja wiersza: bez niej nie da się sprawdzić przed zapisem, czy ktoś nie zmienił domu.
const LITE = 'id,lat,lon,status,ukryta_admin,zrodlo,pewnosc,adres,miejscowosc,gmina,pv,notatka,zmieniono';
const fetchWhere = (fn, cols, seq) => fetchPaged('pins', cols || '*', fn, 'id', seq);
const asLite = r => { delete r.pin_admin; r._lite = true; return r; };
function mergePins(lite, full) { const m = new Map(); for (const x of lite) m.set(x.id, x); for (const x of full) m.set(x.id, x); return [...m.values()]; }
// Administrator: z bazy pobieramy tylko domy, które mogą być widoczne przy włączonych filtrach.
// Warunki odpowiadają funkcji cat() (pobieramy nadzbiór; ostatecznie filtruje cat() jak dotąd):
//  usun – ukryta_admin albo status 'usun' w pins, albo prywatny status 'ukryj' (pin_admin);
//  statusy sprzedażowe – status w pins (bez ukrytych); potencjal – status w pins albo prywatny 'potencjal';
//  reczne / nowe – bez statusu i nieukryte (reczne: + źródło).
const ADMIN_CATS = Object.keys(STAT).filter(k => STAT[k].who !== 'team' && STAT[k].who !== 'polecane');
const SALES = ['ponownie', 'lead', 'spotkanie', 'umowa', 'nie', 'potencjal', 'bzk'];
const onCats = () => new Set(ADMIN_CATS.filter(k => STAT[k].on));
const PELNE = ['lead', 'spotkanie', 'umowa', 'bzk'];   // te grupy pobieramy zawsze, w pełnych wierszach
const rzadkie = () => new Set([...onCats()].filter(k => k !== 'nowe'));   // włączone małe grupy
const obszar = () => STAT.nowe.on && map.getZoom() >= ZDOMY ? map.getBounds().pad(0.3) : null;   // skąd potrzeba „Do odwiedzenia”; null = teraz niepotrzebne
function areaFilter(cats) {
  if (ADMIN_CATS.every(k => cats.has(k))) return null;   // wszystko włączone – bez warunku
  const or = [], st = SALES.filter(k => cats.has(k)), free = 'status.is.null,ukryta_admin.is.false';
  if (cats.has('usun')) or.push('ukryta_admin.is.true', 'status.eq.usun');
  if (st.length) or.push(`and(status.in.(${st.join(',')}),ukryta_admin.is.false)`);
  if (cats.has('nowe')) or.push(`and(${free})`);
  else if (cats.has('reczne')) or.push(`and(${free},zrodlo.eq.reczne)`);
  const adm = [cats.has('potencjal') && 'potencjal', cats.has('usun') && 'ukryj'].filter(Boolean);
  return { or: or.join(','), adm };
}
async function fetchArea(b, cats) {   // b = null – cała baza (małe grupy)
  const box = !b ? q => q : q => q.gte('lat', b.getSouth()).lte('lat', b.getNorth()).gte('lon', b.getWest()).lte('lon', b.getEast());
  const f = areaFilter(cats), jobs = [];
  if (!f) jobs.push(fetchWhere(box, LITE));
  else {
    if (f.or) jobs.push(fetchWhere(q => box(q).or(f.or), LITE));
    // domy z prywatnym statusem (pin_admin) – złączenie po stronie bazy, bez listy id.
    // 19.12: od strony pin_admin (kilka tys. wierszy), nie pins (724 tys.): dawne pins?pin_admin!inner z count=exact
    // przechodziło całą tabelę pins (2,2 s w bazie przy 724 tys. wierszy, rosło z każdym województwem).
    if (f.adm.length) {
      const boxA = !b ? q => q : q => q.gte('pins.lat', b.getSouth()).lte('pins.lat', b.getNorth()).gte('pins.lon', b.getWest()).lte('pins.lon', b.getEast());
      jobs.push(fetchPaged('pin_admin', 'pin_id,pins!inner(' + LITE + ')', q => boxA(q).in('status', f.adm), 'pin_id').then(rows => rows.map(r => r.pins).filter(Boolean)));
    }
  }
  return [].concat(...(await Promise.all(jobs))).map(asLite);
}
// ---------- Zespół: wczytywanie po kawałku terenu (skala, 27.12.2026) ----------
// Do 27.12 menedżer i handlowiec pobierali przy każdym starcie i powrocie cały teren w pełnych wierszach. Teraz:
//  * PRACA – domy ze statusem i dodane ręcznie: zawsze z całego terenu, w pełnych wierszach (listy klientów, grafik, powroty, „Moja sprzedaż”);
//  * PRZEKAZANE MNIE – też zawsze: reguła dostępu pokazuje je nawet poza terenem konta, gdzie o kafelki nie pytamy;
//  * reszta („Do odwiedzenia”) – w pełnych wierszach (karta i formularz otwierają się bez czekania na sieć), kafelkami ok. 5,5 × 5,5 km, tylko gdy są potrzebne: widok od ZDOMY przy włączonej grupie, okolica dla listy
//    najbliższych, trasy i szukania. Wczytane kafelki zostają do końca sesji;
//  * handlowiec: po pierwszym ekranie reszta jego terenu dociąga się po cichu w tle (CALY), więc bez zasięgu dalej ma w telefonie wszystko.
// Zakres widoczności pilnuje baza (RLS) – tu tylko mniej pytamy.
const KLAT = 0.05, KLON = 0.08, KAF_MAX = 40000, TLO_MAX = 40000, TLO_BLOK = 4;
// SWIEZE – kafelki pobrane od ostatniego odświeżenia danych; pozostałe pokazujemy dalej, a odświeżamy, gdy użytkownik na nie spojrzy.
// SWDOM – to samo dla pojedynczego domu otwartego z listy, szukania albo trasy
let SWIEZE = new Set(), SWDOM = new Set();
let KAF = new Set(), CALY = false;   // KAF – klucze wczytanych kafelków; CALY – w telefonie jest cały teren konta
const kafK = (i, j) => i + ':' + j, kafDomu = p => kafK(Math.floor(p.lat / KLAT), Math.floor(p.lon / KLON));
const kafZakres = b => [Math.floor(b.getSouth() / KLAT), Math.floor(b.getNorth() / KLAT), Math.floor(b.getWest() / KLON), Math.floor(b.getEast() / KLON)];
const mojTeren = () => ME ? TER.filter(t => t.user_id === ME.id) : [];
// Handlowiec nie dostaje z bazy terenu menedżera (reguła tereny_select), dlatego w znaku jest numer menedżera, a zmianę jego terenu wykrywa zespLicz
const terZnak = () => ME ? ((USERS[ME.id] || ME).manager_id || '') + '|' + mojTeren().map(t => t.id + '/' + JSON.stringify(t.poly).length).sort().join() : '';
let terRamkiZ = null, terRamkiL = [];
function terRamki() {   // prostokąty wokół poszczególnych części mojego terenu
  const z = terZnak(); if (z === terRamkiZ) return terRamkiL; terRamkiZ = z;
  return terRamkiL = mojTeren().flatMap(t => rings(t.poly).map(r => L.latLngBounds(r)));
}
// Brakujące kafelki obszaru jako najmniejsza liczba prostokątów (pasy o tej samej szerokości łączymy). Poza terenem konta nie pytamy.
function kafBraki(b, stare) {
  const [s, n, w, e] = kafZakres(b), T = terRamki(), pasy = [];
  for (let i = s; i <= n; i++) for (let j = w; j <= e; j++) {
    if ((stare || KAF).has(kafK(i, j))) continue;
    if (T.length && !T.some(t => t.getSouth() <= (i + 1) * KLAT && t.getNorth() >= i * KLAT && t.getWest() <= (j + 1) * KLON && t.getEast() >= j * KLON)) continue;
    const o = pasy[pasy.length - 1]; if (o && o.s === i && o.e === j - 1) o.e = j; else pasy.push({ s: i, n: i, w: j, e: j });
  }
  const out = []; for (const x of pasy) { const o = out.find(o => o.n === x.s - 1 && o.w === x.w && o.e === x.e); if (o) o.n = x.n; else out.push(x); }
  return out;
}
const kafKlucze = l => { const k = []; for (const x of l) for (let i = x.s; i <= x.n; i++) for (let j = x.w; j <= x.e; j++) k.push(kafK(i, j)); return k; };
const kafPobierz = l => Promise.all(l.map(x => fetchWhere(q => q.is('status', null)
  .gte('lat', x.s * KLAT).lte('lat', (x.n + 1) * KLAT).gte('lon', x.w * KLON).lte('lon', (x.e + 1) * KLON), '*', true))).then(a => a.flat());
const stale = p => p.status || p.zrodlo === 'reczne' || (!!ME && p.przypisany === ME.id);   // pobierane przy każdym wczytaniu, niezależnie od kafelków
const zywy = (id, t0) => OQ.some(x => x.id === id && moj(x)) || (RECENT.has(id) && RECENT.get(id).t >= t0 - 10000);   // dom ze zmianą z tego telefonu: nie nadpisujemy
function dolacz(rows, t0) {   // nowe domy dopisujemy, znane odświeżamy w tym samym obiekcie (otwarta karta i trasa go trzymają)
  for (const r of rows) {
    const p = byId[r.id]; if (!p) { P.push(r); byId[r.id] = r; continue; }
    if (tenCzas(p.zmieniono ?? null, r.zmieniono ?? null) || zywy(r.id, t0)) continue;
    // odpowiedź wysłana przed zmianą, która już przyszła inną drogą, nie cofa jej
    if (p.zmieniono && (!r.zmieniono || new Date(r.zmieniono) < new Date(p.zmieniono))) continue;
    Object.assign(p, r); if (!r._lite) delete p._lite; if (p === cur && kartaCzysta()) open(p);
  }
  warNowe();
}
const kafLoty = new Map();   // kafelek → pobieranie w toku (to samo miejsce nie idzie do bazy dwa razy)
async function kafWczytaj(b, cicho) {   // po powrocie kafelki z obszaru b są w telefonie; błąd = wyjątek
  while (LOADING) await new Promise(ok => setTimeout(ok, 60));   // trwa pełne wczytywanie: dopiero po nim wiadomo, czego brakuje
  if (CALY) return false;
  const gen = GEN, czekam = new Set(), [s, n, w, e] = kafZakres(b);
  for (let i = s; i <= n; i++) for (let j = w; j <= e; j++) { const f = kafLoty.get(kafK(i, j)); if (f) czekam.add(f); }
  const l = kafBraki(b, { has: k => KAF.has(k) || kafLoty.has(k) });
  if (l.length) {
    const t0 = Date.now(), kl = kafKlucze(l);
    const f = kafPobierz(l).then(rows => { if (gen !== GEN) return; dolacz(rows, t0); kl.forEach(k => { KAF.add(k); SWIEZE.add(k); }); applyQueue(); }).finally(() => kl.forEach(k => { if (kafLoty.get(k) === f) kafLoty.delete(k); }));
    kl.forEach(k => kafLoty.set(k, f)); czekam.add(f);
  }
  if (!czekam.size) return false;
  await Promise.all(czekam);
  if (LOADING || kafBraki(b).length) return kafWczytaj(b, cicho);   // w międzyczasie ruszyło pełne wczytywanie, a ono odrzuca kafelki pobrane po drodze
  if (!cicho) { render(); ensureCechy(); }
  return true;
}
// Kafelki, które telefon ma sprzed ostatniego odświeżenia danych: pobieramy je jeszcze raz (zmiany zrobione przez innych).
async function kafOdswiez(b) {
  if (LOADING) return; const l = kafBraki(b, { has: k => !KAF.has(k) || SWIEZE.has(k) || kafLoty.has(k) }); if (!l.length) return;
  const gen = GEN, t0 = Date.now(), sw = SWIEZE, kl = kafKlucze(l), w = new Set(kl); kl.forEach(k => sw.add(k));
  try {
    const rows = await kafPobierz(l); if (gen !== GEN) return;
    const ma = new Set(rows.map(r => r.id)), brak = P.filter(p => !stale(p) && w.has(kafDomu(p)) && !ma.has(p.id) && !zywy(p.id, t0)).map(p => p.id);
    dolacz(rows, t0);
    if (brak.length) await domyPoId(brak, t0, gen);   // w tym miejscu już ich nie ma wśród domów bez statusu: ktoś nadał status albo dom usunięto
    if (gen === GEN) { applyQueue(); render(); }
  } catch (e) { kl.forEach(k => sw.delete(k)); }   // bez sieci zostaje to, co było; następna próba przy kolejnym ruchu mapy
}
async function domyPoId(ids, t0, gen) {
  const r = await poId(ids, '*'); if (gen !== GEN) return;
  dolacz(r, t0); const ma = new Set(r.map(x => x.id)), nie = new Set(ids.filter(i => !ma.has(i) && !zywy(i, t0) && !(cur && cur.id === i)));
  if (nie.size) { P = P.filter(p => !nie.has(p.id)); nie.forEach(i => delete byId[i]); warNowe(); }
}
async function domOdswiez(p) {   // karta otwarta na domu sprzed ostatniego odświeżenia: jeden odczyt po numerze, karta na niego nie czeka
  if (viewMode() || !ME || LOADING || !navigator.onLine || stale(p) || byId[p.id] !== p || SWDOM.has(p.id) || SWIEZE.has(kafDomu(p))) return;
  const sw = SWDOM; sw.add(p.id); try { await domyPoId([p.id], Date.now(), GEN); } catch (e) { sw.delete(p.id); }
}
// Widok mapy: gdy „Do odwiedzenia” (albo „Najlepsze domy”) jest włączone i mapa dość blisko, dociągamy kafelki ekranu.
async function zespWidok(ponow) {
  if (viewMode() || !ME || !started || LOADING || map.getZoom() < ZDOMY) return;
  if (!STAT.nowe.on) { if (warWl()) kafOdswiez(map.getBounds()); return; }   // grupa wyłączona, ale warstwa ulic albo radar liczy domy z tej okolicy: mają być świeże
  try { await kafWczytaj(map.getBounds()); kafSprzataj(); kafOdswiez(map.getBounds()); }
  catch (e) {
    if (authErr(e) && !ponow) { const s = await ensureSession(true); if (s === 'brak') { sessionLost(); return; } if (s === 'ok') return zespWidok(true); }
    msg('Nie udało się pobrać domów w tym miejscu' + (isNet(e) ? ' – sprawdź internet.' : ': ' + (e.message || e)), 4000);
  }
}
function kafSprzataj() {   // menedżer z wielkim terenem: po obejrzeniu wielu okolic zwalniamy pamięć z dala od ekranu
  if (P.length <= KAF_MAX) return; const [s, n, w, e] = kafZakres(map.getBounds().pad(1)), zost = new Set();
  for (const k of KAF) { const [i, j] = k.split(':').map(Number); if (i >= s && i <= n && j >= w && j <= e) zost.add(k); }
  KAF = zost; const t = Date.now();
  P = P.filter(p => stale(p) || p === cur || POT.has(p.id) || zost.has(kafDomu(p)) || zywy(p.id, t) || !(delete byId[p.id])); warNowe();
}
async function poId(ids, cols) {   // domy po numerach, po 100 (adres zapytania ma ograniczoną długość)
  const cz = []; for (let i = 0; i < ids.length; i += 100) cz.push(ids.slice(i, i + 100)); const out = []; let k = 0;
  await Promise.all(Array.from({ length: Math.min(4, cz.length) }, async () => { while (k < cz.length) { const r = await sb.from('pins').select(cols).in('id', cz[k++]); if (r.error) throw r.error; out.push(...r.data); } }));
  return out;
}
let zespTer = null, zespPelne = 0;
async function zespWczytaj(gen, opts) {
  const t0 = Date.now(), z = terZnak(), odNowa = !P.length || zespTer !== z || t0 - zespPelne > 6 * 36e5 || !!(opts && opts.pelne);
  const widok = STAT.nowe.on && map.getZoom() >= ZDOMY ? kafBraki(map.getBounds(), new Set()) : [];
  const [praca, dlaMnie, area] = await Promise.all([
    fetchWhere(q => q.not('status', 'is', null), '*', true),
    fetchWhere(q => q.is('status', null).or('zrodlo.eq.reczne,przypisany.eq.' + ME.id), '*', true),   // dodane ręcznie (każdy numer: „r…” z aplikacji, „d…” z listy właściciela) i przekazane mnie – jedno zapytanie
    kafPobierz(widok)]);
  if (gen !== GEN) return [];
  const kaf = new Set(odNowa ? [] : KAF), swieze = new Set(kafKlucze(widok)), m = new Map(); let caly = !odNowa && CALY;
  if (!odNowa) for (const p of P) if (!stale(p) && !swieze.has(kafDomu(p))) m.set(p.id, p);
  for (const x of area) m.set(x.id, x);
  swieze.forEach(k => kaf.add(k));
  for (const x of dlaMnie) m.set(x.id, x); for (const x of praca) m.set(x.id, x);
  // Domy, które miały status (albo zmianę z telefonu), a w nowych danych ich nie ma: status zdjęto, dom usunięto albo zmiana jeszcze czeka.
  // Pytamy o nie po numerze, żeby żaden nie zniknął ani nie został ze starym statusem.
  const t1 = Date.now(), pytaj = new Set([...OQ.filter(x => moj(x) && x.op !== 'insert').map(x => x.id), ...RECENT.keys(), ...(cur ? [cur.id] : []), ...P.filter(stale).map(p => p.id)].filter(i => !m.has(i)));
  if (pytaj.size) for (const x of await poId([...pytaj], '*')) m.set(x.id, x);
  if (gen === GEN) { zespTer = z; if (odNowa) zespPelne = t0; }
  return { kaf, caly, swieze, t1, P: [...m.values()] };
}
async function zespPotem() {   // po pierwszym ekranie: domy „najlepsze”, licznik całego terenu, u handlowca reszta terenu w tle
  const gen = GEN, t0 = Date.now(), brak = widziPot() ? [...POT].filter(i => !byId[i]) : [];
  if (brak.length) try { const r = await poId(brak, '*'); if (gen === GEN) { dolacz(r, t0); applyQueue(); render(); ensureCechy(); } } catch (e) {}
  zespLicz(); tlo();
}
// Licznik „Domy” całego terenu liczy baza (najwyżej co 10 min), dopóki telefon nie ma całego terenu.
const zcKl = () => 'pv_cntz_' + ME.id; let ZCNT = null, zcntT = 0, zcntU = null, zcntW = null;   // zcntW - ile wszystkich domów widział handlowiec przy ostatnim liczeniu
async function zespLicz() {
  if (!ME || (CALY && ME.rola !== 'handlowiec')) return; const u = ME.id, z = u + terZnak();
  if (zcntU !== z) { zcntU = z; ZCNT = null; zcntT = 0; zcntW = null; try { const c = JSON.parse(localStorage.getItem(zcKl()) || 'null'); if (c && c.z === z) { ZCNT = c.n; zcntT = c.t; renderStats(); } } catch (e) {} }
  if (Date.now() - zcntT < 600000 || !mojTeren().length) return; zcntT = Date.now();
  try {
    const { data, error } = await sb.rpc('pv_liczniki'); if (error) throw error; if (!ME || ME.id !== u) return;
    ZCNT = cntRazem(Object.fromEntries(data.map(r => [r.kat, Number(r.n)]))).nowe || 0;
    try { localStorage.setItem(zcKl(), JSON.stringify({ z, n: ZCNT, t: zcntT })); } catch (e) {} render();
    // Inna liczba wszystkich domów handlowca = zmienił się teren menedżera albo doszły lub ubyły domy: pobieramy listę od nowa zamiast czekać 6 h
    const w = data.reduce((s, r) => s + Number(r.n), 0), inna = ME.rola === 'handlowiec' && zcntW !== null && zcntW !== w; zcntW = w;
    if (inna) { zespPelne = 0; reload(true); }   // zero zostaje po nieudanym pobraniu, więc następne odświeżenie i tak będzie pełne
  } catch (e) { zcntT = Date.now() - 540000; }   // następna próba za minutę
}
// Okolica punktu: coraz większe koło, aż jest w nim ile domów spełniających warunek albo cały teren konta. Daleko od terenu pierwsze koło sięga
// od razu 2 km za jego najbliższy brzeg i rośnie od tego miejsca. dalej() = false przerywa. Zwraca wczytany prostokąt; null = objęty cały teren.
async function okolica(c, ile, ok, dalej) {
  const T = terRamki(), d0 = T.length ? Math.min(...T.map(t => dist(c, { lat: Math.min(Math.max(c.lat, t.getSouth()), t.getNorth()), lon: Math.min(Math.max(c.lon, t.getWest()), t.getEast()) }))) : 0;
  for (let g = 2000; ; g *= 2) {
    const r = d0 + g, dl = r / 110570, dn = r / (111320 * Math.cos(Math.min(c.lat + dl, 80) * Math.PI / 180));   // szerokość liczona na północnym brzegu: w prostokącie mieści się całe koło, także duże
    const b = L.latLngBounds([c.lat - dl, c.lon - dn], [c.lat + dl, c.lon + dn]); await kafWczytaj(b, true);
    if (cechyAkt().length) await fetchCechy(P.filter(p => b.contains([p.lat, p.lon])).map(p => p.id));
    if (CALY || (T.length ? T.every(t => b.contains(t)) : r >= 32000)) return null;
    if (P.filter(p => dist(c, p) <= r && ok(p)).length >= ile || (dalej && !dalej())) return b;
  }
}
// Tło (tylko handlowiec): blok po bloku, jedno pobieranie naraz, z przerwami; staje, gdy aplikacja jest schowana albo nie ma sieci.
let tloH = null;
function tlo(ms) {
  clearTimeout(tloH); if (!ME || ME.rola !== 'handlowiec' || CALY || !mojTeren().length) return;
  tloH = setTimeout(async () => {
    if (document.visibilityState !== 'visible' || !navigator.onLine || LOADING) return tlo(5000);
    if (P.length > TLO_MAX) return;
    const gen = GEN; let blok = null;
    for (const t of terRamki()) { const [s, n, w, e] = kafZakres(t);
      for (let i = s; i <= n && !blok; i += TLO_BLOK) for (let j = w; j <= e && !blok; j += TLO_BLOK) {
        const b = L.latLngBounds([(i + 0.01) * KLAT, (j + 0.01) * KLON], [(Math.min(i + TLO_BLOK, n + 1) - 0.01) * KLAT, (Math.min(j + TLO_BLOK, e + 1) - 0.01) * KLON]);
        if (kafBraki(b).length) blok = b;
      } if (blok) break; }
    if (!blok) { CALY = true; render(); ensureCechy(); return; }
    try { await kafWczytaj(blok, true); if (gen === GEN && STAT.nowe.on) rysuj(); tlo(400); } catch (e) { tlo(30000); }
  }, ms ?? 4000 + Math.random() * 8000);   // rozrzut, żeby cały zespół nie ruszył w tej samej sekundzie
}
async function loadAll(opts) {
  const gen = ++GEN; LOADING = true;
  try { await loadAllGen(gen, opts); } finally { if (gen === GEN) LOADING = false; }
  if (gen === GEN) fetchMissing();   // filtry zmienione w trakcie pobierania
}
// Zwraca zbiór id albo null (zostaje poprzednia lista). Baza oddaje wyłącznie id domów, które to konto i tak widzi
// na mapie – bez statusów „ukryj” i bez niczego więcej z prywatnych ocen właściciela.
async function loadPot() {
  if (!widziPot()) return new Set();
  try { const r = await sb.rpc('pv_potencjal'); if (r.error) throw r.error; return new Set(Array.isArray(r.data) ? r.data : []); }
  catch (e) { zapiszBlad('najlepsze domy', e.message || String(e)); return null; }
}
async function loadAllGen(gen, opts) {
  const t0 = Date.now();
  const withAdm = isAdmin() && (!ADM_OK || !!(opts && opts.adm));
  const admJob = withAdm ? loadAdm().catch(e => msg('Nie udało się pobrać Twoich statusów: ' + (e.message || e), 5000)) : null;
  let np;
  const potJob = loadPot();   // lista „najlepszych domów” – tylko konto z włączonym podglądem; błąd nie blokuje mapy
  if (!viewMode()) np = await zespWczytaj(gen, opts);   // zespół: praca z całego terenu, domy do odwiedzenia kafelkami
  else {
    const rz = rzadkie(), vb = obszar(), bezP = new Set([...rz].filter(k => !PELNE.includes(k)));
    const powJob = POWROT ? fetchWhere(q => q.not('powrot', 'is', null), LITE + ',powrot,zmienil,autor_statusu,przypisany').then(r => r.map(asLite)).catch(() => []) : Promise.resolve([]);
    const [deals, male, nowe, pow] = await Promise.all([fetchWhere(q => q.in('status', PELNE)), bezP.size ? fetchArea(null, bezP) : [], vb ? fetchArea(vb, new Set(['nowe'])) : [], powJob,
      CNT ? null : refreshCounts(true, true)]);   // bzk – lista w „Klienci”; bez zapamiętanych liczników (pierwsze uruchomienie) pytamy o nie od razu
    np = mergePins(mergePins([...nowe, ...male], pow), deals);   // C4: domy z terminem powrotu – zawsze (zwykle kilka–kilkadziesiąt)
    if (gen === GEN) { LOADED = new Set([...rz, ...PELNE]); VIEWB = vb; VIEWL = null; }
  }
  if (admJob) await admJob;
  const pot = await potJob;
  if (gen !== GEN) return;   // w międzyczasie ruszyło nowsze pobieranie
  if (pot) POT = pot;
  let poz = [];   // zespół: domy zapisane w telefonie już po ułożeniu listy pytań do bazy – nowe dane mogą ich nie mieć
  if (np.kaf) { poz = [...RECENT].filter(([i, e]) => e.t >= np.t1 && byId[i]).map(([i]) => byId[i]); KAF = np.kaf; CALY = np.caly; SWIEZE = np.swieze; SWDOM = new Set(); np = np.P; }
  P = np; byId = Object.fromEntries(P.map(p => [p.id, p])); poz.forEach(naListe);
  PKTO = ME && ME.id;
  applyQueue(); keepLocal(t0); render(); ensureCechy();
  if (viewMode()) { cacheSave(); refreshCounts(true); } else zespPotem();
}
// Po włączeniu filtra dociągamy tylko brakujące małe grupy, a po ruchu mapy „Do odwiedzenia” z nowego obszaru.
async function fetchMissing(ponow) {
  if (!viewMode()) { zespWidok(); return; }
  if (LOADING) return;   // trwa pełne pobieranie – dociągnie samo na końcu
  if (!LOADED) { reload(true); return; }   // pierwsze pobranie się nie udało
  const add = new Set([...rzadkie()].filter(k => !LOADED.has(k))), jest = v => !!v && v.contains(map.getBounds());
  const vb = jest(VIEWB) || jest(VIEWL) ? null : obszar(); if (!add.size && !vb) return;
  const gen = GEN, loaded = LOADED, t0 = Date.now(); add.forEach(k => loaded.add(k)); if (vb) VIEWL = vb; dociaga++;
  try {
    // w nowym obszarze odświeżamy też włączone małe grupy: ktoś mógł zmienić status domu, który był „Do odwiedzenia”
    const cats = new Set([...onCats()].filter(k => !PELNE.includes(k)));
    const [male, nowe, pelne] = await Promise.all([add.size ? fetchArea(null, add) : [], vb ? fetchArea(vb, cats) : [],
      vb ? fetchWhere(q => q.in('status', PELNE).gte('lat', vb.getSouth()).lte('lat', vb.getNorth()).gte('lon', vb.getWest()).lte('lon', vb.getEast())) : []]);
    if (gen !== GEN) return;
    dolacz(male, t0);
    if (vb && VIEWL === vb) {   // nowszy ruch mapy pobiera już inny obszar
      const ma = new Set([...nowe, ...pelne].map(r => r.id)), pyt = new Set([...cats, ...PELNE]);
      // zostaje to, co baza właśnie potwierdziła, i wszystko, o co nie pytaliśmy; „Do odwiedzenia” spoza obszaru zwalnia pamięć
      P = P.filter(p => ma.has(p.id) || p === cur || p.powrot || zywy(p.id, t0) || (vb.contains([p.lat, p.lon]) ? !pyt.has(cat(p)) : cat(p) !== 'nowe') || !(delete byId[p.id]));
      dolacz(nowe, t0); dolacz(pelne, t0); VIEWB = vb; VIEWL = null;
    }
    applyQueue(); render(); ensureCechy(); if (add.size) cacheSave();
  } catch (e) {
    if (gen !== GEN) return;
    add.forEach(k => loaded.delete(k)); if (VIEWL === vb) VIEWL = null;
    if (authErr(e) && !ponow) { const s = await ensureSession(true); if (s === 'brak') { sessionLost(); return; } if (s === 'ok') { fetchMissing(true); return; } }
    msg('Nie udało się pobrać danych: ' + (authErr(e) ? 'sesja wygasła lub brak połączenia – spróbuj za chwilę.' : (e.message || e)), 5000);
  } finally { dociaga--; }
}
// Pełny wiersz pinezki (dane klienta, termin, kto zmienił) – przy otwarciu karty. Gdy ktoś zmienił dom od wczytania mapy, bierzemy
// cały świeży wiersz; gdy wersja jest ta sama albo dom ma świeże / czekające zmiany z telefonu – tylko brakujące pola.
async function ensureFull(p) {
  if (!p._lite) return true;
  try {
    const { data, error } = await sb.from('pins').select('*').eq('id', p.id).maybeSingle(); if (error) throw error;
    if (data) { const swoje = tenCzas(data.zmieniono ?? null, p.zmieniono) || RECENT.has(p.id) || OQ.some(x => x.id === p.id && !x.konflikt); for (const k in data) if (!swoje || !(k in p)) p[k] = data[k]; delete p._lite; }
    return true;
  } catch (e) { return false; }
}
// quiet = true: tylko liczniki (bez rysowania) – przed pierwszym pobraniem
async function refreshCounts(now, quiet) {
  if (!viewMode()) return;
  clearTimeout(refreshCounts.t);
  const go = async () => {
    try {
      const { data, error } = await sb.rpc('pv_liczniki');
      if (error) { CNT_STALE = true; render(); return; }   // P3 (incydent 13.12): nie po cichu – liczniki oznaczone jako nieaktualne
      CNT_STALE = false;
      CNT = cntRazem(Object.fromEntries(data.map(r => [r.kat, Number(r.n)])));
      try { localStorage.setItem('pv_cnt', JSON.stringify(CNT)); } catch (_) {}
      if (quiet) return;
      render();
    } catch (e) {}
  };
  if (now) return go(); refreshCounts.t = setTimeout(go, 800);
}
map.on('moveend', () => {
  if (!started) return; clearTimeout(map._pvT);
  if (!viewMode()) { map._pvT = setTimeout(() => { if (!narysowane()) rysuj(); renderStats(); zespWidok(); }, 250); return; }
  map._pvT = setTimeout(() => { if (!narysowane()) render(); fetchMissing(); }, 450);
});
// Sesja (incydent 13.12): po uśpieniu telefonu token mógł wygasnąć; gdy nie da się go odświeżyć, biblioteka
// pyta bazę jako niezalogowany i wraca „permission denied for table pins”. Przed pobraniem odświeżamy token,
// przy błędzie uprawnień odświeżamy i ponawiamy raz; gdy sesji już nie ma – ekran logowania zamiast błędu.
const authErr = e => !!e && (['42501', 'PGRST301', 'PGRST302', 'PGRST303'].includes(e.code) || /permission denied|JWT/i.test(e.message || ''));
async function ensureSession(force) {   // 'ok' | 'siec' (brak połączenia – sesja zostaje) | 'brak' (trzeba się zalogować)
  try {
    const { data } = await sb.auth.getSession(), s = data && data.session;
    if (!force && s && s.expires_at && s.expires_at * 1000 > Date.now() + 60000) return 'ok';
    if (!s) return 'brak';
    const r = await sb.auth.refreshSession();
    if (r.data && r.data.session) return 'ok';
    return r.error && /fetch|network|Failed|timeout|Load failed/i.test((r.error.name || '') + ' ' + (r.error.message || '')) ? 'siec' : 'brak';
  } catch (e) { return 'siec'; }
}
function sessionLost() {
  $('login').style.display = 'flex'; $('loginerr').textContent = 'Sesja wygasła – zaloguj się ponownie.';
}
async function reload(quiet, opts) {
  if ((await ensureSession()) === 'brak') { sessionLost(); return; }
  try { await loadAll(opts); if (!quiet) msg(viewMode() || CALY ? 'Dane odświeżone (' + P.length + ' pinezek)' : 'Dane odświeżone'); }
  catch (e) {
    if (authErr(e)) {
      const s = await ensureSession(true);
      if (s === 'brak') { sessionLost(); return; }
      if (s === 'ok') { try { await loadAll(opts); return; } catch (e2) { e = e2; } }
    }
    msg('Nie udało się pobrać danych: ' + (authErr(e) ? 'sesja wygasła lub brak połączenia – spróbuj za chwilę albo zaloguj się ponownie.' : (e.message || e)), 5000);
  }
}

// Górny nagłówek (wersja B, wybór użytkownika 26.12): liczby statusów w równych kolumnach, bez przesuwania, pod nimi pasek celu (celPokaz).
// Komunikaty (Do wysłania, filtr, spotkania…) są pod nagłówkiem i tylko wtedy, gdy są potrzebne. „Potencjał” administratora jest w menu.
let lastCnt = () => 0, CELH = '<button type="button" id="celmapa" hidden></button>';
const tysiace = n => n == null ? '…' : String(n).replace(/\B(?=(\d{3})+$)/g, '\u00a0');
const skrot = n => n == null ? '…' : n >= 1e6 ? String(Math.floor(n / 1e5) / 10).replace('.', ',') + '\u00a0mln' : n >= 1e4 ? Math.floor(n / 1e3) + '\u00a0tys.' : tysiace(n);   // dokładna liczba jest na liście po dotknięciu
const gorny = n => [n, Math.max(0, $('stats').getBoundingClientRect().bottom) + n];   // wolne miejsce pod nagłówkiem przy dopasowaniu mapy
const dolNagl = () => ($('stats').querySelector('.glow') || $('stats')).getBoundingClientRect().bottom;   // sam nagłówek, bez komunikatów: przy otwartej karcie są schowane
function dopasujLicz() {   // za wąsko (mały telefon, więcej kolumn, duża liczba): mniejsze litery zamiast ucinania
  const l = document.querySelector('#stats .licz'); if (!l) return;
  for (const c of ['', 'c1', 'c2', 'c3']) { l.className = 'licz ' + c; if (l.scrollWidth <= l.clientWidth && [...l.children].every(e => e.scrollWidth <= e.clientWidth)) break; }
}
if (window.ResizeObserver) new ResizeObserver(() => { dopasujLicz(); document.documentElement.style.setProperty('--hg', Math.max(0, Math.round($('stats').getBoundingClientRect().bottom)) + 'px'); }).observe($('stats'));
if (document.fonts && document.fonts.ready) document.fonts.ready.then(dopasujLicz);
function renderStats() {
  const C = lastCnt;
  const chip = (k, label, n) => `<button class="lk" data-licz="${k}" aria-label="${STAT[k].label}: ${tysiace(n)}. Pokaż listę"><b><span class="dot" style="background:${STAT[k].color}"></span>${skrot(n)}</b><span>${label}</span></button>`;   // dotknięcie = lista (ux 23.12)
  let h = '';
  const czeka = oqCzeka();   // zapis wysyłany właśnie teraz (pierwsze sekundy) nie miga licznikiem
  if (msg.brak) h += `<button class="chip wait pilne" id="qchip">${ic('refresh')}Nie zamykaj aplikacji – niezapisane zmiany <b>${OQ.filter(moj).length}</b></button>`;
  else if (czeka) h += `<button class="chip wait" id="qchip">${ic('refresh')}Do wysłania <b>${czeka}</b></button>`;
  const spor = OQ.filter(x => x.konflikt && moj(x)).length;
  if (spor) h += `<button class="chip wait pilne" id="kchip">${ic('refresh')}Do wyjaśnienia <b>${spor}</b></button>`;
  if (viewMode() && CNT_STALE) h += '<span class="chip cntstale" title="Nie udało się pobrać liczników z bazy – pokazane są ostatnie zapamiętane">Liczniki mogą być nieaktualne</span>';
  if (cechyAkt().length) h += `<button class="chip filt${CERR ? ' err' : ''}" id="cfchip">${ic('filter')}${CERR ? 'Filtr cech nie działa' : `<span><b>${esc(cechyOpis())}</b>${cechyUwaga() ? `<small class="cf-ut">${esc(cechyUwaga())}</small>` : ''}${bezOpis()}</span>`}</button>`;
  const ds = dzisSpotkania(true).length; if (ds) h += `<button class="chip dzis" id="dzischip">${ic('cal')}Dziś <b>${ds} ${ds === 1 ? 'spotkanie' : ds % 10 >= 2 && ds % 10 <= 4 && (ds % 100 < 12 || ds % 100 > 14) ? 'spotkania' : 'spotkań'}</b></button>`;
  const pd = powrotyDzis(); if (pd) h += `<button class="chip work" id="powchip">${ic('route')}Do powrotu dziś <b>${pd}</b></button>`;   // C4
  if (STAT.nowe.on && map.getZoom() < ZDOMY) h += `<button class="chip work" id="zoomchip">${ic('plus')}Przybliż, by zobaczyć domy do odwiedzenia</button>`;
  h = powPasek() + h;
  $('stats').innerHTML = '<div class="glow"><div class="licz">' + chip('nowe', 'Domy', C('nowe')) +
    ['polecane', 'ponownie', 'lead', 'spotkanie', 'umowa'].filter(forMe).map(k => chip(k, STAT[k].short, C(k))).join('') + '</div>' + CELH + '</div>' + (h ? `<div class="kom">${h}</div>` : '');
  $('cnt_pot').textContent = tysiace(C('potencjal'));
  dopasujLicz();
}
$('potbtn').onclick = () => openList('potencjal');
$('stats').addEventListener('click', e => {
  if (e.target.closest('#celmapa')) celOtworz();
  if (e.target.closest('#qchip')) { msg(oqCzeka() + ' zmian czeka na internet. Wyślę je automatycznie.', 3500); syncQueue(); }
  if (e.target.closest('#kchip')) konfPokaz(OQ.find(x => x.konflikt && moj(x)), true);
  if (e.target.closest('#zoomchip')) map.setZoom(ZDOMY);
  if (e.target.closest('#dzischip')) { grafPow = grafPast = false; if (szefRola()) WHO = 'u:' + ME.id; openGrafik(); }
  const lb = e.target.closest('[data-licz]');
  if (lb) { const k = lb.dataset.licz; if (DEALS.includes(k)) { WHO = ''; openDeals(k); } else openList(k); }
  if (e.target.closest('#powchip')) { grafPow = true; openGrafik(); }
  if (e.target.closest('#cfchip')) { setAdd(false); $('panel').classList.add('open'); $('cechygrp').open = true; $('cechygrp').scrollIntoView({ block: 'nearest' }); }
});
// Rysujemy tylko domy z okolicy ekranu (z zapasem na przesuwanie palcem) – reszta listy P jest w telefonie, ale nie obciąża mapy.
// Z daleka (poniżej MINZ) małe punkty: rysują się szybko i nie zlewają w plamę, a praca z klientami leży na wierzchu.
const POD = ['usun', 'nie', 'potencjal', 'polecane'];
let RYS = null;   // co jest narysowane: przybliżenie, obszar z zapasem i dom z otwartej karty
const narysowane = () => !!RYS && RYS.cur === cur && RYS.z < MINZ && RYS.z === map.getZoom() && RYS.b.contains(map.getBounds());   // samo przesunięcie z daleka: te same punkty, nie rysujemy tysięcy od nowa
function rysuj() {
  layer.clearLayers(); const b = map.getBounds().pad(0.5), z = map.getZoom(), widac = widacKat(), blisko = z >= MINZ, ps = WYG.pin, lista = []; RYS = { z, b, cur };
  for (const p of P) {
    const c = cat(p); if (p !== cur && (!wlaczony(p) || !(widac(c) || przekMi(p)) || !cechyOk(p))) continue;   // dom z otwartej karty widać zawsze
    if (b.contains([p.lat, p.lon])) lista.push([p, c]);
  }
  if (!blisko) lista.sort((x, y) => POD.includes(y[1]) - POD.includes(x[1]));
  const hitMaly = powTu() ? 8 : 0;   // mapa dyrektora: dotknięcie obok punktu otwiera powiat
  for (const [p, c] of lista) {
    const s = STAT[c] || STAT.nowe, ring = c === 'reczne', r = blisko ? (s.big ? ps.rb : ps.r) : z < 2 ? 2.5 : 3.5, obw = blisko ? ps.obw : 0.8;   // ręcznie dodane: biały środek, fioletowa obwódka
    const m = new Pin([p.lat, p.lon], { renderer: R, radius: r, color: ring ? s.color : '#fff', weight: ring ? obw + (blisko ? 1.5 : 1) : obw,
      fillColor: ring ? '#fff' : s.color, fillOpacity: 1, kropla: blisko && ps.ksztalt === 'kropla', cien: blisko && ps.cien, hitR: hitMaly || (s.big ? 21 : 19),
      bubblingMouseEvents: false });
    m._pvP = p;
    m.on('click', e => { L.DomEvent.stop(e); if (editing()) { toolClick(e.latlng); return; }
      const q = najblizszy(map.mouseEventToLayerPoint(e.originalEvent), p); if (pickStart) { tWskaz(q); return; } stukDom(q); }); m.addTo(layer);
  }
}
function najblizszy(pt, p) {   // domy leżą gęsto: wybieramy ten, którego widoczny środek jest najbliżej palca, a nie ten narysowany na wierzchu
  let o = Infinity; layer.eachLayer(m => { const d = pt.distanceTo(m._head()); if (d <= o) { o = d; p = m._pvP; } }); return p;
}
function render() {
  rysuj(); const cnt = {}; for (const k in STAT) cnt[k] = 0;
  const cf = cechyAkt().length > 0;   // filtr cech działa – liczniki liczymy z domów po filtrze (w telefonie)
  for (const p of P) {
    const c = cat(p); if (cf && !cechyOk(p)) continue;
    cnt[c] = (cnt[c] || 0) + 1;
  }
  if (TRASA) tDraw();   // kolory kropli trasy idą za statusem domu
  const C = viewMode() ? (CNT && !cf ? k => CNT[k] || 0 : k => cnt[k] || 0) : k => k !== 'nowe' || CALY || cf ? cnt[k] || 0 : ZCNT;   // zespół: „Domy” z bazy, dopóki telefon nie ma całego terenu; null = jeszcze nie wiadomo
  lastCnt = k => DEALS.includes(k) && (!viewMode() || cf) ? dealLicz(k) : C(k);   // Leady, Spotkania, Umowy: tyle, ile pokaże lista po dotknięciu (31.12); w menu „Pokaż na mapie” zostaje liczba pinezek
  renderStats();
  const mine = Object.keys(STAT).filter(forMe);
  $('filtsum').textContent = mine.filter(k => STAT[k].on).length + ' z ' + mine.length;
  $('filters').innerHTML = Object.entries(STAT).filter(([k]) => forMe(k)).map(([k, v]) =>
    `<label class="tog"><input type="checkbox" class="sw" data-k="${k}" ${v.on ? 'checked' : ''}><span class="dot" style="background:${v.color}"></span><span class="lb">${v.label}${k === 'ponownie' ? '<small>razem z „Nikogo nie ma”</small>' : ''}</span><span class="cnt">${C(k) ?? '…'}</span></label>`).join('');
  $('cnt_klienci').textContent = dealLista('wszyscy').length || ''; zebrSprawdz();
  const ds = dzisSpotkania(false).length; $('cnt_grafik').textContent = ds ? 'dziś ' + ds : '';
  celPokaz(); renderCechy(); $('menubtn').classList.toggle('filt', cf); warD = null; if (WAR) WAR.dane();
  if ($('list').classList.contains('open')) fillList();
  if ($('deals').classList.contains('open')) fillDeals();
  if ($('grafik').classList.contains('open')) fillGrafik();
}
$('filters').addEventListener('change', e => {
  const k = e.target.dataset.k; if (!k) return; STAT[k].on = e.target.checked;
  try {   // „Do odwiedzenia” nie jest już pamiętane; zostaje wpis sprzed tej wersji, żeby po cofnięciu strony mapa nie była pusta
    const d = JSON.parse(localStorage.getItem(filtrKl()) || localStorage.getItem('pv_filters') || 'null') || {}, f = Object.fromEntries(Object.entries(STAT).map(([k, v]) => [k, v.on]));
    f.nowe = 'nowe_p' in d ? d.nowe !== false && (d.nowe_p !== false || d.nowe_m !== false) : d.nowe !== false;
    localStorage.setItem(filtrKl(), JSON.stringify(f));
  } catch (_) {}
  render(); fetchMissing();
});
$('panel').addEventListener('click', e => { if (e.target === $('panel') && e.clientX < $('panel').getBoundingClientRect().left) $('panel').classList.remove('open'); });   // dotknięcie przyciemnionej części
// Wyjście z okna (✕, „‹ Menu”) pyta o wpisany, a niezapisane cele i niedokończone nowe konto (23.12)
function niezapisane(s) {
  if (s.id === 'moje') return mojeForm && Object.keys(celZmiany()).length ? 'Wpisane cele nie są zapisane.' : '';
  const f = s.id === 'team' && document.getElementById('accform');   // formularz ma tylko administrator; $() dałoby pusty element i menedżer nie zamknąłby okna
  return f && !f.querySelector('[type=submit]').disabled && ($('a_imie').value.trim() || $('a_email').value.trim()) ? 'Nowe konto nie jest jeszcze utworzone, wpisane dane znikną.' : '';
}
async function porzuc(s) {   // true = użytkownik świadomie wychodzi bez zapisania
  if (!(await pytaj('Wyjść bez zapisania?', niezapisane(s), 'Tak, wyjdź'))) return false;
  if (s.id === 'moje') { mojeForm = null; celSzkic(); } else if ($('accform')) $('accform').reset();
  return true;
}
const zamknijPytajac = (s, zamknij) => { if (!niezapisane(s)) { zamknij(); return; } porzuc(s).then(t => { if (t) zamknij(); }); };
$('panelclose').onclick = () => $('panel').classList.remove('open');
// „‹ Menu” (23.12): okno zamyka się tak samo jak przyciskiem ✕ i wraca menu główne; ze śledzenia – powrót do okna „Zespół”
document.addEventListener('click', async e => {
  const b = e.target.closest('[data-wroc]'); if (!b) return;
  const s = b.closest('.sheet'); if (niezapisane(s) && !(await porzuc(s))) return;
  s.querySelector('.x').click();
  if (b.dataset.wroc === 'zespol') $('teambtn').click(); else $('panel').classList.add('open');
});
$('menubtn').onclick = () => { setAdd(false); $('panel').classList.toggle('open'); };
try { $('filtgrp').open = localStorage.getItem('pv_filtopen') === '1'; } catch (e) {}
$('filtgrp').addEventListener('toggle', () => { try { localStorage.setItem('pv_filtopen', $('filtgrp').open ? '1' : '0'); } catch (e) {} });

// ---------- Cechy domu: rok instalacji, liczba paneli, metraż (PROJEKT 13.12.2026, gałąź cechy-filtry) ----------
// Dane z osobnej tabeli pin_cechy (zapis tylko narzędziem administratora, odczyt jak pins – RLS), pobierane funkcją
// pv_cechy(id[]) WYŁĄCZNIE gdy któryś filtr cech jest włączony i tylko dla domów już wczytanych do telefonu.
// Przy wszystkich przełącznikach wyłączonych aplikacja nie wysyła żadnego zapytania i działa jak dotąd.
// Każda cecha ma przełącznik na każdą klasę (2, a wielkość miejscowości 5): włączone niektóre – pokazujemy tylko te
// klasy; wszystkie albo żaden – cecha nie filtruje.
// Okolica (16.12.2026, sql/20): „Przy głównej drodze” (≤ 50 m od drogi klasy OSM motorway/trunk/primary/secondary)
// i „Wielkość miejscowości” (GUS NSP 2021) – te same dane pv_cechy (kolumny w, m).
// Domy bez danych przy działającym filtrze są ukryte (licznik „bez danych”), chyba że włączono „Pokazuj bez danych”.
// Błąd pobrania (np. brak internetu) NIGDY nie ukrywa domów – filtr wtedy nie działa i mówi to wskaźnik na górze.
// o – napisy przełączników, ko – krótko (wskaźnik na górze, trasa), kz – przedrostek, gdy wybrano kilka klas, h – podpowiedź,
// ut – stała uwaga przy włączonej klasie (wskaźnik na górze i trasa): gdzie ta klasa jest w ogóle oznaczana.
const CECHY = [
  { k: 'rok', i: 0, t: 'Zasady rozliczania (prawdopodobnie)', o: ['stare', 'nowe'], ko: ['prawdop. stare zasady', 'prawdop. nowe zasady'],
    h: 'Ocena ze zdjęć, nie z umowy. Stare: panele widać już wiosną 2022. Nowe: wtedy ich nie było, to tylko wskazówka. Są wyjątki, więc zapytaj klienta o umowę. Stare oznaczamy w świętokrzyskim oraz w części mazowieckiego, małopolskiego i podkarpackiego. Nowe tylko w świętokrzyskim i części mazowieckiego. Dom bez danych może mieć stare albo nowe zasady.',
    ut: [null, '„nowe” tylko: świętokrzyskie i część mazowieckiego'] },   // „nowych” w 12 i 18 nie oznaczamy (POMIAR3, 31.12.2026): pusta mapa nie może wyglądać jak „nie ma tu nowych”
  { k: 'panele', i: 1, t: 'Wielkość instalacji (prawdopodobnie)', o: ['mała (do 16 paneli)'], ko: ['prawdop. mała inst.'],   // jedna klasa: „dużej” nie pokazujemy (kontroler 23.12)
    h: 'Ocena ze zdjęć. Gdy panele da się policzyć, trafia ok. 80 na 100. „Bez danych” nie znaczy, że instalacja jest duża. Brak danych dla: śląskiego, dolnośląskiego, pomorskiego, zachodniopomorskiego i małopolskiego.' },
  { k: 'dom', i: 2, t: 'Dom (obrys budynku)', o: ['mały (≤120 m²)', 'duży (>120 m²)'], ko: ['mały dom', 'duży dom'] },
  { k: 'droga', i: 3, t: 'Przy głównej drodze (do 50 m)', o: ['tak', 'nie'], ko: ['przy drodze', 'z dala od drogi'] },
  { k: 'miejscowosc', i: 4, t: 'Wielkość miejscowości (mieszkańców)', o: ['do 5 tys.', '5–10 tys.', '10–20 tys.', '20–50 tys.', 'ponad 50 tys.'],
    ko: ['<5 tys.', '5–10 tys.', '10–20 tys.', '20–50 tys.', '>50 tys.'], kz: 'miejsc.',
    h: 'Wg spisu GUS 2021. Duże wsie podmiejskie bywają w grupie 5–10 tys.' }
];
const CFK = 'pv_cechy_f';
const cfPuste = () => { const c = { bez: false }; for (const f of CECHY) c[f.k] = f.o.map(() => false); return c; };
let CF = cfPuste();
try {   // zapis z telefonu; dawny format {a, b} (do wersji 2026121329) zamieniany na listę [a, b]
  const s = JSON.parse(localStorage.getItem(CFK) || 'null');
  if (s) {
    if (typeof s.bez === 'boolean') CF.bez = s.bez;
    for (const f of CECHY) {
      const v = s[f.k], a = Array.isArray(v) ? v : v && typeof v === 'object' ? [v.a, v.b] : null;
      if (a && a.length === f.o.length) CF[f.k] = a.map(Boolean);
    }
  }
} catch (e) {}
const CD = new Map(), CASK = new Set();   // CD: id → [rok, panele, dom, droga, miejscowość] (1 = pierwsza klasa, 2 = druga…, 0 = brak); CASK – o te id już pytaliśmy
let CERR = null, CBUSY = false;
// config.js: cechy: ['dom'] – grupy, które mają już dane w bazie (tylko je pokazujemy; brak pola – sekcji nie ma).
// 'droga' i 'miejscowosc' dopisujemy do config.js dopiero po wgraniu danych okolicy (inaczej wszystko „bez danych”).
// Etap 1 (13.12.2026): tylko 'dom'; 'rok' i 'panele' dopisujemy po wgraniu ich danych.
const cechyGr = () => CECHY.filter(f => Array.isArray(cfg.cechy) && cfg.cechy.includes(f.k));
const cechyWidoczne = () => cechyGr().length > 0;
const cfIle = f => CF[f.k].filter(Boolean).length;
const cfOn = f => { const n = cfIle(f); return n > 0 && (n < f.o.length || f.o.length === 1); };  // włączone niektóre klasy (nie żadna i nie wszystkie); grupa z jedną klasą – włączona
const cechyAkt = () => cechyGr().filter(cfOn);
function cechyOk(p) {   // true – dom przechodzi filtr cech
  const act = cechyAkt(); if (!act.length || !CASK.has(p.id)) return true;   // jeszcze nie wiemy – nie ukrywamy
  const d = CD.get(p.id);
  for (const f of act) { const v = d ? d[f.i] : 0; if (!v) { if (!CF.bez) return false; } else if (!CF[f.k][v - 1]) return false; }
  return true;
}
const bezDanych = p => { const d = CD.get(p.id); return CASK.has(p.id) && cechyAkt().some(f => !(d && d[f.i])); };
// Domy bez danych wśród włączonych statusów: ukryte, a przy „Pokazuj też domy bez danych” – te, które widać na mapie.
const bezIle = () => cechyAkt().length ? P.filter(p => wlaczony(p) && bezDanych(p) && cechyOk(p) === CF.bez).length : 0;
const bezOpis = () => { const n = bezIle(); return n ? `<small>${CF.bez ? `+ bez danych: ${n}` : `bez danych: ${n} ukryte`}</small>` : ''; };   // wskaźnik na mapie
// Paczki po 1000 id: baza oddaje najwyżej 1000 wierszy na zapytanie (większa paczka zostałaby po cichu ucięta i domy
// wyglądałyby na „bez danych” – pomiar 13.12: 2000 id → 1000 wierszy). Do 4 paczek naraz; treść w POST.
async function fetchCechy(ids) {   // ids – domy, o które jeszcze nie pytaliśmy
  ids = ids.filter(id => !CASK.has(id)); if (!ids.length) return;
  const parts = []; for (let i = 0; i < ids.length; i += 1000) parts.push(ids.slice(i, i + 1000));
  let k = 0;
  await Promise.all(Array.from({ length: Math.min(4, parts.length) }, async () => {
    while (k < parts.length) {
      const part = parts[k++];
      const { data, error } = await sb.rpc('pv_cechy', { p_ids: part }); if (error) throw error;
      if (data.length > part.length) throw new Error('pv_cechy: więcej wierszy niż domów');
      for (const r of data) CD.set(r.i, [r.r || 0, r.p || 0, r.d || 0, r.w || 0, r.m || 0]);
      for (const id of part) CASK.add(id);
    }
  }));
}
async function ensureCechy() {   // po wczytaniu pinezek i po włączeniu filtra; nie wołać z render()
  if (!cechyAkt().length) return;
  if (CBUSY) { ensureCechy.again = true; return; }
  CBUSY = true; renderCechy();
  try { await fetchCechy(P.map(p => p.id)); CERR = null; }
  catch (e) { CERR = e.message || String(e); }
  finally { CBUSY = false; render(); if (ensureCechy.again) { ensureCechy.again = false; ensureCechy(); } }
}
const cechyOpis = () => cechyAkt().map(f => {
  const sel = f.o.map((_, j) => j).filter(j => CF[f.k][j]);
  return sel.length === 1 && !f.kz ? f.ko[sel[0]] : (f.kz ? f.kz + ' ' : '') + sel.map(j => f.ko[j]).join(', ');
}).join(' · ');
const cechyUwaga = () => cechyAkt().flatMap(f => (f.ut || []).filter((t, j) => t && CF[f.k][j])).join('; ');
// Linijka w karcie domu: okolica, jeśli jej klasy są już w telefonie (pobrane przy działającym filtrze cech).
// Nazwa miejscowości – z adresu pinezki (pins.miejscowosc), nie nazwa statystyczna GUS (uwaga kontrolera 15.12).
function okolicaKarta(p) {
  const d = CD.get(p.id); if (!d) return '';
  const g = new Set(cechyGr().map(f => f.k)), out = [];
  if (g.has('droga') && d[3]) out.push(d[3] === 1 ? 'przy głównej drodze' : '');
  if (g.has('miejscowosc') && d[4]) out.push((p.miejscowosc ? p.miejscowosc + ': ' : 'miejscowość ') + CECHY[4].ko[d[4] - 1] + ' mieszk.');
  return out.filter(Boolean).join(', ');
}
function renderCechy() {
  const g = $('cechygrp'); g.hidden = !cechyWidoczne(); if (g.hidden) return;
  const act = cechyAkt(); g.classList.toggle('on', !!act.length);
  $('cechysum').textContent = act.length ? `działa: ${act.length}` : 'wyłączone';
  const vis = P.filter(wlaczony);
  const ukr = act.length ? vis.filter(p => !cechyOk(p)).length : 0, bez = bezIle();
  const sw = (f, j) => `<label class="tog"><input type="checkbox" class="sw" data-cf="${f.k}" data-cs="${j}" ${CF[f.k][j] ? 'checked' : ''}>${f.o[j]}</label>`;
  $('cechy').innerHTML = cechyGr().map(f => `<div class="cf-h">${f.t}</div><div class="cf-2">${f.o.map((_, j) => sw(f, j)).join('')}</div>` +
    (f.h ? `<div class="cf-info">${f.h}</div>` : '')).join('') +
    (act.length ? `<label class="tog"><input type="checkbox" class="sw" data-cf="bez" ${CF.bez ? 'checked' : ''}>Pokazuj też domy bez danych</label>` +
      (CERR ? `<div class="cf-info err">Nie udało się pobrać cech (${esc(CERR)}). Filtr nie działa – widać wszystkie domy.</div>`
        : CBUSY ? '<div class="cf-info">Wczytuję cechy domów…</div>'
        : `<div class="cf-info">Ukryte przez cechy: <b>${ukr}</b>${bez ? `${CF.bez ? '. Pokazane bez danych' : ', w tym bez danych'}: <b>${bez}</b>` : ''}${viewMode() || !CALY ? ' (we wczytanym obszarze)' : ''}.</div>`) +
      '<button class="cf-off" data-cf-off>Wyłącz filtry cech</button>'
      : '<div class="cf-info">Włącz przełącznik, żeby zostawić na mapie tylko takie domy. Wszystkie wyłączone (albo wszystkie włączone) – wszystkie domy.</div>');
}
$('cechy').addEventListener('change', e => {
  const k = e.target.dataset.cf; if (!k) return;
  if (k === 'bez') CF.bez = e.target.checked; else CF[k][+e.target.dataset.cs] = e.target.checked;
  try { localStorage.setItem(CFK, JSON.stringify(CF)); } catch (_) {}
  render(); ensureCechy();
});
$('cechy').addEventListener('click', e => {
  if (!e.target.closest('[data-cf-off]')) return;
  for (const f of CECHY) CF[f.k] = f.o.map(() => false);
  try { localStorage.setItem(CFK, JSON.stringify(CF)); } catch (_) {}
  render(); msg('Filtry cech wyłączone – widać wszystkie domy.');
});

// ---------- Tereny na mapie ----------
// poly terenu: [[lat,lon],…] (narysowany) albo [[[lat,lon],…],…] (granica gminy/powiatu, kilka obwodów).
const rings = poly => Array.isArray(poly[0][0]) ? poly : [poly];
map.createPane('tereny'); map.getPane('tereny').style.zIndex = 350; map.getPane('tereny').style.pointerEvents = 'none';
const TR = L.svg({ pane: 'tereny' });
// trasy rysujemy NAD pinezkami (ale pod znacznikami osób), też bez przechwytywania stuknięć
map.createPane('trasy'); map.getPane('trasy').style.zIndex = 450; map.getPane('trasy').style.pointerEvents = 'none';
const RR = L.svg({ pane: 'trasy' });
const terLayer = L.layerGroup().addTo(map), toolLayer = L.layerGroup().addTo(map);
const PAL = ['#0ea5e9', '#14b8a6', '#eab308', '#8b5cf6', '#ef4444', '#22c55e', '#ec4899', '#06b6d4'];
function tcolor(t) {
  const u = USERS[t.user_id]; if (u && u.rola === 'manager') return '#f97316';
  let h = 0; for (const c of String(t.user_id)) h = (h * 31 + c.charCodeAt(0)) | 0; return PAL[Math.abs(h) % PAL.length];
}
try { $('terLayer').checked = localStorage.getItem('pv_ter') !== '0'; } catch (e) {}
$('terLayer').onchange = e => { try { localStorage.setItem('pv_ter', e.target.checked ? '1' : '0'); } catch (_) {} renderTer(); cmapSum(); };
cmapSum();
function renderTer() {
  powUpd(); terLayer.clearLayers(); if (!$('terLayer').checked) return; terGran();
  for (const t of TER) {
    if (!t.poly) continue;
    const mgr = USERS[t.user_id] && USERS[t.user_id].rola === 'manager', col = tcolor(t);
    const pg = L.polygon(rings(t.poly), { renderer: TR, pane: 'tereny', interactive: false, color: col, weight: mgr ? 4 : 3, dashArray: mgr ? '10 7' : null,
      fillColor: col, fillOpacity: mgr ? 0.04 : 0.1 }).addTo(terLayer);
    // etykieta: teren handlowca w środku, teren menedżera przy górnej krawędzi (żeby się nie nakładały)
    const b = pg.getBounds(), at = mgr ? [b.getNorth(), (b.getWest() + b.getEast()) / 2] : b.getCenter();
    L.tooltip({ pane: 'tereny', permanent: true, direction: mgr ? 'top' : 'center', className: 'tlabel', interactive: false })   // pod pinezkami: z daleka nazwa terenu zasłaniałaby je wszystkie
      .setLatLng(at).setContent(esc(uname(t.user_id) + (t.nazwa ? ': ' + t.nazwa : ''))).addTo(terLayer);
  }
}
function fitTer(list) {
  const r = list.map(terRamka).filter(Boolean); if (r.length) map.fitBounds(r.reduce((a, b) => a.extend(b), L.latLngBounds(r[0].getSouthWest(), r[0].getNorthEast())), { padding: [30, 30], paddingTopLeft: gorny(30) });
}
$('myterbtn').onclick = () => {
  $('panel').classList.remove('open'); const mine = TER.filter(t => ME && t.user_id === ME.id);
  if (mine.length) fitTer(mine); else msg('Nie masz jeszcze przydzielonego terenu.', 3500);
};

// ---------- Dodawanie pominiętego domu ----------
let addMode = false;   // wyłącza go też menu, każde okno i karta domu (31.12): dotknięcie mapy po ich zamknięciu nie może dodać domu, którego nikt nie chciał
function setAdd(on) { addMode = on; $('addbtn').classList.toggle('on', on); $('addhint').style.display = on ? 'block' : 'none'; }
$('addbtn').onclick = () => { if (tool) return; close(); $('panel').classList.remove('open'); setAdd(!addMode); };
async function reverseAddr(lat, lon) {
  try {
    const u = 'https://services.gugik.gov.pl/uug/?request=GetAddressReverse&srid=4326&radius=80&location=' + encodeURIComponent(`POINT(${lon} ${lat})`);
    const r = await fetch(u); const d = await r.json(); const v = d.results && d.results['1']; if (!v) return null;
    return { adres: (v.street || v.city) + ' ' + v.number, miejscowosc: v.city, gmina: (v.jednostka || '').replace(/[{}"]/g, '').split(',').pop() || null };
  } catch (e) { return null; }
}
async function addPin(lat, lon) {
  setAdd(false);
  const p = { id: 'r' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), adres: null, miejscowosc: null, gmina: null,
    lat: +lat.toFixed(6), lon: +lon.toFixed(6), zrodlo: 'reczne', pewnosc: null, wynik: null, obszar: null, status: null, notatka: null, pv: 'jest',
    zmieniono: new Date().toISOString() };
  const a = navigator.onLine ? await reverseAddr(p.lat, p.lon) : null; if (a) Object.assign(p, a);
  // od 21.12 (P1) nowy dom idzie tą samą kolejką co zmiany: najpierw zapis w telefonie, potem wysyłka w tle
  OQ.push({ op: 'insert', v: 2, id: p.id, uid: ME ? ME.id : undefined, row: { ...p }, moje: [p.zmieniono], label: title(p), t: Date.now() }); oqSave();
  RECENT.set(p.id, { t: Date.now(), f: {}, ins: { ...p } });
  if (ME) p.zmienil = ME.id;
  P.push(p); byId[p.id] = p; render(); open(p);
  msg(navigator.onLine ? 'Dodano dom z PV' + (p.adres ? ': ' + p.adres : '') : msg.brak ? 'Brak internetu.' : 'Dom zapisany w telefonie – wyślę go, gdy wróci internet.', 3500);
  syncQueue();
}
const editing = () => !!tool && (tool.mode === 'pick' || tool.mode === 'draw');
map.on('click', e => {
  if (editing()) { toolClick(e.latlng); return; }
  if (pickStart) { msg('Stuknij pinezkę domu, od którego zaczynasz trasę.'); return; }
  if (tool) { close(); return; }
  if (addMode) { addPin(e.latlng.lat, e.latlng.lng); return; }
  if (powKlik(e.latlng)) return;
  $('panel').classList.remove('open'); wyjdzZFormularza().then(t => { if (t) close(); });
});

// ---------- Przydział terenu: granica gminy/powiatu z GUGiK albo rysowanie ----------
// Granice pobiera usługa ULDK (GUGiK). Upraszczamy je do ok. 10 m, żeby baza liczyła szybko.
function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const k = Math.cos(pts[0][0] * Math.PI / 180), keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let md = 0, mi = -1;
    const ax = pts[a][1] * k, ay = pts[a][0], bx = pts[b][1] * k, by = pts[b][0], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][1] * k, py = pts[i][0];
      let t = L2 ? ((px - ax) * dx + (py - ay) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - ax - t * dx, py - ay - t * dy); if (d > md) { md = d; mi = i; }
    }
    if (md > tol) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function parseWkt(w) {
  const out = []; const re = /\(([^()]+)\)/g; let m;
  while ((m = re.exec(w))) {
    let pts = m[1].split(',').map(s => { const [x, y] = s.trim().split(/\s+/).map(Number); return [y, x]; });
    if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
    pts = simplify(pts, 0.0001).map(([a, b]) => [+a.toFixed(6), +b.toFixed(6)]);
    if (pts.length >= 3) out.push(pts);
  }
  return out;
}
async function fetchBoundary(lat, lon, level) {
  const req = level === 'powiat' ? 'GetCountyByXY' : 'GetCommuneByXY';
  const r = await fetch(`https://uldk.gugik.gov.pl/?request=${req}&xy=${lon},${lat},4326&result=teryt,commune,county,geom_wkt&srid=4326`);
  const lines = (await r.text()).split('\n').map(s => s.trim()); const i = lines.indexOf('0');
  if (i < 0 || !lines[i + 1]) throw new Error('W tym miejscu nie znaleziono granicy.');
  const f = lines[i + 1].split('|'), poly = parseWkt(f[3] || '');
  if (!poly.length) throw new Error('Nie udało się odczytać granicy.');
  return { teryt: f[0], name: level === 'powiat' ? f[2] : 'gm. ' + f[1], poly };
}

let tool = null;   // { mode: 'pick' | 'draw', userId, level, found, busy, pts }
function startTool(mode, userId) {
  closeSheets(); setAdd(false);
  tool = { mode, userId, level: 'gmina', found: null, busy: false, pts: [] };
  document.body.classList.add('tooling'); powUpd(); renderTool();
}
function endTool(back) {
  const m = tool && tool.mode; tool = null; toolLayer.clearLayers(); document.body.classList.remove('tooling'); powUpd();
  if (back) (m === 'trasa' || m === 'zespol') ? openTrack() : openTeam();
}
// podgląd terenu czytelny na zdjęciu lotniczym: biała linia z ciemną obwódką
function hiPoly(poly, dashed) {
  L.polygon(poly, { renderer: TR, pane: 'tereny', interactive: false, color: '#172033', weight: 7, opacity: 0.55, fill: false }).addTo(toolLayer);
  L.polygon(poly, { renderer: TR, pane: 'tereny', interactive: false, color: '#fff', weight: 3, dashArray: dashed ? '8 6' : null, fillColor: '#fff', fillOpacity: 0.18 }).addTo(toolLayer);
}
function renderTool() {
  toolLayer.clearLayers(); if (!tool) return;
  const who = esc(fullName(USERS[tool.userId])); let h;
  if (tool.mode === 'trasa') {
    const pts = tool.pts, u = USERS[tool.userId], col = pcolor(tool.userId);
    let km = 0; for (let i = 1; i < pts.length; i++) km += dist(pts[i - 1], pts[i]) / 1000;
    const tm = t => new Date(t).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
    const dl = new Date(tool.day + 'T12:00:00').toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'long' });
    h = `<div class="tt">Trasa: ${who}</div><div class="ts">${pts.length ? `${tm(pts[0].czas)}–${tm(pts[pts.length - 1].czas)}, około ${km.toFixed(1).replace('.', ',')} km, ${pts.length} punktów` : 'Brak pozycji tego dnia. Trasa zapisuje się, gdy aplikacja jest otwarta, między 8:00 a 20:00. Pozycje są przechowywane 7 dni.'}</div>
      <div class="r"><button class="ico" data-a="prev" aria-label="Poprzedni dzień">${ic('back')}</button><button data-a="day" disabled style="opacity:1">${esc(dl)}</button><button class="ico" data-a="next" aria-label="Następny dzień" ${tool.day >= todayStr() ? 'disabled' : ''}>${ic('next')}</button><button class="pri" data-a="cancel">Zamknij</button></div>`;
    if (pts.length) {
      const ll = pts.map(p => [p.lat, p.lon]);
      L.polyline(ll, { renderer: RR, pane: 'trasy', interactive: false, color: '#fff', weight: 8, opacity: 0.9 }).addTo(toolLayer);
      L.polyline(ll, { renderer: RR, pane: 'trasy', interactive: false, color: col, weight: 4.5 }).addTo(toolLayer);
      L.circleMarker(ll[0], { renderer: RR, pane: 'trasy', interactive: false, radius: 7, color: '#fff', weight: 3, fillColor: '#16a34a', fillOpacity: 1 }).addTo(toolLayer)
        .bindTooltip('Start ' + tm(pts[0].czas), { permanent: true, direction: 'left', offset: [-8, 0], className: 'tlabel' });
      L.marker(ll[ll.length - 1], { icon: tmark(u), interactive: false }).addTo(toolLayer)
        .bindTooltip(esc(fullName(u)) + ', ' + tm(pts[pts.length - 1].czas), { permanent: true, direction: 'right', offset: [18, 0], className: 'tlabel' });
    }
  } else if (tool.mode === 'zespol') {
    const ppl = trackPeople(), on = ppl.filter(u => LAST[u.id]);
    h = `<div class="tt">Zespół na mapie</div><div class="ts">Ostatnie znane pozycje ${on.length} z ${ppl.length} osób, odświeżane co minutę. Stuknij osobę, by zobaczyć jej dzisiejszą trasę.</div>
      <div class="r"><button class="pri" data-a="cancel">Zamknij</button></div>`;
    for (const u of on) {
      const l = LAST[u.id], old = Date.now() - new Date(l.czas) > 15 * 60000;
      L.marker([l.lat, l.lon], { icon: tmark(u, old ? 'old' : ''), zIndexOffset: 2000 }).addTo(toolLayer)
        .bindTooltip(esc(fullName(u)) + ', ' + ago(l.czas), { permanent: true, direction: 'right', offset: [18, 0], className: 'tlabel' })
        .on('click', () => showRoute(u.id, todayStr()));
    }
  } else if (tool.mode === 'pick') {
    h = `<div class="tt">Teren dla: ${who}</div>
      <div class="seg" id="lvl"><button data-l="gmina" class="${tool.level === 'gmina' ? 'on' : ''}">Gmina</button><button data-l="powiat" class="${tool.level === 'powiat' ? 'on' : ''}">Powiat</button></div>` +
      (tool.found ? `<div class="found">${ic('check')}${esc(tool.found.name)}</div>`
                  : `<div class="ts">${tool.busy ? 'Pobieram granicę z GUGiK…' : 'Stuknij w mapę w środku ' + (tool.level === 'gmina' ? 'gminy' : 'powiatu') + ', którą chcesz przydzielić.'}</div>`) +
      `<div class="r"><button data-a="cancel">Anuluj</button><button class="pri" data-a="save" ${tool.found ? '' : 'disabled'}>${ic('check')}Przydziel</button></div>`;
    if (tool.found) hiPoly(tool.found.poly, false);
  } else {
    const pts = tool.pts;
    h = `<div class="tt">Rysujesz teren dla: ${who}</div><div class="ts">Stukaj w mapę w narożnikach obszaru. Punkty: ${pts.length} (min. 3)</div>
      <input id="toolname" placeholder="Nazwa terenu, np. Końskie – północ" maxlength="80" value="${esc(tool.name || '')}">
      <div class="r"><button data-a="undo" ${pts.length ? '' : 'disabled'}>${ic('undo')}Cofnij</button><button data-a="cancel">Anuluj</button><button class="pri" data-a="save" ${pts.length >= 3 ? '' : 'disabled'}>${ic('check')}Zapisz</button></div>`;
    if (pts.length >= 2) hiPoly(pts, true);
    pts.forEach(p => L.circleMarker(p, { renderer: TR, pane: 'tereny', interactive: false, radius: 6, color: '#fff', weight: 2, fillColor: '#172033', fillOpacity: 1 }).addTo(toolLayer));
  }
  $('tool').innerHTML = h;
}
async function toolClick(ll) {
  if (tool.mode === 'draw') { tool.name = ($('toolname') || {}).value; tool.pts.push([+ll.lat.toFixed(6), +ll.lng.toFixed(6)]); renderTool(); return; }
  if (tool.busy) return; tool.busy = true; tool.found = null; renderTool();
  const t = tool;
  try { const f = await fetchBoundary(ll.lat, ll.lng, t.level); if (tool !== t) return; t.found = f; }
  catch (e) { msg(e.message || 'Nie udało się pobrać granicy. Sprawdź internet.', 4000); }
  t.busy = false; if (tool === t) { renderTool(); if (t.found) map.fitBounds(L.latLngBounds(t.found.poly.flat()), { padding: [40, 40] }); }
}
$('tool').addEventListener('click', async e => {
  const l = e.target.closest('[data-l]'); if (l && tool) { tool.level = l.dataset.l; tool.found = null; renderTool(); return; }
  const b = e.target.closest('button[data-a]'); if (!b || !tool) return; const a = b.dataset.a;
  if (a === 'cancel') { endTool(true); return; }
  if (a === 'prev' || a === 'next') {
    const d = new Date(tool.day + 'T12:00:00'); d.setDate(d.getDate() + (a === 'prev' ? -1 : 1));
    showRoute(tool.userId, d.toISOString().slice(0, 10)); return;
  }
  if (a === 'undo') { tool.name = ($('toolname') || {}).value; tool.pts.pop(); renderTool(); return; }
  if (a === 'save') {
    const row = tool.mode === 'pick'
      ? { user_id: tool.userId, nazwa: tool.found.name, poly: tool.found.poly, teryt: tool.found.teryt }
      : { user_id: tool.userId, nazwa: ($('toolname').value || '').trim() || null, poly: tool.pts };
    b.disabled = true;
    const { error } = await sb.from('tereny').insert(row);
    if (error) { b.disabled = false; msg('Nie zapisano terenu: ' + error.message, 5000); return; }
    msg('Przydzielono teren' + (row.nazwa ? ': ' + row.nazwa : ''));
    try { await loadTeam(); } catch (_) {}
    endTool(true);
  }
});

// ---------- Panel „Zespół i tereny” ----------
function openTeam() {
  if (!ME || (ME.rola !== 'admin' && ME.rola !== 'manager')) return;
  setAdd(false); fillTeam(); $('team').classList.add('open'); close(); $('panel').classList.remove('open'); $('list').classList.remove('open');
}
function closeTeam() { $('team').classList.remove('open'); }
$('teambtn').onclick = async () => { try { await loadTeam(); } catch (e) { msg('Nie udało się pobrać zespołu: ' + (e.message || e), 5000); } openTeam(); };
$('teamclose').onclick = () => zamknijPytajac($('team'), closeTeam);

function terList(userId, canEdit) {
  const list = TER.filter(t => t.user_id === userId);
  const rows = list.map(t => `<div class="ter"><span class="dot" style="background:${tcolor(t)}"></span><span class="tn">${esc(t.nazwa || 'Teren bez nazwy')}</span>` +
    `<button data-a="show" data-t="${t.id}">Pokaż</button>` + (canEdit ? `<button class="del" data-a="del" data-t="${t.id}">Usuń</button>` : '') + '</div>').join('');
  return `<div class="ters">${rows || '<div class="ter none">Brak przydzielonego terenu</div>'}</div>`;
}
const assignBtns = () => `<div class="two"><button data-a="pick">${ic('map')}Gmina / powiat</button><button class="sec" data-a="draw">${ic('pencil')}Narysuj</button></div>`;
function fillTeam() {
  const all = Object.values(USERS), byName = (a, b) => fullName(a).localeCompare(fullName(b), 'pl');
  const managers = all.filter(u => u.rola === 'manager').sort(byName);
  let h = '';
  if (isAdmin()) {
    $('teamtitle').textContent = 'Zespół i tereny';
    $('teamsub').textContent = 'Przydzielasz menedżerom handlowców i główny teren.';
    const roleSel = u => `<select data-f="rola" ${u.id === ME.id ? 'disabled' : ''}>` +
      Object.entries(ROLE_LBL).map(([k, v]) => `<option value="${k}" ${u.rola === k ? 'selected' : ''}>${v}</option>`).join('') + '</select>';
    const mgrSel = u => '<select data-f="manager_id"><option value="">brak</option>' +
      managers.map(m => `<option value="${m.id}" ${u.manager_id === m.id ? 'selected' : ''}>${esc(fullName(m))}</option>`).join('') + '</select>';
    const card = u => {
      const team = all.filter(x => x.rola === 'handlowiec' && x.manager_id === u.id).sort(byName).map(fullName);
      return `<div class="card" data-u="${u.id}">` +
        `<input class="nm" data-f="imie" value="${esc(u.imie || '')}" placeholder="Wpisz imię i nazwisko">` +
        `<small>${esc(u.email || '')}</small>` +
        `<div class="cr"><label>Rola ${roleSel(u)}</label>` + (u.rola === 'handlowiec' ? `<label>Menedżer ${mgrSel(u)}</label>` : '') + '</div>' +
        (u.rola === 'manager' ? `<small>${team.length ? 'Handlowcy: ' + esc(team.join(', ')) : 'Nie ma jeszcze handlowców – wybierz menedżera w karcie handlowca.'}</small>` : '') +
        (u.rola === 'handlowiec' && !u.manager_id ? '<small class="warn">Bez menedżera handlowiec nie widzi żadnych domów.</small>' : '') +
        (u.rola !== 'admin' && 'widzi_potencjal' in u ? `<label class="tog wp"><input type="checkbox" class="sw" data-f="widzi_potencjal" ${u.widzi_potencjal ? 'checked' : ''}>` +
          '<span>Widzi najlepsze domy<small>domy z Twoim prywatnym statusem „Potencjał” – tylko w jego terenie</small></span></label>' : '') +
        (u.rola !== 'admin' ? terList(u.id, true) + assignBtns() : '') +
        (u.id !== ME.id ? `<div class="accrow">${u.zablokowany ? '<span class="blocked">Konto zablokowane</span>' : ''}` +
          `<button data-a="pass">Nowe hasło</button><button data-a="block" class="${u.zablokowany ? '' : 'red'}">${u.zablokowany ? 'Odblokuj' : 'Zablokuj'}</button></div>` +
          `<div class="pwset" hidden><div class="pw"><input value="${genPass()}" aria-label="Nowe hasło"><button data-a="passok" class="pri">Ustaw</button></div></div>` : '') +
        '</div>';
    };
    h += `<details class="card addacc" id="addacc"><summary>${ic('plus')}Dodaj konto</summary><form id="accform" novalidate>
      <div class="fld"><label for="a_imie">Imię i nazwisko</label><input id="a_imie" autocomplete="off"></div>
      <div class="fld"><label for="a_email">E-mail (login)</label><input id="a_email" type="email" autocomplete="off"></div>
      <div class="fld"><label for="a_haslo">Hasło (min. 8 znaków)</label><div class="pw"><input id="a_haslo" autocomplete="off" value="${genPass()}"><button type="button" data-a="gen">Nowe</button></div></div>
      <div class="cr"><label>Rola <select id="a_rola">${Object.entries(ROLE_LBL).map(([k, v]) => `<option value="${k}" ${k === 'handlowiec' ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
        <label id="a_mgrl">Menedżer <select id="a_mgr"><option value="">brak</option>${managers.map(m => `<option value="${m.id}">${esc(fullName(m))}</option>`).join('')}</select></label></div>
      <div class="fbtn"><button type="submit" class="pri">Utwórz konto</button></div>
      <div class="hint" id="accres"></div></form></details>`;
    h += '<div class="h">Menedżerowie</div>' + (managers.map(card).join('') || '<div class="hint">Nie ma jeszcze menedżerów.</div>');
    h += '<div class="h">Handlowcy</div>' + (all.filter(u => u.rola === 'handlowiec').sort(byName).map(card).join('') || '<div class="hint">Nie ma jeszcze handlowców.</div>');
    h += '<div class="h">Administratorzy</div>' + all.filter(u => u.rola === 'admin').sort(byName).map(card).join('');
  } else {
    $('teamtitle').textContent = 'Moi handlowcy i tereny';
    $('teamsub').textContent = 'Przydzielasz swoim handlowcom konkretne tereny.';
    h += `<div class="h">Twój teren</div><div class="card"><div class="nmt">${esc(fullName(ME))}</div><small>Przydziela administrator</small>${terList(ME.id, false)}</div>`;
    const mine = all.filter(u => u.rola === 'handlowiec' && u.manager_id === ME.id).sort(byName);
    h += '<div class="h">Twoi handlowcy</div>';
    h += mine.map(u => `<div class="card" data-u="${u.id}"><div class="nmt">${esc(fullName(u))}</div><small>${esc(u.email || '')}</small>` +
      terList(u.id, true) + assignBtns() + '</div>').join('') ||
      '<div class="hint">Administrator nie przydzielił Ci jeszcze handlowców.</div>';
    h += '<div class="hint">Handlowiec widzi tylko domy, które leżą jednocześnie w jego terenie i w Twoim.</div>';
  }
  $('teambody').innerHTML = h;
}
// ---------- Konta (administrator): funkcja pv-konta w Supabase ----------
function genPass() {
  const A = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789', r = new Uint32Array(10); crypto.getRandomValues(r);
  return Array.from(r, x => A[x % A.length]).join('');
}
async function konta(body) {
  let res;
  try { res = await sb.functions.invoke('pv-konta', { body }); } catch (e) { throw new Error('Brak połączenia z funkcją pv-konta.'); }
  const { data, error } = res;
  if (error) {
    let m = error.message || '', kod = error.context && error.context.status;
    try { const j = await error.context.json(); if (j && j.error) m = j.error; } catch (_) {}
    if (kod === 404 || /Failed to send|not found|FunctionsFetchError|FunctionsRelayError/i.test(m)) m = 'Funkcja pv-konta nie jest wdrożona w Supabase (instrukcja w KONTEKST.md).';
    else if (kod === 403 && isAdmin()) m += ' Funkcja pv-konta nie może odczytać Twojego profilu w bazie (brak uprawnień funkcji) – zgłoś to.';
    if (!m) m = 'Nieznany błąd funkcji pv-konta';
    throw new Error(m + (kod ? ` (kod ${kod})` : ''));
  }
  if (data && data.error) throw new Error(data.error);
  return data;
}
$('teambody').addEventListener('submit', async e => {
  if (e.target.id !== 'accform') return; e.preventDefault();
  const body = { akcja: 'utworz', imie: $('a_imie').value.trim(), email: $('a_email').value.trim(), haslo: $('a_haslo').value,
    rola: $('a_rola').value, manager_id: $('a_rola').value === 'handlowiec' ? $('a_mgr').value || null : null };
  // komunikat pod przyciskiem (czerwony przy błędzie), przewinięty do widoku, a błąd także w dymku na dole ekranu
  const res = (t, blad) => { const r = $('accres'); r.textContent = t; r.classList.toggle('warn', !!blad); r.scrollIntoView({ block: 'nearest' }); if (blad) msg(t, 8000); };
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email)) { res('Wpisz poprawny adres e-mail.', true); return; }
  if (body.haslo.length < 8) { res('Hasło musi mieć co najmniej 8 znaków.', true); return; }
  const btn = e.target.querySelector('[type=submit]'); btn.disabled = true; res('Tworzę konto…');
  try {
    await konta(body);
    try { await loadTeam(); } catch (_) {} fillTeam(); $('addacc').open = true;
    $('accres').innerHTML = `Konto utworzone. Przekaż tej osobie dane logowania:<br><b>${esc(body.email)}</b><br>hasło: <b>${esc(body.haslo)}</b>`;
    $('accres').scrollIntoView({ block: 'nearest' });
  } catch (err) { res('Nie utworzono konta: ' + ((err && err.message) || err), true); btn.disabled = false; }
});
$('teambody').addEventListener('change', e => { if (e.target.id === 'a_rola') $('a_mgrl').hidden = e.target.value !== 'handlowiec'; }, true);
async function setProfile(id, patch) {
  const prev = USERS[id];
  if (patch.rola && patch.rola !== 'handlowiec') patch.manager_id = null;
  const { error } = await sb.from('profiles').update(patch).eq('id', id);
  if (error) msg('Nie zapisano: ' + error.message, 5000);
  else {
    // menedżer przestał być menedżerem → jego handlowcy zostają bez menedżera
    if (prev && prev.rola === 'manager' && patch.rola && patch.rola !== 'manager')
      await sb.from('profiles').update({ manager_id: null }).eq('manager_id', id);
    msg('Zapisano');
  }
  try { await loadTeam(); } catch (e) {}
  fillTeam();
}
$('teambody').addEventListener('change', e => {
  if (e.target.closest('#accform')) return;
  const f = e.target.dataset.f, card = e.target.closest('[data-u]'); if (!f || !card || !isAdmin()) return;
  if (f === 'widzi_potencjal') { setProfile(card.dataset.u, { widzi_potencjal: !!e.target.checked }); return; }
  const v = e.target.value.trim(); setProfile(card.dataset.u, { [f]: v || null });
});
$('teambody').addEventListener('click', async e => {
  const b = e.target.closest('button[data-a]'); if (!b) return; const a = b.dataset.a;
  if (a === 'pick' || a === 'draw') { startTool(a, b.closest('[data-u]').dataset.u); return; }
  if (a === 'gen') { $('a_haslo').value = genPass(); return; }
  const card = b.closest('[data-u]'), uid = card && card.dataset.u;
  if (a === 'pass') { card.querySelector('.pwset').hidden = !card.querySelector('.pwset').hidden; return; }
  if (a === 'passok') {
    const pw = card.querySelector('.pwset input').value; b.disabled = true;
    try { await konta({ akcja: 'haslo', user_id: uid, haslo: pw }); msg('Nowe hasło ustawione: ' + pw + ' – przekaż je tej osobie.', 8000); card.querySelector('.pwset').hidden = true; }
    catch (err) { msg(err.message, 6000); }
    b.disabled = false; return;
  }
  if (a === 'block') {
    const blok = !USERS[uid].zablokowany;
    if (blok && !b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'Na pewno zablokować?'; setTimeout(() => { b.classList.remove('sure'); b.textContent = 'Zablokuj'; }, 4000); return; }
    b.disabled = true;
    try { await konta({ akcja: 'blokuj', user_id: uid, zablokuj: blok }); msg(blok ? 'Konto zablokowane – ta osoba nie zobaczy już żadnych danych.' : 'Konto odblokowane'); }
    catch (err) { msg(err.message, 6000); }
    try { await loadTeam(); } catch (_) {} fillTeam(); return;
  }
  const t = TER.find(x => String(x.id) === b.dataset.t); if (!t) return;
  if (a === 'show') { closeTeam(); fitTer([t]); return; }
  if (a === 'del') {
    if (!b.classList.contains('sure')) { b.classList.add('sure'); b.textContent = 'Na pewno?'; setTimeout(() => { b.classList.remove('sure'); b.textContent = 'Usuń'; }, 4000); return; }
    const { error } = await sb.from('tereny').delete().eq('id', t.id);
    if (error) msg('Nie usunięto terenu: ' + error.message, 5000); else msg('Teren usunięty');
    try { await loadTeam(); } catch (e) {} fillTeam();
  }
});

// ---------- Karta pinezki ----------
// Statusy z danymi klienta: przed zapisem trzeba wypełnić formularz (baza też tego pilnuje).
const DEALS = ['lead', 'spotkanie', 'umowa'];
const FORM = {
  lead:      [['klient_imie', 'Imię', 1], ['klient_nazwisko', 'Nazwisko', 0], ['klient_telefon', 'Telefon', 1, 'tel'], ['notatka', 'Notatka', 0, 'area']],
  spotkanie: [['klient_imie', 'Imię', 1], ['klient_nazwisko', 'Nazwisko', 0], ['klient_telefon', 'Telefon', 1, 'tel'], ['termin', 'Termin spotkania', 1, 'datetime-local'], ['notatka', 'Notatka', 0, 'area']],
  bzk:       [['klient_imie', 'Imię', 0], ['klient_nazwisko', 'Nazwisko', 0], ['klient_telefon', 'Telefon', 0, 'tel'], ['notatka', 'Notatka: BZK czy BIK, szczegóły', 1, 'area']],   // dane osoby – niewymagane (17.12 wieczór)
  umowa:     [['klient_imie', 'Imię', 1], ['klient_nazwisko', 'Nazwisko', 1], ['produkt', 'Sprzedany produkt', 1, 'produkt'], ['data_umowy', 'Data umowy', 1, 'date'], ['klient_telefon', 'Telefon', 0, 'tel'], ['notatka', 'Notatka', 0, 'area']]
};
const formPola = k => FORM[k].filter(([f]) => f !== 'data_umowy' || DATAU);
const CLIENT = ['klient_imie', 'klient_nazwisko', 'klient_telefon', 'produkt', 'termin', 'data_umowy'];
const digits = t => String(t || '').replace(/\D/g, '');
const clientName = p => [p.klient_imie, p.klient_nazwisko].filter(Boolean).join(' ');
const fmtWhen = t => t ? new Date(t).toLocaleString('pl-PL', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';
const toLocalInput = t => { if (!t) return ''; const d = new Date(t); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
// Produkt umowy (od 17.12): wybór rodzaju + moc, zapis w pins.produkt w stałym formacie,
// np. „Instalacja PV 3,6 kWp”, „Magazyn energii 10 kWh”, „Inne: pompa ciepła 8 kW”. Stare wpisy („Me 10kwh”) czyta produktParse.
const PRF = { pv: ['Instalacja PV', 'kWp'], magazyn: ['Magazyn energii', 'kWh'], inne: ['Inne', 'kW'] };
const liczba = t => { const m = String(t || '').trim().replace(',', '.').match(/^\d+(\.\d+)?$/); return m ? Number(m[0]) : NaN; };
const fmtMoc = v => Number(v).toLocaleString('pl-PL', { maximumFractionDigits: 2 });
function produktParse(t) {   // { r: pv|magazyn|pv_me|pompa|inne|brak, kwp, kwh, opis, moc }
  const s = String(t || ''), l = s.toLowerCase(), num = re => { const m = l.match(re); return m ? Number(m[1].replace(',', '.')) : null; };
  const kwp = num(/(\d+(?:[.,]\d+)?)\s*kwp/), kwh = num(/(\d+(?:[.,]\d+)?)\s*kwh(?!p)/);
  if (/^\s*inne\b/.test(l)) { const m = s.replace(/^\s*inne\s*:?\s*/i, '').match(/^(.*?)(?:\s+(\d+(?:[.,]\d+)?)\s*kW)?\s*$/);
    return { r: 'inne', kwp: null, kwh: null, opis: m ? m[1] : '', moc: m && m[2] ? Number(m[2].replace(',', '.')) : null }; }
  const r = produktKlasa(s);
  return { r, kwp: r === 'pv' || r === 'pv_me' ? kwp : null, kwh: r === 'magazyn' || r === 'pv_me' ? kwh : null, opis: r === 'inne' || r === 'pompa' ? s : '', moc: null };
}
function produktPola(v) {   // pola formularza umowy wypełnione zapisaną wartością (edycja)
  const q = produktParse(v), r = q.r === 'pv' || q.r === 'magazyn' ? q.r : v ? 'inne' : '';
  const moc = q.r === 'pv' ? q.kwp : q.r === 'magazyn' ? q.kwh : q.r === 'inne' ? q.moc : null;
  const opis = r === 'inne' ? (q.r === 'inne' ? q.opis : v) : '';
  return `<div class="seg seg3" id="f_prod_r">${Object.entries(PRF).map(([k, [l]]) => `<button type="button" data-pr="${k}" class="${r === k ? 'on' : ''}">${l}</button>`).join('')}</div>` +
    `<div class="pmoc"${r ? '' : ' hidden'}><input id="f_prod_opis" placeholder="Co sprzedano, np. pompa ciepła" value="${esc(opis)}"${r === 'inne' ? '' : ' hidden'}>` +
    `<div class="pmw"><input id="f_prod_moc" inputmode="decimal" placeholder="Moc" value="${moc != null ? fmtMoc(moc) : ''}"><span id="f_prod_j">${r ? PRF[r][1] : ''}</span></div></div>` +
    `<input type="hidden" id="f_produkt" value="${esc(v || '')}">`;
}
function produktZbierz() {   // [wartość do zapisu, błąd]
  const b = document.querySelector('#f_prod_r button.on'); if (!b) return ['', 'Wybierz sprzedany produkt'];
  const r = b.dataset.pr, [l, j] = PRF[r], mt = $('f_prod_moc').value, m = liczba(mt), opis = $('f_prod_opis').value.trim();
  if (r === 'inne') {
    if (!opis) return ['', 'Wpisz, co sprzedano'];
    if (mt.trim() && !(m > 0 && m < 10000)) return ['', 'Moc wpisz liczbą, np. 8 albo 3,6'];
    return [`Inne: ${opis}${mt.trim() ? ' ' + fmtMoc(m) + ' kW' : ''}`, ''];
  }
  if (!mt.trim()) return ['', `Wpisz moc w ${j}`];
  if (!(m > 0 && m < 10000)) return ['', `Moc wpisz liczbą w ${j}, np. ${r === 'pv' ? '3,6' : '10'}`];
  return [`${l} ${fmtMoc(m)} ${j}`, ''];
}
function fieldError(k, v, req) {
  const t = String(v || '').trim();
  if (req && !t) return k === 'notatka' ? 'Wpisz notatkę' : k === 'produkt' ? 'Wpisz sprzedany produkt' : k === 'termin' ? 'Wybierz dzień i godzinę spotkania' : k === 'data_umowy' ? 'Wybierz dzień podpisania umowy' : 'To pole jest wymagane';
  if (k === 'klient_telefon' && t && digits(t).length < 9) return 'Numer telefonu musi mieć co najmniej 9 cyfr';
  if (k === 'data_umowy' && t && t > dniTemu(0)) return 'Data umowy nie może być z przyszłości';
  if (k === 'data_umowy' && t && t < '2020-01-01') return 'Sprawdź rok w dacie umowy';
  return '';
}
function renderKlient(p) {
  const box = $('klient'), name = clientName(p);
  if (!name && !p.klient_telefon && !p.produkt) { box.className = 'klient'; box.innerHTML = ''; return; }
  const k = DEALS.includes(p.status) || p.status === 'bzk' ? p.status : null, col = k ? STAT[k].color : '#6b7280';   // bzk: dane osoby + „Edytuj dane”
  const det = [k === 'umowa' && p.produkt ? 'Produkt: ' + p.produkt : '', k === 'umowa' && DATAU && !p._lite ? 'Data umowy: ' + (p.data_umowy ? fmtDzien(p.data_umowy) : 'do sprawdzenia') : '', k === 'spotkanie' && p.termin ? 'Spotkanie: ' + fmtWhen(p.termin) : '', p.klient_telefon || ''].filter(Boolean);
  box.className = 'klient on'; box.style.setProperty('--c', col);
  box.innerHTML = `<div class="kn">${ic(k ? STAT[k].icon : 'user')}${esc(name || 'Klient')}</div>` +
    (det.length ? `<div class="kd">${det.map(esc).join('<br>')}</div>` : '') +
    `<div class="kr">${p.klient_telefon ? `<a class="call" href="tel:${esc(digits(p.klient_telefon))}">${ic('phone')}Zadzwoń</a>` : ''}` +
    (k ? `<button type="button" id="kedit">${ic('pencil')}Edytuj dane</button>` : '') + '</div>' +
    (k ? `<div class="kown"><span>Zebrał(a): <b>${esc(uname(zebral(p)) || '–')}</b></span>` +
      (canAssign() ? `<label>Prowadzi <select id="kassign">${assignOptions(p)}</select></label>`
                   : p.przypisany ? `<span>Prowadzi: <b>${esc(uname(p.przypisany))}</b></span>` : '') + '</div>' : '');
  const wid = widok(p), b = document.getElementById('kedit');   // wid – stan, który pokazuje ta ramka
  if (b) b.onclick = async () => { if (!cur) return; const id = cur.id, w = stanKarty(cur); await dykKoniec(cur); if (cur && cur.id === id) openForm(k, w); };
  const a = document.getElementById('kassign'); if (a) a.onchange = async () => {
    const v = a.value || null; if (await save(p, { przypisany: v }, wid)) msg(v ? 'Przekazano: ' + uname(v) : 'Cofnięto przekazanie');
  };
}
const canAssign = () => !!ME && (ME.rola === 'admin' || ME.rola === 'manager');
// Przekazanie zwykłego domu (C9, 21.12.2026): dom bez leada/spotkania/umowy też można przekazać osobie z zespołu
// („idź tam”). Baza pozwalała na to od początku (administrator – każdemu; menedżer – sobie i swoim handlowcom);
// brakowało tylko pola na karcie. Dom z danymi klienta ma „Prowadzi” w ramce klienta – tu go nie powtarzamy.
function renderPrzek(p) {
  const inf = $('przekinfo'), dlaMnie = !canAssign() && !!p.przypisany && !!ME && p.przypisany === ME.id && !DEALS.includes(p.status) && p.status !== 'bzk';
  inf.hidden = !dlaMnie; inf.innerHTML = dlaMnie ? `<span>${ic('user')}Ten dom został przekazany Tobie</span>` : '';   // widać od razu, nie pod „Więcej”
  $('wiecejsum').textContent = [p.pv === 'jest' ? 'jest PV' : p.pv === 'nie' ? 'nie ma PV' : '', canAssign() && p.przypisany && !DEALS.includes(p.status) && p.status !== 'bzk' ? 'dla: ' + uname(p.przypisany) : ''].filter(Boolean).join(' · ');
  const b = $('przek'), zKlientem = DEALS.includes(p.status) || p.status === 'bzk';
  if (zKlientem || (p._lite && !('przypisany' in p))) { b.hidden = true; b.innerHTML = ''; return; }
  if (canAssign()) {
    const wid = widok(p), o = (id, l) => `<option value="${id}" ${(p.przypisany || '') === id ? 'selected' : ''}>${esc(l)}</option>`;
    let ppl = isAdmin() ? Object.values(USERS).filter(u => !u.zablokowany && (u.rola === 'manager' || u.rola === 'handlowiec')).sort(byName) : [ME, ...teamOf(ME.id)];
    if (p.przypisany && !ppl.some(u => u.id === p.przypisany)) ppl = ppl.concat(USERS[p.przypisany] || { id: p.przypisany });
    b.hidden = false;
    b.innerHTML = `<label>${ic('user')}Przekaż dom <select id="przeksel">${o('', 'nikomu')}${ppl.map(u => o(u.id, u.id === ME.id ? 'Ja' : fullName(u) || 'inny użytkownik')).join('')}</select></label>`;
    $('przeksel').onchange = async e => { const v = e.target.value || null, pole = notaPole(p); if (await save(p, { przypisany: v, ...pole }, widPola(p, wid, pole))) msg(v ? 'Przekazano: ' + uname(v) : 'Cofnięto przekazanie'); };
  } else { b.hidden = true; b.innerHTML = ''; }
}
function assignOptions(p) {
  const o = (id, l) => `<option value="${id}" ${(p.przypisany || '') === id ? 'selected' : ''}>${esc(l)}</option>`;
  let ppl;
  if (isAdmin()) ppl = Object.values(USERS).filter(u => !u.zablokowany && (u.rola === 'manager' || u.rola === 'handlowiec')).sort(byName);
  else ppl = [ME, ...teamOf(ME.id)];
  if (p.przypisany && !ppl.some(u => u.id === p.przypisany)) ppl.push(USERS[p.przypisany] || { id: p.przypisany });
  return o('', 'osoba, która zebrała') + ppl.map(u => o(u.id, u.id === ME.id ? 'Ja' : fullName(u) || 'inny użytkownik')).join('');
}
function openForm(k, wid) {   // wid – stan, na który patrzył użytkownik, gdy wybierał (przed pytaniem i przed odświeżeniem danych)
  if (!cur) return;
  const p = cur, st = STAT[k];
  wid = stanPo(p, wid || stanKarty(p)); const w = { ...p, ...wid.v, ...notaPole(p) };   // z tekstem z pola notatki, którego nikt jeszcze nie zapisał
  $('formview').innerHTML = `<div class="fh" style="--c:${st.color}"><div class="fi">${ic(st.icon)}</div><div><b>${st.label}</b><small>${esc(title(p))}</small></div></div>` +
    formPola(k).map(([f, label, req, type]) => {
      // nowa umowa – dziś; dom miał już umowę (np. zdjętą przez pomyłkę) – jej data, z dopiskiem „poprzednio”; umowa sprzed tego pola – puste, żeby nikt nie zatwierdził przypadkiem złej daty
      const v = f === 'termin' ? toLocalInput(w[f]) : f === 'data_umowy' && w.status !== 'umowa' ? w.data_umowy || dniTemu(0) : (w[f] || '');
      const inp = type === 'produkt' ? produktPola(v) : type === 'date' ? `<div class="dum"><input name="${f}" id="f_${f}" type="date" min="2020-01-01" max="${dniTemu(0)}" value="${esc(v)}"><button type="button" data-du="0">Dziś</button><button type="button" data-du="1">Wczoraj</button></div>` : type === 'area' ? `<div class="micw"><textarea name="${f}" id="f_${f}">${esc(v)}</textarea><button type="button" class="mic" data-mic="f_${f}" aria-label="Dyktuj notatkę">${ic('mic')}</button></div>`
        : `<input name="${f}" id="f_${f}" type="${type === 'tel' ? 'tel' : type || 'text'}" value="${esc(v)}"${type === 'tel' ? ' inputmode="tel" autocomplete="off"' : ''}>`;
      return `<div class="fld" data-f="${f}"><label for="f_${f}">${label} ${req ? '<i>*</i>' : '<em>(opcjonalnie)</em>'}${f === 'data_umowy' && w.status !== 'umowa' && w.data_umowy ? ` <em>(poprzednio ${fmtDzien(w.data_umowy)})</em>` : ''}</label>${inp}<div class="fe"></div></div>`;
    }).join('') +
    `<div class="fbtn"><button type="button" data-a="cancel">Anuluj</button><button type="submit" class="pri">Zapisz: ${st.label}</button></div>` +
    (w.status === k ? `<div class="foot"><button type="button" class="lnk red" data-a="clear">${ic('close')}Usuń status „${st.label}”</button></div>` : '');
  openForm.wid = wid;   // stan domu, na którym użytkownik wypełnia formularz
  openForm.stan = formStan(); openForm.kto = ME && ME.id;
  // stan domu, od którego szkic liczy zmiany: zapisana notatka i zapisana data umowy, a nie tekst z pola na karcie i podpowiedziane „dziś”
  openForm.pocz = { ...szfPola(), f_notatka: ({ ...p, ...wid.v }).notatka || '', f_data_umowy: w.data_umowy || '' }; openForm.sporne = {};
  $('formview').dataset.k = k; $('sheet').classList.add('form'); $('sheet').scrollTop = 0;
  szfWpisz(p);
  const first = formPola(k).find(([f, , req, type]) => req && type !== 'produkt' && !String(w[f] || '').trim()); if (first) setTimeout(() => $('f_' + first[0]).focus(), 250);
}
const formStan = () => JSON.stringify([[...document.querySelectorAll('#formview input, #formview textarea')].map(e => e.value), (document.querySelector('#f_prod_r button.on') || { dataset: {} }).dataset.pr]);   // czy ktoś coś wpisał (dla „wstecz”)
// Szkic formularza (31.12.2026): wpisane dane klienta są od razu w tym telefonie, osobno dla każdego konta i domu. Gdy aplikacja zniknie w trakcie („wstecz”, telefon
// ją ubije), formularz otwiera się po starcie z tym, co było wpisane. Do bazy nic nie idzie bez „Zapisz”. Szkic kasują: zapis, wyjście z formularza i wylogowanie.
const szfKl = () => 'pv_szkic_form_' + (ME && ME.id);
const szfCzytaj = () => { try { const m = JSON.parse(localStorage.getItem(szfKl()) || '{}'); return m && typeof m === 'object' ? m : {}; } catch (e) { return {}; } };
const szfPisz = m => { try { if (Object.keys(m).length) localStorage.setItem(szfKl(), JSON.stringify(m)); else localStorage.removeItem(szfKl()); } catch (e) {} };
const szfUsun = id => { const m = szfCzytaj(); if (m[id]) { delete m[id]; szfPisz(m); } };
const szfProd = () => ['f_prod_opis', 'f_prod_moc'].map(i => document.getElementById(i));
function szfPola() {   // pola formularza, które widzi użytkownik; produkt (rodzaj, opis, moc) to jedna całość
  const o = {}; for (const e of document.querySelectorAll('#formview input:not([type=hidden]), #formview textarea')) if (!e.id.startsWith('f_prod_')) o[e.id] = e.value;
  if (document.getElementById('f_prod_r')) o.produkt = JSON.stringify([(document.querySelector('#f_prod_r button.on') || { dataset: {} }).dataset.pr || '', ...szfProd().map(e => e.value)]);
  return o;
}
function szfZapisz() {   // w szkicu są tylko pola zmienione przez użytkownika (v) i to, co było w nich wcześniej (z); zapis tylko na konto, które formularz otworzyło
  if (!cur || !ME || openForm.kto !== ME.id || !$('sheet').classList.contains('form')) return;
  const t = szfPola(), zm = Object.keys(t).filter(i => t[i] !== openForm.pocz[i] || i in openForm.sporne);
  if (formStan() === openForm.stan || !zm.length) { szfUsun(cur.id); return; }
  const m = szfCzytaj(), wez = o => Object.fromEntries(zm.map(i => [i, o[i] || '']));
  m[cur.id] = { k: $('formview').dataset.k, t: Date.now(), wid: openForm.wid, label: title(cur), v: wez(t), z: wez({ ...openForm.pocz, ...openForm.sporne }) };
  szfPisz(m);
}
const szfTekst = (i, v) => { if (i !== 'produkt') return i === 'f_termin' && v ? fmtWhen(v) : i === 'f_data_umowy' && v ? fmtDzien(v) : v;
  try { const [r, o, m] = JSON.parse(v); return r ? [PRF[r][0], r === 'inne' ? o : '', m ? m + ' ' + PRF[r][1] : ''].filter(Boolean).join(' ') : ''; } catch (e) { return ''; } };
function szfUstaw(i, v) {
  if (i !== 'produkt') { const e = document.getElementById(i); if (e && e.closest('#formview')) e.value = v; return; }
  if (!document.getElementById('f_prod_r')) return;
  try { const [r, ...w] = JSON.parse(v), b = r && document.querySelector(`#f_prod_r [data-pr="${r}"]`); if (b) b.click(); szfProd().forEach((e, n) => { e.value = w[n] || ''; }); } catch (e) {}
}
function szfWpisz(p) {   // otwierany formularz ma szkic: wracają tylko pola, które użytkownik zmienił; zapis pójdzie na stanie domu, na którym szkic powstał (gdy zmienił go ktoś inny = okno konfliktu)
  const s = szfCzytaj()[p.id]; if (!s || !s.v || !s.z || !s.wid) return;
  const teraz = szfPola(); if (!Object.keys(s.v).some(i => i in teraz)) return;
  openForm.wid = stanPo(p, s.wid); const spor = [];
  for (const i in s.v) if (i in teraz) {
    // to samo pole ma już inną, nowszą treść: wpisane przez użytkownika wraca, a nowsza jest widoczna pod polem
    const n = i === 'f_data_umowy' ? openForm.pocz[i] : teraz[i]; if (n !== s.z[i] && n !== s.v[i]) { openForm.sporne[i] = s.z[i]; spor.push([i, n]); }
    szfUstaw(i, s.v[i]);
  }
  szfZapisz();
  for (const [i, n] of spor) {
    const f = document.querySelector(`#formview [data-f="${i.replace('f_', '')}"]`); if (!f) continue;
    const d = document.createElement('div'); d.className = 'fspor'; d.innerHTML = `Przywrócono Twój wpis. Teraz przy domu jest: <b></b> <button type="button">Wstaw to</button>`; d.querySelector('b').textContent = szfTekst(i, n) || 'puste';
    d.querySelector('button').onclick = () => { szfUstaw(i, n); delete openForm.sporne[i]; d.remove(); szfZapisz(); }; f.append(d);
  }
  // nowszą treść pokazujemy na środku ekranu i bez dymka na dole, bo dymek by ją zasłonił
  const f1 = document.querySelector('#formview .fspor'); if (f1) f1.scrollIntoView({ block: 'center' }); else msg('Przywrócono niezapisane dane.', 3000);
}
const formBrudny = () => !!cur && $('sheet').classList.contains('form') && formStan() !== openForm.stan;
async function wyjdzZFormularza() {   // dotknięcie czegoś, co zamknęłoby wypełniony formularz: pytanie jak przy „wstecz”; true = formularza już nie ma
  const id = cur && cur.id; if (!formBrudny()) return true;
  if (!(await pytaj('Wyjść bez zapisania?', 'Wpisane dane nie są zapisane.', 'Tak, wyjdź')) || (cur && cur.id !== id)) return false;
  if (cur) closeForm(); return true;
}
const stukDom = async p => { if (await wyjdzZFormularza()) { open(teraz(p)); zDaleka(teraz(p)); } };
// Pasek trasy, liczniki, listy domów, szukanie, „+” i pozycje menu też zamykają kartę: przy wypełnionym formularzu najpierw pytanie, po „Tak, wyjdź” to samo dotknięcie jeszcze raz
document.addEventListener('click', async e => {
  const t = e.target, b = t.closest && t.closest('#stats [data-licz], #celmapa, #dzischip, #powchip, #tbar, #szbtn, #listbtn, #addbtn, #celmenu, #panel .act');
  if (!b || !formBrudny()) return;
  e.preventDefault(); e.stopImmediatePropagation();
  const gdzie = t.closest('#tbar .tb1') ? '#tbar .tb1' : b.id ? '#' + b.id : `#stats [data-licz="${b.dataset.licz}"]`;   // liczniki rysują się od nowa także w czasie pytania
  if (!(await wyjdzZFormularza())) return;
  const cel = document.querySelector(gdzie); if (cel) cel.click();
}, true);
const zajete = () => !!cur || !!tool || !!pickStart || addMode || !!document.querySelector('.sheet.open, #panel.open') || ['konf', 'pyt', 'skan', 'mz'].some(i => !$(i).hidden);
async function szfPrzywroc() {   // po starcie: ostatni niezapisany formularz, a gdy go nie ma – niezapisane cele
  if (!ME) return;
  const [id, s] = Object.entries(szfCzytaj()).filter(([, x]) => x && x.v && x.wid && STAT[x.k]).sort((a, b) => b[1].t - a[1].t)[0] || [];
  if (!id) { celPrzywroc(); return; }
  let p = byId[id];
  if (!p) try { const g = await sb.from('pins').select('*').eq('id', id).maybeSingle(); if (!g.error) p = byId[id] || g.data; } catch (e) {}
  if (p) await ensureFull(p);
  if (!p || zajete()) { msg('Niezapisane dane klienta czekają przy domu: ' + s.label, 6000); return; }   // użytkownik już coś robi: szkic wpisze się, gdy otworzy ten formularz
  p = byId[id] || p; if (!byId[id]) { P.push(p); byId[id] = p; }
  open(p); openForm(s.k, s.wid); doDomu(p, Math.max(map.getZoom(), Z_DOM));
}
$('formview').addEventListener('input', szfZapisz);
function closeForm() { if (MIC.pole && MIC.pole.id !== 'note') micStop(); if (cur && ME && openForm.kto === ME.id && $('sheet').classList.contains('form')) szfUsun(cur.id); $('sheet').classList.remove('form'); $('formview').innerHTML = ''; }
$('formview').addEventListener('click', e => {
  const pr = e.target.closest('[data-pr]');
  if (pr) { document.querySelectorAll('#f_prod_r button').forEach(b => b.classList.toggle('on', b === pr)); const r = pr.dataset.pr;
    document.querySelector('.pmoc').hidden = false; $('f_prod_opis').hidden = r !== 'inne'; $('f_prod_j').textContent = PRF[r][1];
    $('f_prod_moc').placeholder = r === 'inne' ? 'Moc (jeśli ma sens)' : 'Moc'; (r === 'inne' ? $('f_prod_opis') : $('f_prod_moc')).focus(); szfZapisz(); return; }
  const du = e.target.closest('[data-du]'); if (du) { $('f_data_umowy').value = dniTemu(+du.dataset.du); szfZapisz(); return; }
  const a = e.target.closest('[data-a]'); if (!a) return;
  if (a.dataset.a === 'cancel') closeForm();
  if (a.dataset.a === 'clear') { const k = $('formview').dataset.k; closeForm(); setStatus(k, true); }
});
$('formview').addEventListener('submit', async e => {
  e.preventDefault(); if (!cur) return; const k = $('formview').dataset.k, p = cur, patch = { status: k };
  let bad = null;
  for (const [f, , req] of formPola(k)) {
    const el = $('f_' + f), pz = f === 'produkt' ? produktZbierz() : null; if (pz) el.value = pz[0];
    const err = pz ? pz[1] : fieldError(f, el.value, req), box = el.closest('.fld');
    box.classList.toggle('bad', !!err); box.querySelector('.fe').textContent = err; if (err && !bad) bad = el;
    patch[f] = f === 'termin' ? (el.value ? new Date(el.value).toISOString() : null) : (el.value.trim() || null);
  }
  if (bad) { if (bad.type !== 'hidden') bad.focus(); else bad.closest('.fld').scrollIntoView({ block: 'center' }); return; }
  if (k === 'umowa' && !p.pv) patch.pv = 'jest';
  if (await save(p, patch, openForm.wid && openForm.wid.id === p.id ? openForm.wid : null)) { closeForm(); tPo(p, k); poZapisie(p, 'Zapisano: ' + STAT[k].label); }
});
function renderTiles() {
  const list = TILES.filter(k => k === 'nikogo' || forMe(k));
  $('tiles').innerHTML = list.map((k, i) => { const s = k === 'nikogo' ? NIKOGO : STAT[k];
    return `<button class="st${list.length % 2 && i === list.length - 1 ? ' wide' : ''}" data-s="${k}" style="--c:${s.color}">${ic(s.icon)}${s.label}</button>`; }).join('');
}
function open(p) { if (WAR) WAR.karta();
  setAdd(false);
  if (cur && cur !== p) { micOdlacz(); notaDyk(); }
  if (cur !== p) closeForm();
  cur = p;
  $('t').textContent = title(p);
  const src = p.zrodlo === 'reczne' ? 'Dodany ręcznie'
    : !isAdmin() ? (cat(p) === 'polecane' ? 'Najlepszy dom – wskazany przez właściciela' : 'Dom z fotowoltaiką')
    : p.zrodlo === 'stare' ? 'Twoja wcześniejsza pinezka' : 'Wykryty automatycznie' + (p.pewnosc ? ', ' + p.pewnosc : '');
  renderKlient(p); renderPrzek(p); renderDok(p);
  const adm = isAdmin() && ADM[p.id];
  const admTxt = adm && adm.status ? 'Twój status: ' + (adm.status === 'potencjal' ? 'Potencjał' : 'Ukryta') : '';
  $('sub').innerHTML = [src, admTxt, p.gmina ? 'gm. ' + p.gmina : '', okolicaKarta(p), me ? fmtDist(dist(me, p)) + ' stąd' : ''].filter(Boolean).map(s => `<span>${esc(s)}</span>`).join('');
  $('nav').href = navUrl(p); $('navt').textContent = pieszo(p) ? 'Nawiguj pieszo' : 'Nawiguj';
  $('gm').href = `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`;
  $('sv').href = `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${p.lat},${p.lon}`;   // C8: widok z ulicy przed wizytą
  kafRys(p);
  const sg = $('stgrp'), um = p.status === 'umowa';   // przy umowie kafelki statusów są zwinięte
  if (!um) sg.open = true; else if (cur !== open.lastHist || !sg.classList.contains('um')) sg.open = false;
  sg.classList.toggle('um', um);
  renderOdm(p); renderPowr(p);
  document.querySelectorAll('.pvb').forEach(b => b.classList.toggle('on', b.dataset.v === p.pv));
  $('delbtn').querySelector('span').textContent = p.ukryta_admin || (adm && adm.status === 'ukryj') ? 'Przywróć pinezkę' : 'Usuń pinezkę (tylko u mnie)';
  $('note').value = p.notatka || ''; if (MIC.pole === $('note')) micPokaz();   // zapis w trakcie dyktowania nie kasuje podyktowanych słów z pola
  $('saved').textContent = savedLine(p);
  // dyktowanie trwa, a dom zmienił ktoś inny: tekst w polu powstał na dawnym stanie i na nim się zapisze (= okno konfliktu)
  if (!(MIC.pole === $('note') && KARTA && KARTA.id === p.id && !tenCzas(dojdz(p.id, KARTA.z), p.zmieniono))) KARTA = widok(p);   // stan pokazany na karcie – do sprawdzenia przy zapisie, czy ktoś go w tym czasie nie zmienił
  domOdswiez(p);
  if (p._lite) ensureFull(p).then(() => {
    if (cur !== p) return;
    const inne = KARTA && ['status', 'notatka', 'pv', 'ukryta_admin'].some(f => !rowne(f, KARTA.v[f], p[f]));
    if (inne) { render(); if (kartaCzysta() && !p._lite) { open(p); return; } }   // dom zmienił się od wczytania mapy
    $('t').textContent = title(p); renderKlient(p); renderPrzek(p); renderDok(p); $('saved').textContent = savedLine(p); if (!inne) KARTA = widok(p);
  });
  if (cur !== open.lastHist) { open.lastHist = cur; $('hist').open = $('wiecej').open = false; $('sheet').scrollTop = 0; $('delask').hidden = true; loadHist(p); }
  tCard(p);
  $('sheet').classList.add('open'); document.body.classList.add('karta'); $('panel').classList.remove('open'); $('list').classList.remove('open');
}
const savedLine = p => (p.status || p.notatka || p.pv) && p.zmieniono ? 'Zmiana: ' + new Date(p.zmieniono).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' }) +
  (p.zmienil ? ', ' + uname(p.zmienil) : '') : '';
$('wiecej').addEventListener('toggle', () => { if ($('wiecej').open) $('wiecej').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); });
function close() { micOdlacz(); notaDyk(); $('sheet').classList.remove('open'); document.body.classList.remove('karta'); closeForm(); cur = null; KARTA = null; open.lastHist = null; nikPon = null; }

// ---------- Przybliżenie do domu (życzenie użytkownika 13.12.2026) ----------
// Stuknięcie pinezki z daleka (przybliżenie mniejsze niż Z_BLISKO) – mapa płynnie leci do domu (Z_DOM) i otwiera
// kartę. Gdy mapa jest już blisko – tylko karta, mapa stoi (jak dotąd). Listy (Najbliższe, Trasa, Grafik, Leady/
// Spotkania/Umowy) przesuwają mapę zawsze, z tym samym przybliżeniem co dotąd. Dom ląduje na środku pasa mapy
// widocznego nad kartą (karta zasłania dół ekranu), a nie pod nią. Zapis statusów bez zmian: tylko ruch mapy.
const Z_BLISKO = 11;   // od tego przybliżenia dom jest już rozpoznawalny (ok. 220 m szerokości ekranu telefonu)
const Z_DOM = 13;      // dom i dach dobrze widoczne (ok. 55 m szerokości ekranu, dom ok. 80 px)
const RUCH = !(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
function doDomu(p, z) {   // wywoływać PO open(p) – mierzymy wysokość otwartej karty
  const s = map.getSize(), sh = $('sheet').classList.contains('open') ? $('sheet').offsetHeight : 0;
  const top = Math.max(0, dolNagl() - $('map').getBoundingClientRect().top) + 16;
  const y = Math.max(top + 40, (top + s.y - sh) / 2);   // środek pasa nad kartą (przy bardzo wysokiej karcie – tuż pod paskiem)
  const dy = Math.max(0, s.y / 2 - y);
  const c = map.unproject(map.project([p.lat, p.lon], z).add([0, dy]), z);
  if (!lec.trwa && map.getZoom() < Z_BLISKO) ODDZ = map.getZoom();   // stąd przyszliśmy – tu wraca „Oddal”
  lec(c, z);
}
function lec(c, z) {   // płynny ruch mapy do widoku
  if (!RUCH) { map.setView(c, z, { animate: false }); return; }
  // w czasie lotu bez kafelków z poziomów pośrednich (inaczej ok. 60 kafelków i 1,3 MB na jedno stuknięcie z daleka);
  // kafelki docelowego widoku pobierają się na końcu lotu
  const kl = [orto, ...CMAP.map(x => x[2])]; kl.forEach(l => { l.options.updateWhenZooming = false; });
  // na końcu lotu warstwa przechodzi na poziom docelowy (_resetView – Leaflet z lib/; gdy ostatnia klatka lotu trafi
  // dokładnie w poziom docelowy, Leaflet nie wysyła już zdarzenia „zoom” i kafelki zostałyby z poziomu startowego)
  lec.trwa = true;
  map.once('moveend', () => { lec.trwa = false; oddalGdzie(); });
  map.once('moveend', () => kl.forEach(l => { l.options.updateWhenZooming = true; if (map.hasLayer(l)) l._resetView(); }));
  map.flyTo(c, z, { duration: 0.7 });
}
// „Oddal” (23.12, życzenie użytkownika): jedno dotknięcie wraca z domu do przybliżenia sprzed stuknięcia pinezki. Oglądany dom zostaje
// na środku, żeby widać było sąsiednie. Przy przybliżeniu palcami – do ostatniego widoku z daleka, a bez niego do Z_OKOLICA.
const Z_OKOLICA = 8;   // ok. 1,8 km szerokości ekranu telefonu
let ODDZ = null;
function oddalGdzie() {
  const b = $('oddal'), s = $('sheet'), karta = s.classList.contains('open'), bar = $('tbar');
  let ukryj = map.getZoom() < Z_BLISKO || (karta && s.classList.contains('form'));   // w trakcie formularza nie – zamknąłby wpisane dane
  b.style.bottom = '';
  if (karta && !ukryj) {
    const gora = Math.max(dolNagl(), bar.hidden ? 0 : bar.getBoundingClientRect().bottom) + 8;
    if (innerHeight - s.offsetHeight - 62 < gora) ukryj = true;   // wysoka karta: nie ma miejsca, przycisk wraca po jej zamknięciu
    else b.style.bottom = s.offsetHeight + 12 + 'px';
  }
  b.hidden = ukryj;
}
$('oddal').onclick = () => {
  const p = cur, c = p && map.getBounds().contains([p.lat, p.lon]) ? [p.lat, p.lon] : map.getCenter();
  close(); lec(c, ODDZ === null ? Z_OKOLICA : ODDZ);
};
map.on('zoomend', () => { if (!lec.trwa) oddalGdzie(); });
new MutationObserver(oddalGdzie).observe($('sheet'), { attributes: true, attributeFilter: ['class'] });
if (window.ResizeObserver) new ResizeObserver(oddalGdzie).observe($('sheet'));
window.addEventListener('resize', oddalGdzie);
oddalGdzie();
const zDaleka = p => { if (map.getZoom() < Z_BLISKO) doDomu(p, Z_DOM); };   // stuknięcie pinezki na mapie
const zListy = (p, z) => { open(p); doDomu(p, Math.max(map.getZoom(), z)); };   // klik w liście: karta + mapa do domu

// ---------- Historia domu ----------
const PV_LBL = { jest: 'Jest PV', nie: 'Nie ma PV' };
function histLine(h) {
  switch (h.rodzaj) {
    case 'status': return h.status_po ? (STAT[h.status_po] ? STAT[h.status_po].label : h.status_po) + (h.opis ? ' (' + h.opis + ')' : '') : 'Status wyczyszczony';
    case 'notatka': return 'Notatka: ' + (h.opis || '');
    case 'pv': return PV_LBL[h.opis] || 'Wyczyszczono informację o PV';
    case 'przekazanie': return h.przypisany ? 'Przekazano: ' + uname(h.przypisany) : 'Cofnięto przekazanie';
    default: return h.opis || h.rodzaj;
  }
}
async function loadHist(p) {
  const box = $('hist'); box.hidden = false; $('histn').textContent = '';
  try {
    const { data, error } = await sb.from('historia').select('*').eq('pin_id', p.id).order('czas', { ascending: false }).limit(40);
    if (error) throw error; if (cur !== p) return;
    $('histn').textContent = data.length ? '(' + data.length + ')' : '';
    $('histul').innerHTML = data.map(h => `<li><small>${esc(new Date(h.czas).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' }))}${h.user_id ? ', ' + esc(uname(h.user_id)) : ''}</small>` +
      `<div>${esc(histLine(h))}</div></li>`).join('') || '<li><div>Brak wpisów.</div></li>';
  } catch (e) { $('histul').innerHTML = '<li><div>Historia jest dostępna z internetem.</div></li>'; }
}
$('close').onclick = close;

// ---------- Praca bez zasięgu: kolejka zmian w telefonie ----------
// Zmiana zapisuje się od razu na ekranie; gdy nie ma internetu, czeka w telefonie i wysyła się sama.
const isNet = e => !navigator.onLine || /fetch|network|load failed|timeout|offline|abort/i.test(String((e && (e.message || e)) || ''));
const errText = e => { const m = (e && e.message) || ''; return /^Wpisz/.test(m) ? m + '.' : /uprawnie|row-level/i.test(m) ? 'Brak uprawnień do tej zmiany.' : 'Nie zapisano: ' + m; };
// Od 21.12 wieczór (P1 kontrolera – praca bez internetu nadpisywała cudzą umowę):
//  * wpis kolejki ma TYLKO pola zmienione przez użytkownika (row) i wersję domu, na której pracował (baza = pins.zmieniono);
//  * wysyłka to jedno polecenie „zmień, jeśli zmieniono = baza” – sprawdzenie i zapis dzieją się razem w bazie;
//    zero wierszy = ktoś zmienił dom w międzyczasie i nic nie zostało zapisane;
//  * moje = wszystkie nasze znaczniki czasu tego wpisu: gdy w bazie stoi nasz znacznik, to zapis doszedł, a zginęła tylko odpowiedź;
//  * konflikt = wpis czeka w telefonie na wybór użytkownika (okno „Ten dom zmienił się w bazie”), nic nie przepada;
//    konflikt.powod = baza trwale odmówiła (uprawnienia, brak wymaganych danych) – też czeka na wybór i nie blokuje następnych;
//  * wpis znika z kolejki tylko po potwierdzonym zapisie albo decyzji użytkownika;
//  * uid = konto, na którym zrobiono zmianę; wysyłamy tylko z tego konta (P8 – wylogowanie tuż po zmianie).
// Wpis bez „v” pochodzi z dawnej wersji aplikacji (cały wiersz, bez wersji domu) – patrz ocenStary().
const POLA = ['status', 'notatka', 'pv', 'ukryta_admin', 'przypisany', 'powrot', ...CLIENT];
function czasK(z) {   // znacznik czasu z bazy (mikrosekundy) i z telefonu (milisekundy) w jednej postaci do porównania
  if (z == null) return 'brak'; const f = (String(z).match(/\.(\d+)/) || [, ''])[1];
  return Date.parse(z) + '.' + f.padEnd(6, '0').slice(3, 6);
}
const tenCzas = (a, b) => a !== undefined && b !== undefined && czasK(a) === czasK(b);
function rowne(f, a, b) {
  if (f === 'ukryta_admin') return !!a === !!b;
  a = a || null; b = b || null; if (a === b) return true;
  return (f === 'termin' || f === 'powrot') && !!a && !!b && +new Date(a) === +new Date(b);
}
const roznice = (row, w) => Object.fromEntries(POLA.filter(f => f in row && !(f in w && rowne(f, row[f], w[f]))).map(f => [f, row[f]]));
// Stan domu, na który patrzy użytkownik: wersja (z) i wartości pól (v). z = undefined – wersja nieznana (stare dane w telefonie).
const widok = p => ({ id: p.id, z: 'zmieniono' in p ? p.zmieniono ?? null : undefined, v: Object.fromEntries(POLA.filter(f => f in p).map(f => [f, p[f]])) });
let KARTA = null;   // widok pokazany na otwartej karcie
const stanKarty = p => KARTA && KARTA.id === p.id ? KARTA : widok(p);
// Pytanie, formularz albo lista osób potrafi wisieć, gdy dane się odświeżają (B2 kontrolera, 22.12). Zmiana odnosi się wtedy do stanu
// sprzed odświeżenia: gdy od tamtej pory były tylko nasze zapisy – bierzemy stan aktualny, gdy dom zmienił ktoś inny – zostaje dawny (= okno konfliktu).
const stanPo = (p, wid) => tenCzas(dojdz(p.id, wid.z), p.zmieniono) ? widok(p) : wid;
const kartaCzysta = () => !!cur && !!KARTA && KARTA.id === cur.id && !$('sheet').classList.contains('form') && !notaZmieniona() && !MIC.pole;
// Nasze własne kolejne zapisy: wersja przed → wersja po. Dzięki temu karta sprzed naszego zapisu to nie konflikt.
const PO = new Map(), poKl = (id, z) => id + '|' + czasK(z);
function dojdz(id, z) { if (z === undefined) return z; for (let i = 0; i < 200 && PO.has(poKl(id, z)); i++) z = PO.get(poKl(id, z)); return z; }

// Kolejka ma nową nazwę (22.12): wersje sprzed 21.12 zapisują całe „pv_queue” od nowa, więc stare okno aplikacji otwarte obok
// kasowało zmiany z nowego. „pv_queue” tylko przejmujemy przy starcie (wpisy bez „v” – ocenStary), nigdy do niej nie piszemy.
const OQK = 'pv_kolejka', OQK_DAWNA = 'pv_queue';
const oqCzytaj = k => { try { const a = JSON.parse(localStorage.getItem(k || OQK) || '[]'); return Array.isArray(a) ? a.filter(x => x && x.id && x.row) : []; } catch (e) { return []; } };
const oqKl = x => x.id + '|' + (x.row.zmieniono || '');
const moj = x => !x.uid || !ME || x.uid === ME.id;
let OQ = oqCzytaj();
try {
  const d = localStorage.getItem(OQK_DAWNA), s = new Set(OQ.map(oqKl)), n = oqCzytaj(OQK_DAWNA).filter(x => !s.has(oqKl(x)));
  if (n.length) { OQ.push(...n); localStorage.removeItem(OQK_DAWNA); try { localStorage.setItem(OQK, JSON.stringify(OQ)); } catch (e) { localStorage.setItem(OQK_DAWNA, d); } }   // brak miejsca – zostaje pod starą nazwą
  else if (d !== null) localStorage.removeItem(OQK_DAWNA);
} catch (e) {}
let oqZnane = new Set(oqCzytaj().map(oqKl));   // oqZnane – wpisy, które ta karta przeglądarki widziała w pamięci telefonu
// Ta sama kolejka bywa otwarta dwa razy (aplikacja z ikony i karta przeglądarki): nie kasujemy cudzych wpisów i nie wysyłamy
// drugi raz tego, co druga karta już załatwiła.
function oqZgraj() {
  if (localStorage.getItem(OQK) === null) return;
  const s = new Set(oqCzytaj().map(oqKl)); OQ = OQ.filter(x => x === wLocie || !oqZnane.has(oqKl(x)) || s.has(oqKl(x)));
}
function oqSave() {
  try {
    oqZgraj(); const tu = new Set(OQ.map(oqKl));
    const s = JSON.stringify([...oqCzytaj().filter(x => !tu.has(oqKl(x)) && !oqZnane.has(oqKl(x))), ...OQ]);
    try { localStorage.setItem(OQK, s); } catch (e) { localStorage.removeItem(PCACHE); localStorage.setItem(OQK, s); }   // brak miejsca: ważniejsze są zmiany
    tu.forEach(k => oqZnane.add(k));
    if (msg.brak) { msg.brak = false; msg(OQ.length ? 'Zmiany są już zapisane w telefonie.' : 'Wszystkie zmiany załatwione – można zamknąć aplikację.'); }
  } catch (e) { zapiszBlad('kolejka zmian', e); msg.brak = OQ.length > 0; if (msg.brak) msg(BRAK); }   // zmiana zostaje w OQ i wysyła się, dopóki aplikacja jest otwarta
  renderStats();
}
window.addEventListener('storage', e => { if (e.key === OQK && e.newValue !== null) { oqZgraj(); renderStats(); } });
const OQ_SWIEZY = 6000;
const oqCzeka = () => OQ.filter(x => moj(x) && !x.konflikt && (!navigator.onLine || !x.t || Date.now() - x.t > OQ_SWIEZY)).length;
function enqueue(p, zm, baza, prev) {   // zm – zmienione pola, baza – wersja domu, na której pracował użytkownik
  // wpisu wysyłanego właśnie teraz nie zmieniamy – nowsza zmiana idzie jako następna. Gdy tamta wysyłka się nie uda, dom ma dwa wpisy:
  // dopisujemy zawsze do najnowszego (B3, 22.12) – dopisanie do starszego dawało mu najnowszy czas i jego status wygrywał z poprawionym
  const z = p.zmieniono, ex = OQ.filter(x => x.id === p.id && x !== wLocie && !x.konflikt && moj(x)).sort((a, b) => Date.parse(a.row.zmieniono) - Date.parse(b.row.zmieniono)).pop();
  if (ex) {
    if (ex.v && ex.op === 'update' && baza !== undefined && !tenCzas(baza, ex.row.zmieniono)) ex.baza = baza;   // praca na innym (starszym) stanie – rozstrzygnie sprawdzenie w bazie
    ex.moje = [...(ex.moje || [ex.row.zmieniono]), z]; Object.assign(ex.row, zm, { zmieniono: z });
    // zmiana i powrót do poprzedniej wartości przed wysłaniem = nic się nie zmieniło, nie ma czego wysyłać
    if (ex.v && ex.op === 'update' && !ex.wyslano && ex.prev && POLA.every(f => !(f in ex.row) || rowne(f, ex.row[f], ex.prev[f]))) {
      OQ.splice(OQ.indexOf(ex), 1); RECENT.delete(p.id);
      if (ex.baza !== undefined) { PO.delete(poKl(p.id, ex.baza)); ex.moje.forEach(m => PO.set(poKl(p.id, m), ex.baza)); }
      Object.assign(p, { zmieniono: ex.prev.zmieniono, zmienil: ex.prev.zmienil, autor_statusu: ex.prev.autor_statusu });
      if (!('zmieniono' in ex.prev)) delete p.zmieniono;
    }
  } else OQ.push({ op: 'update', v: 2, id: p.id, uid: ME ? ME.id : undefined, row: { ...zm, zmieniono: z }, baza, moje: [z], prev, label: title(p), t: Date.now() });
  oqSave(); clearTimeout(enqueue.h); enqueue.h = setTimeout(renderStats, OQ_SWIEZY + 300);
}
// Po starcie pamięć własnych zapisów jest pusta, a w telefonie mogą czekać niewysłane zmiany. Bez tego przywrócony formularz nie wiedział, że nowsza notatka
// na tym domu to nasz własny zapis, i zastępował ją bez pokazania (WERDYKT_3 pkt 1, 31.12.2026).
function poZKolejki() {
  for (const it of OQ) if (moj(it) && !it.konflikt && it.v && it.baza !== undefined)
    for (const m of [it.baza, ...(it.moje || [])]) if (!tenCzas(m, it.row.zmieniono)) PO.set(poKl(it.id, m), it.row.zmieniono);
}
function applyQueue() {   // po wczytaniu z bazy pokaż zmiany, które jeszcze czekają w telefonie
  for (const it of OQ) {
    if (!moj(it)) continue; const p = byId[it.id];
    if (it.konflikt) { if (p && it.konflikt.w && it.moje.some(m => tenCzas(m, p.zmieniono))) Object.assign(p, it.konflikt.w); }   // nierozstrzygnięta zmiana – mapa pokazuje stan z bazy
    else if (p) Object.assign(p, it.row);
    else if (it.op === 'insert') { const n = { ...it.row }; P.push(n); byId[n.id] = n; }
  }
}
// Od 21.12 (C3) każda zmiana idzie tą kolejką: ekran zmienia się od razu, a wysyłka dzieje się w tle. „Od ręki” = wpis
// wysłany w pierwszych sekundach po zmianie (bez komunikatu i bez przeładowania danych); „zaległy” = czekał na internet.
let wLocie = null, SYNC = null;
// Baza trwale odmówiła: mapa pokazuje stan z bazy, a zmiana użytkownika zostaje w telefonie z powodem odmowy (do jego decyzji).
async function odrzucony(it, powod) {
  const p = byId[it.id];
  it.konflikt = { w: null, powod, t: Date.now() }; konfPozniej.delete(it.id);
  if (it.op === 'insert') {   // nowy dom: późniejsze zmiany tego domu są jego częścią
    for (const n of OQ.filter(x => x !== it && x.id === it.id)) { Object.assign(it.row, n.row); it.moje.push(...(n.moje || [])); oqUsun(n); }
    oqSave(); RECENT.delete(it.id); if (!p) return; P = P.filter(x => x !== p); delete byId[it.id]; if (cur === p) close(); render(); return;
  }
  const st = OQ.find(x => x !== it && x.id === it.id && moj(x) && x.konflikt);
  if (st) zlacz(it, st);
  oqSave();
  const nast = OQ.find(x => x.id === it.id && !x.konflikt);   // jest już nowsza zmiana tego domu – zostaje na ekranie i w kolejce
  if (nast) RECENT.set(it.id, { t: Date.now(), f: { ...nast.row } }); else RECENT.delete(it.id);
  if (!p) return;
  let w = null;
  try { const r = await sb.from('pins').select('*').eq('id', it.id).maybeSingle(); if (!r.error) w = r.data; } catch (e) {}
  if (it.konflikt) { it.konflikt.w = wDlaKonf(w); oqSave(); }
  const q = byId[it.id]; if (!q) return;
  if (w) { Object.assign(q, w); delete q._lite; } else if (it.prev) Object.assign(q, it.prev);
  for (const x of OQ) if (x.id === it.id && !x.konflikt) Object.assign(q, x.row);
  render(); if (cur && cur.id === it.id && kartaCzysta()) open(cur);   // pisanej właśnie notatki nie kasujemy
}
// Błąd chwilowy (brak sieci, baza przeciążona, blokada tabeli) – zmiana czeka i idzie ponownie; każdy inny = odmowa bazy.
const chwilowy = e => isNet(e) || e.status === 0 || e.status >= 500 || e.status === 408 || e.status === 429 || /^(08|40|53|55|57)...$/.test(e.code || '') || /^PGRST00\d$/.test(e.code || '');
const bladO = r => { const e = r.error; if (e && typeof e === 'object') try { e.status = r.status; } catch (x) {} return e; };
const DOMKL = ['przypisany', ...CLIENT];
// Kolejka z dawnej wersji: cały wiersz bez informacji, co zmienił użytkownik i na jakim stanie pracował. Wysyłamy różnice, gdy
// nic cudzego nie ginie: pola w bazie są puste albo ostatnią osobą, która zmieniała dom, był ten sam użytkownik. Inaczej – pytamy.
function ocenStary(it, w) {
  let d = roznice(it.row, w); const T = Date.parse(it.row.zmieniono), wcz = w.zmieniono == null || Date.parse(w.zmieniono) <= T;
  const ginie = f => !!w[f] && !d[f];
  const swoj = wcz && !!w.zmienil && !!ME && w.zmienil === ME.id && !DOMKL.some(f => f in d && ginie(f)) && !('status' in d && DEALS.includes(w.status));
  // puste pole wobec wpisanego w bazie: dane klienta – zawsze brak wiedzy telefonu; status i notatka – gdy wpisano je po zmianie użytkownika
  if (!swoj) d = Object.fromEntries(Object.entries(d).filter(([f]) => !(ginie(f) && (DOMKL.includes(f) || !wcz))));
  const z = it.row.zmieniono; it.v = 2; it.prev = Object.fromEntries(['zmieniono', 'zmienil', 'autor_statusu', ...POLA].filter(f => f in w).map(f => [f, w[f]]));
  it.row = { ...d, zmieniono: z };
  if (!Object.keys(d).length) return { ok: 1 };
  if (swoj || ((wcz || !w.zmienil) && Object.keys(d).every(f => !w[f]))) { it.baza = w.zmieniono ?? null; return null; }
  return { konflikt: 1, w };
}
// Co zrobić z wpisem wobec aktualnego wiersza w: null = wysyłać (it.baza ustawiona), { ok } = już zapisane, { konflikt, w } = pytać.
function ocen(it, w) {
  if (!w) return { konflikt: 1, w: null };
  const zb = w.zmieniono ?? null;
  if (tenCzas(zb, it.row.zmieniono)) return { ok: 1 };   // nasz zapis doszedł, zginęła tylko odpowiedź
  if (!it.v) return ocenStary(it, w);
  // w bazie jest dokładnie to, co chciał zapisać użytkownik; z – została tam nasza wcześniejsza wersja, a wersja tego wpisu nigdy nie powstała
  if (!Object.keys(roznice(it.row, w)).length) return [it.baza, ...it.moje].some(m => tenCzas(m, zb)) ? { ok: 1, z: zb } : { ok: 1 };
  if (it.moje.some(m => tenCzas(m, zb)) || tenCzas(it.baza, zb)) { it.baza = zb; return null; }
  // wersja nieznana (stare dane w telefonie) albo nowa wersja bez udziału człowieka (dom wgrany od nowa z pliku powiatu):
  // porównujemy wartości – jeśli dom wygląda tak samo jak wtedy, gdy użytkownik go zmieniał, to nie ma o co pytać
  if ((it.baza === undefined || !w.zmienil) && it.prev && POLA.every(f => !(f in it.row || f in it.prev) || rowne(f, it.prev[f], w[f]))) { it.baza = zb; return null; }
  return { konflikt: 1, w };
}
async function wyslij(it) {   // { ok } | { konflikt, w } | { error }
  const pobierz = () => sb.from('pins').select('*').eq('id', it.id).maybeSingle();
  it.moje = it.moje || [it.row.zmieniono];
  if (it.op === 'insert') {
    it.wyslano = 1; oqSave();
    const r = await sb.from('pins').insert(it.row);
    if (!r.error) return { ok: 1 }; if (r.error.code !== '23505') return { error: bladO(r) };
    const g = await pobierz(); if (g.error) return { error: bladO(g) };   // ponowiona wysyłka: dom już jest w bazie
    const w = g.data, d = w ? roznice(it.row, w) : {};
    if (!w || !Object.keys(d).length || it.moje.length < 2) return { ok: 1 };
    it.op = 'update'; it.v = 2; it.row = { ...d, zmieniono: it.row.zmieniono }; it.baza = it.moje[0]; it.prev = {}; oqSave();   // zmiany dopisane po pierwszej, zgubionej wysyłce
  }
  let byla;   // wersja, z którą baza już raz odmówiła
  for (let i = 0; i < 5; i++) {
    if (i || it.inf || !it.v || it.baza === undefined || !it.t || Date.now() - it.t > OQ_SWIEZY) {   // zaległa zmiana albo zero wierszy: patrzymy, co jest w bazie
      const g = await pobierz(); if (g.error) return { error: bladO(g) };
      const o = ocen(it, g.data); if (o) return o;
      if (byla !== undefined && tenCzas(byla, it.baza)) return { error: new Error('brak uprawnień') };   // ta sama wersja, a zapis nie przeszedł
    }
    it.wyslano = 1; oqSave();
    const q = sb.from('pins').update(it.row).eq('id', it.id), r = await (it.baza === null ? q.is('zmieniono', null) : q.eq('zmieniono', it.baza)).select('id,zmieniono');
    if (r.error) return { error: bladO(r) };
    if (r.data && r.data.length) return { ok: 1 };
    byla = it.baza;
  }
  const g = await pobierz(); return g.error ? { error: bladO(g) } : { konflikt: 1, w: g.data };   // dom zmienia się co chwilę – decyduje użytkownik
}
// Zmiana i powrót do wartości, która już jest w bazie: nic nie wysłaliśmy, więc dom w telefonie wraca do wersji z bazy. Inaczej następna zmiana
// powoływałaby się na wersję, której baza nie zna, i pokazałoby się pytanie, chociaż nikt inny domu nie ruszał.
function wersjaZBazy(it, z) {
  const k = poKl(it.id, z), ost = it.row.zmieniono, dalej = PO.get(poKl(it.id, ost)), n = OQ.find(x => x !== it && x.id === it.id && moj(x) && tenCzas(x.baza, ost));
  for (const m of [it.baza, ...it.moje]) if (m !== undefined && poKl(it.id, m) !== k) PO.set(poKl(it.id, m), z);
  if (n) { n.baza = z; PO.set(k, dalej ?? n.moje[0]); } else PO.delete(k);
  const p = byId[it.id], r = RECENT.get(it.id);
  if (p && tenCzas(p.zmieniono, ost)) p.zmieniono = z;
  if (r && tenCzas(r.f.zmieniono, ost)) r.f.zmieniono = z;
}
const oqUsun = it => { const i = OQ.indexOf(it); if (i >= 0) OQ.splice(i, 1); };
const wDlaKonf = w => w && Object.fromEntries(['zmieniono', 'zmienil', 'autor_statusu', ...POLA].filter(f => f in w).map(f => [f, w[f] ?? null]));
// Wszystkie niewysłane zmiany tego domu w jednym wpisie; o wartości pola decyduje najnowsza (22.12, B2). Wpisu bez „v” (cały wiersz) i nowego domu nie łączymy.
// Notatka: gdy nowszy tekst nie powstał z poprawienia starszego (karta pokazywała wtedy co innego, np. po „Zdecyduję później”), zostają oba.
const laczRow = (a, b, bylo) => ({ ...a, ...b, ...('notatka' in b && a.notatka && !rowne('notatka', a.notatka, bylo) && !(b.notatka || '').includes(a.notatka) ? { notatka: [a.notatka, b.notatka].filter(Boolean).join('\n') } : {}) });
function zlacz(it, tylko) {
  const r = OQ.filter(x => x === it || (x.id === it.id && moj(x) && x.v && x.op === 'update' && (!tylko || x === tylko))).sort((a, b) => Date.parse(a.row.zmieniono) - Date.parse(b.row.zmieniono));
  if (r.length < 2) return;
  it.row = r.slice(1).reduce((a, x) => laczRow(a, x.row, x.prev && x.prev.notatka), r[0].row); it.moje = r.flatMap(x => x.moje || [x.row.zmieniono]); OQ = OQ.filter(x => x === it || !r.includes(x));
}
function odlozKonflikt(it, w) {   // ktoś zmienił dom: nic nie nadpisujemy, zmiana użytkownika zostaje w telefonie do jego decyzji
  zlacz(it);
  it.konflikt = { w: wDlaKonf(w), t: Date.now() };
  for (const k of [...PO.keys()]) if (k.startsWith(it.id + '|')) PO.delete(k);   // nic z naszych zapisów na tej wersji nie doszło – także to, co dopisało konfMoja()
  RECENT.delete(it.id); konfPozniej.delete(it.id); oqSave(); $('msg').style.display = 'none';   // „Zapisano…” nie jest już prawdą
  const p = byId[it.id]; if (p && w) { const czysta = cur === p && kartaCzysta(); Object.assign(p, w); delete p._lite; render(); if (czysta) open(p); }
}
async function sesjaKonta() {   // id zalogowanego konta; 'siec' – nie da się teraz odnowić sesji; null – brak sesji
  try { const { data, error } = await sb.auth.getSession(); const s = data && data.session; return s ? s.user.id : error && isNet(error) ? 'siec' : null; } catch (e) { return 'siec'; }
}
function syncQueue() {
  if (SYNC) return SYNC;
  if (!ME || !OQ.some(x => moj(x) && !x.konflikt)) return Promise.resolve();
  return SYNC = syncQ().catch(e => zapiszBlad('wysyłka zmian', e)).finally(() => { SYNC = null; wLocie = null; konfAuto(); });
}
async function syncQ() {
  let sent = 0, failed = 0, zalegle = 0, chw = 0; const czeka = new Set();
  const kto = await sesjaKonta(); if (!kto && started) sessionLost();   // sesja odrzucona – ekran logowania, zmiany czekają
  if (kto !== 'siec' && (!kto || !ME || kto !== ME.id)) return;   // bez sesji tego konta nic nie wysyłamy
  oqZgraj();
  for (;;) {
    const it = OQ.find(x => moj(x) && !x.konflikt && !czeka.has(x.id)); if (!it) break;
    const odReki = !!it.t && Date.now() - it.t < OQ_SWIEZY; let r; wLocie = it;
    try { r = kto === 'siec' ? { error: new Error('offline') } : await wyslij(it); } catch (e) { r = { error: e }; }
    wLocie = null;
    if (r.error && (r.error.status === 401 || ['PGRST301', 'PGRST302', 'PGRST303'].includes(r.error.code) || /JWT|permission denied for/i.test(r.error.message || ''))) {
      // wygasła sesja to nie odrzucenie zmiany: odnawiamy i próbujemy raz jeszcze; zmiana zostaje w telefonie
      const s = await ensureSession(true);
      if (s === 'ok' && !it.jwt) { it.jwt = 1; continue; }
      if (s === 'brak') sessionLost();
      break;
    }
    if (r.error && chwilowy(r.error)) {
      if (!it.inf) { it.inf = 1; oqSave(); msg((isNet(r.error) ? 'Brak internetu' : 'Baza chwilowo nie odpowiada') + (msg.brak ? '.' : ' – zmiana zapisana w telefonie, wyślę ją automatycznie.'), 4000); }
      if (isNet(r.error) || ++chw >= 3) break;
      czeka.add(it.id); continue;   // błąd po stronie bazy przy jednym domu nie zatrzymuje pozostałych
    }
    if (r.konflikt) { odlozKonflikt(it, r.w); continue; }
    if (r.error) {
      failed++;
      const n = OQ.find(x => x !== it && x.id === it.id && moj(x) && !x.konflikt);   // następna zmiana stała na odrzuconej – wraca na stan sprzed niej; wpisu innego konta nie ruszamy, bo nadpisałby potem cudzą zmianę bez pytania
      if (n && it.op === 'update') { n.baza = it.baza; if (it.prev) n.prev = { ...n.prev, ...it.prev }; }
      if (it.baza !== undefined) { PO.delete(poKl(it.id, it.baza)); if (!n) it.moje.forEach(m => PO.set(poKl(it.id, m), it.baza)); }
      const powod = it.op === 'insert' && /row-level/i.test(r.error.message || '') ? 'Możesz dodawać domy tylko na swoim terenie.' : errText(r.error);
      msg('Nie zapisano zmiany przy „' + it.label + '”. ' + powod, 7000);
      await odrzucony(it, powod);
    } else { if ('z' in r) wersjaZBazy(it, r.z); oqUsun(it); oqSave(); sent++; if (!odReki || it.inf) zalegle++; else if (cur && cur.id === it.id) loadHist(cur); }
  }
  if (zalegle && !OQ.some(moj) && !failed) msg('Wysłano zmiany zapisane bez internetu (' + zalegle + ').');
  if (zalegle) reload(true);
  if (sent || failed) { refreshCounts(); if (typeof offZapisz === 'function') offZapisz(300); }   // start bez sieci (gdy jest) nie pokaże starego stanu tych domów
}
window.addEventListener('online', () => { (SYNC ? SYNC.then(syncQueue) : syncQueue()).then(konfAuto); });   // próba zaczęta jeszcze bez sieci może się nie udać – powtarzamy od razu
setInterval(() => { syncQueue().then(konfAuto); }, 30000);

// ---------- „Ten dom zmienił się w bazie” (P1, 21.12.2026) ----------
// Użytkownik widzi, co jest w bazie i co chciał zapisać, i wybiera. Do wyboru zmiana leży w telefonie (chip „Do wyjaśnienia”).
const KF_POLE = { status: 'Status', klient_imie: 'Imię', klient_nazwisko: 'Nazwisko', klient_telefon: 'Telefon', produkt: 'Produkt', termin: 'Termin', data_umowy: 'Data umowy', powrot: 'Wróć o', notatka: 'Notatka', pv: 'PV', przypisany: 'Przekazany', ukryta_admin: 'Usunięty tylko u Ciebie' };
function kfWart(f, v) {
  if (f === 'ukryta_admin') return v ? 'tak' : 'nie'; if (!v) return f === 'status' ? 'bez statusu' : '(puste)';
  if (f === 'status') return STAT[v] ? STAT[v].label : v; if (f === 'pv') return PV_LBL[v] || v; if (f === 'przypisany') return uname(v);
  return f === 'termin' || f === 'powrot' ? kfCzas(v) : f === 'data_umowy' ? fmtDzien(v) : v;
}
const kfLinie = (o, pola) => pola.map(f => `<div><span>${KF_POLE[f]}:</span> ${esc(kfWart(f, o[f]))}</div>`).join('');
const kfCzas = z => z ? new Date(z).toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' }) : '';
const konfPozniej = new Set();   // odłożone w tej sesji – nie wyskakują same (zostaje chip)
const konfWolne = () => $('konf').hidden && $('pyt').hidden && document.visibilityState === 'visible' && $('login').style.display !== 'flex';
async function konfAuto() {
  for (const it of OQ.filter(x => x.konflikt && moj(x) && !konfPozniej.has(x.id))) {
    if (konfPokaz.trwa || !konfWolne() || await konfPokaz(it) !== false) return;   // null = brak połączenia, następnych też nie sprawdzimy
  }
}
// Jedna droga do okna (22.12, B2) i jedna zasada: 1) niewysłane zmiany tego domu są jednym wpisem, 2) porównujemy go ze stanem pobranym
// z bazy właśnie teraz, 3) „Zapisz moją zmianę” zapisuje dokładnie to, co widać, z warunkiem na pokazaną wersję (konfMoja). Bez
// internetu okna nie ma – zmiana czeka, a pytanie pojawi się po powrocie sieci. Zwraca true – okno na ekranie, null – brak połączenia.
async function konfPokaz(it, zPaska) {
  if (!it) return false;
  if (zPaska) { konfPozniej.delete(it.id); msg('Sprawdzam, co jest w bazie…', 10000); if (cur) await dykKoniec(cur); }
  if (konfPokaz.trwa) { konfPokaz.znow = !!zPaska || konfPokaz.znow; return false; }
  const inne = () => OQ.some(x => x !== it && x.id === it.id && moj(x) && !x.konflikt), form = () => !zPaska && ($('sheet').classList.contains('form') || !MIC.stop);
  konfPokaz.trwa = true;
  try {
    if (form()) return false;
    if (it.konflikt.powod && cur && cur.id === it.id && MIC.stop) notaDyk();   // odmowa bazy dotyczy innej zmiany – pisana notatka idzie osobno
    await syncQueue();   // co da się wysłać, wysyłamy najpierw
    let g = null; if (navigator.onLine && ME && await sesjaKonta() === ME.id) try { g = await sb.from('pins').select('*').eq('id', it.id).maybeSingle(); } catch (e) {}
    if (!g || g.error) { if (zPaska) msg('Brak połączenia – pytanie pokaże się, gdy wróci internet.' + (msg.brak ? '' : ' Zmiana czeka w telefonie.'), 4000); return null; }
    // stąd do końca bez czekania: to, co pokażemy, nie może się w międzyczasie zmienić
    if (SYNC || !OQ.includes(it) || !it.konflikt || !konfWolne() || form()) { konfPokaz.znow = true; return false; }   // coś się właśnie wysyła albo zmieniło – od nowa
    const w = g.data, p = byId[it.id], czysta = cur === p && kartaCzysta();
    if (!it.konflikt.powod) {
      zlacz(it);
      if (cur && cur.id === it.id && notaZmieniona()) {   // tekst z pola notatki należy do tej samej zmiany (jest najnowszy)
        const n = $('note').value.trim() || null, z = nowyCzas(); it.row = laczRow(it.row, { notatka: n, zmieniono: z }, KARTA.v.notatka); it.moje.push(z);
        KARTA = { ...KARTA, v: { ...KARTA.v, notatka: n } };   // wyjście z pola już niczego osobno nie zapisuje
      }
      oqSave(); if (!msg.brak && cur && cur.id === it.id) szkUsun(it.id);
    }
    if (inne()) return false;
    if (!it.v && w && it.op === 'update') {   // dawna kolejka, dom był niewidoczny, a teraz jest: dopiero teraz wiadomo, co zmienił użytkownik
      const o = ocenStary(it, w); if (!o) { delete it.konflikt; oqSave(); syncQueue(); return false; } if (o.ok) { oqUsun(it); oqSave(); return false; }
    }
    if (p && w) { Object.assign(p, w); delete p._lite; RECENT.delete(p.id); render(); if (czysta) open(p); }
    if (w && it.op === 'update' && !Object.keys(roznice(it.row, w)).length) { oqUsun(it); oqSave(); if (cur && cur.id === it.id && kartaCzysta()) open(cur); msg('Ta zmiana jest już w bazie.'); return false; }
    it.konflikt = { ...it.konflikt, w: wDlaKonf(w), t: Date.now() }; oqSave();
    $('note').blur(); if (zPaska && !msg.brak) $('msg').style.display = 'none'; konfRysuj(it); return true;   // pod oknem nie da się pisać dalej
  } finally { konfPokaz.trwa = false; if (konfPokaz.znow) { konfPokaz.znow = false; setTimeout(konfAuto, 0); } }
}
function konfRysuj(it) {
  const w = it.konflikt.w, powod = it.konflikt.powod, pola = POLA.filter(f => f in it.row && (it.op === 'update' || it.row[f])), kol = ['status', ...CLIENT, 'powrot', 'notatka', 'pv', 'przypisany', 'ukryta_admin'];
  $('konft').textContent = powod ? 'Baza nie przyjęła Twojej zmiany' : w ? 'Ten dom zmienił się w bazie' : 'Nie widzisz już tego domu w bazie';
  $('konfs').textContent = it.label + '. ' + (powod ? powod + (msg.brak ? ' ' + BRAK : ' Zmiana czeka w telefonie, nic nie przepadło.') : w ? 'Zapisano tu inne dane, zanim wysłała się Twoja zmiana. Nic nie zostało nadpisane – wybierz, co ma zostać.'
    : 'Został usunięty, ukryty albo jest poza Twoim terenem. Twoja zmiana nie jest zapisana w bazie.');
  const uw = [];   // co zniknie z bazy po zapisaniu zmiany użytkownika
  if (w && 'status' in it.row && DEALS.includes(w.status) && it.row.status !== w.status) uw.push(`Twoja zmiana zdejmie status „${STAT[w.status].label}”${clientName(w) ? ' (klient: ' + clientName(w) + ')' : ''}.`);
  if (w && w.notatka && 'notatka' in it.row && !rowne('notatka', w.notatka, it.row.notatka)) uw.push('Notatka z bazy zostanie zastąpiona Twoją.');
  if (w && CLIENT.some(f => w[f] && f in it.row && !rowne(f, w[f], it.row[f]))) uw.push('Dane klienta z bazy zostaną zastąpione Twoimi.');
  const uz = it.row.notatka && !(w && rowne('notatka', w.notatka, it.row.notatka)) ? `<div class="kfk uw">Uwaga przy „${w && !powod ? 'Zostaw to, co w bazie' : 'Usuń moją zmianę'}”: Twoja notatka zniknie.</div>` : '';
  $('konfd').innerHTML = (w ? `<div class="kfk" data-kf-w><h4>W bazie teraz</h4>${kfLinie(w, kol.filter(f => f === 'status' || (f in w && w[f]) || pola.includes(f)))}<small>${esc([kfCzas(w.zmieniono), w.zmienil ? uname(w.zmienil) : ''].filter(Boolean).join(', '))}</small></div>` : '') +
    `<div class="kfk" data-kf-m><h4>Twoja zmiana</h4>${kfLinie(it.row, kol.filter(f => pola.includes(f)))}<small>${esc(kfCzas(it.row.zmieniono))}</small></div>` +
    (uw.length ? `<div class="kfk uw">Uwaga przy „Zapisz moją zmianę”: ${uw.map(esc).join(' ')}</div>` : '') + uz;
  $('konfbaza').textContent = w && !powod ? 'Zostaw to, co w bazie' : 'Usuń moją zmianę'; $('konfmoja').textContent = w && !powod ? 'Zapisz moją zmianę' : 'Spróbuj wysłać jeszcze raz';
  const widac = JSON.stringify(it.row), guz = document.querySelectorAll('#konf [data-kf]');
  // okno potrafi wyskoczyć pod palcem w trakcie pisania – przyciski działają po 0,7 s
  guz.forEach(b => { b.disabled = true; }); clearTimeout(konfRysuj.h); konfRysuj.h = setTimeout(() => guz.forEach(b => { b.disabled = false; }), 700);
  if (QS.otw) qsZamknij();   // otwarte koło znika: puszczenie palca nie może zapisać statusu pod oknem
  $('konf').hidden = false;
  $('konf').onclick = e => {
    const b = e.target.closest('[data-kf]'); if (!b || b.disabled) return; $('konf').hidden = true; const co = b.dataset.kf;   // dotknięcie obok okna nic nie robi
    if (!OQ.includes(it) || JSON.stringify(it.row) !== widac || (co !== 'pozniej' && !powod && cur && cur.id === it.id && notaZmieniona())) { setTimeout(konfAuto, 0); return; }   // zmiana jest już inna niż na ekranie – pytamy od nowa
    if (co === 'pozniej') { konfPozniej.add(it.id); msg((msg.brak ? '' : 'Zmiana czeka w telefonie. ') + 'Wrócisz do niej z paska „Do wyjaśnienia”.', 3500); }
    else if (co === 'baza') { oqUsun(it); oqSave(); msg(w && !powod ? 'Zostawiono dane z bazy.' : 'Zmiana usunięta.', 2500); }
    else konfMoja(it, w);
    if (co !== 'moja' && cur && cur.id === it.id && kartaCzysta()) open(cur);   // karta wraca do stanu z bazy
    setTimeout(konfAuto, 400);
  };
}
function konfMoja(it, w) {   // w – stan pokazany w oknie: zapis tylko na nim (nowsza zmiana w bazie = nowe pytanie)
  if (OQ.some(x => x !== it && x.id === it.id && moj(x) && !x.konflikt)) { setTimeout(konfAuto, 0); return; }   // doszła zmiana, której okno nie pokazało – pytamy od nowa
  const z = nowyCzas(); let p = byId[it.id];
  if (!p && it.op === 'insert') { p = { ...it.row }; P.push(p); byId[it.id] = p; }
  delete it.konflikt; delete it.inf; delete it.jwt; it.t = Date.now(); konfPozniej.delete(it.id);
  if (w && it.op === 'update') { it.baza = w.zmieniono ?? null; it.prev = { ...w }; }
  it.row.zmieniono = z; it.moje.push(z); if (it.baza !== undefined) PO.set(poKl(it.id, it.baza), z);
  oqUsun(it); OQ.push(it); oqSave();
  if (p) { Object.assign(p, it.row, { zmienil: ME ? ME.id : p.zmienil }); RECENT.set(it.id, { t: Date.now(), f: { ...it.row, zmienil: p.zmienil } }); render(); if (cur === p && !$('sheet').classList.contains('form')) open(p); }
  syncQueue();
}

// Zmiany zrobione w telefonie w trakcie wczytywania danych (12.12.2026): wczytywanie podmienia wszystkie obiekty
// pinezek (P = nowa lista). Bez tego otwarta karta wskazywała starą kopię domu – zapis szedł do bazy, ale mapa
// i licznik pokazywały stary status (dane pobrane przed zapisem), a kolejne kliknięcie tej samej kafelki
// czyściło status („działa za drugim–trzecim razem”).
const RECENT = new Map();   // id → { t: czas zmiany, f: zmienione pola }
function keepLocal(t0) {
  for (const [id, e] of RECENT) {
    if (e.t >= t0 - 10000 && !byId[id] && e.ins) { const p = { ...e.ins }; P.push(p); byId[id] = p; }   // dom dodany w trakcie wczytywania
    if (e.t >= t0 - 10000 && byId[id]) Object.assign(byId[id], e.f);   // dane mogły być pobrane przed zapisem
    if (Date.now() - e.t > 120000) RECENT.delete(id);
  }
  if (cur) {   // otwarta karta – przepinamy na nowy obiekt tego domu (zachowując pola pełnego wiersza)
    const n = byId[cur.id];
    if (n && n !== cur) {
      const taSama = tenCzas(n.zmieniono, cur.zmieniono);   // inna wersja wiersza – danych klienta ze starej nie przenosimy
      if (taSama) { for (const k in cur) if (!(k in n)) n[k] = cur[k]; if (!cur._lite) delete n._lite; }
      if (open.lastHist === cur) open.lastHist = n;
      cur = n;
      if (!taSama && kartaCzysta()) open(n);   // ktoś zmienił otwarty dom – karta pokazuje świeży stan
    }
  }
}
// Zapis bez czekania na sieć (C3, 21.12.2026): zmiana od razu na ekranie i w kolejce telefonu, wysyłka w tle.
// Zwraca true, gdy zmiana została przyjęta w telefonie. Gdyby baza ją odrzuciła (uprawnienia, brak wymaganych danych),
// po chwili pojawi się komunikat „Nie zapisano zmiany przy …”, a dom wróci do stanu z bazy.
let ostZapis = { id: null, t: 0 };
let zapisCzeka = false;   // ostatni zapis czeka w telefonie na internet – napis po szybkim statusie i po powodzie odmowy ma to powiedzieć
const zCzeka = t => zapisCzeka ? 'Czeka na internet: ' + t.replace(/^Zapisano: /, '') : t;
let ostCzas = 0;
function nowyCzas() { ostCzas = Math.max(Date.now(), ostCzas + 1); return new Date(ostCzas).toISOString(); }   // każdy zapis z tego telefonu ma inny znacznik
// wid – stan, na który patrzył użytkownik (formularz); domyślnie otwarta karta albo pinezka na mapie. Wysyłamy tylko pola
// różne od tego stanu, z jego wersją – jeśli w bazie jest już inna, użytkownik dostaje pytanie zamiast cichego nadpisania.
async function save(p0, patch, wid) {
  const p = teraz(p0);   // wczytanie danych mogło w międzyczasie podmienić obiekt domu
  // dwa dotknięcia tego samego kafelka pod rząd (drżący palec) – drugie zignorowane, inaczej skasowałoby status
  if ('status' in patch && ostZapis.id === p.id && Date.now() - ostZapis.t < 400) return false;
  if ('status' in patch) ostZapis = { id: p.id, t: Date.now() };
  if (!wid) wid = cur && cur.id === p.id && KARTA && KARTA.id === p.id ? KARTA : widok(p0);
  const baza = dojdz(p.id, wid.z), v = tenCzas(baza, p.zmieniono) ? p : wid.v;
  // C4: termin powrotu ma sens tylko przy „Odwiedzić ponownie” – inna zmiana statusu go czyści
  if ('status' in patch && patch.status !== 'ponownie' && v.powrot && !('powrot' in patch)) patch = { ...patch, powrot: null };
  const zm = Object.fromEntries(POLA.filter(f => f in patch && !rowne(f, patch[f], v[f])).map(f => [f, f === 'ukryta_admin' ? !!patch[f] : patch[f] || null]));
  if (!Object.keys(zm).length) { zapisCzeka = false; if ('notatka' in patch) szkUsun(p.id); if (cur === p && !$('sheet').classList.contains('form')) open(p); return true; }   // nic się nie zmieniło – nie ma czego wysyłać
  const prev = Object.fromEntries(['zmieniono', 'zmienil', 'autor_statusu', ...POLA].filter(f => f in p).map(f => [f, p[f]]));
  if ('status' in zm) p.autor_statusu = zm.status ? (ME && ME.id) : null;
  Object.assign(p, zm, { zmieniono: nowyCzas(), zmienil: ME ? ME.id : p.zmienil });
  if (baza !== undefined) PO.set(poKl(p.id, baza), p.zmieniono);
  const r0 = RECENT.get(p.id);
  RECENT.set(p.id, { ...r0, t: Date.now(), f: { ...(r0 && Date.now() - r0.t < 10000 ? r0.f : {}), ...zm, zmieniono: p.zmieniono, zmienil: p.zmienil, autor_statusu: p.autor_statusu } });
  const zalegle = OQ.some(x => x !== wLocie && moj(x) && !x.konflikt && (x.inf || !navigator.onLine));
  enqueue(p, zm, baza, prev);
  if (!viewMode()) naListe(p);   // dom z trasy po ponownym otwarciu aplikacji: jego okolica nie jest jeszcze wczytana, a licznik, „Klienci” i mapa czytają z listy
  if (p0 !== p) Object.assign(p0, zm, { zmieniono: p.zmieniono, zmienil: p.zmienil });
  if ('notatka' in patch) szkUsun(p.id);
  render(); if (cur === p) open(p);
  zapisCzeka = zalegle || !navigator.onLine;
  if (zapisCzeka) msg(msg.brak ? 'Brak internetu.' : 'Zapisano w telefonie – wyślę, gdy wróci internet.', 3500);
  syncQueue();   // w tle – nie czekamy
  return true;
}
// ---------- Szkic notatki (21.12.2026, audyt pkt 3) ----------
// Tekst wpisywany w pole notatki jest od razu w telefonie. Wyjście z pola, zmiana domu, zamknięcie karty i schowanie aplikacji
// zapisują notatkę jak dotąd; gdy telefon ubije aplikację w trakcie pisania, notatka zapisuje się przy następnym otwarciu.
const SZK = 'pv_szkic';
const szkCzytaj = () => { try { const s = JSON.parse(localStorage.getItem(SZK) || 'null'); return s && s.id && s.wid && typeof s.t === 'string' && (!ME || s.uid === ME.id) ? s : null; } catch (e) { return null; } };
const szkUsun = id => { const s = szkCzytaj(); if (s && s.id === id) localStorage.removeItem(SZK); };
const notaZmieniona = () => !!cur && !!KARTA && KARTA.id === cur.id && $('note').value.trim() !== String(KARTA.v.notatka || '').replace(/\r\n?/g, '\n').trim();   // same odstępy na końcu to nie zmiana
function szkZapisz() {
  if (!notaZmieniona()) { if (cur) szkUsun(cur.id); return; }
  const s = szkCzytaj(); try { localStorage.setItem(SZK, JSON.stringify({ id: cur.id, uid: ME && ME.id, t: $('note').value, wid: s && s.id === cur.id ? s.wid : KARTA, label: title(cur) })); } catch (e) {}
}
async function szkPrzywroc() {   // po starcie: notatka pisana w chwili zamknięcia aplikacji
  const s = szkCzytaj(); if (!s) return;
  let p = byId[s.id];
  if (!p) { try { const g = await sb.from('pins').select('*').eq('id', s.id).maybeSingle(); if (g.error) return; p = g.data; } catch (e) { return; } }   // administrator: dom poza widokiem
  if (!p) return;
  if (await save(p, { notatka: s.t.trim() || null }, s.wid)) msg('Zapisano notatkę wpisaną przed zamknięciem aplikacji: ' + s.label, 5000);
}
$('note').addEventListener('input', szkZapisz);
document.addEventListener('visibilitychange', () => { if (document.hidden && MIC.stop) notaDyk(); });
window.addEventListener('pagehide', () => notaDyk());
// ---------- Zmiana statusu: pytanie przed skasowaniem umowy / leada / spotkania (C1, 21.12.2026) ----------
// Gdy dom ma status z danymi klienta (lead, spotkanie, umowa), a ktoś jednym dotknięciem chce go zmienić albo skasować –
// najpierw pytanie „na pewno?”. Dane klienta zostają w bazie także po zmianie statusu (jak dotąd).
const naListe = p => { if (!byId[p.id]) { P.push(p); byId[p.id] = p; warNowe(); } };
const teraz = p => byId[p.id] || p;   // wczytanie danych podmienia obiekty domów – bierzemy aktualny
function pytaj(tytul, opis, tak) {
  return new Promise(res => {
    $('pytt').textContent = tytul; $('pyts').textContent = opis || ''; $('pytok').textContent = tak || 'Tak'; $('pyt').hidden = false;
    $('pyt').onclick = e => { const b = e.target.closest('[data-p]'); if (!b && e.target !== $('pyt')) return; $('pyt').hidden = true; res(!!b && b.dataset.p === 'tak'); };
  });
}
async function potwierdzZmiane(p, nowy) {   // true = wolno zmienić; nowy: status, null (skasowanie) albo 'nikogo'
  if (!DEALS.includes(p.status) || nowy === p.status) return true;
  const st = STAT[p.status], kl = clientName(p), na = nowy === 'nikogo' ? NIKOGO.label : nowy ? STAT[nowy].label : '';
  return pytaj(nowy ? `Zmienić „${st.label}” na „${na}”?` : `Usunąć status „${st.label}”?`,
    (kl ? 'Klient: ' + kl + '. ' : '') + (p.status === 'umowa' ? 'Dom zniknie z listy umów i z „Mojej sprzedaży”, a dokumenty przestaną być widoczne na karcie. '
      : 'Dom zniknie z listy „' + st.short + '”. ') + 'Dane klienta zostaną zapisane przy domu.', nowy ? 'Tak, zmień' : 'Tak, usuń');
}
// Od 23.12 (życzenie użytkownika) po zapisie nie ma paska „Zapisano … [Cofnij]”. Na otwartej karcie widać zapis na kafelku; pomyłkę
// poprawia dotknięcie właściwego kafelka albo ponowne dotknięcie tego samego. Bez karty (szybki status z mapy) – krótki napis bez przycisków.
const poZapisie = (p, napis) => { if (!naKarcie(p)) msg(zCzeka(napis), zapisCzeka ? 3500 : 1800); };
const naKarcie = p => !!cur && cur.id === p.id;
const notaKarty = p => cur && cur.id === p.id ? ($('note').value.trim() || null) : (p.notatka ?? null);
const notaPole = p => cur && cur.id === p.id && notaZmieniona() ? { notatka: notaKarty(p) } : {};   // tekst z pola, z którego nikt jeszcze nie wyszedł
async function ustawStatus(p, s, wid) {   // status bez formularza (albo skasowanie): pytanie → zapis
  if (!(await potwierdzZmiane(p, s))) return false;
  const pole = notaPole(p); wid = widPola(p, wid, pole);
  if (!(await save(p, { status: s, ...pole }, wid))) return false;
  tPo(p, s);
  // „Nie zainteresowany” jest domyślnie wyłączony w „Pokaż na mapie” – pinezka znika, więc mówimy to wprost (szybka poprawka 11)
  if (!s && naKarcie(p)) msg(zCzeka('Status wyczyszczony'), zapisCzeka ? 3500 : 1800);   // skasowanie statusu nigdy nie jest ciche
  poZapisie(p, s ? 'Zapisano: ' + STAT[s].label + (STAT[s].on ? '' : '. Ukryto na mapie – włączysz w Menu → Pokaż na mapie') : 'Status wyczyszczony');
  return true;
}
// Formularz, „Nikogo nie ma” i powód odmowy zapisują własny tekst notatki – najpierw kończą dyktowanie i czekają na ostatnie słowa (do 2 s), inaczej
// spóźniona mowa zastąpiłaby ten tekst (B3 kontrolera, 22.12). Bez nagrywania nic nie robi.
const dyktuje = p => !!cur && cur.id === p.id && !!MIC.pole && MIC.pole.id === 'note';
async function dykKoniec(p) {
  if (!dyktuje(p)) return; micStop();
  for (let i = 0; i < 20 && dyktuje(p); i++) await new Promise(r => setTimeout(r, 100));
  if (dyktuje(p)) micOdlacz();
}
// Tekst z pola notatki powstał na stanie karty – zapisuje się zawsze na nim, także gdy status wybrano w kole pokazującym już nowszy stan (WETO 5 kontrolera)
const widPola = (p, wid, pole) => 'notatka' in pole ? stanKarty(p) : wid;
// „Nikogo nie ma” (C2): status „Odwiedzić ponownie” + dopisek w notatce z datą i godziną; liczymy próby z dopisków.
async function nikogo(p, wid = stanKarty(p)) {   // wid – stan, na który patrzył użytkownik w chwili dotknięcia
  await dykKoniec(p);
  if (!(await potwierdzZmiane(p, 'nikogo'))) return false;
  nikPon = null;
  const pole = notaPole(p); wid = widPola(p, wid, pole);
  const v = { ...stanPo(teraz(p), wid).v, ...pole }, n = qsNotatka(v);
  if (!(await save(p, { status: 'ponownie', notatka: n }, wid))) return false;
  tPo(p, 'ponownie');
  const proby = (n.match(/(^|\n)Nikogo nie było /g) || []).length;
  poZapisie(p, 'Zapisano: Nikogo nie ma' + (proby > 1 ? ` (${proby}. próba)` : '') + ' – do powrotu');
  return true;
}
// Powód odmowy (C7): jedno dotknięcie po „Nie zainteresowany”; zapis jako linia „Odmowa: …” w notatce (bez zmiany bazy).
const ODMOWA = ['ma już magazyn', 'za drogo', 'nie teraz', 'nie chce rozmawiać', 'najemca'];
const odmowaZnana = t => ODMOWA.find(o => t.startsWith(o));
const odmowaZ = n => { const m = String(n || '').match(/(?:^|\n)Odmowa: ([^\n]*)/); return m ? odmowaZnana(m[1]) || m[1] : null; };
// zmiana powodu: znika tylko sam powód – to, co ktoś dopisał w tej samej linii („Odmowa: za drogo, wrócić wiosną”), zostaje w notatce
const odmowaUstaw = (n, v) => [String(n || '').split('\n').flatMap(l => { if (!/^Odmowa: /.test(l)) return [l]; const t = l.slice(8), r = t.slice((odmowaZnana(t) || '').length).trim(); return r ? [r] : []; }).join('\n').trim(), v ? 'Odmowa: ' + v : ''].filter(Boolean).join('\n') || null;
function odmowaChipy(el, p) { const v = odmowaZ(p.notatka); el.innerHTML = ODMOWA.map(o => `<button type="button" data-od="${esc(o)}" class="${o === v ? 'on' : ''}">${esc(o)}</button>`).join(''); }
async function odmowaKlik(p0, v) {   // drugie dotknięcie tego samego powodu = usuń powód
  if (dyktuje(p0)) await dykKoniec(p0);
  const p = teraz(p0), nv = odmowaZ(p.notatka) === v ? null : v;
  if (!(await save(p, { notatka: odmowaUstaw(notaKarty(p), nv) }))) return false;
  msg(zCzeka(nv ? 'Powód odmowy: ' + nv : 'Powód odmowy usunięty'), zapisCzeka ? 3500 : 1800); return true;
}
function renderOdm(p) {
  const b = $('odm'); b.hidden = p.status !== 'nie'; if (b.hidden) { b.innerHTML = ''; return; }
  b.innerHTML = '<small>Powód odmowy – jedno dotknięcie (nieobowiązkowe)</small><div class="odmb"></div>' + (STAT.nie.on ? '' : '<small>Pinezka jest ukryta na mapie – włączysz w Menu → Pokaż na mapie</small>'); odmowaChipy(b.querySelector('.odmb'), p);
}
$('odm').addEventListener('click', e => { const b = e.target.closest('[data-od]'); if (b && cur && !powtorka(e, 'od' + b.dataset.od)) odmowaKlik(cur, b.dataset.od); });
// C4: „Wróć o…” – szybkie terminy (dziś wieczorem / jutro rano / sobota) albo dowolna data; drugie dotknięcie = bez terminu
function powrotOpcje() {
  const n = new Date(), d = (dd, h) => { const x = new Date(n); x.setDate(x.getDate() + dd); x.setHours(h, 0, 0, 0); return x; };
  let wiecz = d(0, 18); if (wiecz - n < 30 * 60000) wiecz = new Date(Math.ceil((n.getTime() + 3600000) / 900000) * 900000);
  const o = [];
  if (wiecz.getDate() === n.getDate() && wiecz.getHours() < 22) o.push(['Dziś wieczorem', wiecz]);
  o.push(['Jutro rano', d(1, 10)]);
  const dni = (6 - n.getDay() + 7) % 7 || 7; if (dni > 1) o.push(['Sobota', d(dni, 10)]);
  return o;
}
const fmtPowrot = iso => new Date(iso).toLocaleString('pl-PL', { weekday: 'short', day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
const lokalnaData = d => { const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`; };
const tenSam = (a, b) => !!a && !!b && Math.abs(new Date(a) - new Date(b)) < 60000;
function powrotChipy(el, p, bezDaty) {
  el.innerHTML = powrotOpcje().map(([l, d]) => `<button type="button" data-pw="${d.toISOString()}" class="${tenSam(p.powrot, d) ? 'on' : ''}">${l}</button>`).join('') +
    (bezDaty ? '' : `<input type="datetime-local" class="pwd" data-pwd aria-label="Inna data powrotu" value="${p.powrot ? lokalnaData(new Date(p.powrot)) : ''}">`) +
    (p.powrot ? '<button type="button" data-pw="">Bez terminu</button>' : '');
}
async function powrotKlik(p0, iso) {
  const p = teraz(p0), nv = iso && !tenSam(p.powrot, iso) ? new Date(iso).toISOString() : null;
  if (!(await save(p, { powrot: nv, ...notaPole(p) }))) return false;
  msg(nv ? 'Wróć: ' + fmtPowrot(nv) : 'Termin powrotu usunięty', 1800); return true;
}
function renderPowr(p) {
  const b = $('powr'); b.hidden = !POWROT || p.status !== 'ponownie'; if (b.hidden) { b.innerHTML = ''; return; }
  b.innerHTML = `<small>Wróć o… ${p.powrot ? '<b>' + esc(fmtPowrot(p.powrot)) + '</b>' : '(nieobowiązkowe)'}</small><div class="odmb"></div>`;
  powrotChipy(b.querySelector('.odmb'), p);
}
$('powr').addEventListener('click', e => { const b = e.target.closest('[data-pw]'); if (b && cur && !powtorka(e, 'pw' + b.textContent)) powrotKlik(cur, b.dataset.pw); });
$('powr').addEventListener('change', e => { const i = e.target.closest('[data-pwd]'); if (i && cur && i.value) { const d = new Date(i.value); if (!isNaN(d)) powrotKlik(cur, d.toISOString()); } });
const mojPowrot = p => !ME || p.zmienil === ME.id || owner(p) === ME.id;
function powrotyDzis() {
  if (!POWROT) return 0; const k = new Date(); k.setHours(23, 59, 59, 999);
  return P.filter(p => p.status === 'ponownie' && p.powrot && new Date(p.powrot) <= k && mojPowrot(p)).length;
}
async function setStatus(s0, clear) {
  if (!cur) return;
  if (s0 === 'nikogo') { nikogo(cur); return; }
  if (!forMe(s0)) return;
  const p = cur, wid = stanKarty(p), ta = () => !!cur && cur.id === p.id;   // wid – stan widoczny na karcie w chwili dotknięcia, przed pytaniem
  if (FORM[s0] && !clear) {   // formularz (dane klienta, notatka BZK) – najpierw pełny wiersz
    if (!(await potwierdzZmiane(p, s0))) return;
    await dykKoniec(p); if (!ta()) return;
    if (cur._lite && !(await ensureFull(cur))) msg('Brak internetu – wcześniej zapisane dane klienta mogą się nie pokazać.', 4000);
    if (ta()) openForm(s0, wid); return;
  }
  // świeci „Nikogo nie ma”: dotknięcie „Odwiedzić ponownie” to wybór, nie cofnięcie. Status w bazie już taki jest, więc niczego nie zapisujemy i nie kasujemy
  if (s0 === 'ponownie' && !clear && wid.v.status === s0 && kafOn(p) === 'nikogo') { nikPon = p.id; kafRys(p); return; }
  await ustawStatus(p, wid.v.status === s0 ? null : s0, wid);
}
// Po zapisie karta rośnie (powody odmowy, „Wróć o…”) i kafelki się przesuwają: drugie szybkie dotknięcie w tym samym miejscu
// trafiłoby w inny status (np. formularz BZK), a na tym samym kafelku skasowałoby status. Takie dotknięcie pomijamy; świadome dotknięcie innego kafelka działa (w ciągu 0,4 s od poprzedniego zapisu pomija je save()).
// Ekran potrafi się zaciąć: kto dotyka drugi raz, zanim zobaczył wynik (l.w.ek – chwila pokazania), powtarza to samo, a nie zmienia zdanie.
const naEkranie = () => { const w = {}; requestAnimationFrame(() => setTimeout(() => { w.ek = performance.now(); }, 0)); return w; };
const zaWczesnie = (l, t, ts) => Math.min(t - l.t, ts - l.ts) < 700 || (t - l.t < 5000 && ts < (l.w.ek ?? Infinity) + 300);
// Powód odmowy, „Wróć o…” i PV: drugie dotknięcie tego samego przycisku kasuje wybór, więc szybką powtórkę pomijamy tak jak na kafelkach
let ostTap = null;
function powtorka(e, k) {
  if (!e.isTrusted) return false;
  const l = ostTap, t = Date.now(), ts = e.timeStamp, kl = (cur && cur.id) + '|' + k, tak = !!l && l.kl === kl && zaWczesnie(l, t, ts);
  ostTap = { kl, t, ts, w: tak ? l.w : naEkranie() }; return tak;
}
let kafTap = null;
$('tiles').addEventListener('click', e => {
  const b = e.target.closest('.st'); if (!b) return;
  if (e.isTrusted) {
    // ts – chwila dotknięcia: na wolnym telefonie drugie dotknięcie bywa obsłużone dużo później, niż nastąpiło
    const l = kafTap, t = Date.now(), ts = e.timeStamp, id = cur && cur.id; kafTap = { t, ts, x: e.clientX, y: e.clientY, k: b.dataset.s, id, w: naEkranie() };
    if (l && zaWczesnie(l, t, ts) && (l.k === b.dataset.s ? l.id === id : Math.hypot(e.clientX - l.x, e.clientY - l.y) < 24)) { kafTap = { ...l, t, ts }; return; }
  }
  setStatus(b.dataset.s);
});
// Usuwanie (tylko u administratora): gdy dom nie ma jeszcze oceny PV, najpierw pytamy o nią –
// dzięki temu przy każdej usuniętej pinezce zostaje w bazie informacja „jest / nie ma PV”.
async function hidePin(pv, wid) {   // wid – stan z chwili dotknięcia „Usuń”
  const p = cur; if (!p) return; $('delask').hidden = true;
  const patch = { ukryta_admin: true }; if (pv) patch.pv = pv;
  if (!(await save(p, patch, wid && wid.id === p.id ? wid : null))) return;
  tPo(p, 'usun');
  close(); msg('Pinezka zniknęła tylko u Ciebie – zespół nadal ją widzi. Przywrócisz ją w Menu → Usunięte.', 4500);
}
$('delbtn').onclick = async () => {
  if (!isAdmin() || !cur) return; const p = cur;
  if (ADM[p.id] && ADM[p.id].status === 'ukryj') {
    const { error } = await sb.from('pin_admin').update({ status: null, zmieniono: new Date().toISOString() }).eq('pin_id', p.id);
    if (error) { msg('Nie udało się przywrócić: ' + error.message, 5000); return; }
    ADM[p.id].status = null; refreshCounts(); render();
    if (!p.ukryta_admin) { open(p); msg('Pinezka przywrócona'); return; }
  }
  if (p.ukryta_admin) { if (await save(p, { ukryta_admin: false })) msg('Pinezka przywrócona'); return; }
  hidePin.wid = stanKarty(p); if (p.pv) { hidePin(null, hidePin.wid); return; }
  $('delask').hidden = false; $('delask').scrollIntoView({ block: 'nearest' });
};
$('delask').addEventListener('click', e => {
  const b = e.target.closest('[data-pv]'); if (!b) return;
  if (b.dataset.pv === 'anuluj') { $('delask').hidden = true; return; }
  hidePin(b.dataset.pv === 'nie_wiem' ? null : b.dataset.pv, hidePin.wid);
});
document.querySelectorAll('.pvb').forEach(b => b.onclick = async e => {
  if (powtorka(e, 'pv' + b.dataset.v)) return;
  if (!cur) return; const p = cur; const v = (KARTA && KARTA.id === p.id ? KARTA.v.pv : p.pv) === b.dataset.v ? null : b.dataset.v;
  if (await save(p, { pv: v, ...(cur === p && notaZmieniona() ? { notatka: notaKarty(p) } : {}) })) msg(v === 'jest' ? 'Zapisano: jest PV' : v === 'nie' ? 'Zapisano: nie ma PV' : 'Wyczyszczono informację o PV');
});
$('note').addEventListener('change', async () => {
  if (!cur) return; const n = $('note').value.trim() || null; if (((KARTA && KARTA.id === cur.id ? KARTA.v.notatka : cur.notatka) || null) === n) return;
  if (await save(cur, { notatka: n })) msg('Notatka zapisana');
});

// ---------- Śledzenie: wysyłanie własnej pozycji (menedżer i handlowiec, gdy aplikacja jest otwarta) ----------
const tracked = () => !!ME && (ME.rola === 'manager' || ME.rola === 'handlowiec');
let lastSent = null, tq = [], gpsState = 'wait', DAY = null, lastPos = null;
try { tq = JSON.parse(localStorage.getItem('pv_tq') || '[]'); } catch (e) {}
const tqSave = () => { try { localStorage.setItem('pv_tq', JSON.stringify(tq.slice(-500))); } catch (e) {} };
// Śledzenie (decyzja użytkownika 14.12): bez dnia pracy w aplikacji – pozycja zapisuje się zawsze, gdy aplikacja jest otwarta,
// ale tylko między 8:00 a 20:00 czasu polskiego. Poza tymi godzinami aplikacja nie zapisuje pozycji i nie prosi o lokalizację
// na potrzeby śledzenia (przycisk „gdzie jestem” działa jak dotąd). Baza (RLS pozycje_insert) przyjmuje pozycje tylko w czasie
// otwartego wpisu w dni_pracy, więc aplikacja zakłada go sama i po cichu (raz na dzień; wyzwalacz pv_dzien_start zamyka poprzedni).
const end21 = start => { const d = new Date(start); d.setHours(21, 0, 0, 0); return d; };   // granica z bazy (pv_koniec_dnia)
const dayOver = d => !d || Date.now() >= end21(d.start).getTime();
const godzPL = () => +new Intl.DateTimeFormat('pl-PL', { timeZone: 'Europe/Warsaw', hour: 'numeric', hourCycle: 'h23' }).format(new Date());
const wOknie = () => { const h = godzPL(); return h >= 8 && h < 20; };   // 8:00–19:59 czasu polskiego
async function ensureDay() {   // po cichu: wpis w dni_pracy, jeśli nie ma ważnego (bez komunikatów)
  if (!tracked() || !wOknie() || (DAY && !dayOver(DAY)) || ensureDay.busy) return; ensureDay.busy = true;
  try {
    const { data, error } = await sb.from('dni_pracy').select('*').eq('user_id', ME.id).is('koniec', null).order('start', { ascending: false }).limit(1);
    if (error) return; DAY = data[0] && !dayOver(data[0]) ? data[0] : null;
    if (!DAY) { const r = await sb.from('dni_pracy').insert({}).select().single(); if (!r.error) DAY = r.data; }
  } catch (e) {} finally { ensureDay.busy = false; }
}
function sledzenie() {   // start, powrót do aplikacji i co minutę: w oknie 8–20 włącz GPS i wpis dnia, poza nim wyłącz GPS śledzenia
  if (!tracked()) return;
  if (wOknie()) { ensureDay().then(() => { if (DAY && lastPos) trackPos(lastPos); flushTrack(); }); startGps(false); }
  else if (startGps.w != null && !startGps.user) { navigator.geolocation.clearWatch(startGps.w); startGps.w = null; }
}
setInterval(() => { if (document.visibilityState === 'visible') sledzenie(); }, 60000);
function trackPos(pos) {
  if (!tracked() || !wOknie() || !DAY || dayOver(DAY)) return; const c = pos.coords; if (c.accuracy > 150) return;
  const pt = { lat: +c.latitude.toFixed(6), lon: +c.longitude.toFixed(6), dokladnosc: Math.round(c.accuracy), czas: new Date(Math.max(pos.timestamp || Date.now(), Date.parse(DAY.start) + 1000)).toISOString() };   // punkt sprzed wpisu dnia baza odrzuca (RLS) – liczymy go od wpisu
  const dt = lastSent ? Date.now() - lastSent.t : Infinity, dd = lastSent ? dist(lastSent, pt) : Infinity;
  if (!(dt > 300000 || (dt > 45000 && dd > 40))) return;   // co 5 min albo po przejechaniu 40 m (nie częściej niż co 45 s)
  lastSent = { ...pt, t: Date.now() }; tq.push(pt); tqSave(); flushTrack();
}
async function flushTrack() {
  if (flushTrack.busy || !tq.length) return; flushTrack.busy = true;
  const batch = tq.splice(0, 100);
  try { const { error } = await sb.from('pozycje').insert(batch); if (error) throw error; }
  catch (e) { if (isNet(e)) tq = batch.concat(tq).slice(-500); }   // brak internetu: spróbujemy później (pozycje spoza wpisu dnia baza odrzuca)
  tqSave();
  flushTrack.busy = false; updTrackInfo();
}
setInterval(flushTrack, 60000);
function updTrackInfo() {
  // Jedyny napis o lokalizacji: ostrzeżenie, gdy w godzinach 8–20 telefon odmawia lokalizacji (bez niego pozycje się nie zapisują).
  const el = $('trackinfo'), off = tracked() && wOknie() && gpsState === 'off'; el.hidden = !off; if (!off) return;
  el.className = 'trk off'; el.textContent = 'Lokalizacja w telefonie jest wyłączona. Włącz ją w ustawieniach przeglądarki.';
}

// ---------- GPS ----------
function startGps(center) {
  if (!navigator.geolocation) { msg('Ten telefon nie udostępnia lokalizacji.'); return; }
  if (startGps.w == null) startGps.w = navigator.geolocation.watchPosition(pos => {
    const first = !me; me = { lat: pos.coords.latitude, lon: pos.coords.longitude };
    lastPos = pos; if (gpsState !== 'ok') { gpsState = 'ok'; updTrackInfo(); } trackPos(pos);
    if (!meMarker) meMarker = L.marker([me.lat, me.lon], { icon: L.divIcon({ className: '', html: '<div class="medot"></div>', iconSize: [18, 18] }), interactive: false, zIndexOffset: 1000 }).addTo(map);
    else meMarker.setLatLng([me.lat, me.lon]);
    if (first && startGps.center) { map.setView([me.lat, me.lon], Math.max(map.getZoom(), 11)); startGps.center = false; }
  }, err => { if (err.code === 1) { gpsState = 'off'; updTrackInfo(); } if (startGps.center) msg('Brak dostępu do lokalizacji. Zezwól na nią w ustawieniach przeglądarki.', 4000); startGps.center = false; },
  { enableHighAccuracy: true, maximumAge: 10000, timeout: 20000 });
  if (center) startGps.user = true;   // „gdzie jestem” – GPS zostaje też poza godzinami śledzenia
  if (center) { if (me) map.setView([me.lat, me.lon], Math.max(map.getZoom(), 12)); else startGps.center = true; }
}
$('me').onclick = () => startGps(true);

// ---------- Lista najbliższych ----------
let LISTK = null;   // lista z licznika na górze: tylko ta kategoria; null = najbliższe według filtrów
function openList(k) { closeSheets(); LISTK = k || null; listaOkolica(); fillList(); $('list').classList.add('open'); $('ul').scrollTop = 0; }
// Zespół: dopóki telefon nie ma całego terenu, dociągamy okolicę, żeby 40 pozycji na liście było naprawdę najbliższych.
let listaSzuka = null;
async function listaOkolica() {
  if (viewMode() || CALY || !(LISTK ? LISTK === 'nowe' : STAT.nowe.on)) { listaSzuka = null; return; }
  const k = LISTK, znak = listaSzuka = {}, c = me || { lat: map.getCenter().lat, lon: map.getCenter().lng }; let blad = null;
  try { await okolica(c, 40, p => (k ? cat(p) === k : wlaczony(p)) && cechyOk(p),
    () => { if (listaSzuka !== znak || !$('list').classList.contains('open')) return false; fillList(); return true; }); } catch (e) { blad = e; }
  if (listaSzuka !== znak) return; listaSzuka = blad ? 'blad' : null; render();
}
function fillList() {
  const ref = me || { lat: map.getCenter().lat, lon: map.getCenter().lng };
  const naj = widziPot() && localStorage.getItem('pv_najpierw') !== '0';   // „Najpierw najlepsze”: domy wskazane przez właściciela na górze listy
  $('listtit').textContent = !LISTK ? 'Najbliższe domy' : STAT[LISTK].label;
  $('listnaj').hidden = !widziPot() || !!LISTK; $('listnajsw').checked = naj;
  const ws = P.filter(p => (LISTK ? cat(p) === LISTK : wlaczony(p)) && cechyOk(p)).map(p => [dist(ref, p), p]).sort((a, b) => a[0] - b[0]);
  const vis = (naj ? ws.filter(x => cat(x[1]) === 'polecane').slice(0, 40).concat(ws.filter(x => cat(x[1]) !== 'polecane')) : ws).slice(0, 40);
  $('listsub').textContent = (LISTK ? 'Razem ' + tysiace(lastCnt(LISTK)) + '. ' : '') + (me ? 'Od Twojej pozycji' : 'Od środka mapy (włącz lokalizację, by liczyć od siebie)') + (LISTK ? ', najbliższe na górze' : ', według filtrów') +
    (listaSzuka === 'blad' ? '. Brak internetu: lista tylko z obejrzanych okolic' : listaSzuka ? '. Szukam w okolicy…' : '');
  $('ul').innerHTML = vis.map(([d, p]) =>
    `<li data-id="${esc(p.id)}"><span class="dot" style="background:${STAT[cat(p)].color}"></span><div class="t"><div>${esc(title(p))}</div><small>${fmtDist(d)}${p.notatka ? ', ' + esc(p.notatka) : ''}</small></div><a class="go" href="${navUrl(p)}" target="_blank" rel="noopener">${ic('nav')}${pieszo(p) ? 'Idź' : 'Jedź'}</a></li>`).join('') || (listaSzuka && listaSzuka !== 'blad' ? '<li>Wczytuję domy z okolicy…</li>' : '<li>Brak domów przy obecnych filtrach.</li>');
}
$('listbtn').onclick = () => openList();
$('listclose').onclick = () => $('list').classList.remove('open');
$('ul').addEventListener('click', e => {
  if (e.target.closest('a')) return; const li = e.target.closest('li[data-id]'); if (!li) return;
  const p = byId[li.dataset.id]; if (!p) return; zListy(p, 13);
});

// ---------- Trasa: objazd autem od wybranego domu (decyzja użytkownika 13.12.2026) ----------
// Start zawsze z domu klikniętego na mapie (nie z GPS). Dom startowy to punkt 1, razem N domów.
// Wybór domów: spośród pasujących statusów (cat() – to, co widzi dane konto, u administratora z pin_admin)
// budujemy zwarte skupisko: od startu dokładamy dom najbliższy któregokolwiek już wybranego, z lekką karą za
// odległość od startu (rośnie jak plama, a nie jak „N najbliższych od startu”). Kolejność: najbliższy sąsiad,
// potem 2-opt i or-opt (przenoszenie odcinków 1–3 domów), na koniec wymiana domów z trasy na sąsiednie spoza
// niej, jeśli skraca to trasę. Odległości w linii prostej, trasa otwarta (bez powrotu), liczone w telefonie.
// Dane: zespół ma w telefonie cały swój teren – nic nie pobieramy. Administrator: tylko prostokąt wokół startu
// (2 km, w razie potrzeby 4, 8, 16, 32 km) i tylko wybrane statusy, lekkie kolumny (LITE).
// Trasa zapisana w telefonie (pv_trasa) – wraca po zamknięciu aplikacji, do „Zakończ trasę”.
const TRK = 'pv_trasa', TRS = 'pv_trasa_ust', T_MAXR = 32000, T_GMAPS = 10;   // T_GMAPS: 9 przystanków + cel
const T_KEYS = ['id', 'lat', 'lon', 'adres', 'miejscowosc', 'gmina', 'status', 'zrodlo', 'pewnosc', 'ukryta_admin', 'pv', 'notatka', 'zmieniono'];
let TRASA = null, TSTART = null, pickStart = false, TOBJ = {}, THL = null;
const trasa = { ms: 0, setup: false };
const tLayer = L.layerGroup().addTo(map);
const tDefCats = () => isAdmin() ? ['nowe', 'reczne', 'ponownie', 'potencjal'] : ['nowe', 'reczne', 'ponownie'];
function tUst() {
  let s = null; try { s = JSON.parse(localStorage.getItem(TRS) || 'null'); } catch (e) {}
  if (!s || !ME || s.uid !== ME.id) s = { uid: ME && ME.id, n: 30, cats: tDefCats() };
  s.cats = [...new Set(s.cats.map(k => k === 'nowe_p' || k === 'nowe_m' ? 'nowe' : k))].filter(k => STAT[k] && forMe(k)); return s;
}
function tUstSave(s) { try { localStorage.setItem(TRS, JSON.stringify(s)); } catch (e) {} }
const tp = id => byId[id] || TOBJ[id];   // aktualny obiekt domu (z mapy, a gdy go tam nie ma – z trasy)
function tSave() { try { if (TRASA) localStorage.setItem(TRK, JSON.stringify(TRASA)); else localStorage.removeItem(TRK); } catch (e) {} }
function tLoad() {
  TRASA = null; TOBJ = {};
  try { const t = JSON.parse(localStorage.getItem(TRK) || 'null'); if (t && ME && t.uid === ME.id && Array.isArray(t.stops)) TRASA = t; } catch (e) {}
  if (TRASA) for (const s of TRASA.stops) TOBJ[s.id] = { ...s, _lite: true };
  tDraw();
}
const tSnap = p => { const o = {}; for (const k of T_KEYS) if (p[k] !== undefined) o[k] = p[k]; return o; };
// zmiany czekające w telefonie (kolejka bez internetu i świeże zapisy) nakładamy też na domy pobrane dla trasy
function tFresh(x) {
  for (const q of OQ) if (q.id === x.id && !q.konflikt && moj(q)) Object.assign(x, q.row);
  const r = RECENT.get(x.id); if (r) Object.assign(x, r.f); return x;
}
const tBox = (c, r) => { const dl = r / 110570, dn = r / (111320 * Math.cos(c.lat * Math.PI / 180));
  return L.latLngBounds([c.lat - dl, c.lon - dn], [c.lat + dl, c.lon + dn]); };
async function tKandydaci(start, cats, n) {
  const ok = p => p.id !== start.id && cats.has(cat(p));
  if (!viewMode()) {
    if (CALY || !cats.has('nowe')) return { list: P.filter(p => ok(p) && cechyOk(p)), r: null, kB: 0 };   // wszystko już w telefonie
    const w = p => ok(p) && cechyOk(p); let c = start, b = await okolica(start, 1, w);
    if (b) {   // start z dala od domów (np. przekazany poza terenem): skupisko powstanie wokół najbliższego, więc tam szukamy zapasu
      const q = P.filter(w).reduce((a, p) => { const d = dist(start, p); return a && a[0] <= d ? a : [d, p]; }, null); if (q && q[0] > 2000) c = q[1];
      b = await okolica(c, 2.5 * n, w);
    }
    return { list: P.filter(p => (!b || b.contains([p.lat, p.lon])) && w(p)), r: null, kB: 0 };
  }
  let r = 2000, list = [], zap = 0;
  for (;;) {
    const b = tBox(start, r);
    const have = LOADED && [...cats].every(k => k === 'nowe' ? VIEWB && VIEWB.contains(b) : LOADED.has(k));
    if (have) list = P.filter(p => b.contains([p.lat, p.lon]) && ok(p));
    else {
      const rows = await fetchArea(b, cats); zap++;
      const m = new Map(); for (const x of rows) m.set(x.id, byId[x.id] || tFresh(x));
      for (const p of P) if (b.contains([p.lat, p.lon])) m.set(p.id, p);   // domy dodane w telefonie, zmiany na mapie
      list = [...m.values()].filter(ok);
    }
    if (list.length >= 2.5 * n || r >= T_MAXR) break;
    r *= 2;
  }
  if (cechyAkt().length) {
    try { await fetchCechy(list.map(p => p.id)); list = list.filter(cechyOk); }
    catch (e) { msg('Nie udało się pobrać cech domów – trasa bez filtra cech.', 4000); }
  }
  return { list, r, zap };
}
// ułożenie: start + do n-1 domów z cands; zwraca kolejność (obiekty domów, start pierwszy)
function tUloz(start, cands, n) {
  const kx = Math.cos(start.lat * Math.PI / 180) * 111320, ky = 110570;
  const pt = p => ({ p, x: (p.lon - start.lon) * kx, y: (p.lat - start.lat) * ky });
  const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const s0 = pt(start), pts = cands.map(pt), m = Math.min(n - 1, pts.length);
  // 1. zwarte skupisko
  const used = new Uint8Array(pts.length), near = pts.map(q => d(q, s0)), sel = [s0], W = 0.3;
  for (let k = 0; k < m; k++) {
    let bi = -1, bv = Infinity;
    for (let i = 0; i < pts.length; i++) if (!used[i]) { const v = near[i] + W * Math.hypot(pts[i].x, pts[i].y); if (v < bv) { bv = v; bi = i; } }
    used[bi] = 1; sel.push(pts[bi]);
    for (let i = 0; i < pts.length; i++) if (!used[i]) near[i] = Math.min(near[i], d(pts[i], pts[bi]));
  }
  const len = a => { let s = 0; for (let i = 1; i < a.length; i++) s += d(a[i - 1], a[i]); return s; };
  // 2. kolejność: najbliższy sąsiad od startu
  const nn = set => { const rest = set.slice(1), a = [set[0]];
    while (rest.length) { const l = a[a.length - 1]; let bi = 0; for (let i = 1; i < rest.length; i++) if (d(l, rest[i]) < d(l, rest[bi])) bi = i; a.push(rest.splice(bi, 1)[0]); }
    return a; };
  const twoOpt = a => { let imp = true, g = 0;
    while (imp && g++ < 60) { imp = false;
      for (let i = 1; i < a.length - 1; i++) for (let j = i + 1; j < a.length; j++) {
        const nx = j + 1 < a.length ? a[j + 1] : null;
        const dl = d(a[i - 1], a[j]) + (nx ? d(a[i], nx) : 0) - d(a[i - 1], a[i]) - (nx ? d(a[j], nx) : 0);
        if (dl < -0.01) { let x = i, y = j; while (x < y) { const t = a[x]; a[x] = a[y]; a[y] = t; x++; y--; } imp = true; }
      } }
    return a; };
  const orOpt = a => { let imp = true, g = 0;
    while (imp && g++ < 60) { imp = false;
      for (let L2 = 1; L2 <= 3; L2++) for (let i = 1; i + L2 <= a.length; i++) {
        const seg = a.slice(i, i + L2), rest = a.slice(0, i).concat(a.slice(i + L2)), base = len(a);
        for (const s of [seg, seg.slice().reverse()]) for (let k = 0; k < rest.length; k++) {
          if (k === i - 1 && s === seg) continue;
          const b = rest.slice(0, k + 1).concat(s, rest.slice(k + 1));
          if (len(b) < base - 0.01) { a.splice(0, a.length, ...b); imp = true; break; }
        }
        if (imp) break;
      }
      } return a; };
  const opt = a => orOpt(twoOpt(a));
  let a = opt(nn(sel));
  // 3. wymiana: dom spoza trasy (blisko niej) zamiast domu z trasy, jeśli trasa się skraca
  const inR = new Set(a.map(q => q.p.id));
  const pool = pts.filter(q => !inR.has(q.p.id)).map(q => [Math.min(...a.map(z => d(z, q))), q]).sort((u, v) => u[0] - v[0]).slice(0, 3 * n).map(u => u[1]);
  for (let pass = 0; pass < 4; pass++) {
    let any = false;
    for (const c of pool) {
      if (inR.has(c.p.id)) continue;
      let best = null, bl = len(a);
      for (let s = 1; s < a.length; s++) {
        const b = a.slice(0, s).concat(a.slice(s + 1));
        for (let k = 0; k < b.length; k++) {
          const t = b.slice(0, k + 1).concat([c], b.slice(k + 1)), l = len(t);
          if (l < bl - 0.5) { bl = l; best = { t, out: a[s] }; }
        }
      }
      if (best) { inR.delete(best.out.p.id); inR.add(c.p.id); pool.push(best.out); a = opt(best.t); any = true; }
    }
    if (!any) break;
  }
  return a.map(q => q.p);
}
async function tStworz(btn) {
  const s = tUst(), cats = new Set(s.cats), start = TSTART && tp(TSTART.id) || TSTART;
  if (!start) { msg('Najpierw wskaż dom startowy.'); return; }
  if (!cats.size) { msg('Zaznacz co najmniej jeden status.'); return; }
  if (btn) { btn.disabled = true; btn.textContent = 'Układam trasę…'; }
  try {
    const t0 = performance.now(), k = await tKandydaci(start, cats, s.n), t1 = performance.now();
    const ord = tUloz(start, k.list, s.n);
    trasa.cand = k.list; trasa.msLicz = Math.round(performance.now() - t1);
    const stops = ord.map((p, i) => ({ ...tSnap(p), d: i ? Math.round(dist(ord[i - 1], p)) : 0 }));
    TRASA = { uid: ME.id, t: Date.now(), n: s.n, cats: s.cats, stops, done: {}, nx: 0, r: k.r };
    TOBJ = {}; for (const p of ord) TOBJ[p.id] = p;
    tSave(); tDraw(); tFit();
    trasa.ms = Math.round(performance.now() - t0);
    const km = stops.reduce((a, x) => a + x.d, 0) / 1000;
    msg(`Trasa: ${stops.length} domów, ok. ${km.toFixed(1).replace('.', ',')} km w linii prostej` +
      (stops.length < s.n ? (k.r ? ` (w promieniu ${k.r / 1000} km jest tylko tyle pasujących domów)` : ' (na Twoim terenie jest tylko tyle pasujących domów)') : '') +
      '. Listę otworzysz, stukając licznik na górze.', 6000);
    $('trasa').classList.remove('open');   // pokazujemy mapę z trasą
  } catch (e) { msg('Nie udało się ułożyć trasy: ' + (e.message || e), 5000); }
  finally { if (btn) { btn.disabled = false; btn.textContent = 'Ułóż trasę'; } }
}
const tIdx = id => TRASA ? TRASA.stops.findIndex(s => s.id === id) : -1;
function tNext(from) {   // następny nieodwiedzony po domu „from” (indeks), a gdy brak – pierwszy nieodwiedzony
  if (!TRASA) return -1; const S = TRASA.stops, n = S.length;
  for (let k = 1; k <= n; k++) { const i = (from + k) % n; if (!TRASA.done[S[i].id]) return i; }
  return -1;
}
const tDoneN = () => TRASA ? TRASA.stops.filter(s => TRASA.done[s.id]).length : 0;
function tIcon(i, st) {
  const p = tp(st.id) || st, done = TRASA.done[st.id], nx = i === TRASA.nx && !done;
  const c = done ? '#6b7280' : (STAT[cat(p)] || STAT.nowe).color;
  return L.divIcon({ className: '', iconSize: [28, 28], iconAnchor: [14, 34],
    html: `<div class="tdrop${done ? ' done' : ''}${nx ? ' nx' : ''}" style="--c:${c}"><span>${done ? '✓' : i + 1}</span></div>` });
}
function tDraw() {
  tLayer.clearLayers(); $('tbar').hidden = !TRASA; if (!TRASA) return;
  const S = TRASA.stops, ll = S.map(s => [s.lat, s.lon]);
  if (ll.length > 1) {
    L.polyline(ll, { renderer: RR, pane: 'trasy', interactive: false, color: '#fff', weight: 6, opacity: 0.9 }).addTo(tLayer);
    L.polyline(ll, { renderer: RR, pane: 'trasy', interactive: false, color: '#172033', weight: 3 }).addTo(tLayer);
  }
  S.forEach((s, i) => L.marker([s.lat, s.lon], { icon: tIcon(i, s), zIndexOffset: i === TRASA.nx ? 3000 : 1500 - i, keyboard: false })
    .on('click', e => { L.DomEvent.stop(e); const p = tp(s.id); if (!p) return; if (pickStart) { tWskaz(p); return; } stukDom(p); }).addTo(tLayer));
  const nx = TRASA.nx >= 0 ? S[TRASA.nx] : null;
  $('tbar').innerHTML = `<span class="tb1">${ic('route')}${tDoneN()}/${S.length}</span>` +
    (nx ? `<span class="tb2">Dalej: <b>${TRASA.nx + 1}. ${esc(title(tp(nx.id) || nx))}</b></span>${ic('next')}` : '<span class="tb2"><b>Trasa ukończona</b></span>');
}
function tFit() { if (TRASA && TRASA.stops.length) map.fitBounds(L.latLngBounds(TRASA.stops.map(s => [s.lat, s.lon])), { padding: [50, 50], paddingTopLeft: gorny(50), maxZoom: 15 }); }
const tGo = i => { const s = TRASA && TRASA.stops[i]; const p = s && tp(s.id); if (!p) return;
  closeSheets(); zListy(p, 14); };
// link do Map Google: kolejne nieodwiedzone domy od następnego (9 przystanków + cel; start = pozycja telefonu)
function tGmaps() {
  if (!TRASA || TRASA.nx < 0) return null; const S = TRASA.stops, out = [];
  for (let k = 0; k < S.length && out.length < T_GMAPS; k++) { const s = S[(TRASA.nx + k) % S.length]; if (!TRASA.done[s.id]) out.push(s); }
  const ll = s => s.lat + ',' + s.lon, last = out[out.length - 1];
  return { n: out.length, url: 'https://www.google.com/maps/dir/?api=1&destination=' + ll(last) +
    (out.length > 1 ? '&waypoints=' + out.slice(0, -1).map(ll).join('%7C') : '') + '&travelmode=driving' };
}
// po ustawieniu statusu przy domu z trasy: oznacz odwiedzony, podświetl następny i zaproponuj przejście
function tPo(p, s) {
  const i = tIdx(p.id); if (i < 0) return;
  Object.assign(TRASA.stops[i], tSnap(p)); if (TOBJ[p.id] && TOBJ[p.id] !== p) Object.assign(TOBJ[p.id], tSnap(p));
  if (s) TRASA.done[p.id] = 1; else delete TRASA.done[p.id];
  TRASA.nx = tNext(i); THL = s && TRASA.nx >= 0 ? p.id : null;
  tSave(); tDraw(); if (cur && cur.id === p.id) tCard(cur);
  if ($('trasa').classList.contains('open')) fillTrasa();
  if (s && TRASA.nx >= 0) { const n = TRASA.stops[TRASA.nx]; msg('Zapisano. Następny: ' + (TRASA.nx + 1) + '. ' + title(tp(n.id) || n), 4000); }
  else if (s) msg('Zapisano. To był ostatni dom na trasie.', 4000);
}
function tCard(p) {
  const box = $('tcard'), i = tIdx(p.id);
  if (i < 0) { box.hidden = true; box.innerHTML = ''; return; }
  const S = TRASA.stops, done = TRASA.done[p.id];
  let nx = done || THL === p.id ? TRASA.nx : i === TRASA.nx ? tNext(i) : TRASA.nx;
  if (nx === i) nx = tNext(i);
  const n = nx >= 0 ? S[nx] : null, hl = THL === p.id;
  box.hidden = false; box.className = 'tcard' + (hl ? ' hl' : '');
  box.innerHTML = `<div class="tc1">${ic('route')}<span>Trasa: dom <b>${i + 1}</b> z ${S.length}${done ? ' – odwiedzony' : ''}</span></div>` +
    (n ? `<div class="tc2"><div><small>${hl ? 'Teraz jedź do:' : 'Następny:'}</small><b>${nx + 1}. ${esc(title(tp(n.id) || n))}</b><small>${fmtDist(dist(p, n))} w linii prostej</small></div>` +
      `<a class="go" href="${navUrl(n)}" target="_blank" rel="noopener">${ic('nav')}Nawiguj</a><button class="go nxt" data-tgo="${nx}">Następny${ic('next')}</button></div>`
      : '<div class="tc2"><div><b>Wszystkie domy z trasy odwiedzone.</b></div></div>');
}
$('tcard').addEventListener('click', e => { const b = e.target.closest('[data-tgo]'); if (b) { THL = null; tGo(+b.dataset.tgo); } });
$('tstartbtn').onclick = () => { if (!cur) return; TSTART = tSnap(cur); TOBJ[cur.id] = TOBJ[cur.id] || cur; openTrasa(true); };
function tWskaz(p) { pickStart = false; $('thint').style.display = 'none'; TSTART = tSnap(p); if (!TOBJ[p.id]) TOBJ[p.id] = p; openTrasa(true); }
$('thint').onclick = () => { pickStart = false; $('thint').style.display = 'none'; openTrasa(true); };
function openTrasa(setup) {
  closeSheets(); setAdd(false); trasa.setup = !!setup || !TRASA; fillTrasa(); $('trasa').classList.add('open');
}
function fillTrasa() {
  const body = $('trasabody');
  if (trasa.setup || !TRASA) {
    const s = tUst(), st = TSTART && (tp(TSTART.id) || TSTART);
    $('trasasub').textContent = 'Kolejność domów, żeby jak najmniej jeździć';
    body.innerHTML = `<div class="h">Dom startowy</div><div class="card tstart">` +
      (st ? `<span class="dot" style="background:${(STAT[cat(st)] || STAT.nowe).color}"></span><b>${esc(title(st))}</b>` : '<span class="mutd">Nie wybrano – stuknij dom na mapie albo „Zacznij trasę stąd” w karcie domu.</span>') +
      `<button class="go" data-ta="pick">${ic('pin')}${st ? 'Zmień' : 'Wskaż na mapie'}</button></div>` +
      `<div class="h">Liczba domów (z domem startowym)</div><div class="card tnum"><button data-ta="minus" aria-label="Mniej">–</button>` +
      `<input id="tn" type="number" inputmode="numeric" min="2" max="60" value="${s.n}" aria-label="Liczba domów"><button data-ta="plus" aria-label="Więcej">+</button></div>` +
      `<div class="h">Które domy brać do trasy</div><div class="card tcats">` +
      Object.keys(STAT).filter(forMe).map(k => `<label class="tog"><input type="checkbox" class="sw" data-tk="${k}" ${s.cats.includes(k) ? 'checked' : ''}><span class="dot" style="background:${STAT[k].color}"></span>${STAT[k].label}</label>`).join('') + '</div>' +
      (cechyAkt().length ? `<div class="hint">Działa filtr cech: <b>${esc(cechyOpis())}</b>${CF.bez ? '' : ' (domy bez danych pomijane)'}.${cechyUwaga() ? ` Uwaga: ${esc(cechyUwaga())}.` : ''}</div>` : '') +
      (TRASA ? '<div class="hint warn">Nowa trasa zastąpi obecną.</div>' : '') +
      `<div class="fbtn">${TRASA ? '<button data-ta="back">Wróć do trasy</button>' : ''}<button class="pri" data-ta="make" ${st ? '' : 'disabled'}>Ułóż trasę</button></div>` +
      '<div class="hint">Kolejność liczona w linii prostej (bez dróg). Prowadzenie po drogach daje „Nawiguj” i „Otwórz w Mapach Google”.</div>';
    return;
  }
  const S = TRASA.stops, km = S.reduce((a, x) => a + x.d, 0) / 1000, g = tGmaps();
  $('trasasub').textContent = `${S.length} domów, ok. ${km.toFixed(1).replace('.', ',')} km w linii prostej, odwiedzone ${tDoneN()}`;
  body.innerHTML = `<div class="tact">${g ? `<a class="go" href="${g.url}" target="_blank" rel="noopener">${ic('nav')}Otwórz kolejne ${g.n} w Mapach Google</a>` : ''}` +
    `<div class="two"><button class="sec" data-ta="fit">${ic('map')}Pokaż na mapie</button><button class="sec" data-ta="new">${ic('refresh')}Nowa trasa</button></div></div>` +
    `<ul class="tlist">` + S.map((s, i) => {
      const p = tp(s.id) || s, done = TRASA.done[s.id], nx = i === TRASA.nx;
      return `<li class="${done ? 'done' : ''}${nx ? ' nx' : ''}" data-ti="${i}"><span class="tno" style="--c:${done ? '#9ca3af' : (STAT[cat(p)] || STAT.nowe).color}">${done ? ic('check') : i + 1}</span>` +
        `<div class="t"><div>${esc(title(p))}</div><small>${[nx ? 'następny' : '', !p.adres && p.miejscowosc ? esc(p.miejscowosc) : '', p.gmina ? 'gm. ' + esc(p.gmina) : '', i ? '+' + fmtDist(s.d) : 'start'].filter(Boolean).join(' · ')}</small></div>` +
        `<a class="go" href="${navUrl(p)}" target="_blank" rel="noopener">${ic('nav')}Nawiguj</a></li>`;
    }).join('') + '</ul>' +
    `<div class="fbtn"><button class="red" data-ta="end">${ic('close')}Zakończ trasę</button></div>`;
}
$('trasabody').addEventListener('change', e => {
  const s = tUst();
  if (e.target.dataset.tk) { const k = e.target.dataset.tk; s.cats = e.target.checked ? [...new Set([...s.cats, k])] : s.cats.filter(x => x !== k); }
  if (e.target.id === 'tn') s.n = Math.max(2, Math.min(60, parseInt(e.target.value, 10) || 30));
  tUstSave(s);
});
$('trasabody').addEventListener('click', e => {
  const li = e.target.closest('li[data-ti]'); if (li && !e.target.closest('a')) { tGo(+li.dataset.ti); return; }
  const b = e.target.closest('[data-ta]'); if (!b) return; const a = b.dataset.ta;
  if (a === 'pick') { $('trasa').classList.remove('open'); pickStart = true; $('thint').style.display = 'block'; return; }
  if (a === 'minus' || a === 'plus') { const s = tUst(); s.n = Math.max(2, Math.min(60, s.n + (a === 'plus' ? 5 : -5))); tUstSave(s); $('tn').value = s.n; return; }
  if (a === 'make') { tStworz(b); trasa.setup = false; return; }
  if (a === 'back') { trasa.setup = false; fillTrasa(); return; }
  if (a === 'new') { trasa.setup = true; if (!TSTART && TRASA.nx >= 0) TSTART = { ...TRASA.stops[TRASA.nx] }; fillTrasa(); return; }
  if (a === 'fit') { $('trasa').classList.remove('open'); tFit(); return; }
  if (a === 'end') {
    if (!b.classList.contains('sure')) { b.classList.add('sure'); b.lastChild.textContent = 'Na pewno zakończyć?'; setTimeout(() => { if (b.isConnected) { b.classList.remove('sure'); b.lastChild.textContent = 'Zakończ trasę'; } }, 4000); return; }
    TRASA = null; TOBJ = {}; THL = null; tSave(); tDraw(); trasa.setup = true; fillTrasa(); if (cur) tCard(cur); msg('Trasa zakończona.');
  }
});
$('trasabtn').onclick = () => openTrasa(false);
$('trasaclose').onclick = () => $('trasa').classList.remove('open');
$('tbar').onclick = e => { if (!e.target.closest('.tb1') && TRASA && TRASA.nx >= 0) tGo(TRASA.nx); else openTrasa(false); };   // licznik – lista, reszta – następny dom

// ---------- Śledzenie zespołu: lista osób, trasa dnia, wszyscy na mapie ----------
const PCOL = ['#2563eb', '#0d9488', '#7c3aed', '#ea580c', '#db2777', '#0891b2', '#65a30d', '#b45309'];
const pcolor = id => { let h = 0; for (const c of String(id)) h = (h * 31 + c.charCodeAt(0)) | 0; return PCOL[Math.abs(h) % PCOL.length]; };
const initial = u => (fullName(u) || '?').trim().charAt(0).toUpperCase();
function ago(t) {
  const m = Math.round((Date.now() - new Date(t)) / 60000);
  return m < 1 ? 'przed chwilą' : m < 60 ? m + ' min temu' : m < 1440 ? Math.floor(m / 60) + ' godz. temu' : new Date(t).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' });
}
const todayStr = () => { const d = new Date(); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 10); };
let LAST = {};
async function loadLast() {
  const { data, error } = await sb.rpc('pv_ostatnie_pozycje'); if (error) throw error;
  LAST = Object.fromEntries((data || []).map(r => [r.user_id, r]));
}
function trackPeople() {   // kogo wolno śledzić: menedżer – swoich handlowców; admin – menedżerów i handlowców
  const all = Object.values(USERS);
  if (isAdmin()) return all.filter(u => u.rola === 'manager' || u.rola === 'handlowiec');
  return ME && ME.rola === 'manager' ? teamOf(ME.id) : [];
}
async function openTrack() {
  closeSheets(); if (!$('trackday').value) $('trackday').value = todayStr();
  $('trackbody').innerHTML = '<div class="empty">Wczytuję pozycje…</div>'; $('track').classList.add('open');
  try { await loadTeam(); await loadLast(); } catch (e) { msg('Nie udało się pobrać pozycji: ' + (e.message || e), 5000); }
  fillTrack();
}
function fillTrack() {
  const row = (u, sub) => {
    const l = LAST[u.id], working = l && Date.now() - new Date(l.czas).getTime() < 15 * 60000;   // pozycja z ostatnich 15 min
    return `<div class="person${sub ? ' sub' : ''}"><div class="av" style="background:${pcolor(u.id)}">${esc(initial(u))}</div>` +
      `<div class="pi"><b>${esc(fullName(u))}</b><small class="${working ? 'live' : ''}">${l ? 'Ostatnia pozycja: ' + ago(l.czas) : 'Brak pozycji z ostatnich 7 dni'}</small></div>` +
      (l ? `<button data-a="where" data-u="${u.id}">Gdzie</button>` : '') + `<button class="pri" data-a="route" data-u="${u.id}">Trasa</button></div>`;
  };
  let h = '';
  if (isAdmin()) {
    const all = Object.values(USERS);
    for (const m of all.filter(u => u.rola === 'manager').sort(byName)) h += `<div class="day">Zespół: ${esc(fullName(m))}</div>` + row(m) + teamOf(m.id).map(u => row(u, 1)).join('');
    const loose = all.filter(u => u.rola === 'handlowiec' && !u.manager_id).sort(byName);
    if (loose.length) h += '<div class="day">Bez menedżera</div>' + loose.map(u => row(u)).join('');
  } else h += '<div class="day">Twoi handlowcy</div>' + (teamOf(ME.id).map(u => row(u)).join('') || '<div class="hint">Nie masz jeszcze przypisanych handlowców.</div>');
  $('trackbody').innerHTML = h || '<div class="empty">Nie ma jeszcze nikogo do śledzenia.</div>';
}
async function showRoute(userId, day) {
  const from = new Date(day + 'T00:00:00'), to = new Date(from); to.setDate(to.getDate() + 1);
  const { data, error } = await sb.from('pozycje').select('lat,lon,czas').eq('user_id', userId)
    .gte('czas', from.toISOString()).lt('czas', to.toISOString()).order('czas').limit(5000);
  if (error) { msg('Nie udało się pobrać trasy: ' + error.message, 5000); return; }
  closeSheets(); setAdd(false);
  tool = { mode: 'trasa', userId, day, pts: data || [] }; document.body.classList.add('tooling'); renderTool();
  if (tool.pts.length) map.fitBounds(L.latLngBounds(tool.pts.map(p => [p.lat, p.lon])), { padding: [40, 40], maxZoom: 14 });
}
async function showTeamMap(focusId) {
  try { await loadLast(); } catch (e) { msg('Nie udało się pobrać pozycji.', 4000); return; }
  closeSheets(); setAdd(false);
  if (!tool || tool.mode !== 'zespol') { tool = { mode: 'zespol' }; document.body.classList.add('tooling'); }
  renderTool();
  const ids = trackPeople().map(u => u.id).filter(id => LAST[id]);
  const pts = (focusId ? [focusId] : ids).filter(id => LAST[id]).map(id => [LAST[id].lat, LAST[id].lon]);
  if (pts.length === 1) map.setView(pts[0], Math.max(map.getZoom(), 13)); else if (pts.length) map.fitBounds(L.latLngBounds(pts), { padding: [60, 60], paddingTopLeft: gorny(60), maxZoom: 14 });
  clearInterval(showTeamMap.t); showTeamMap.t = setInterval(async () => { if (!tool || tool.mode !== 'zespol') return clearInterval(showTeamMap.t); try { await loadLast(); renderTool(); } catch (e) {} }, 60000);
}
const tmark = (u, cls) => L.divIcon({ className: '', html: `<div class="tmark ${cls || ''}" style="background:${pcolor(u ? u.id : '')}">${esc(initial(u))}</div>`, iconSize: [34, 34], iconAnchor: [17, 17] });
$('trackbtn').onclick = openTrack;
$('trackclose').onclick = () => $('track').classList.remove('open');
$('trackall').onclick = () => showTeamMap();
$('trackbody').addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return;
  if (b.dataset.a === 'route') showRoute(b.dataset.u, $('trackday').value || todayStr());
  if (b.dataset.a === 'where') showTeamMap(b.dataset.u);
});

// ---------- Kto nadał status: filtr osoby dla menedżera i administratora ----------
// WHO: '' – wszyscy, 'u:<id>' – jedna osoba, 't:<id menedżera>' – menedżer razem z jego handlowcami.
let WHO = '';
const autor = p => p.autor_statusu || p.zmienil;
const byName = (a, b) => fullName(a).localeCompare(fullName(b), 'pl');
const teamOf = id => Object.values(USERS).filter(u => u.rola === 'handlowiec' && u.manager_id === id).sort(byName);
function whoSet() {
  if (!WHO) return null; const [t, id] = WHO.split(':');
  return new Set(t === 'u' ? [id] : [id, ...teamOf(id).map(u => u.id)]);
}
const byWho = p => { const s = whoSet(); return !s || s.has(autor(p)) || (!!p.przypisany && s.has(p.przypisany)); };
const owner = p => p.przypisany || autor(p);   // kto prowadzi klienta
function whoSelect() {
  if (!ME || (ME.rola !== 'admin' && ME.rola !== 'manager')) return '';
  const opt = (v, l) => `<option value="${v}" ${WHO === v ? 'selected' : ''}>${esc(l)}</option>`;
  let o = opt('', 'Wszyscy');
  if (isAdmin()) {
    o += opt('u:' + ME.id, 'Ja');
    const all = Object.values(USERS);
    for (const m of all.filter(u => u.rola === 'manager').sort(byName))
      o += `<optgroup label="${esc(fullName(m))}">` + opt('t:' + m.id, 'Cały zespół: ' + fullName(m)) + opt('u:' + m.id, fullName(m) + ' (osobiście)') +
        teamOf(m.id).map(h => opt('u:' + h.id, fullName(h))).join('') + '</optgroup>';
    const loose = all.filter(u => u.rola === 'handlowiec' && !u.manager_id).sort(byName);
    if (loose.length) o += '<optgroup label="Bez menedżera">' + loose.map(h => opt('u:' + h.id, fullName(h))).join('') + '</optgroup>';
    o += '<optgroup label="Administratorzy">' + all.filter(u => u.rola === 'admin' && u.id !== ME.id).sort(byName).map(a => opt('u:' + a.id, fullName(a))).join('') + '</optgroup>';
  } else {
    o += opt('u:' + ME.id, 'Ja') + teamOf(ME.id).map(h => opt('u:' + h.id, fullName(h))).join('');
  }
  return `<label for="whosel">Osoba</label><select id="whosel" data-who>${o}</select>`;
}
document.addEventListener('change', e => {
  if (!e.target.matches('select[data-who]')) return; WHO = e.target.value;
  if ($('deals').classList.contains('open')) fillDeals();
  if ($('grafik').classList.contains('open')) fillGrafik();
});
// Uchwyt u góry każdego arkusza: ściągnięcie palcem w dół (ponad 70 px) zamyka arkusz – tak samo jak przycisk ✕.
(() => {
  let g = null;
  document.addEventListener('pointerdown', e => {
    const u = e.target.closest && e.target.closest('.grab'), s = u && u.closest('.sheet'); if (!s) return;
    g = { s, y: e.clientY, id: e.pointerId, dy: 0 }; s.style.transition = 'none';
  });
  document.addEventListener('pointermove', e => { if (!g || e.pointerId !== g.id) return; g.dy = Math.max(0, e.clientY - g.y); g.s.style.transform = `translateY(${g.dy}px)`; });
  const kon = e => {
    if (!g || e.pointerId !== g.id) return; const { s, dy } = g; g = null; s.style.transition = ''; s.style.transform = '';
    if (e.type === 'pointerup' && dy > 70) { const x = s.querySelector('.x'); if (x) x.click(); }
  };
  document.addEventListener('pointerup', kon); document.addEventListener('pointercancel', kon);
})();
$('listnajsw').onchange = e => { try { localStorage.setItem('pv_najpierw', e.target.checked ? '1' : '0'); } catch (_) {} fillList(); };
function closeSheets() {
  setAdd(false); close(); closeTeam(); ['panel', 'list', 'deals', 'grafik', 'dzien', 'moje', 'track', 'trasa', 'szuk', 'zgl'].forEach(id => $(id).classList.remove('open')); powZamknij();
}

// ---------- Mapa dyrektora (28–29.12.2026, makieta v1 zaakceptowana 23.12): z daleka powiaty w kolorach i liczby, od 31.12 z pinezkami małych grup na wierzchu ----------
// Tylko konto administratora (dziś = dyrektor) i tylko z daleka (przybliżenia poniżej MINZ).
// Liczby daje jedno zapytanie pv_powiaty(początek okresu) (sql/36; inne konta dostają z niej pustą odpowiedź). Obrysy: powiaty_pola.json
// (narzedzia/powiaty_sql.py), pobierane raz. Baza bez tej funkcji albo brak sieci = mapa działa jak dotąd, bez kolorów.
const POLA_V = '2026122901', POWZ_WOJ = 1, POW_STARE = 5 * 60000, POW_MALO = { tydzien: 15, miesiac: 60 };
const POWM = { lead: 'Leady', spotkanie: 'Spotkania', umowa: 'Umowy' };
const POWK = [['Wolny teren', '#ffffff'], ['Bez wizyt', '#f0a63a'], ['Mało wizyt', '#8cc4cd'], ['Dużo wizyt', '#0b5a69']];
map.createPane('pola'); map.getPane('pola').style.zIndex = 330; map.getPane('pola').style.pointerEvents = 'none';
const polaLyr = L.layerGroup(), polaNap = L.layerGroup();
let POWIATY = null, POWOKR = 'miesiac', POWMET = 'umowa', powKod = null;
const POWD = {};   // okres → { t: kiedy pobrane, w: { teryt: wiersz z bazy } }
let powNiema = false;   // baza nie ma jeszcze funkcji pv_powiaty
try { const u = JSON.parse(localStorage.getItem('pv_pow') || 'null'); if (u && POW_MALO[u.o]) POWOKR = u.o; if (u && POWM[u.m]) POWMET = u.m; } catch (e) {}
const powTu = () => isAdmin() && !powNiema && map.getZoom() < MINZ && !editing();
const powWidac = () => powTu() && !!POWIATY && !!POWD[POWOKR];
const PolePow = L.Polygon.extend({ _projectLatlngs: GPoly.prototype._projectLatlngs });
async function polaWczytaj() {
  if (POWIATY) return true; if (polaWczytaj.lot) return polaWczytaj.lot;
  return polaWczytaj.lot = (async () => {
    try {
      const d = await (await fetch('powiaty_pola.json?v=' + POLA_V)).json(), prj = map.options.crs.projection, out = []; let n = 0;
      const RP = L.svg({ pane: 'pola', padding: 0.3 });
      for (const [t, nazwa, sr, ob] of d.pow) {
        const g = ob.map(f => { const o = []; let a = 0, b = 0; for (let i = 0; i < f.length; i += 2) { a += f[i]; b += f[i + 1]; o.push([a / 1e4, b / 1e4]); } return o; });
        const pg = new PolePow(g, { renderer: RP, pane: 'pola', interactive: false, smoothFactor: 1.2, pp: g.map(r => r.map(q => prj.project(L.latLng(q)))) });
        out.push({ t, n: nazwa, sr, g, b: L.latLngBounds(g.flat()), pg }); n += g.reduce((s, r) => s + r.length, 0);
        if (n > 4000) { n = 0; await new Promise(r => setTimeout(r, 0)); }   // ekran reaguje na palec także w trakcie przeliczania
      }
      out.forEach(p => polaLyr.addLayer(p.pg)); POWIATY = out; return true;
    } catch (e) { return false; } finally { polaWczytaj.lot = null; }
  })();
}
async function powDane(o = POWOKR) {   // liczby okresu; świeże (do 5 min) nie idą do bazy drugi raz
  const s = POWD[o]; if (s && Date.now() - s.t < POW_STARE && s.d === periodRange(o)[0].getTime()) return true;
  if (powDane.lot && powDane.lot.o === o) return powDane.lot.p;
  const p = (async () => {
    try {
      const od = periodRange(o)[0], { data, error } = await sb.rpc('pv_powiaty', { p_od: od.toISOString() });
      if (error) { if (error.code === 'PGRST202' || error.code === '42883') powNiema = true; return false; }
      if (!Array.isArray(data) || !data.length) return false;
      POWD[o] = { t: Date.now(), d: od.getTime(), w: Object.fromEntries(data.map(r => [r.teryt, r])) }; return true;
    } catch (e) { return false; } finally { if (powDane.lot && powDane.lot.p === p) powDane.lot = null; }
  })();
  powDane.lot = { o, p }; return p;
}
const powW = t => (POWD[POWOKR] && POWD[POWOKR].w[t]) || { domy: null, wizyty: 0, osoby: 0, lead: 0, spotkanie: 0, umowa: 0 };
const powMen = t => TER.filter(x => x.teryt === t && USERS[x.user_id] && USERS[x.user_id].rola === 'manager');   // menedżerowie z całym powiatem
const powCzesc = t => TER.filter(x => x.teryt && x.teryt.length > 4 && x.teryt.startsWith(t) && USERS[x.user_id] && USERS[x.user_id].rola === 'manager');   // tylko gminy z powiatu
function powKlasa(t) { const n = powW(t).wizyty; return n ? (n < POW_MALO[POWOKR] ? 2 : 3) : powMen(t).length || powCzesc(t).length ? 1 : 0; }
const powSuma = k => Object.values(POWD[POWOKR].w).reduce((s, r) => s + r[k], 0);
const powOdcien = u => '#' + [[255, 11], [255, 90], [255, 105]].map(([a, b]) => Math.round(a + (b - a) * (u ? 0.18 + 0.82 * u : 0)).toString(16).padStart(2, '0')).join('');   // biały → morski
function powRysuj() {
  const w = powWidac(), sh = (l, on) => on ? (map.hasLayer(l) || l.addTo(map)) : (map.hasLayer(l) && map.removeLayer(l));
  granUpd(); sh(polaLyr, w); sh(polaNap, w); sh(terLayer, !w);   // kolory zastępują obrysy terenów, z bliska wracają
  polaNap.clearLayers(); if (!w) return;
  const z = map.getZoom(), woj = {}, v = map.getBounds().pad(0.05);
  const nap = (ll, h, k) => L.marker(ll, { pane: 'miasta', interactive: false, keyboard: false, icon: L.divIcon({ className: 'pownap ' + k, html: `<span>${h}</span>`, iconSize: [0, 0] }) }).addTo(polaNap);
  if (z <= POWZ_WOJ) {
    for (const p of POWIATY) { const x = woj[p.t.slice(0, 2)] = woj[p.t.slice(0, 2)] || { n: 0, b: L.latLngBounds(p.b.getSouthWest(), p.b.getNorthEast()) }; x.n += powW(p.t)[POWMET]; x.b.extend(p.b); }
    const mx = Math.max(1, ...Object.values(woj).map(x => x.n));
    for (const p of POWIATY) { const n = woj[p.t.slice(0, 2)].n, c = powOdcien(n / mx); p.pg.setStyle({ stroke: true, weight: 1, color: c, opacity: 1, fillColor: c, fillOpacity: 0.92 }); }
    for (const x of Object.values(woj)) nap(x.b.getCenter(), `<b>${tysiace(x.n)}</b>`, 'w' + (x.n / mx > 0.45 ? ' j' : '') + (z === POWZ_WOJ ? ' nn' : ''));
    return;
  }
  for (const p of POWIATY) {
    const k = powKlasa(p.t); p.pg.setStyle({ stroke: true, weight: 1.2, color: k ? '#ffffff' : '#7d959b', opacity: 0.9, fillColor: POWK[k][1], fillOpacity: k === 3 ? 0.82 : 0.78 });
    if (!v.contains(p.sr)) continue;
    const miasto = +p.t.slice(2) >= 61; if (miasto && z < 4) continue;   // miasto na prawach powiatu jest za małe na napis
    const l = k ? `<b>${tysiace(powW(p.t)[POWMET])}</b>` : ''; if (l || z >= 3) nap(p.sr, l + (z >= 3 ? esc(p.n) : ''), k === 3 ? 'j' : '');   // wolny teren bez zera
  }
}
async function powUpd() {   // po ruchu mapy, zmianie okresu, terenów i po powrocie do aplikacji
  if (!powTu()) { if (map.hasLayer(polaLyr) || !map.hasLayer(terLayer)) { powRysuj(); if (started) renderStats(); } return; }
  if (powWidac()) powRysuj();   // najpierw to, co telefon już ma
  const o = POWOKR, stare = POWD[o] && POWD[o].t, [a, b] = await Promise.all([powDane(o), polaWczytaj()]);
  if (o !== POWOKR) return;
  if (!powWidac()) { if (map.hasLayer(polaLyr)) powRysuj(); renderStats(); return; }
  if (!map.hasLayer(polaLyr) || POWD[o].t !== stare) powRysuj();
  renderStats(); if (powKod) powKarta(powKod);
}
function powPasek() {   // pasek wyników pod nagłówkiem, tylko z daleka
  if (!powWidac()) return '';
  const okr = { tydzien: 'Tydzień', miesiac: 'Miesiąc' };
  return '<div class="dyrp"><div class="dm">' + Object.entries(POWM).map(([k, n]) => `<button data-pm="${k}" class="${k === POWMET ? 'on' : ''}" aria-pressed="${k === POWMET}"><b>${tysiace(powSuma(k))}</b>${n}</button>`).join('') +
    '</div><div class="do"><span>Cała struktura</span>' + Object.entries(okr).map(([k, n]) => `<button data-po="${k}" class="${k === POWOKR ? 'on' : ''}" aria-pressed="${k === POWOKR}">${n}</button>`).join('') + '</div>' +
    (map.getZoom() > POWZ_WOJ ? '<div class="dl">' + POWK.map(([n, c]) => `<span><i style="background:${c}"></i>${n}</span>`).join('') + '</div>' : '') + '</div>';
}
$('stats').addEventListener('click', e => {
  const m = e.target.closest('[data-pm]'), o = e.target.closest('[data-po]'); if (!m && !o) return;
  if (m) POWMET = m.dataset.pm; else POWOKR = o.dataset.po;
  try { localStorage.setItem('pv_pow', JSON.stringify({ o: POWOKR, m: POWMET })); } catch (_) {}
  if (o && !POWD[POWOKR]) { powDane().then(ok => { if (!ok) msg('Nie udało się pobrać wyników. Sprawdź internet.', 4000); }); }
  powUpd(); if (powWidac()) renderStats();
});
const powWsr = (p, la, lo) => {   // punkt w powiecie; wycięte miasto na prawach powiatu to osobny powiat
  if (!p.b.contains([la, lo])) return false; let c = false;
  for (const r of p.g) for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][0] > la) !== (r[j][0] > la) && lo < (r[j][1] - r[i][1]) * (la - r[i][0]) / (r[j][0] - r[i][0]) + r[i][1]) c = !c;
  return c;
};
function powKlik(ll) {   // true = dotknięcie obsłużone
  if (!powWidac()) return false; const p = POWIATY.find(x => powWsr(x, ll.lat, ll.lng)); if (!p) return false;
  if (map.getZoom() <= POWZ_WOJ) {   // z daleka dotknięcie województwa przybliża do niego
    const b = POWIATY.filter(x => x.t.slice(0, 2) === p.t.slice(0, 2)).reduce((s, x) => s.extend(x.b), L.latLngBounds(p.b.getSouthWest(), p.b.getNorthEast()));
    map.setView(b.getCenter(), Math.min(MINZ - 1, Math.max(POWZ_WOJ + 1, map.getBoundsZoom(b)))); return true;
  }
  closeSheets(); powKarta(p.t); return true;
}
const powNazwa = p => +p.t.slice(2) >= 61 ? p.n : 'Powiat ' + p.n;
function powKarta(t) {
  const p = POWIATY && POWIATY.find(x => x.t === t); if (!p) return;
  const nowa = powKod !== t, wyb = !nowa && $('powmen') ? $('powmen').value : null; powKod = t;
  const w = powW(t), men = powMen(t), cz = powCzesc(t), imie = l => [...new Set(l.map(x => fullName(USERS[x.user_id])))].join(', ');
  const kto = men.length ? 'Menedżer: ' + imie(men) + '.' : cz.length ? 'Część powiatu ma: ' + imie(cz) + '.' : 'Cały powiat nie ma menedżera.';
  const ile = w.wizyty ? ` Pracuje tu ${w.osoby} ${w.osoby === 1 ? 'osoba' : w.osoby % 10 >= 2 && w.osoby % 10 <= 4 && (w.osoby % 100 < 12 || w.osoby % 100 > 14) ? 'osoby' : 'osób'}.` : ' W tym okresie nikt tu nie był.';
  $('powtyt').textContent = powNazwa(p); $('powsub').textContent = PERIODS[POWOKR] + (w.domy == null ? '' : '. Domów z PV: ' + tysiace(w.domy));
  const ter = men.length === 1 ? men[0].user_id : '';
  $('powbody').innerHTML = `<p>${esc(kto + ile)}</p><dl>${[['Wizyty', w.wizyty], ...Object.entries(POWM).map(([k, n]) => [n, w[k]])].map(([n, v]) => `<div><dt>${n}</dt><dd>${tysiace(v)}</dd></div>`).join('')}</dl>` +
    `<label for="powmen">Menedżer powiatu</label><select id="powmen"><option value="">Nikt</option>${Object.values(USERS).filter(u => u.rola === 'manager').sort((a, b) => fullName(a).localeCompare(fullName(b), 'pl')).map(u => `<option value="${u.id}">${esc(fullName(u))}</option>`).join('')}</select>` +
    '<p id="powuw" hidden></p><button id="powzap" class="pri" hidden>Zapisz przydział</button><button id="powdom">Pokaż domy z bliska</button>';
  $('powmen').value = wyb ?? ter;
  const zmiana = () => {
    const n = $('powmen').value, zdjeci = men.filter(x => x.user_id !== n), jest = men.some(x => x.user_id === n);
    $('powzap').hidden = !zdjeci.length && (jest || !n); const u = $('powuw'); u.hidden = !zdjeci.length;
    u.textContent = zdjeci.length ? imie(zdjeci) + ' straci dostęp do tego powiatu, razem ze swoimi handlowcami. Zapisane statusy i klienci zostają w bazie.' : '';
  };
  $('powmen').onchange = zmiana; zmiana();
  $('powzap').onclick = () => powPrzydziel(p, $('powmen').value);
  $('powdom').onclick = () => { powZamknij(); map.setView(p.sr, ZDOMY); };
  $('powk').classList.add('open'); if (nowa) $('powk').scrollTop = 0;
}
function powZamknij() { powKod = null; $('powk').classList.remove('open'); }
$('powclose').onclick = powZamknij;
// Przydział z karty powiatu: ta sama droga co w „Zespół i tereny” (granica z GUGiK, tabela tereny). Najpierw nowy teren, potem zdjęcie starego,
// żeby przerwa w połowie nie zostawiła powiatu bez nikogo.
async function powPrzydziel(p, uid) {
  const b = $('powzap'), zdjac = powMen(p.t).filter(x => x.user_id !== uid), ma = powMen(p.t).some(x => x.user_id === uid);
  b.disabled = true; b.textContent = 'Zapisuję…'; let blad = '', dodano = false;
  try {
    if (uid && !ma) {
      const g = await fetchBoundary(p.sr[0], p.sr[1], 'powiat');
      if (g.teryt !== p.t) throw new Error('GUGiK oddał granicę innego powiatu (' + g.name + ')');
      const { error } = await sb.from('tereny').insert({ user_id: uid, nazwa: g.name, poly: g.poly, teryt: g.teryt }); if (error) throw error; dodano = true;
    }
    for (const x of zdjac) { const { error } = await sb.from('tereny').delete().eq('id', x.id); if (error) throw error; }
  } catch (e) { blad = e.message || String(e); }
  try { await loadTeam(); } catch (e) {}
  if (blad) msg(dodano ? 'Nowy menedżer ma powiat, ale poprzedniemu nie udało się go odebrać: ' + blad : 'Nie zapisano przydziału: ' + blad, 7000);
  else msg(uid ? powNazwa(p) + ': ' + fullName(USERS[uid]) : powNazwa(p) + ' nie ma teraz menedżera');
  if (powKod === p.t) { powKod = null; powKarta(p.t); if (blad) { $('powmen').value = uid; $('powmen').onchange(); } }   // po błędzie wybór zostaje, można ponowić
}
// Start dyrektora: od razu cała Polska i pasek wyników (użytkownik 23.12). Gdy liczb nie ma w 3 s, mapa zostaje tam, gdzie była.
async function powStart() {
  if (!isAdmin() || !navigator.onLine) return; const z0 = map.getZoom(), c0 = map.getCenter();
  const ok = await Promise.race([Promise.all([powDane(), polaWczytaj()]).then(r => r.every(Boolean)), new Promise(r => setTimeout(() => r(false), 3000))]);
  if (!ok || cur || map.getZoom() !== z0 || map.distance(map.getCenter(), c0) > 1) return;
  map.fitBounds([[49.0, 14.1], [54.9, 24.2]], { paddingTopLeft: gorny(8), animate: false });
}
map.on('moveend', () => { if (started) { powUpd(); terGran(); } });

// ---------- Sprzedaż: Wyniki zespołu, Leady zebrane, Spotkania umówione, Umowy ----------
// Od 23.12 (ux): jedna lista „Klienci” (wszyscy, leady, spotkania, umowy, BZK) i jedno okno „Wyniki” (Moja sprzedaż, Dzień, Zespół).
let dealTab = 'wszyscy', zWynikow = false;
const DEAL_LBL = { wszyscy: 'Wszyscy', lead: 'Leady', spotkanie: 'Spotk.', umowa: 'Umowy', bzk: 'BZK' };
const szefRola = () => !!ME && (ME.rola === 'admin' || ME.rola === 'manager');
// Handlowiec widzi klientów, których prowadzi albo zebrał. Gdy szef zmieni status, autorem statusu jest szef, więc zebranie
// sprawdzamy w historii: ostatni status nadany przez to konto to lead, spotkanie albo umowa (tylko odczyt własnych wpisów).
// Wynik dla domu ważny do jego następnej zmiany i zapamiętany w telefonie (lista działa też bez internetu).
let ZEBR = null, zebrTrwa = false, zebrKiedy = 0;
const zebrKey = () => 'pv_zebr_' + ME.id;
function zebrStan(p) {   // true – zebrane przez to konto, false – nie, undefined – jeszcze nie sprawdzone
  if (!ZEBR || ZEBR.u !== ME.id) { let m = null; try { m = JSON.parse(localStorage.getItem(zebrKey()) || 'null'); } catch (e) {} ZEBR = { u: ME.id, m: m || {} }; }
  const w = ZEBR.m[p.id]; return w && w[0] === p.zmieniono ? w[1] : undefined;
}
const mojWprost = p => owner(p) === ME.id || autor(p) === ME.id;
const zebrBrak = () => !ME || szefRola() ? [] : P.filter(p => DEALS.includes(p.status) && !mojWprost(p) && zebrStan(p) === undefined);
async function zebrSprawdz() {
  if (zebrTrwa || !navigator.onLine || Date.now() - zebrKiedy < 15000) return;   // po nieudanej próbie nie częściej niż co 15 s
  const l = zebrBrak().map(p => [p.id, p.zmieniono]); if (!l.length) return;
  zebrTrwa = true; const u = ME.id; let ok = true;
  try {
    for (let i = 0; i < l.length; i += 100) {
      const cz = l.slice(i, i + 100);
      const { data, error } = await sb.from('historia').select('pin_id,czas,status_po').eq('rodzaj', 'status').eq('user_id', u)
        .in('pin_id', cz.map(x => x[0])).order('czas', { ascending: false }).limit(1000);
      if (error) throw error; if (!ME || ME.id !== u) return;
      const ost = {}; for (const r of data || []) if (!(r.pin_id in ost)) ost[r.pin_id] = DEALS.includes(r.status_po);
      for (const [id, z] of cz) ZEBR.m[id] = [z, !!ost[id]];
    }
    const jest = new Set(P.map(p => p.id)); for (const id in ZEBR.m) if (!jest.has(id)) delete ZEBR.m[id];
    try { localStorage.setItem(zebrKey(), JSON.stringify(ZEBR.m)); } catch (e) {}
  } catch (e) { ok = false; zebrKiedy = Date.now(); } finally { zebrTrwa = false; }
  if (ok) { $('cnt_klienci').textContent = dealLista('wszyscy').length || ''; renderStats(); if ($('deals').classList.contains('open')) fillDeals(); }
}
// Data klienta na liście (23.12, życzenie użytkownika): umowa – wpisana data umowy, reszta – dzień nadania obecnego statusu z historii.
// „zmieniono” się do tego nie nadaje: przesuwa je każda poprawka notatki albo danych. Zastępuje datę tylko, gdy historii nie ma (brak sieci).
let KDAT = null, kdatTrwa = false, kdatKiedy = 0;
const kdatKey = () => 'pv_kdat_' + ME.id;
function kdatMapa() {
  if (!KDAT || KDAT.u !== ME.id) { let m = null; try { m = JSON.parse(localStorage.getItem(kdatKey()) || 'null'); } catch (e) {} KDAT = { u: ME.id, m: m || {} }; }
  return KDAT.m;
}
const kdatWpis = p => { const w = kdatMapa()[p.id]; return w && w[0] === p.zmieniono ? w : null; };
const klCzas = p => new Date((kdatWpis(p) || [])[1] || p.zmieniono);
const klDzien = p => (p.status === 'umowa' && DATAU && p.data_umowy) || ymd(klCzas(p));
const klNajnowsze = (a, b) => klDzien(b).localeCompare(klDzien(a)) || klCzas(b) - klCzas(a);
async function kdatSprawdz() {
  if (!ME || kdatTrwa || !navigator.onLine || Date.now() - kdatKiedy < 15000) return;
  const l = P.filter(p => (DEALS.includes(p.status) || p.status === 'bzk') && !kdatWpis(p)).map(p => [p.id, p.zmieniono, p.status]); if (!l.length) return;
  kdatTrwa = true; const u = ME.id, m = kdatMapa(); let ok = true;
  try {
    for (let i = 0; i < l.length; i += 50) {
      const cz = l.slice(i, i + 50);
      const { data, error } = await sb.from('historia').select('pin_id,czas,status_po').eq('rodzaj', 'status')
        .in('pin_id', cz.map(x => x[0])).order('czas', { ascending: false }).limit(1000);
      if (error) throw error; if (!ME || ME.id !== u) return;
      const ost = {}; for (const r of data || []) if (!(r.pin_id in ost)) ost[r.pin_id] = r;
      for (const [id, z, s] of cz) m[id] = [z, ost[id] && ost[id].status_po === s ? ost[id].czas : null];
    }
    const jest = new Set(P.map(p => p.id)); for (const id in m) if (!jest.has(id)) delete m[id];
    try { localStorage.setItem(kdatKey(), JSON.stringify(m)); } catch (e) {}
  } catch (e) { ok = false; kdatKiedy = Date.now(); } finally { kdatTrwa = false; }
  if (ok && $('deals').classList.contains('open') && dealTab !== 'zespol') fillDeals();
}
const mojKlient = p => !!ME && (mojWprost(p) || zebrStan(p) === true);
const zebral = p => !szefRola() && ME && autor(p) !== ME.id && zebrStan(p) === true ? ME.id : autor(p);   // do napisu „Zebrał(a)”
const maKlienta = p => DEALS.includes(p.status) && (p.status === 'umowa' || p.klient_imie || p.klient_nazwisko || p.klient_telefon);
const pelnyAdres = p => [p.adres ? title(p) : [kodP(p), p.miejscowosc].filter(Boolean).join(' '), p.gmina ? 'gm. ' + p.gmina : ''].filter(Boolean).join(', ');
// handlowiec: tylko swoi; menedżer i administrator: według pola „Osoba”; BZK/BIK zawsze tylko własne
const dealLista = k => !ME ? [] : P.filter(p => k === 'bzk' ? p.status === 'bzk' && autor(p) === ME.id
  : (k === 'wszyscy' ? maKlienta(p) : p.status === k) && (szefRola() ? byWho(p) : mojKlient(p)));
const dealLicz = k => !ME ? 0 : P.filter(p => p.status === k && (szefRola() || mojKlient(p))).length;   // licznik na górze = lista otwierana bez wybranej osoby
function wynTabs(k) {
  const t = [['moje', 'Moja sprzedaż'], ['dzien', 'Dzień'], ...(szefRola() ? [['zespol', 'Zespół']] : [])];
  document.querySelectorAll('.wyntabs').forEach(b => { b.style.gridTemplateColumns = `repeat(${t.length},1fr)`;
    b.innerHTML = t.map(([x, l]) => `<button data-wyn="${x}" class="${x === k ? 'on' : ''}">${l}</button>`).join(''); });
}
document.querySelectorAll('.wyntabs').forEach(b => b.addEventListener('click', e => {
  const x = e.target.closest('[data-wyn]'); if (!x) return;
  if (x.dataset.wyn === 'moje') openMoje(); else if (x.dataset.wyn === 'dzien') openDzien(); else openDeals('zespol');
}));
function openDeals(k) {
  if (k === 'zespol' && !szefRola()) k = 'wszyscy';
  dealTab = k; zWynikow = false; zebrKiedy = 0; zebrSprawdz(); $('dealsq').value = ''; closeSheets(); fillDeals(); $('deals').classList.add('open');
}
// Wyniki: ile różnych domów dana osoba oznaczyła w okresie (z historii), plus skuteczność lejka.
let SCOREP = 'miesiac', SCORE = {};
const PERIODS = { tydzien: 'Ten tydzień', miesiac: 'Ten miesiąc', poprzedni: 'Poprzedni mies.', wszystko: 'Wszystko' };
function periodRange(k) {
  const now = new Date(), d = new Date(now); d.setHours(0, 0, 0, 0);
  if (k === 'tydzien') { d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return [d, new Date(+now + 864e5)]; }
  if (k === 'miesiac') { d.setDate(1); return [d, new Date(+now + 864e5)]; }
  if (k === 'poprzedni') { const a = new Date(d.getFullYear(), d.getMonth() - 1, 1), b = new Date(d.getFullYear(), d.getMonth(), 1); return [a, b]; }
  return [new Date('2000-01-01'), new Date(+now + 864e5)];
}
const pct = (a, b) => b ? Math.round(100 * a / b) + '%' : '–';
function scoreRow(id, label, cls) {
  const ids = id instanceof Set ? [...id] : [id];
  const n = k => ids.reduce((s, u) => s + ((SCORE[u] || {})[k] || 0), 0);
  const who = id instanceof Set ? cls.who : 'u:' + id, L = n('lead'), S = n('spotkanie'), U = n('umowa');
  const conv = L || S ? `<small class="conv">lead→spotk. ${pct(S, L)}, spotk.→umowa ${pct(U, S)}</small>` : '';
  return `<div class="srow ${cls.row || ''}"><button class="nm ${cls.sub ? 'sub' : ''}" data-who="${who}" data-k="lead">${esc(label)}${conv}</button>` +
    DEALS.map(k => { const v = n(k); return `<button class="pill ${v ? '' : 'z'}" style="--c:${STAT[k].color}" data-who="${who}" data-k="${k}" aria-label="${STAT[k].label}: ${v}">${v}</button>`; }).join('') + '</div>';
}
const scoreHead = '<div class="srow head"><span>Osoba</span><span>Leady</span><span>Spotk.</span><span>Umowy</span></div>';
async function fillScore() {
  const per = `<div class="seg per" id="scoreper">${Object.entries(PERIODS).map(([k, v]) => `<button data-per="${k}" class="${k === SCOREP ? 'on' : ''}">${v}</button>`).join('')}</div>`;
  const [od, doo] = periodRange(SCOREP);
  try {
    const { data, error } = await sb.rpc('pv_wyniki', { p_od: od.toISOString(), p_do: doo.toISOString() });
    if (error) throw error; SCORE = {};
    for (const r of data) (SCORE[r.user_id] = SCORE[r.user_id] || {})[r.status] = Number(r.n);
  } catch (e) { $('dealsul').innerHTML = `<li style="list-style:none">${per}<div class="empty">Wyniki są dostępne z internetem.</div></li>`; return; }
  if (dealTab !== 'zespol') return;
  let h = per;
  const card = (m, title, sub) => {
    const team = teamOf(m.id), ids = new Set([m.id, ...team.map(u => u.id)]);
    return `<div class="score"><div class="sh">${esc(title)}<small>${sub}</small></div>${scoreHead}` +
      scoreRow(ids, 'Razem', { row: 'tot', who: 't:' + m.id }) +
      scoreRow(m.id, m.id === ME.id ? 'Ja' : 'Osobiście', {}) +
      team.map(u => scoreRow(u.id, fullName(u), { sub: 1 })).join('') + '</div>';
  };
  if (isAdmin()) {
    const all = Object.values(USERS);
    for (const m of all.filter(u => u.rola === 'manager').sort(byName)) h += card(m, fullName(m), teamOf(m.id).length + ' handl.');
    const loose = all.filter(u => u.rola === 'handlowiec' && !u.manager_id).sort(byName);
    if (loose.length) h += `<div class="score"><div class="sh">Bez menedżera</div>${scoreHead}${loose.map(u => scoreRow(u.id, fullName(u), {})).join('')}</div>`;
    h += `<div class="score"><div class="sh">Administratorzy</div>${scoreHead}${all.filter(u => u.rola === 'admin').sort(byName).map(u => scoreRow(u.id, fullName(u), {})).join('')}</div>`;
  } else h += card(ME, 'Twój zespół', teamOf(ME.id).length + ' handl.');
  $('dealssub').textContent = 'Ile domów każdy oznaczył w okresie. Stuknij liczbę, by zobaczyć obecną listę tej osoby.';
  $('dealsul').innerHTML = `<li style="list-style:none">${h}</li>`;
}
function fillDeals() {
  const q = $('dealsq').value.trim().toLowerCase(), zesp = dealTab === 'zespol';
  $('dealstit').textContent = zesp ? 'Wyniki' : 'Klienci';
  $('dealswyn').hidden = !zesp; $('dealtabs').hidden = $('dealsszr').hidden = zesp; $('dealsback').hidden = zesp || !zWynikow;
  $('dealswho').innerHTML = zesp ? '' : whoSelect();
  if (zesp) { wynTabs('zespol'); fillScore(); return; }
  const tabs = Object.keys(DEAL_LBL);
  $('dealtabs').style.gridTemplateColumns = `repeat(${tabs.length},1fr)`;
  $('dealtabs').innerHTML = tabs.map(k => `<button data-k="${k}" class="${k === dealTab ? 'on' : ''}">${DEAL_LBL[k]} <b>${dealLista(k).length}</b></button>`).join('');
  kdatSprawdz();
  let list = dealLista(dealTab);
  if (q) list = list.filter(p => [clientName(p), pelnyAdres(p), title(p), p.klient_telefon, p.produkt, p.notatka].join(' ').toLowerCase().includes(q));
  list.sort(dealTab === 'spotkanie'
    ? (a, b) => (a.termin ? 0 : 1) - (b.termin ? 0 : 1) || String(a.termin || '').localeCompare(String(b.termin || '')) || String(b.zmieniono).localeCompare(String(a.zmieniono))
    : klNajnowsze);
  // handlowiec: na mapie są też pinezki klientów kolegów – lista mówi, dlaczego ich tu nie ma
  const obcy = szefRola() || dealTab === 'bzk' ? [] : P.filter(p => (dealTab === 'wszyscy' ? maKlienta(p) : p.status === dealTab) && !mojKlient(p));
  const nspr = obcy.filter(p => zebrStan(p) === undefined).length, inni = obcy.length - nspr;
  const tylko = szefRola() || dealTab === 'bzk' ? '' : 'Tylko Twoi klienci.' + (inni ? ` Klienci innych osób na tym terenie: ${inni}.` : '') +
    (nspr ? navigator.onLine && !zebrKiedy ? ' Sprawdzam jeszcze: ' + nspr + '.' : ` Do sprawdzenia, gdy wróci internet: ${nspr}.` : '') + ' ';
  const filtr = cechyAkt().length ? ' Lista pomija filtr cech domu.' : '';
  $('dealssub').textContent = tylko + (dealTab === 'spotkanie' ? 'Najbliższe terminy na górze' : dealTab === 'bzk' ? 'BZK/BIK: tylko Twoje, najnowsze na górze' : 'Najnowsze na górze') + filtr;
  $('dealsul').innerHTML = list.map(p => {
    const um = p.status === 'umowa';
    const info = [dealTab === 'wszyscy' ? STAT[p.status].label : '', um && p.produkt ? 'Produkt: ' + p.produkt : '', umBezDaty(p) ? 'Data umowy do sprawdzenia' : '', p.status === 'spotkanie' && p.termin ? 'Spotkanie: ' + fmtWhen(p.termin) : '', p.klient_telefon ? 'Tel. ' + p.klient_telefon : '', p.notatka || ''].filter(Boolean);
    return `<li class="deal" data-id="${esc(p.id)}">` +
      `<div class="d1"><span class="dot" style="background:${STAT[p.status].color}"></span><b>${esc(clientName(p) || 'Brak danych klienta')}</b><small>${esc(new Date(klDzien(p) + 'T12:00:00').toLocaleDateString('pl-PL'))}</small></div>` +
      `<div class="d2">${esc(title(p))}${p.gmina ? ', gm. ' + esc(p.gmina) : ''}</div>` +
      (info.length ? `<div class="d3">${info.map(esc).join('<br>')}</div>` : '') +
      `<div class="d4"><small>${zebral(p) ? 'Zebrał(a): ' + esc(uname(zebral(p))) : ''}${p.przypisany && p.przypisany !== zebral(p) ? '<br>Prowadzi: ' + esc(uname(p.przypisany)) : ''}</small>` +
      (p.klient_telefon ? `<a class="go call" href="tel:${esc(digits(p.klient_telefon))}">${ic('phone')}Zadzwoń</a>` : '') +
      `<a class="go" href="${navUrl(p)}" target="_blank" rel="noopener">${ic('nav')}Jedź</a></div></li>`;
  }).join('') || `<li class="empty">${q ? 'Nic nie pasuje do wyszukiwania.' : obcy.length ? 'Nie masz tu swoich klientów.' + (inni ? ' Domy z tym statusem na mapie należą do innych osób.' : '') : dealTab === 'wszyscy' ? 'Brak spisanych klientów. Pojawią się tu, gdy zapiszesz lead, spotkanie albo umowę.' : 'Nie ma jeszcze domów ze statusem „' + STAT[dealTab].label + '”. Pojawią się tu same, gdy ktoś nada ten status.'}</li>`;
}
$('klientbtn').onclick = () => openDeals('wszyscy');
$('dealsback').onclick = () => openDeals('zespol');
$('dealtabs').addEventListener('click', e => { const b = e.target.closest('[data-k]'); if (b) { dealTab = b.dataset.k; fillDeals(); } });
$('dealsul').addEventListener('click', e => {
  const pb = e.target.closest('[data-per]'); if (pb) { e.stopPropagation(); SCOREP = pb.dataset.per; fillScore(); return; }
  const b = e.target.closest('button[data-who]'); if (!b) return; e.stopPropagation();
  WHO = b.dataset.who; dealTab = b.dataset.k; zWynikow = true; $('dealsq').value = ''; fillDeals(); $('dealsul').scrollTop = 0;
}, true);
$('dealsq').addEventListener('input', fillDeals);
$('dealsclose').onclick = () => $('deals').classList.remove('open');
$('dealscsv').onclick = () => {
  if (!isAdmin()) return;
  const rows = P.filter(p => DEALS.includes(p.status) && byWho(p)).sort((a, b) => String(b.zmieniono).localeCompare(String(a.zmieniono)));
  if (!rows.length) { msg('Nie ma czego eksportować przy obecnym filtrze.'); return; }
  const dt = t => { if (!t) return ''; const d = new Date(t); const z = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`; };
  const mgr = id => { const u = USERS[id]; return u && u.rola === 'handlowiec' && u.manager_id ? fullName(USERS[u.manager_id]) : u && u.rola === 'manager' ? fullName(u) : ''; };
  const head = ['Status', 'Ostatnia zmiana', 'Imię', 'Nazwisko', 'Telefon', 'Produkt', 'Data umowy', 'Termin spotkania', 'Notatka', 'Adres', 'Kod pocztowy', 'Miejscowość', 'Gmina', 'Powiat',
    'Zebrał(a)', 'Prowadzi', 'Menedżer', 'Szerokość', 'Długość', 'Mapa'];
  const data = rows.map(p => [STAT[p.status].label, dt(p.zmieniono), p.klient_imie, p.klient_nazwisko, p.klient_telefon, p.produkt, p.status === 'umowa' ? p.data_umowy || '' : '', dt(p.termin), p.notatka,
    p.adres, kodP(p), p.miejscowosc, p.gmina, p.obszar, uname(autor(p)), p.przypisany ? uname(p.przypisany) : uname(autor(p)), mgr(owner(p)), p.lat, p.lon,
    `https://www.google.com/maps/search/?api=1&query=${p.lat},${p.lon}`]);
  const cell = v => { const t = String(v ?? '').replace(/\r?\n/g, ' '); return /[";]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
  const csv = '\ufeff' + [head, ...data].map(r => r.map(cell).join(';')).join('\r\n');
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
  a.download = 'sprzedaz_' + new Date().toISOString().slice(0, 10) + '.csv'; document.body.appendChild(a); a.click(); a.remove();
  msg('Pobrano ' + rows.length + ' wierszy. Plik otworzysz w Excelu.', 4000);
};

// ---------- Zgłoszenia ze strony bazantd2d.pl (1.01.2027), tylko administrator ----------
// Tabela lista_oczekujacych (sql/19): odczyt i usuwanie pilnuje baza (RLS: administrator). Dane osób z formularza nie zapisują się w telefonie:
// pobierane po otwarciu okna, po zamknięciu znikają. „Nowe” = nowsze niż ostatnio obejrzane na tym telefonie (w pamięci tylko numer zgłoszenia).
const ZGL = { l: [], n: 0, stare: 0, stareId: [], od: 0, nr: 0 }, ZGL_ILE = 300, zglKl = () => 'pv_zgl_' + ME.id;
const zglWidz = () => { try { return Number(localStorage.getItem(zglKl())) || 0; } catch (e) { return 0; } };
const zglGranica = () => { const d = new Date(), dz = d.getDate(); d.setMonth(d.getMonth() - 24); if (d.getDate() !== dz) d.setDate(0); return d.toISOString(); };   // 29.02 → 28.02, nie 1.03 (byłoby o dzień za wcześnie)
const zglIle = n => n + ' ' + (n === 1 ? 'zgłoszenie' : n % 10 > 1 && n % 10 < 5 && (n % 100 < 12 || n % 100 > 14) ? 'zgłoszenia' : 'zgłoszeń');
async function zglLicz() {   // liczba nowych w menu: jedno małe zapytanie przy otwarciu menu, bez danych osób
  if (!isAdmin()) return; const u = ME.id;
  try { const { count, error } = await sb.from('lista_oczekujacych').select('id', { count: 'exact', head: true }).gt('id', zglWidz()); if (!error && ME && ME.id === u) $('cnt_zgl').textContent = count ? 'nowe: ' + count : ''; } catch (e) {}
}
$('menubtn').addEventListener('click', () => { if ($('panel').classList.contains('open')) zglLicz(); });
async function openZgl() {
  if (!isAdmin()) return;
  closeSheets(); ZGL.l = []; ZGL.od = zglWidz(); $('zglsub').textContent = ''; $('zglstare').hidden = true; $('zglbody').innerHTML = '<div class="empty">Wczytuję…</div>'; $('zgl').classList.add('open');
  await zglWczytaj();
}
async function zglWczytaj() {
  const nr = ++ZGL.nr, t = () => sb.from('lista_oczekujacych');
  try {
    const [a, b] = await Promise.all([t().select('id,utworzono,typ,email,imie,firma,telefon,liczba_handlowcow,regiony', { count: 'exact' }).order('id', { ascending: false }).limit(ZGL_ILE),
      t().select('id', { count: 'exact' }).lt('utworzono', zglGranica()).order('id').limit(ZGL_ILE)]);
    if (a.error || b.error) throw a.error || b.error;
    if (nr !== ZGL.nr || !$('zgl').classList.contains('open')) return;
    ZGL.l = a.data; ZGL.n = a.count ?? a.data.length; ZGL.stareId = b.data.map(x => x.id); ZGL.stare = b.count ?? b.data.length; zglFill();
    if (a.data.length) { try { localStorage.setItem(zglKl(), Math.max(zglWidz(), a.data[0].id)); } catch (e) {} } $('cnt_zgl').textContent = '';
  } catch (e) { if (nr === ZGL.nr && !ZGL.l.length) $('zglbody').innerHTML = '<div class="empty">Nie udało się wczytać zgłoszeń. Sprawdź internet i otwórz okno jeszcze raz.</div>'; }
}
function zglFill() {
  const nowe = ZGL.l.filter(x => x.id > ZGL.od).length;
  $('zglsub').textContent = zglIle(ZGL.n) + (nowe ? ', nowe: ' + nowe : '') + (ZGL.n > ZGL.l.length ? `. Widać ${ZGL.l.length} najnowszych` : '');
  $('zglstare').hidden = !ZGL.stare; $('zglstare').innerHTML = ZGL.stare ? `<button data-zs>Usuń starsze niż 24 miesiące (${ZGL.stare})</button>` : '';
  $('zglbody').innerHTML = ZGL.l.map(x => `<div class="zk" data-zid="${Number(x.id)}"><div class="z1">${x.id > ZGL.od ? '<span class="znowe">Nowe</span>' : ''}<b>${esc(x.firma || x.imie || x.email)}</b><small>${esc(new Date(x.utworzono).toLocaleString('pl-PL', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }))}</small></div>` +
    `<div class="z2">${x.typ === 'instalator' ? 'Firma instalacyjna' : 'Struktura sprzedaży'}${x.firma && x.imie ? ' · ' + esc(x.imie) : ''}${x.liczba_handlowcow ? ' · handlowców: ' + esc(x.liczba_handlowcow) : ''}</div>` +
    `<div class="z3">${esc(x.email)}${x.telefon ? ' · ' + esc(x.telefon) : ''}${x.regiony && x.regiony.length ? '<br>' + esc(x.regiony.join(', ')) : ''}</div>` +
    `<div class="z4">${x.telefon ? `<a class="go call" href="tel:${x.telefon[0] === '+' ? '+' : ''}${digits(x.telefon)}">${ic('phone')}Zadzwoń</a>` : ''}<a class="go" href="mailto:${encodeURIComponent(x.email).replace('%40', '@')}">Napisz e-mail</a><button class="zusun" data-zu>Usuń</button></div></div>`).join('') ||
    '<div class="empty">Nie ma jeszcze żadnych zgłoszeń.</div>';
}
async function zglUsun(filtr) {   // filtr dokłada warunek; bez niego nic nie usuwamy
  try { const { data, error } = await filtr(sb.from('lista_oczekujacych').delete()).select('id'); if (error) throw error;
    msg(data.length ? 'Usunięto ' + zglIle(data.length) + '.' : 'Tego zgłoszenia już nie ma.', 3000);
  } catch (e) { msg('Nie udało się usunąć. Sprawdź internet i spróbuj jeszcze raz.', 4000); return; }
  if ($('zgl').classList.contains('open')) await zglWczytaj();
}
$('zglbtn').onclick = openZgl;
$('zglclose').onclick = () => { $('zgl').classList.remove('open'); };
new MutationObserver(() => { if (!$('zgl').classList.contains('open')) { ZGL.nr++; ZGL.l = []; $('zglbody').innerHTML = ''; } }).observe($('zgl'), { attributes: true, attributeFilter: ['class'] });
$('zglbody').addEventListener('click', async e => {
  const b = e.target.closest('[data-zu]'), id = b && Number(b.closest('[data-zid]').dataset.zid), x = b && ZGL.l.find(y => y.id === id); if (!x) return;
  const inne = ZGL.l.filter(y => y.email === x.email && y.id !== id).length;
  if (await pytaj('Usunąć to zgłoszenie?', (x.firma || x.imie || x.email) + '. Tego nie da się cofnąć.' + (inne ? ` Z tego adresu e-mail jest jeszcze ${zglIle(inne)}.` : ''), 'Tak, usuń')) zglUsun(q => q.eq('id', id));
});
$('zglstare').addEventListener('click', async e => {
  const ids = ZGL.stareId.slice(); if (!e.target.closest('[data-zs]') || !ids.length) return;   // usuwamy dokładnie te, o które pytamy; więcej niż 300 – na raty
  if (await pytaj('Usunąć stare zgłoszenia?', zglIle(ids.length) + ' sprzed ponad 24 miesięcy. Tego nie da się cofnąć.', 'Tak, usuń')) zglUsun(q => q.in('id', ids));
});

// ---------- Moja sprzedaż: prywatna statystyka umów (zlecenie 17.12.2026; baza: sql/21_moja_sprzedaz.sql) ----------
// Każde konto widzi TYLKO swoje wpisy (RLS user_id = auth.uid(), także administrator). Dane pobierane dopiero po
// otwarciu zakładki (12 ostatnich miesięcy, kilka kB), nie przy starcie i nie przy przesuwaniu mapy. Bez internetu:
// ostatni stan z pamięci telefonu, nowe/zmienione/usunięte wpisy czekają w kolejce i wysyłają się same (id nadaje telefon,
// więc ponowne wysłanie nie tworzy duplikatu). Pamięć podręczna kasowana przy wylogowaniu; kolejka zostaje (niewysłane umowy).
const PROD = { pv: 'Instalacja PV', magazyn: 'Magazyn energii', pv_me: 'Instalacja PV + magazyn', pompa: 'Pompa ciepła', inne: 'Inne', brak: 'Bez wpisanego produktu' };
// Od 17.12 (życzenie użytkownika): umowy liczą się SAME z domów oznaczonych statusem „Umowa” przez to konto (pins.autor_statusu),
// dzień z pola „Data umowy” (pins.data_umowy, 23.12), a bez niego data i godzina z historii (chwila nadania statusu), produkt z pola „Sprzedany produkt” (tekst – rozpoznawany po słowach).
// Ręczne dopisywanie umów (tabela moje_umowy) i „skuteczność” były wyłączone flagami od 17.12 – kod usunięty 21.12 (historia w git).
function produktKlasa(t) {
  const s = ' ' + String(t || '').toLowerCase().replace(/[^a-ząćęłńóśźż0-9.]+/g, ' ') + ' ';
  if (!s.trim()) return 'brak';
  const me = /magazyn|bater|akumul| me |kwh(?!p)/.test(s), pv = / pv |fotowolt|kwp|panel/.test(s), pc = /pomp| pc /.test(s);
  return me && pv ? 'pv_me' : me ? 'magazyn' : pv ? 'pv' : pc ? 'pompa' : 'inne';
}
const MIES = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień'];
const MIES_D = ['styczniu', 'lutym', 'marcu', 'kwietniu', 'maju', 'czerwcu', 'lipcu', 'sierpniu', 'wrześniu', 'październiku', 'listopadzie', 'grudniu'];
const MIES_K = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru'];
let MOJE = { cele: {}, hist: {}, ok: false }, MQ = [], mojeMies = null, mojeForm = null;   // MQ – kolejka zapisów bez internetu (cele)
// Cele (26.12, sql/34): osobno na każdy miesiąc („2026-12”) i na cały rok („2027”); MOJE.cele = { okres: liczba umów }; „dzien” = ile domów odwiedzić dziennie
const okrM = (y, m) => y + '-' + String(m + 1).padStart(2, '0'), wielka = t => t.charAt(0).toUpperCase() + t.slice(1);
const celNa = o => Number((MOJE.cele || {})[o]) || 0;
const mKey = () => 'pv_moje_' + (ME && ME.id), mQKey = () => 'pv_moje_q_' + (ME && ME.id);
const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const mOd = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth() - 11, 1); };   // początek okna 12 miesięcy
const zl = v => Math.round(v).toLocaleString('pl-PL') + ' zł';
const umowWord = n => n === 1 ? 'umowa' : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? 'umowy' : 'umów';
const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
  const r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16); }));
function mojeLoadLocal() {
  try { const c = JSON.parse(localStorage.getItem(mKey()) || 'null'); if (c) MOJE = { ...MOJE, ...c }; } catch (e) {}
  try { MQ = JSON.parse(localStorage.getItem(mQKey()) || '[]'); } catch (e) { MQ = []; }
  // niewysłany cel z wersji sprzed 26.12 (jeden, ten sam co miesiąc) = cel na bieżący miesiąc
  MQ = MQ.map(o => { if (o.op !== 'cel') return o; const d = new Date(); return { op: 'cele', v: { [okrM(d.getFullYear(), d.getMonth())]: o.cel && o.cel.umowy || null } }; });
}
function mojeSaveLocal() {
  try { localStorage.setItem(mKey(), JSON.stringify({ cele: MOJE.cele, hist: MOJE.hist })); } catch (e) {}
  try { if (MQ.length) localStorage.setItem(mQKey(), JSON.stringify(MQ)); else localStorage.removeItem(mQKey()); } catch (e) {}
}
function mojeSync() {   // jedna wysyłka naraz (zdarzenie „online” bywa podwójne)
  if (!mojeSync.p) mojeSync.p = mojeSyncRaz().finally(() => { mojeSync.p = null; });
  return mojeSync.p;
}
async function mojeSyncRaz() {   // wysyła kolejkę po kolei; błąd sieci = zostaje na później, błąd danych = wpis odrzucony
  while (MQ.length) {
    const o = MQ[0]; let r;
    try {
      // 'up' / 'del' – ręczne wpisy umów czekające w telefonie od wersji sprzed 17.12; wysyłamy je, żeby nie przepadły
      if (o.op === 'up') { const { _wait, ...row } = o.row; r = await sb.from('moje_umowy').upsert(row); }
      else if (o.op === 'del') r = await sb.from('moje_umowy').delete().eq('id', o.id);
      else if (o.op === 'cele') r = await sb.from('moje_cele').upsert(Object.entries(o.v).map(([okres, umowy]) => ({ user_id: ME.id, okres, umowy })));
    } catch (e) { return false; }
    if (!r) { MQ.shift(); mojeSaveLocal(); continue; }   // nieznany wpis kolejki – pomijamy
    if (r.error) {
      if (!r.status || r.status >= 500 || r.status === 404 || /fetch|network/i.test(r.error.message || '')) return false;   // 404 – tabela jeszcze nie włączona: czeka
      zapiszBlad('moja sprzedaż – odrzucony zapis', r.error.message); msg('Nie udało się zapisać wpisu: ' + r.error.message, 5000);
    }
    MQ.shift(); mojeSaveLocal();
  }
  return true;
}
async function mojeFetch() {
  if (!(await mojeSync())) return 'siec';
  try {
    const [c, hi] = await Promise.all([
      sb.from('moje_cele').select('okres,umowy').eq('user_id', ME.id),
      // chwila nadania statusu „Umowa” przez to konto (tylko własne wpisy; kilkadziesiąt bajtów na umowę)
      sb.from('historia').select('pin_id,czas').eq('rodzaj', 'status').eq('status_po', 'umowa').eq('user_id', ME.id)
        .order('czas', { ascending: false }).limit(5000)]);
    MOJE.bezCeli = !!c.error && /^(PGRST205|42P01)$/.test(c.error.code || '');   // baza bez tabeli celów: same umowy, bez celów
    if (c.error && !MOJE.bezCeli) throw c.error;
    if (!c.error) MOJE.cele = Object.fromEntries((c.data || []).filter(x => x.umowy).map(x => [x.okres, x.umowy]));
    MOJE.ok = true;
    if (!hi.error) { MOJE.hist = {}; for (const r of hi.data || []) if (!MOJE.hist[r.pin_id]) MOJE.hist[r.pin_id] = r.czas; }
    mojeSaveLocal(); celPokaz(); celNowsze(); return 'ok';
  } catch (e) {
    return 'siec';
  }
}
async function openMoje() {
  closeSheets(); mojeLoadLocal(); mojeForm = null; if (!mojeMies) { const d = new Date(); mojeMies = [d.getFullYear(), d.getMonth()]; }
  wynTabs('moje'); $('moje').classList.add('open'); fillMoje(MOJE.ok ? '' : 'Wczytuję…');
  const r = await mojeFetch();
  if ($('moje').classList.contains('open') && !mojeForm)
    fillMoje(r === 'siec' ? 'Bez internetu – pokazuję ostatnio zapisany stan.' : '');
}
function mStat(y, m, list) {
  const k = y + '-' + String(m + 1).padStart(2, '0'), u = list.filter(x => x.data.startsWith(k));
  return { k, u, n: u.length, zl: u.reduce((s, x) => s + (Number(x.wartosc) || 0), 0), zlN: u.filter(x => x.wartosc != null).length };
}
function mChart(list, sel) {   // 12 słupków: liczba umów w miesiącu; wybrany miesiąc ciemny z liczbą, kreska = cel tego miesiąca
  const od = mOd(), W = 360, H = 132, top = 18, bot = 22, gap = 6, bw = (W - gap * 11) / 12, ms = [];
  for (let i = 0; i < 12; i++) { const d = new Date(od.getFullYear(), od.getMonth() + i, 1); ms.push({ y: d.getFullYear(), m: d.getMonth(), ...mStat(d.getFullYear(), d.getMonth(), list) }); }
  const max = Math.max(1, ...ms.map(x => Math.max(x.n, celNa(x.k)))), sc = (H - top - bot) / max;
  let s = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Umowy w ostatnich 12 miesiącach">`;
  s += `<line x1="0" x2="${W}" y1="${H - bot}" y2="${H - bot}" stroke="#dde3ea" stroke-width="1"/>`;
  ms.forEach((x, i) => {
    const X = i * (bw + gap), h = x.n * sc, y = H - bot - h, on = x.y === sel[0] && x.m === sel[1], r = Math.min(4, bw / 2, h);
    if (h > 0) s += `<path d="M${X} ${H - bot}V${y + r}Q${X} ${y} ${X + r} ${y}H${X + bw - r}Q${X + bw} ${y} ${X + bw} ${y + r}V${H - bot}Z" fill="${on ? '#172033' : '#a3adbb'}"/>`;
    if (on) s += `<text x="${X + bw / 2}" y="${y - 5}" text-anchor="middle" font-size="12" font-weight="800" fill="#172033">${x.n}</text>`;
    const cel = celNa(x.k), cy = H - bot - cel * sc;
    if (cel) s += `<line x1="${X - 1}" x2="${X + bw + 1}" y1="${cy}" y2="${cy}" stroke="#16a34a" stroke-width="2.5" stroke-linecap="round"/>`;
    s += `<text x="${X + bw / 2}" y="${H - 7}" text-anchor="middle" font-size="10" fill="${on ? '#172033' : '#5b6678'}" font-weight="${on ? 800 : 500}">${MIES_K[x.m]}</text>`;
    s += `<rect x="${X - gap / 2}" y="0" width="${bw + gap}" height="${H}" fill="transparent" data-ym="${x.y}-${x.m}"><title>${MIES[x.m]} ${x.y}: ${x.n} ${umowWord(x.n)}${x.zl ? ', ' + zl(x.zl) : ''}</title></rect>`;
  });
  return s + '</svg>';
}
function mMoc(u) {   // „3,6 kWp · 20 kWh” – suma mocy PV i magazynów z listy umów
  const kwp = u.reduce((a, x) => a + (x.kwp || 0), 0), kwh = u.reduce((a, x) => a + (x.kwh || 0), 0);
  return [kwp ? fmtMoc(kwp) + ' kWp' : '', kwh ? fmtMoc(kwh) + ' kWh' : ''].filter(Boolean).join(' · ');
}
function mojeAuto() {   // moje umowy z mapy: domy ze statusem „Umowa”, które oznaczyło to konto
  if (!ME) return [];
  return P.filter(p => p.status === 'umowa' && autor(p) === ME.id).map(p => {
    const t = MOJE.hist[p.id] || p.zmieniono, d = new Date(t);
    const q = produktParse(p.produkt);
    const du = DATAU && p.data_umowy;
    return { id: 'pin:' + p.id, pin: p.id, data: du || ymd(d), wpisana: !!du, czas: t, produkt: q.r, kwp: q.kwp, kwh: q.kwh, opis: p.produkt || '',
      adres: [clientName(p), title(p)].filter(Boolean).join(', '), wartosc: null, auto: 1 };
  });
}
function fillMoje(info) {
  const list = mojeAuto().sort((a, b) => b.data.localeCompare(a.data) || String(b.czas || '').localeCompare(String(a.czas || ''))), [y, m] = mojeMies, now = new Date(), biez = y === now.getFullYear() && m === now.getMonth();
  const cur = mStat(y, m, list), pd = new Date(y, m - 1, 1), prev = mStat(pd.getFullYear(), pd.getMonth(), list);
  const od = mOd(), pierwszy = y === od.getFullYear() && m === od.getMonth();
  $('mojesub').textContent = info || 'Liczona sama z Twoich umów na mapie · widzisz ją tylko Ty' + (MQ.length ? ' · ' + MQ.length + ' czeka na wysłanie' : '');
  if (mojeForm) { mFormHtml(); return; }
  let h = `<div class="mk mhero"><div class="mm"><button data-mm="-1" ${pierwszy ? 'disabled' : ''} aria-label="Poprzedni miesiąc">${ic('back')}</button>` +
    `<span>${MIES[m].charAt(0).toUpperCase() + MIES[m].slice(1)} ${y}${biez ? ' (ten miesiąc)' : ''}</span>` +
    `<button data-mm="1" ${biez ? 'disabled' : ''} aria-label="Następny miesiąc">${ic('next')}</button></div>` +
    `<div class="big"><b>${cur.n}</b><span>${umowWord(cur.n)}</span></div>` +
    (cur.zlN ? `<div class="zl">${zl(cur.zl)}</div>` : '');
  const d = cur.n - prev.n;
  h += `<div class="vs">W ${MIES_D[pd.getMonth()]}: ${prev.n} ${umowWord(prev.n)}${prev.zlN ? ', ' + zl(prev.zl) : ''}` +
    (d > 0 ? ` · <span class="up">▲ ${d} więcej</span>` : d < 0 ? ` · <span class="dn">▼ ${-d} mniej</span>` : prev.n ? ' · tyle samo' : '') + '</div>';
  const cel = celNa(okrM(y, m));
  if (cel) h += celPas(cur.n, cel, 'Cel na ' + MIES[m]);
  if (biez && cel) {
    const dni = new Date(y, m + 1, 0).getDate() - now.getDate(), brak = cel - cur.n;
    h += brak <= 0 ? '<div class="mmot ok">Cel na ten miesiąc osiągnięty. Brawo!</div>'
      : `<div class="mmot">Do celu brakuje ${brak + ' ' + (brak === 1 ? 'umowy' : 'umów')}` +
        ` – ${dni === 0 ? 'to ostatni dzień miesiąca' : 'zostało ' + dni + (dni === 1 ? ' dzień' : ' dni')}.</div>`;
  }
  const best = (() => { let b = null; for (let i = 0; i < 12; i++) { const q = new Date(od.getFullYear(), od.getMonth() + i, 1), s = mStat(q.getFullYear(), q.getMonth(), list);
    if (s.n && (!b || s.n > b.n)) b = { ...s, m: q.getMonth(), y: q.getFullYear() }; } return b; })();
  if (best && best.n > 1) h += `<div class="vs">Najlepszy miesiąc w ostatnim roku: ${MIES[best.m]} ${best.y} – ${best.n} ${umowWord(best.n)}.</div>`;
  h += '</div>' + vizHtml(y, m) + celRokHtml(list, y, m);
  if (cur.n) {
    h += '<div class="mk"><h3>Produkty</h3>';
    for (const k of Object.keys(PROD)) { const u = cur.u.filter(x => x.produkt === k); if (!u.length) continue;
      h += `<div class="mprod"><span>${PROD[k]}</span><b>${u.length}</b><small>${mMoc(u)}</small></div>`; }
    const mcAll = mMoc(cur.u); if (mcAll) h += `<div class="mprod msum"><span>Moc razem</span><small>${mcAll}</small></div>`;
    h += '</div>';
  }
  h += `<div class="mk mchart"><h3>Ostatnie 12 miesięcy – liczba umów</h3>${mChart(list, mojeMies)}<div class="cap">Stuknij słupek, by zobaczyć ten miesiąc.${Object.keys(MOJE.cele).some(o => /-/.test(o)) ? ' Zielona kreska to cel.' : ''}</div></div>`;
  h += `<div class="mk"><h3>Umowy – ${MIES[m]} ${y}</h3>` + (cur.u.length ? cur.u.map(u => {
    const dd = new Date(u.data + 'T12:00:00'), g = new Date(u.czas).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
    return `<div class="mrow" data-pin="${esc(u.pin)}"><div class="d"><b>${dd.getDate()}</b>${MIES_K[dd.getMonth()]}${u.wpisana ? '' : '<br>' + g}</div>` +
      `<div class="c">${PROD[u.produkt]}<small>${esc([u.opis, u.adres].filter(Boolean).join(' · '))}</small>${DATAU && !u.wpisana ? '<small class="dspr">data do sprawdzenia</small>' : ''}</div><div class="v">${ic('next')}</div></div>`; }).join('')
    : '<div class="mempty">Brak umów w tym miesiącu. Umowa policzy się sama, gdy oznaczysz dom statusem „Umowa”.</div>') + '</div>';
  $('mojebody').innerHTML = h;
}
// ---------- Cele: miesiąc i rok (życzenie użytkownika 26.12.2026) ----------
const celPas = (n, c, lbl) => { const p = Math.min(100, Math.floor(100 * n / c));
  return `<div class="mbar ${n >= c ? 'ok' : ''}"><div class="l"><span>${lbl}: ${n} z ${c}</span><small>${p}%</small></div><div class="t"><i style="width:${p}%"></i></div></div>`; };
const wOkresie = (list, o) => list.filter(x => x.data.startsWith(o)).length;
function celRokHtml(list, y, m) {   // karta roku pod wybranym miesiącem i wejście do ustawiania celów
  if (MOJE.bezCeli) return '';
  const now = new Date(), Y = now.getFullYear(), n = wOkresie(list, String(y)), c = celNa(String(y)), nast = new Date(Y, now.getMonth() + 1, 1);
  let h = `<div class="mk mrok"><h3>Rok ${y}</h3>`;
  if (c) {
    h += celPas(n, c, 'Cel na rok');
    const ile = 12 - now.getMonth(), brak = c - n;
    if (y === Y) h += brak <= 0 ? '<div class="mmot ok">Cel na ten rok osiągnięty. Brawo!</div>'
      : `<div class="mmot">Do celu brakuje ${brak} ${brak === 1 ? 'umowy' : 'umów'}${ile > 1 ? ', czyli ok. ' + Math.ceil(brak / ile) + ' na miesiąc' : ''}.</div>`;
  } else h += `<div class="vs"><b>${n}</b> ${umowWord(n)}, cel na ten rok nieustawiony.</div>`;
  const dalej = [celNa(okrM(nast.getFullYear(), nast.getMonth())) ? `${MIES[nast.getMonth()]}: ${celNa(okrM(nast.getFullYear(), nast.getMonth()))}` : '', celNa(String(Y + 1)) ? `rok ${Y + 1}: ${celNa(String(Y + 1))}` : ''].filter(Boolean);
  if (y === Y && dalej.length) h += `<div class="vs">Następne cele: ${dalej.join(' · ')}</div>`;
  return h + '<button type="button" class="celust" id="mcelbtn">Ustaw cele</button></div>';
}
// Postęp widoczny bez wchodzenia w „Wyniki”: pasek na górze menu i pasek w nagłówku mapy. Oba otwierają „Wyniki”.
function celPokaz() {
  const k = $('celmenu'), d = new Date(), Y = d.getFullYear(), M = d.getMonth();
  const wiem = !!ME && !MOJE.bezCeli && (MOJE.ok || Object.keys(MOJE.cele || {}).length > 0), cm = wiem ? celNa(okrM(Y, M)) : 0, cr = wiem ? celNa(String(Y)) : 0;
  vizLok(); vizPlan();
  const list = cm || cr ? mojeAuto() : [], n = wOkresie(list, okrM(Y, M)), nr = wOkresie(list, String(Y)), pn = poniedz(d), cd = wiem ? celNa('dzien') : 0, vd = vizIle(ymd(d));
  const viz = ME && VIZ.pelne ? cd ? celPas(vd, cd, 'Domy dziś') : `<span class="celviz">Odwiedzone domy: <b>dziś ${vd}</b> · tydzień ${vizSuma(dniOd(pn, dodajDni(pn, 6)))}</span>` : '';
  k.innerHTML = (cm ? celPas(n, cm, 'Umowy: ' + MIES[M]) : wiem ? `<span class="celbrak">Ustaw cel na ${MIES[M]}</span>` : '') + (cr ? celPas(nr, cr, 'Umowy: rok ' + Y) : '') + viz;
  k.hidden = !k.innerHTML;
  CELH = !cm ? '<button type="button" id="celmapa" hidden></button>' : `<button type="button" id="celmapa"${n >= cm ? ' class="ok"' : ''} aria-label="Cel na ${MIES[M]}: ${n} z ${cm} umów. Otwórz wyniki"><span>Cel na ${MIES[M]}</span><i><u style="width:${Math.min(100, n / cm * 100)}%"></u></i><b>${n} z ${cm}</b></button>`;
  if ($('celmapa')) $('celmapa').outerHTML = CELH;
}
// ---------- Licznik odwiedzonych domów (życzenie użytkownika 26.12.2026) ----------
// Te same zasady co „Podsumowanie dnia” (podsumDnia): dom liczy się raz dziennie, gdy to konto nadało mu status albo „Nikogo nie ma”.
// Dane z historii, tylko własne wpisy. VIZ.dni = { dzień: [id domów] }; pełne pobranie (miesiąc i tydzień) raz dziennie, potem ostatnie
// 3 dni. VIZ.lok = zmiany z tego telefonu, których nie ma jeszcze w pobranej historii (licznik rośnie od razu, także bez internetu).
let VIZ = { dni: {}, pelne: '', mies: {}, lok: {} }, vizH = null, vizP = null, vizDz = null, vizNie = 0;   // vizNie – chwila ostatniego nieudanego pobrania
const vKey = () => 'pv_viz_' + (ME && ME.id);
const dodajDni = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n), poniedz = d => dodajDni(d, -((d.getDay() + 6) % 7));
const dniOd = (a, b) => { const w = []; for (let d = a; d <= b; d = dodajDni(d, 1)) w.push(ymd(d)); return w; };
const domow = n => n === 1 ? 'dom' : (n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14)) ? 'domy' : 'domów';
function vizWczytaj() { VIZ = { dni: {}, pelne: '', mies: {}, lok: {} }; try { const c = JSON.parse(localStorage.getItem(vKey()) || 'null'); if (c && c.dni) Object.assign(VIZ, { dni: c.dni, pelne: c.pelne }); } catch (e) {} }
function vizIle(dz) {   // liczba domów w dniu: historia i to, co czeka w telefonie
  const s = new Set(VIZ.dni[dz] || []), l = VIZ.lok[dz]; if (l) for (const id in l) if (l[id]) s.add(id); else s.delete(id);
  return s.size;
}
const vizSuma = dni => dni.reduce((n, d) => n + vizIle(d), 0);
function vizLok() {   // zmiany czekające w kolejce telefonu
  for (const x of OQ) {
    if (!moj(x) || x.konflikt || !x.row || !x.row.zmieniono) continue;
    const d = new Date(x.row.zmieniono), dz = ymd(d), dop = `Nikogo nie było ${dz.slice(8)}.${dz.slice(5, 7)} `, nik = String(x.row.notatka || '').includes(dop);
    if (!('status' in x.row) && !nik) continue;
    (VIZ.lok[dz] || (VIZ.lok[dz] = {}))[x.id] = nik || DZ_KAT.some(([k]) => k === x.row.status);
  }
}
async function vizPobierz(a, b) {   // dni od a do b (włącznie) z historii w bazie, stronami po 1000
  const R = [], uid = ME.id;
  for (const nota of [false, true]) for (let od = 0; ; od += 1000) {
    let q = sb.from('historia').select('pin_id,czas,user_id,rodzaj,status_po,opis').eq('rodzaj', nota ? 'notatka' : 'status').eq('user_id', uid)
      .gte('czas', a.toISOString()).lt('czas', dodajDni(b, 1).toISOString());
    if (nota) q = q.ilike('opis', '%Nikogo nie było%');
    const r = await q.order('czas').order('id').range(od, od + 999); if (r.error) throw r.error;
    R.push(...r.data); if (r.data.length < 1000) break;
  }
  if (!ME || ME.id !== uid) throw new Error('inne konto');
  const wg = {}; for (const r of R) { const k = ymd(new Date(r.czas)); (wg[k] || (wg[k] = [])).push(r); }
  for (const k of dniOd(a, b)) { const w = wg[k] && podsumDnia(wg[k], new Date(k + 'T00:00:00'))[uid]; if (w && w.domy) VIZ.dni[k] = [...w.piny]; else delete VIZ.dni[k]; }
}
function vizSwiez() {   // bieżący miesiąc i tydzień; jedno pobranie naraz, nieudane = zostaje ostatni stan
  if (vizP || !ME) return vizP; clearTimeout(vizH); vizH = null;
  const now = new Date(), dz = ymd(now), pocz = poniedz(new Date(now.getFullYear(), now.getMonth(), 1)), pelne = VIZ.pelne === dz, V = VIZ;
  const czeka = new Set(OQ.filter(x => moj(x)).map(x => x.id)), lok = Object.keys(V.lok).flatMap(d => Object.keys(V.lok[d]).filter(i => !czeka.has(i)).map(i => [d, i]));
  vizP = vizPobierz(pelne ? dodajDni(now, -2) : pocz, now).then(() => {
    if (V !== VIZ) return;
    vizNie = 0; V.pelne = dz; for (const [d, i] of lok) if (V.lok[d]) delete V.lok[d][i];
    const od = ymd(pocz); try { localStorage.setItem(vKey(), JSON.stringify({ pelne: dz, dni: Object.fromEntries(Object.entries(V.dni).filter(([k]) => k >= od)) })); } catch (e) {}
    celPokaz(); if ($('moje').classList.contains('open') && !mojeForm) fillMoje();
  }).catch(() => { vizNie = Date.now(); if ($('moje').classList.contains('open') && !mojeForm) fillMoje(); }).finally(() => { vizP = null; });
  return vizP;
}
addEventListener('online', () => { if (vizNie && started) { vizNie = 0; clearTimeout(vizH); vizH = null; vizPlan(); } });
function vizPlan() {   // po zmianie statusu: gdy kolejka się wyśle, liczba z bazy zastępuje liczoną w telefonie
  if (vizH || !ME) return;
  if (VIZ.pelne === ymd(new Date()) && !Object.values(VIZ.lok).some(l => Object.keys(l).length)) return;
  vizH = setTimeout(() => { vizH = null; if (navigator.onLine && document.visibilityState === 'visible' && !OQ.some(x => moj(x) && !x.konflikt)) vizSwiez(); else vizPlan(); }, vizNie ? 120000 : 5000);   // po nieudanej próbie najwyżej raz na 2 minuty
}
function vizHtml(y, m) {   // karta w „Wynikach”: dziś, tydzień, miesiąc i słupek na każdy dzień wybranego miesiąca
  const now = new Date(), dzis = ymd(now), biez = y === now.getFullYear() && m === now.getMonth(), k = okrM(y, m), ost = new Date(y, m + 1, 0);
  if (biez && !VIZ.pelne) return `<div class="mk"><h3>Odwiedzone domy</h3><div class="vs">${vizNie ? 'Nie udało się policzyć. Aplikacja spróbuje ponownie.' : 'Liczę…'}</div></div>`;   // jeszcze nic nie pobrano – nie udajemy zera
  if (!biez && !VIZ.mies[k]) {
    if (VIZ.mies[k] === undefined) { VIZ.mies[k] = null; const V = VIZ, od = () => { if (V === VIZ && $('moje').classList.contains('open') && !mojeForm) fillMoje(); };
      vizPobierz(poniedz(new Date(y, m, 1)), dodajDni(poniedz(ost), 6)).then(() => { V.mies[k] = true; od(); }, () => { V.mies[k] = false; od(); }); }
    return `<div class="mk"><h3>Odwiedzone domy</h3><div class="vs">${VIZ.mies[k] === false ? 'Ten miesiąc wczyta się, gdy będzie internet.' : 'Liczę…'}</div></div>`;
  }
  const dni = dniOd(new Date(y, m, 1), ost), n = vizSuma(dni), pn = poniedz(now), cel = celNa('dzien');
  if (!vizDz || !vizDz.startsWith(k)) vizDz = biez ? dzis : null;
  let h = '<div class="mk mviz"><h3>Odwiedzone domy</h3><div class="vizl">' + (biez ? `<div><b>${vizIle(dzis)}</b><span>dziś</span></div><div><b>${vizSuma(dniOd(pn, dodajDni(pn, 6)))}</b><span>ten tydzień</span></div>` : '') +
    `<div><b>${n}</b><span>${MIES[m]}</span></div></div>`;
  if (biez && cel) h += celPas(vizIle(dzis), cel, 'Cel na dziś');
  const W = 360, H = 92, bot = 18, top = 6, bw = W / dni.length, max = Math.max(1, biez && cel || 0, ...dni.map(vizIle)), sc = (H - top - bot) / max;
  h += `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Odwiedzone domy dzień po dniu"><line x1="0" x2="${W}" y1="${H - bot}" y2="${H - bot}" stroke="#dde3ea"/>` + dni.map((d, i) => {
    const v = vizIle(d) * sc, on = d === vizDz, X = i * bw;
    return (v ? `<rect x="${X + 1.2}" y="${H - bot - v}" width="${bw - 2.4}" height="${v}" rx="2" fill="${on ? '#172033' : '#a3adbb'}"/>` : '') +
      (on || (i % 7 === 0 && Math.abs(i + 1 - Number((vizDz || '').slice(8) || -9)) > 2) ? `<text x="${X + bw / 2}" y="${H - 4}" text-anchor="middle" font-size="10" fill="${on ? '#172033' : '#5b6678'}" font-weight="${on ? 800 : 500}">${i + 1}</text>` : '') +
      `<rect x="${X}" y="0" width="${bw}" height="${H}" fill="transparent" data-viz="${d}"/>`; }).join('') + '</svg>';
  if (vizDz) {
    const d = new Date(vizDz + 'T12:00:00'), a = poniedz(d), b = dodajDni(a, 6), t = x => x.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' });
    h += `<div class="vizo"><b>${d.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })}: ${vizIle(vizDz)} ${domow(vizIle(vizDz))}</b><small>Tydzień ${a.getMonth() === b.getMonth() ? a.getDate() : t(a)}–${t(b)}: ${vizSuma(dniOd(a, b))}</small></div>`;
  }
  return h + `<div class="cap">Stuknij dzień, by zobaczyć jego liczbę. Dom liczy się raz dziennie, gdy zmienisz mu status albo oznaczysz „Nikogo nie ma”.</div></div>`;
}
$('mojebody').addEventListener('click', e => { const d = e.target.closest('[data-viz]'); if (d) { vizDz = d.dataset.viz; const s = $('mojebody').scrollTop; fillMoje(); $('mojebody').scrollTop = s; } });
function celForm(rok) {   // otwarcie formularza; v = wpisane wartości (tekst), rok = pokazany rok
  const v = {}, s = celSzkicCzytaj(); for (const o in MOJE.cele) v[o] = String(MOJE.cele[o]);
  mojeForm = { rok: s ? s.rok : rok, v: { ...v, ...(s && s.v) }, z: { ...MOJE.cele, ...(s && s.z) } };   // z = cele, na które patrzył użytkownik
}
// Szkic celów (31.12.2026): jak szkic formularza – w tym telefonie, dla tego konta, tylko zmienione okresy; bez „Zapisz cele” nic nie jest zapisane
const celSzkicKl = () => 'pv_szkic_cel_' + (ME && ME.id);
function celSzkicCzytaj() {
  try { const s = JSON.parse(localStorage.getItem(celSzkicKl()) || 'null'), d = new Date(), t = okrM(d.getFullYear(), d.getMonth()); if (!s || !s.v) return null;
    s.v = Object.fromEntries(Object.entries(s.v).filter(([o]) => !/^\d{4}-\d\d$/.test(o) || o >= t)); return Object.keys(s.v).length && s.rok >= d.getFullYear() ? s : null; } catch (e) { return null; }
}
function celSzkic() {   // po każdej zmianie formularza; bez formularza (zapis, wyjście) – kasuje
  try { const z = celZmiany(), wez = m => Object.fromEntries(Object.keys(z).map(o => [o, m[o] || 0])), v = Object.fromEntries(Object.keys(z).map(o => [o, mojeForm.v[o]]));
    if (Object.keys(v).length) localStorage.setItem(celSzkicKl(), JSON.stringify({ rok: mojeForm.rok, v, z: wez(mojeForm.z) })); else localStorage.removeItem(celSzkicKl()); } catch (e) {}
}
function celNowsze() {   // cel zmieniony w międzyczasie na drugim urządzeniu: nietknięte pole bierze nową liczbę, przy zmienionym widać ją pod polem
  if (!mojeForm) return; const f = mojeForm;
  for (const o of new Set([...Object.keys(f.z), ...Object.keys(MOJE.cele)])) {
    const n = celNa(o), e = document.getElementById('cel_' + o), b = Number(f.z[o]) || 0, w = Number(f.v[o]) || 0; if (n === b) continue;
    if (w === b) { f.v[o] = n ? String(n) : ''; f.z[o] = n; if (e) e.value = f.v[o]; continue; }
    let d = e && e.parentNode.querySelector('.fspor'); if (e && !d) { d = document.createElement('div'); d.className = 'fspor'; e.parentNode.append(d); }
    if (d) d.textContent = w === n ? '' : 'Teraz ustawione: ' + (n || 'brak');
  }
  const s = document.getElementById('celsuma'); if (s) s.textContent = celSumaTxt();
}
function celPrzywroc() {
  const s = celSzkicCzytaj(); if (!s || zajete()) return;
  openMoje(); celForm(s.rok); fillMoje(); msg('Przywrócono niezapisane cele.', 3000);
}
const celOkresy = rok => { const d = new Date(), od = rok === d.getFullYear() ? d.getMonth() : 0; return Array.from({ length: 12 - od }, (_, i) => okrM(rok, od + i)); };   // minionych miesięcy nie ustawiamy
const celZmiany = () => { const w = {}; for (const [o, t] of Object.entries(mojeForm ? mojeForm.v : {})) if ((Number(t) || 0) !== celNa(o)) w[o] = Number(t) || null; return w; };
const celSuma = () => { const f = mojeForm, ms = celOkresy(f.rok), s = ms.reduce((a, o) => a + (Number(f.v[o]) || 0), 0), byly = wOkresie(mojeAuto().filter(x => x.data.slice(0, 7) < ms[0]), String(f.rok));
  return { ms, s, byly, rok: Number(f.v[f.rok]) || 0 }; };
const celMax = o => o === 'dzien' ? 500 : o.length > 4 ? 1000 : 12000;
function celSumaTxt() {
  const { s, byly, rok } = celSuma(); if (!s && !rok) return '';
  return `Miesiące razem: ${s + byly}${rok ? ' z ' + rok : ''}${byly ? ` (w tym ${byly} już podpisanych wcześniej)` : ''}`;
}
function mFormHtml() {
  const f = mojeForm, Y = new Date().getFullYear(), pole = (o, l, max) => `<div class="fld"><label for="cel_${o}">${l}</label><input id="cel_${o}" data-okres="${o}" type="number" inputmode="numeric" min="0" max="${max}" value="${esc(f.v[o] ?? '')}"></div>`;
  $('mojebody').innerHTML = `<div class="mk mform"><h3>Cele: liczba umów</h3><div class="celrok" role="group" aria-label="Rok">` +
    [Y, Y + 1].map(r => `<button type="button" data-celrok="${r}" aria-pressed="${r === f.rok}">${r}</button>`).join('') + '</div>' +
    pole(String(f.rok), 'Cały rok ' + f.rok, 12000) +
    `<div class="celmies">${celOkresy(f.rok).map(o => pole(o, wielka(MIES[Number(o.slice(5)) - 1]), 1000)).join('')}</div>` +
    `<div class="vs" id="celsuma">${celSumaTxt()}</div><button type="button" class="mlink" data-f="rozloz">Rozłóż rok na puste miesiące</button>` +
    '<h3 class="celh">Cel: odwiedzone domy</h3>' + pole('dzien', 'Ile domów dziennie', 500) +
    `<div class="r"><button type="button" data-f="anuluj">Anuluj</button><button type="button" class="p" data-f="cel">Zapisz cele</button></div></div>`;
  celNowsze();
}
$('mojebody').addEventListener('input', e => { const o = e.target.dataset.okres; if (!o || !mojeForm) return; mojeForm.v[o] = e.target.value.trim(); celSzkic(); $('celsuma').textContent = celSumaTxt(); });
function celOtworz() { $('panel').classList.remove('open'); mojeMies = null; openMoje(); }
$('celmenu').onclick = celOtworz;
async function mojeWyslij() { const ok = await mojeSync(); if (ok) await mojeFetch(); if ($('moje').classList.contains('open') && !mojeForm) fillMoje(ok ? '' : 'Bez internetu – wpis wyśle się sam, gdy wróci zasięg.'); }
$('mojebtn').onclick = () => { $('panel').classList.remove('open'); openMoje(); };

// ---------- Podsumowanie dnia (C12, 21.12.2026) ----------
// Z historii zmian (wyzwalacz pv_historia_zapis – bez zmian w bazie): ile domów odwiedzonych, „Nikogo nie ma”, ponownie,
// odmowy (z powodami), leady, spotkania, umowy, BZK/BIK. Handlowiec – swój dzień; menedżer – on i jego handlowcy;
// administrator – wszyscy. Dom liczy się raz, według ostatniego statusu nadanego tego dnia przez tę osobę; „Nikogo nie ma”
// = dopiski „Nikogo nie było DD.MM GG:MM” z tego dnia w notatce (drugie „nikogo” nie zmienia statusu, więc liczone z notatki).
// Zmiany zrobione bez internetu liczą się od chwili wysłania z datą zmiany (historia bierze czas zmiany).
const DZ_KAT = [['nikogo', 'Nikogo nie ma'], ['ponownie', 'Odwiedzić ponownie'], ['nie', 'Nie zainteresowany'], ['lead', 'Lead zebrany'],
  ['spotkanie', 'Spotkanie umówione'], ['umowa', 'Umowa'], ['bzk', 'BZK/BIK']];
let dzienDni = 0, dzienTekst = '';
function podsumDnia(rows, d0) {   // rows: historia (rodzaj status/notatka) z jednego dnia; d0 – początek dnia (Date)
  const z = n => String(n).padStart(2, '0'), dzien = `${z(d0.getDate())}.${z(d0.getMonth() + 1)}`;
  const re = new RegExp('(?:^|\n)Nikogo nie było ' + dzien.replace('.', '\\.') + ' (\\d\\d:\\d\\d)', 'g');
  const U = {}, ost = {};   // ost – ostatnia notatka domu (dowolnej osoby): liczymy tylko dopiski NOWE w danym wpisie
  const u = id => U[id] || (U[id] = { st: {}, nik: {}, nota: {} });
  for (const r of [...rows].sort((a, b) => new Date(a.czas) - new Date(b.czas))) {
    if (!r.user_id) continue; const x = u(r.user_id);
    if (r.rodzaj === 'status') x.st[r.pin_id] = r.status_po || null;
    else if (r.rodzaj === 'notatka' && r.opis) {
      const bylo = new Set([...String(ost[r.pin_id] || '').matchAll(re)].map(m => m[1])); ost[r.pin_id] = r.opis;
      x.nota[r.pin_id] = r.opis; const s = x.nik[r.pin_id] || (x.nik[r.pin_id] = new Set());
      for (const m of r.opis.matchAll(re)) if (!bylo.has(m[1])) s.add(m[1]);
    }
  }
  const wyn = {};
  for (const id in U) {
    const x = U[id], k = Object.fromEntries(DZ_KAT.map(([c]) => [c, 0])), pow = {}, domy = new Set();
    for (const pin of new Set([...Object.keys(x.st), ...Object.keys(x.nik)])) {
      const st = x.st[pin], nik = x.nik[pin] && x.nik[pin].size;
      if (nik && (st === undefined || st === 'ponownie')) { k.nikogo++; domy.add(pin); continue; }
      if (!st || !(st in k)) continue;
      k[st]++; domy.add(pin);
      if (st === 'nie') { const o = odmowaZ(x.nota[pin] !== undefined ? x.nota[pin] : byId[pin] && byId[pin].notatka); if (o) pow[o] = (pow[o] || 0) + 1; }
    }
    wyn[id] = { domy: domy.size, piny: domy, k, pow, proby: Object.values(x.nik).reduce((s, v) => s + v.size, 0) };
  }
  return wyn;
}
function dzienOkno(dni) { const a = new Date(); a.setHours(0, 0, 0, 0); a.setDate(a.getDate() - dni); const b = new Date(a); b.setDate(b.getDate() + 1); return [a, b]; }
async function fillDzien() {
  document.querySelectorAll('#dzienseg button').forEach(b => b.classList.toggle('on', b.dataset.d === String(dzienDni)));
  const [a, b] = dzienOkno(dzienDni), kto = !ME ? [] : isAdmin() ? null : ME.rola === 'manager' ? [ME.id, ...teamOf(ME.id).map(x => x.id)] : [ME.id];
  $('dziensub').textContent = a.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' }) +
    (isAdmin() ? ' · cały zespół' : ME && ME.rola === 'manager' ? ' · Ty i Twoi handlowcy' : '');
  $('dzienbody').innerHTML = '<div class="dz"><small>Liczę…</small></div>'; dzienTekst = '';
  let q = sb.from('historia').select('pin_id,czas,user_id,rodzaj,status_po,opis').in('rodzaj', ['status', 'notatka'])
    .gte('czas', a.toISOString()).lt('czas', b.toISOString()).order('czas').limit(5000);
  if (kto) q = q.in('user_id', kto);
  let r; try { r = await q; } catch (e) { r = { error: e }; }
  if (r.error) { $('dzienbody').innerHTML = `<div class="dz"><small>${navigator.onLine ? 'Nie udało się pobrać historii: ' + esc(r.error.message || String(r.error)) : 'Podsumowanie wymaga internetu – spróbuj, gdy wróci zasięg.'}</small></div>`; return; }
  const W = podsumDnia(r.data || [], a), ids = Object.keys(W).filter(i => !kto || kto.includes(i))
    .sort((x, y) => (x === ME.id ? -1 : y === ME.id ? 1 : W[y].domy - W[x].domy));
  const dz = a.toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit' });
  if (!ids.length) { $('dzienbody').innerHTML = `<div class="dz"><small>${dzienDni ? 'Wczoraj' : 'Dziś'} nie ma jeszcze żadnych wizyt w historii.</small></div>`;
    dzienTekst = `Podsumowanie dnia ${dz}${ME ? ' – ' + fullName(ME) : ''}: brak wizyt.`; return; }
  const sum = { domy: 0, k: Object.fromEntries(DZ_KAT.map(([c]) => [c, 0])), pow: {} };
  const blok = (nazwa, w) => {
    const pow = Object.entries(w.pow).sort((x, y) => y[1] - x[1]).map(([o, n]) => `${o} ${n}`).join(', ');
    const html = `<div class="dz"><b class="n">${esc(nazwa)}</b><table><tr><td>Domy odwiedzone</td><td>${w.domy}</td></tr>` +
      DZ_KAT.map(([c, l]) => `<tr data-k="${c}"><td>${l}</td><td>${w.k[c]}</td></tr>`).join('') + '</table>' +
      (pow ? `<small>Powody odmowy: ${esc(pow)}</small>` : '') + '</div>';
    const txt = [`${nazwa}: domy odwiedzone ${w.domy}`, ...DZ_KAT.filter(([c]) => w.k[c]).map(([c, l]) => `${l}: ${w.k[c]}${c === 'nie' && pow ? ' (' + pow + ')' : ''}`)].join('\n');
    return [html, txt];
  };
  const czesci = ids.map(i => { const w = W[i]; sum.domy += w.domy; DZ_KAT.forEach(([c]) => { sum.k[c] += w.k[c]; });
    for (const o in w.pow) sum.pow[o] = (sum.pow[o] || 0) + w.pow[o]; return blok(i === ME.id ? fullName(ME) + ' (Ty)' : uname(i), w); });
  if (ids.length > 1) czesci.push(blok('Razem', sum));
  $('dzienbody').innerHTML = czesci.map(c => c[0]).join('');
  dzienTekst = `Podsumowanie dnia ${dz}\n\n` + czesci.map(c => c[1]).join('\n\n');
}
function openDzien() { closeSheets(); dzienDni = 0; wynTabs('dzien'); $('dzien').classList.add('open'); fillDzien(); }
$('dzienclose').onclick = () => $('dzien').classList.remove('open');
$('dzienseg').addEventListener('click', e => { const b = e.target.closest('[data-d]'); if (b) { dzienDni = +b.dataset.d; fillDzien(); } });
$('dziensend').onclick = async () => {
  if (!dzienTekst) return msg('Podsumowanie jeszcze się liczy.', 2000);
  if (navigator.share) { try { await navigator.share({ text: dzienTekst }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
  try { await navigator.clipboard.writeText(dzienTekst); msg('Skopiowano – wklej w SMS-ie albo WhatsAppie.', 3000); }
  catch (e) { msg('Nie udało się skopiować. Zaznacz tekst ręcznie.', 3000); }
};

// ---------- Dokumentacja umowy (17.12.2026; baza: sql/24_dokumentacja.sql, prywatny kosz 'umowy') ----------
// Zdjęcia (jedna galeria) i skany PDF przy domu z umową. Kompresja i składanie PDF w telefonie, bez bibliotek.
// Pliki: umowy/{konto}/{pin}/{uuid}.jpg|pdf (+ miniatura {uuid}_m.jpg). Gdy brak internetu – kolejka w IndexedDB telefonu.
// „Wyślij do biura”: przeglądarka nie umie otworzyć poczty z załącznikami i adresami naraz (mailto bez załączników,
// udostępnianie plików bez adresów), więc: 1) „Przygotuj pliki” (pobranie), 2) „Wyślij” – adres Do trafia do schowka,
// a pliki z tematem i treścią do wybranej aplikacji poczty przez systemowe „Udostępnij”.
const DOK_MAX = 1600, DOK_MIN = 320, DOK_KB = 400;
const DOK = { pin: null, list: [], urls: {}, gen: 0, pliki: null, biuro: null };
const dokPath = (pin, id, ext) => `${ME.id}/${pin}/${id}${ext}`;
const dokMoje = p => !!p && p.status === 'umowa';
const plikow = n => n + ' ' + (n === 1 ? 'plik' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'pliki' : 'plików');
function dokImg(file) { return new Promise((ok, no) => { const u = URL.createObjectURL(file), i = new Image();
  i.onload = () => { ok(i); setTimeout(() => URL.revokeObjectURL(u), 1000); }; i.onerror = () => { URL.revokeObjectURL(u); no(new Error('Nie da się odczytać zdjęcia')); }; i.src = u; }); }
function dokSkala(src, max, w0, h0) {   // kanwa z obrazem zmniejszonym do „max” na dłuższym boku
  const w = w0 || src.naturalWidth || src.width, h = h0 || src.naturalHeight || src.height, k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
  const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(src, 0, 0, c.width, c.height); return c;
}
const dokBlob = (c, q) => new Promise(r => c.toBlob(r, 'image/jpeg', q));
async function dokJpeg(c, q0) { let q = q0, b = await dokBlob(c, q); while (b.size > DOK_KB * 1024 && q > 0.45) { q -= 0.1; b = await dokBlob(c, q); } return b; }
// --- kolejka w telefonie (IndexedDB): wpis {id, u: konto, pin, typ, b: plik, m: miniatura, strony}
function dokDb() { return new Promise((ok, no) => { const r = indexedDB.open('pv_dok', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'id' }); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); }
async function dokQ(mode, fn) { const db = await dokDb(); return new Promise((ok, no) => {
  const t = db.transaction('q', mode), r = fn(t.objectStore('q')); t.oncomplete = () => { ok(r && r.result); db.close(); }; t.onerror = () => { no(t.error); db.close(); }; }); }
const dokQAll = () => dokQ('readonly', s => s.getAll()).then(a => (a || []).filter(x => ME && x.u === ME.id)).catch(() => []);
let dokSyncing = null;
function dokSync() { if (!dokSyncing) dokSyncing = dokSyncRaz().finally(() => { dokSyncing = null; }); return dokSyncing; }
async function dokSyncRaz() {
  if (!ME) return; const q = await dokQAll(); let zm = false;
  for (const x of q) {
    const ext = x.typ === 'pdf' ? (x.obcy ? '_plik.pdf' : '.pdf') : x.mapa ? '_mapa.jpg' : '.jpg', path = dokPath(x.pin, x.id, ext), mp = x.m ? dokPath(x.pin, x.id, '_m.jpg') : null;
    try {
      const up = async (p, b, t) => { const r = await sb.storage.from('umowy').upload(p, b, { contentType: t, upsert: false });
        if (r.error && !/exist|duplicate/i.test(r.error.message || '')) throw r.error; };
      await up(path, x.b, x.typ === 'pdf' ? 'application/pdf' : 'image/jpeg'); if (mp) await up(mp, x.m, 'image/jpeg');
      const r = await sb.from('dokumenty').insert({ id: x.id, pin_id: x.pin, typ: x.typ, sciezka: path, miniatura: mp, rozmiar: x.b.size, strony: x.strony || null });
      if (r.error && r.error.code !== '23505') throw r.error;
      await dokQ('readwrite', s => s.delete(x.id)); zm = true;
    } catch (e) {
      if (isNet(e) || /fetch|network|Failed/i.test(e.message || '')) break;   // bez internetu – spróbujemy później
      zapiszBlad('dokumentacja – odrzucony zapis', e.message || String(e)); msg('Nie udało się zapisać pliku: ' + (e.message || e), 5000); break;
    }
  }
  if (zm && cur && DOK.pin === cur.id) dokLoad(cur, true);
}
addEventListener('online', () => dokSync());
async function dokDodaj(p, typ, b, m, strony, mapa, obcy) {
  const x = { id: uuid(), u: ME.id, pin: p.id, typ, b, m, strony, mapa: !!mapa, obcy: !!obcy };
  await dokQ('readwrite', s => s.put(x)); renderDok(p, true); await dokSync(); renderDok(p, true);
}
// --- lista przy domu
async function dokLoad(p, sila) {
  if (!sila && DOK.pin === p.id) return; const g = ++DOK.gen; DOK.pin = p.id; if (!sila) { DOK.list = []; DOK.pliki = null; }
  const r = await sb.from('dokumenty').select('id,pin_id,user_id,typ,sciezka,miniatura,rozmiar,strony,utworzono').eq('pin_id', p.id).order('utworzono');
  if (g !== DOK.gen) return;
  if (r.error) { if (!/PGRST205|42P01/.test(r.error.code || '')) msg('Nie udało się pobrać dokumentacji: ' + r.error.message, 4000); DOK.list = []; }
  else DOK.list = r.data || [];
  const brak = DOK.list.map(d => d.miniatura).filter(m => m && !DOK.urls[m]);
  if (brak.length) { const s = await sb.storage.from('umowy').createSignedUrls(brak, 3600);
    if (!s.error) for (const x of s.data || []) if (x.signedUrl) DOK.urls[x.path] = x.signedUrl; }
  if (g === DOK.gen && cur === p) renderDok(p, true);
}
async function renderDok(p, bezPobierania) {
  const box = $('dok'); if (!dokMoje(p)) { box.hidden = true; box.innerHTML = ''; return; }
  box.hidden = false; if (!bezPobierania) dokLoad(p);
  const q = (await dokQAll()).filter(x => x.pin === p.id); if (cur !== p) return;
  const tile = (d, src, czeka) => `<div class="dt${czeka ? ' wait' : ''}" data-dok="${esc(d.id)}">` +
    (d.typ === 'pdf' ? `<div class="dpdf">PDF<small>${d.obcy || /_plik\.pdf$/.test(d.sciezka || '') ? 'z telefonu' : ''}${d.strony ? ' ' + d.strony + ' str.' : ''}</small></div>` : src ? `<img src="${esc(src)}" alt="">` : '<div class="dpdf">…</div>') +
    (d.mapa || /_mapa\.jpg$/.test(d.sciezka || '') ? '<span class="dmz">z góry</span>' : '') +
    (czeka ? '<span class="dq">czeka</span>' : d.user_id && d.user_id !== ME.id ? '' : `<button class="dx" data-dokx="${esc(d.id)}" aria-label="Usuń">${ic('close')}</button>`) + '</div>';
  q.forEach(x => { if (x.m && !x._u) x._u = URL.createObjectURL(x.m); });
  const all = DOK.list.map(d => tile(d, d.miniatura && DOK.urls[d.miniatura])).concat(q.map(x => tile(x, x._u, 1)));
  const czyje = [...new Set(DOK.list.map(d => d.user_id).filter(u => u && u !== ME.id))].map(uname);   // pliki zespołu (menedżer, administrator) – bez „Usuń”
  box.innerHTML = `<div class="dh"><b>Dokumentacja</b><small>${DOK.list.length + q.length ? plikow(DOK.list.length + q.length) : 'brak plików'}${q.length ? ' · ' + q.length + ' czeka na internet' : ''}${czyje.length ? ' · dodał(a): ' + esc(czyje.join(', ')) : ''}</small></div>` +
    (all.length ? `<div class="dg">${all.join('')}</div>` : '') +
    `<div class="db"><button type="button" id="dokfotobtn">${ic('plus')}Zdjęcia</button><button type="button" id="dokskanbtn">${ic('import')}Skanuj dokument</button>` +
    `<button type="button" id="dokmzbtn">${ic('map')}Zdjęcie z góry</button><button type="button" id="dokpdfbtn">${ic('import')}Dodaj PDF</button></div>` +
    `<button type="button" class="dsend" id="doksendbtn">${ic('ext')}Wyślij do biura</button><div id="dokwys"></div>`;
}
$('dokpdf').addEventListener('change', async e => {   // gotowy PDF z telefonu (skaner Google Drive, aparat Samsunga…)
  const p = cur, inp = e.target, f = inp.files[0]; inp.value = ''; if (!p || !f) return;
  if (f.size > 10 * 1048576) return msg('Plik ma ponad 10 MB – zmniejsz go albo podziel.', 4500);
  const u8 = new Uint8Array(await f.arrayBuffer());
  if (new TextDecoder('latin1').decode(u8.slice(0, 5)) !== '%PDF-') return msg('To nie jest plik PDF.', 3500);
  const n = (new TextDecoder('latin1').decode(u8).match(/\/Type\s*\/Page(?![a-zA-Z])/g) || []).length;
  try { await dokDodaj(p, 'pdf', new Blob([u8], { type: 'application/pdf' }), null, n >= 1 && n <= 100 ? n : null, false, true); msg(`Dodano PDF${n ? ' (' + n + ' str.)' : ''}`, 2500); }
  catch (er) { zapiszBlad('dokumentacja – PDF z telefonu', er.message || String(er)); msg('Nie udało się dodać PDF: ' + (er.message || er), 4000); }
});
$('dokfoto').addEventListener('change', async e => {
  const p = cur, inp = e.target, fs = [...inp.files]; if (!p || !fs.length) return;
  msg(`Przygotowuję ${fs.length} ${fs.length === 1 ? 'zdjęcie' : 'zdjęć'}…`, 2000);
  for (const f of fs) {
    try { const i = await dokImg(f), b = await dokJpeg(dokSkala(i, DOK_MAX), 0.7), m = await dokBlob(dokSkala(i, DOK_MIN), 0.6);
      await dokDodaj(p, 'zdjecie', b, m); }
    catch (er) { zapiszBlad('dokumentacja – zdjęcie', er.message || String(er)); msg('Nie udało się dodać zdjęcia: ' + (er.message || er), 4000); inp.value = ''; return; }
  }
  inp.value = ''; msg('Zdjęcia zapisane', 1500);
});
$('dok').addEventListener('click', async e => {
  const p = cur; if (!p) return;
  if (e.target.closest('#dokfotobtn')) return $('dokfoto').click();
  if (e.target.closest('#dokskanbtn')) return skanOtworz(p);
  if (e.target.closest('#dokmzbtn')) return mzOtworz(p);
  if (e.target.closest('#dokpdfbtn')) return $('dokpdf').click();
  if (e.target.closest('#doksendbtn')) return dokWysForm(p);
  if (e.target.closest('#dokprep')) return dokPrzygotuj(p);
  if (e.target.closest('#dokshare')) return dokUdostepnij(p);
  if (e.target.closest('#dokpobierz')) return dokPobierzMail();
  const k = e.target.closest('[data-kop]'); if (k) { const v = $(k.dataset.kop).value; navigator.clipboard && navigator.clipboard.writeText(v).then(() => msg('Skopiowano: ' + v, 2500), () => msg('Nie udało się skopiować', 2000)); return; }
  const x = e.target.closest('[data-dokx]');
  if (x) {
    const id = x.dataset.dokx, d = DOK.list.find(z => z.id === id); if (!confirm('Usunąć ten plik z dokumentacji?')) return;
    if (!d) { await dokQ('readwrite', s => s.delete(id)); return renderDok(p, true); }
    return dokUsun(p, d);
  }
  const t = e.target.closest('[data-dok]');
  if (t) { const d = DOK.list.find(z => z.id === t.dataset.dok); if (!d) return;
    if (/_mapa\.jpg$/.test(d.sciezka)) return mzOtworz(p, d);   // zdjęcie z góry – otwiera edytor (poprawki)
    const w = window.open('', '_blank'); const s = await sb.storage.from('umowy').createSignedUrl(d.sciezka, 600);
    if (s.error) { if (w) w.close(); return msg('Nie udało się otworzyć pliku', 3000); } if (w) w.location = s.data.signedUrl; else location.href = s.data.signedUrl; }
});
async function dokUsun(p, d) {   // plik i miniatura z kosza + wiersz; true = usunięte
  const r = await sb.storage.from('umowy').remove([d.sciezka, d.miniatura].filter(Boolean));
  if (r.error) { msg('Nie udało się usunąć: ' + r.error.message, 4000); return false; }
  const r2 = await sb.from('dokumenty').delete().eq('id', d.id); if (r2.error) { msg('Nie udało się usunąć: ' + r2.error.message, 4000); return false; }
  DOK.list = DOK.list.filter(z => z.id !== d.id); DOK.pliki = null; if (cur === p) renderDok(p, true); return true;
}
// --- wysyłka do biura
async function dokBiuro() {
  if (DOK.biuro) return DOK.biuro;
  let b = null; try { b = JSON.parse(localStorage.getItem('pv_biuro') || 'null'); } catch (e) {}
  const r = await sb.from('pv_ustawienia').select('wartosc').eq('klucz', 'biuro').maybeSingle();
  if (!r.error && r.data) { b = r.data.wartosc; try { localStorage.setItem('pv_biuro', JSON.stringify(b)); } catch (e) {} }
  let moje = null; try { moje = JSON.parse(localStorage.getItem('pv_biuro_moje_' + ME.id) || 'null'); } catch (e) {}
  return (DOK.biuro = Object.assign({ do: '', dw: '', temat: '{imie} {nazwisko} – umowa' }, b || {}, moje || {}));
}
async function dokWysForm(p) {
  const b = await dokBiuro(), tem = String(b.temat || '').replace('{imie}', p.klient_imie || '').replace('{nazwisko}', p.klient_nazwisko || '').trim();
  const f = (id, l, v, t) => `<div class="fld"><label for="${id}">${l}</label><div class="dkp"><input id="${id}" type="${t || 'text'}" value="${esc(v || '')}">` +
    `<button type="button" data-kop="${id}" aria-label="Kopiuj">Kopiuj</button></div></div>`;
  $('dokwys').innerHTML = `<div class="dwf">${f('dokdo', 'Do', b.do, 'email')}${f('dokdw', 'DW', b.dw)}${f('doktem', 'Temat', tem)}` +
    `<div class="fld"><label for="doktxt">Wiadomość</label><textarea id="doktxt">${esc('Dzień dobry,\nw załączniku dokumentacja umowy: ' + [clientName(p), title(p)].filter(Boolean).join(', ') + '.\n')}</textarea></div>` +
    `<button type="button" class="pri" id="dokprep">1. Przygotuj pliki</button><button type="button" class="pri" id="dokshare" disabled>2. Wyślij – wybierz pocztę</button><div id="dokawar"></div>` +
    `<div class="dinfo">Po „Wyślij” wybierz aplikację poczty. Pliki, temat i treść będą już w wiadomości. Adres „Do” jest w schowku – przytrzymaj pole „Do” i wklej. DW skopiujesz przyciskiem „Kopiuj”. Na niektórych telefonach temat trzeba wkleić tak samo.</div></div>`;
  $('dokwys').scrollIntoView({ block: 'nearest' });
}
// Chrome na Androidzie przyjmuje w „Udostępnij” najwyżej 10 plików (więcej = „Permission denied”, 17.12 – 21 plików).
// Dlatego wysyłamy zawsze 1–2 pliki PDF: „Zdjęcia <Nazwisko>.pdf” (każde zdjęcie = strona) i „Dokumenty <Nazwisko>.pdf”
// (wszystkie strony skanów); przy bardzo dużej dokumentacji – części po ≤ 20 MB.
const DOK_PDF_MAX = 20 * 1048576, DOK_SHARE_MAX = 10;
const asciiNazwa = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l').replace(/Ł/g, 'L').replace(/[^A-Za-z0-9 _-]+/g, '').trim();
function pdfStrony(u8) {   // strony JPEG z PDF-a zrobionego przez aplikację (obrazy DCTDecode, kolejność stron)
  const t = new TextDecoder('latin1').decode(u8), out = [], re = /\/Subtype \/Image \/Width (\d+) \/Height (\d+)[^>]*?\/Filter \/DCTDecode \/Length (\d+) >>\nstream\n/g; let m;
  while ((m = re.exec(t))) { const a = m.index + m[0].length, L = +m[3]; out.push({ b: new Blob([u8.slice(a, a + L)], { type: 'image/jpeg' }), w: +m[1], h: +m[2] }); re.lastIndex = a + L; }
  return out;
}
async function dokPdfCzesci(strony, nazwa) {   // [{b,w,h}] -> pliki PDF ≤ 20 MB
  const out = []; let cz = [], sz = 0;
  const zamknij = async () => { if (!cz.length) return; out.push(await skanPdf(cz)); cz = []; sz = 0; };
  for (const s of strony) { if (sz + s.b.size > DOK_PDF_MAX) await zamknij(); cz.push(s); sz += s.b.size; }
  await zamknij();
  return out.map((b, i) => new File([b], `${nazwa}${out.length > 1 ? ' cz' + (i + 1) : ''}.pdf`, { type: 'application/pdf' }));
}
async function dokPrzygotuj(p) {
  const zap = () => { try { localStorage.setItem('pv_biuro_moje_' + ME.id, JSON.stringify({ do: $('dokdo').value.trim(), dw: $('dokdw').value.trim() })); } catch (e) {} DOK.biuro = null; };
  zap(); const btn = $('dokprep'); btn.disabled = true; btn.textContent = 'Pobieram pliki…'; $('dokawar').innerHTML = '';
  try {
    const q = (await dokQAll()).filter(x => x.pin === p.id), zdj = [], dok = [], obce = [];
    const dodaj = async (typ, blob, mapa, obcy) => { if (typ === 'pdf' && obcy) obce.push(blob); else if (typ === 'pdf') dok.push(...pdfStrony(new Uint8Array(await blob.arrayBuffer())));
      else { const u8 = new Uint8Array(await blob.arrayBuffer()), j = jpegInfo(u8); if (j) zdj.push({ b: blob, w: j.w, h: j.h, mapa }); } };
    for (const d of DOK.list) { const r = await sb.storage.from('umowy').download(d.sciezka); if (r.error) throw r.error; await dodaj(d.typ, r.data, /_mapa\.jpg$/.test(d.sciezka), /_plik\.pdf$/.test(d.sciezka)); }
    for (const x of q) await dodaj(x.typ, x.b, x.mapa, x.obcy);
    zdj.sort((a, b) => (b.mapa ? 1 : 0) - (a.mapa ? 1 : 0));   // zdjęcie z góry = pierwsza strona „Zdjecia …pdf” (stabilne sortowanie)
    if (!zdj.length && !dok.length && !obce.length) { btn.disabled = false; btn.textContent = '1. Przygotuj pliki'; return msg('Brak plików do wysłania – dodaj zdjęcia albo skan.', 3500); }
    btn.textContent = 'Składam PDF…';
    const kto = asciiNazwa(p.klient_nazwisko || clientName(p) || 'klient');
    // PDF-y z telefonu (np. skaner Google Drive) idą jako osobne pliki – bez biblioteki PDF nie da się ich bezpiecznie połączyć
    const out = (await dokPdfCzesci(zdj, `Zdjecia ${kto}`)).concat(await dokPdfCzesci(dok, `Dokumenty ${kto}`),
      obce.map((b, i) => new File([b], `Dokument ${kto}${obce.length > 1 ? ' ' + (i + 1) : ''}.pdf`, { type: 'application/pdf' })));
    DOK.pliki = out; const mb = out.reduce((s, f) => s + f.size, 0) / 1048576;
    btn.textContent = `Gotowe: ${plikow(out.length)} PDF (${zdj.length} zdj., ${dok.length} str. dok.${obce.length ? ', ' + obce.length + ' PDF z telefonu' : ''}), ${mb.toLocaleString('pl-PL', { maximumFractionDigits: 1 })} MB`; $('dokshare').disabled = false;
  } catch (e) { btn.disabled = false; btn.textContent = '1. Przygotuj pliki'; msg('Nie udało się przygotować plików: ' + (e.message || e), 4000); }
}
function dokAwaryjnie(powod) {   // wyjście awaryjne: osobny przycisk (nowe stuknięcie = pozwolenie na pobieranie)
  $('dokawar').innerHTML = `<div class="dinfo"><b>Udostępnianie nie zadziałało${powod ? ' (' + esc(powod) + ')' : ''}.</b> Pobierz pliki do telefonu – otworzy się e-mail z adresami i tematem; ` +
    `pliki dołączysz z „Pobranych” (spinacz).</div><button type="button" class="pri" id="dokpobierz">Pobierz pliki i otwórz e-mail</button>`;
}
function dokPobierzMail() {
  const fs = DOK.pliki || [];
  fs.forEach((f, i) => setTimeout(() => { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 20000); }, i * 400));
  setTimeout(() => { location.href = `mailto:${encodeURIComponent($('dokdo').value.trim())}?cc=${encodeURIComponent($('dokdw').value.trim())}&subject=${encodeURIComponent($('doktem').value.trim())}&body=${encodeURIComponent($('doktxt').value)}`; }, fs.length * 400 + 600);
  msg('Pliki pobrane – w wiadomości dołącz je z „Pobranych”.', 6000);
}
function dokUdostepnij(p) {   // bez await przed share – inaczej przeglądarka uznaje, że to nie był gest użytkownika
  const fs = DOK.pliki || [], dane = { files: fs, title: $('doktem').value.trim(), text: $('doktxt').value };
  const doAdr = $('dokdo').value.trim();
  if (navigator.clipboard && doAdr) navigator.clipboard.writeText(doAdr).catch(() => {});
  if (navigator.share && navigator.canShare && fs.length <= DOK_SHARE_MAX && navigator.canShare({ files: fs })) {
    navigator.share(dane).then(() => msg('Przekazano do poczty', 2500)).catch(e => {
      if (e && e.name === 'AbortError') return;
      zapiszBlad('dokumentacja – udostępnianie', (e && (e.name + ': ' + e.message)) || String(e)); dokAwaryjnie(e && e.message); });
    return;
  }
  dokAwaryjnie('ten telefon nie udostępnia plików');
}
// --- skaner v2 (17.12.2026 wieczór, ocena użytkownika: za niska jakość, kadrowanie łapało stół) ---
// Kolejne strony: zdjęcie (pełna rozdzielczość aparatu) -> kontrola ostrości -> wykrycie kartki (OpenCV.js: krawędzie + kontury,
// największy wypukły czworokąt; bez OpenCV – zapasowo jasny obszar) -> ręczna poprawa rogów z lupą -> prostowanie perspektywy
// (OpenCV: interpolacja dwusześcienna; bez – dwuliniowa) do A4 ok. 220 dpi (dłuższy bok 2600 px) -> filtr z podglądem:
// „Dokument” (usunięcie cienia: dzielenie przez tło z maksimów lokalnych, potem miękki próg Bradleya – gładkie litery),
// „Kolor wzmocniony” (balans bieli przez tło każdego kanału, kontrast), „Oryginał” -> JPEG 0,85 -> PDF.
// OpenCV.js (lib/opencv-4.10.0.js, ok. 3,4 MB przez sieć) ładuje się dopiero przy pierwszym otwarciu skanera; service worker
// trzyma go w pamięci telefonu (sw.js, „pv-lib”).
const SKAN_L = 2600, SKAN_Q = 0.85, SKAN_CV = 'lib/opencv-4.10.0.js', SKAN_OSTR = 25;
const SKAN = { p: null, strony: [], img: null, rogi: null, pewne: false, tryb: 'dok', krok: 'wyb', prost: null, wynik: null, k: 1, ostr: null };
let skanCvP = null;
// Uwaga: moduł Emscriptena ma własne „then” – podany wprost do Promise zapętla przeglądarkę. Dlatego obietnica zwraca
// true/false, a moduł trafia do window.cv bez „then”.
const skanCvOk = () => !!(window.cv && window.cv.Mat && window.cv.getPerspectiveTransform);
function skanCv() {   // leniwe ładowanie OpenCV.js; true albo false (brak sieci / błąd – zapasowe wykrywanie)
  if (skanCvOk()) return Promise.resolve(true);
  if (!skanCvP) skanCvP = new Promise(ok => {
    const s = document.createElement('script'); s.src = SKAN_CV; s.async = true;
    const mam = m => { try { if (m && m.then) delete m.then; } catch (e) {} if (m) window.cv = m; ok(skanCvOk()); };
    const gotowe = () => { const c = window.cv; if (!c) return ok(false); if (c.Mat) return mam(c);
      if (typeof c.then === 'function') c.then(mam); else c.onRuntimeInitialized = () => mam(window.cv); };
    s.onload = gotowe; s.onerror = () => { skanCvP = null; ok(false); }; document.head.appendChild(s);
  });
  return skanCvP;
}
const skanCvTeraz = ms => Promise.race([skanCv(), new Promise(r => setTimeout(() => r(false), ms))]).then(t => t && skanCvOk() ? window.cv : null);
function skanOtworz(p) { Object.assign(SKAN, { p, strony: [], img: null, krok: 'wyb', prost: null, wynik: null }); $('skan').hidden = false; skanRys(); skanCv(); skanZdjecie(); }
function skanZamknij() { kamStop(); $('skan').hidden = true; Object.assign(SKAN, { img: null, strony: [], prost: null, wynik: null, krok: 'wyb' }); }
function skanSzary(c) { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, g = new Float32Array(c.width * c.height);
  for (let i = 0; i < g.length; i++) g[i] = d[i * 4] * 0.299 + d[i * 4 + 1] * 0.587 + d[i * 4 + 2] * 0.114; return g; }
function skanOstrosc(img) {   // wariancja Laplasjanu na środku zdjęcia (1000 px) – mała = rozmyte
  const c = dokSkala(img, 1000), w = c.width, h = c.height, g = skanSzary(c); let s = 0, s2 = 0, n = 0;
  for (let y = (h * 0.2) | 0; y < h * 0.8; y++) for (let x = (w * 0.2) | 0; x < w * 0.8; x++) { const i = y * w + x, l = 4 * g[i] - g[i - 1] - g[i + 1] - g[i - w] - g[i + w]; s += l; s2 += l * l; n++; }
  return s2 / n - (s / n) ** 2;
}
const skanPorzadek = pts => { const s = pts.map(([x, y]) => x + y), d = pts.map(([x, y]) => x - y), am = a => a.indexOf(Math.min(...a)), aM = a => a.indexOf(Math.max(...a));
  return [pts[am(s)], pts[aM(d)], pts[aM(s)], pts[am(d)]]; };
function skanWsparcie(G, W, H, q) {   // jaka część obwodu czworokąta leży na krawędzi (różnica jasności po obu stronach >= 8)
  let n = 0, t = 0;
  for (let i = 0; i < 4; i++) { const [ax, ay] = q[i], [bx, by] = q[(i + 1) % 4], L = Math.hypot(bx - ax, by - ay) || 1, nx = -(by - ay) / L, ny = (bx - ax) / L;
    for (let k = 0; k < 40; k++) { const s = 0.05 + 0.9 * k / 39, x = ax + (bx - ax) * s, y = ay + (by - ay) * s; t++;
      const x1 = Math.round(x + nx * 5), y1 = Math.round(y + ny * 5), x2 = Math.round(x - nx * 5), y2 = Math.round(y - ny * 5);
      if (x1 >= 0 && x2 >= 0 && y1 >= 0 && y2 >= 0 && x1 < W && x2 < W && y1 < H && y2 < H && Math.abs(G[y1 * W + x1] - G[y2 * W + x2]) >= 8) n++; } }
  return n / t;
}
function skanCvWykryj(cv, img) {   // czworokąty z krawędzi (kilka progów Canny + próg Otsu); wygrywa największy z obwodem na krawędzi (≥ 80%),
  // a nie po prostu największy – ramka zdjęcia na jasnym stole i szachownica obrusu dawały „kartkę” na całe zdjęcie
  const c = dokSkala(img, 900), W = c.width, H = c.height, src = cv.imread(c), g = new cv.Mat(), e = new cv.Mat(), k = cv.Mat.ones(3, 3, cv.CV_8U);
  const kand = []; let G = null;
  const sprawdz = m => { const cs = new cv.MatVector(), hi = new cv.Mat(); cv.findContours(m, cs, hi, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);
    for (let i = 0; i < cs.size(); i++) { const ct = cs.get(i), a = cv.contourArea(ct);
      if (a > 0.12 * W * H && a < 0.985 * W * H) {
        for (const eps of [0.02, 0.035, 0.05]) { const ap = new cv.Mat(), hl = new cv.Mat(); cv.convexHull(ct, hl); cv.approxPolyDP(hl, ap, eps * cv.arcLength(hl, true), true);
          if (ap.rows === 4 && cv.isContourConvex(ap)) { const pts = []; for (let j = 0; j < 4; j++) pts.push([ap.data32S[j * 2], ap.data32S[j * 2 + 1]]);
            const pa = Math.abs(cv.contourArea(ap)); if (pa > 0.12 * W * H) kand.push({ a: pa, pts: skanPorzadek(pts), w: skanWsparcie(G, W, H, skanPorzadek(pts)) });
            ap.delete(); hl.delete(); break; }
          ap.delete(); hl.delete(); } }
      ct.delete(); }
    cs.delete(); hi.delete(); };
  try {
    cv.cvtColor(src, g, cv.COLOR_RGBA2GRAY); cv.GaussianBlur(g, g, new cv.Size(5, 5), 0); G = g.data.slice();
    for (const [lo, hi] of [[20, 60], [40, 120], [75, 200]]) { cv.Canny(g, e, lo, hi); cv.dilate(e, e, k, new cv.Point(-1, -1), 2); sprawdz(e); }
    cv.threshold(g, e, 0, 255, cv.THRESH_BINARY + cv.THRESH_OTSU); cv.morphologyEx(e, e, cv.MORPH_OPEN, k); sprawdz(e);
  } finally { src.delete(); g.delete(); e.delete(); k.delete(); }
  const dobre = kand.filter(q => q.w >= 0.8);
  const naj = dobre.length ? dobre.reduce((x, y) => y.a > x.a ? y : x) : kand.filter(q => q.w >= 0.5).reduce((x, y) => !x || y.w > x.w ? y : x, null);
  if (!naj) return null; const f = (img.naturalWidth || img.width) / W;
  // kontur z pogrubionych krawędzi leży kilka px NA ZEWNĄTRZ kartki (ciemny pasek stołu na brzegu wyniku) – 0,6% do środka
  const sx = naj.pts.reduce((a, p) => a + p[0], 0) / 4, sy = naj.pts.reduce((a, p) => a + p[1], 0) / 4;
  return naj.pts.map(([x, y]) => [(x + (sx - x) * 0.012) * f, (y + (sy - y) * 0.012) * f]);
}
function skanWykryj(img) {   // zapasowo (bez OpenCV): jasna kartka na ciemniejszym tle: próg Otsu, największy jasny obszar, skrajne punkty
  const c = dokSkala(img, 240), w = c.width, h = c.height, d = c.getContext('2d').getImageData(0, 0, w, h).data, g = new Uint8Array(w * h), hist = new Array(256).fill(0);
  for (let i = 0; i < w * h; i++) { g[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10; hist[g[i]]++; }
  let sum = 0, sb2 = 0, wb = 0, best = 0, t = 128; for (let i = 0; i < 256; i++) sum += i * hist[i];
  for (let i = 0; i < 256; i++) { wb += hist[i]; if (!wb) continue; const wf = w * h - wb; if (!wf) break; sb2 += i * hist[i];
    const mb = sb2 / wb, mf = (sum - sb2) / wf, v = wb * wf * (mb - mf) ** 2; if (v > best) { best = v; t = i; } }
  const lab = new Int32Array(w * h).fill(-1); let naj = null;
  for (let s = 0; s < w * h; s++) { if (g[s] <= t || lab[s] >= 0) continue; const st = [s], pts = []; lab[s] = s;
    while (st.length) { const k = st.pop(), x = k % w, y = (k / w) | 0; pts.push(k);
      for (const n of [x > 0 && k - 1, x < w - 1 && k + 1, y > 0 && k - w, y < h - 1 && k + w]) if (n !== false && lab[n] < 0 && g[n] > t) { lab[n] = s; st.push(n); } }
    if (!naj || pts.length > naj.length) naj = pts; }
  const ul = 0.05, dom = [[w * ul, h * ul], [w * (1 - ul), h * ul], [w * (1 - ul), h * (1 - ul)], [w * ul, h * (1 - ul)]];
  let rogi = dom, pewne = false;
  if (naj && naj.length > 0.15 * w * h && naj.length < 0.97 * w * h) {
    let tl, tr, br, bl, a = Infinity, b = -Infinity, cc = -Infinity, dd = Infinity;
    for (const k of naj) { const x = k % w, y = (k / w) | 0;
      if (x + y < a) { a = x + y; tl = [x, y]; } if (x + y > b) { b = x + y; br = [x, y]; } if (x - y > cc) { cc = x - y; tr = [x, y]; } if (x - y < dd) { dd = x - y; bl = [x, y]; } }
    const pole = Math.abs((tl[0] * tr[1] - tr[0] * tl[1]) + (tr[0] * br[1] - br[0] * tr[1]) + (br[0] * bl[1] - bl[0] * br[1]) + (bl[0] * tl[1] - tl[0] * bl[1])) / 2;
    if (pole > 0.8 * naj.length && pole < 1.25 * naj.length) { rogi = [tl, tr, br, bl]; pewne = true; }
  }
  const k = (img.naturalWidth || img.width) / w; return { rogi: rogi.map(([x, y]) => [x * k, y * k]), pewne };
}
function skanH(src, dst) {   // homografia dst -> src (4 pary punktów), eliminacja Gaussa 8x8
  const A = [], B = [];
  for (let i = 0; i < 4; i++) { const [x, y] = dst[i], [u, v] = src[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); B.push(u); A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); B.push(v); }
  for (let c = 0; c < 8; c++) { let m = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[m][c])) m = r;
    [A[c], A[m]] = [A[m], A[c]]; [B[c], B[m]] = [B[m], B[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 8; k++) A[r][k] -= f * A[c][k]; B[r] -= f * B[c]; } }
  return B.map((b, i) => b / A[i][i]);
}
function skanRozmiar(rogi) {   // wymiary wyniku: A4 (1 : 1,414), gdy kartka ma proporcje zbliżone do A4; dłuższy bok 2600 px
  const dl = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), [tl, tr, br, bl] = rogi;
  const w = (dl(tl, tr) + dl(bl, br)) / 2, h = (dl(tl, bl) + dl(tr, br)) / 2, r = Math.max(w, h) / Math.max(1, Math.min(w, h));   // średnie boki: perspektywa skraca jeden z nich
  const L = Math.round(Math.min(SKAN_L, 1.5 * Math.max(w, h))), S = Math.round(L / (r > 1.22 && r < 1.62 ? Math.SQRT2 : r));
  return w >= h ? [L, S] : [S, L];
}
async function skanProstuj(img, rogi) {   // prostowanie perspektywy z pełnej rozdzielczości zdjęcia
  const [W, H] = skanRozmiar(rogi), cv = await skanCvTeraz(0), o = document.createElement('canvas'); o.width = W; o.height = H;
  const iw = img.naturalWidth || img.width, ih = img.naturalHeight || img.height;
  if (cv) {
    const sc = document.createElement('canvas'); sc.width = iw; sc.height = ih; sc.getContext('2d').drawImage(img, 0, 0);
    const src = cv.imread(sc), dst = new cv.Mat(), a = cv.matFromArray(4, 1, cv.CV_32FC2, rogi.flat()), b = cv.matFromArray(4, 1, cv.CV_32FC2, [0, 0, W, 0, W, H, 0, H]), M = cv.getPerspectiveTransform(a, b);
    try { cv.warpPerspective(src, dst, M, new cv.Size(W, H), cv.INTER_CUBIC, cv.BORDER_REPLICATE); cv.imshow(o, dst); } finally { [src, dst, a, b, M].forEach(m => m.delete()); }
    return o;
  }
  const sc = document.createElement('canvas'); sc.width = iw; sc.height = ih; const sx = sc.getContext('2d'); sx.drawImage(img, 0, 0);
  const sd = sx.getImageData(0, 0, iw, ih).data, h = skanH(rogi, [[0, 0], [W, 0], [W, H], [0, H]]), ox = o.getContext('2d'), od = ox.createImageData(W, H), D = od.data;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {   // interpolacja dwuliniowa
    const z = h[6] * x + h[7] * y + 1, u = Math.min(iw - 1.001, Math.max(0, (h[0] * x + h[1] * y + h[2]) / z)), v = Math.min(ih - 1.001, Math.max(0, (h[3] * x + h[4] * y + h[5]) / z));
    const u0 = u | 0, v0 = v | 0, fu = u - u0, fv = v - v0, s = (v0 * iw + u0) * 4, t = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) D[t + c] = (sd[s + c] * (1 - fu) + sd[s + 4 + c] * fu) * (1 - fv) + (sd[s + iw * 4 + c] * (1 - fu) + sd[s + iw * 4 + 4 + c] * fu) * fv;
    D[t + 3] = 255; }
  ox.putImageData(od, 0, 0); return o;
}
function skanTlo(v, W, H, B) {   // tło kartki: maksimum w blokach B×B (litery znikają), wygładzone, potem wartość dwuliniowa w każdym pikselu
  const w = Math.ceil(W / B), h = Math.ceil(H / B); let m = new Float32Array(w * h);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const j = ((y / B) | 0) * w + ((x / B) | 0); if (v[y * W + x] > m[j]) m[j] = v[y * W + x]; }
  for (let it = 0; it < 2; it++) { const n = new Float32Array(w * h);   // 2× wygładzenie 3×3 (średnia z maksimum sąsiadów i siebie)
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let mx = 0, s = 0, c = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = y + dy, xx = x + dx; if (yy < 0 || xx < 0 || yy >= h || xx >= w) continue; const q = m[yy * w + xx]; s += q; c++; if (q > mx) mx = q; }
      n[y * w + x] = 0.5 * mx + 0.5 * s / c; }
    m = n; }
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) { const fy = Math.min(h - 1, Math.max(0, y / B - 0.5)), y0 = fy | 0, y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
    for (let x = 0; x < W; x++) { const fx = Math.min(w - 1, Math.max(0, x / B - 0.5)), x0 = fx | 0, x1 = Math.min(w - 1, x0 + 1), tx = fx - x0;
      out[y * W + x] = (m[y0 * w + x0] * (1 - tx) + m[y0 * w + x1] * tx) * (1 - ty) + (m[y1 * w + x0] * (1 - tx) + m[y1 * w + x1] * tx) * ty; } }
  return out;
}
function skanFiltr(src, tryb) {   // src: wyprostowana kanwa; wynik: nowa kanwa
  const W = src.width, H = src.height, o = document.createElement('canvas'); o.width = W; o.height = H; const ox = o.getContext('2d');
  ox.drawImage(src, 0, 0); if (tryb === 'orig') return o;
  const im = ox.getImageData(0, 0, W, H), D = im.data, B = Math.max(16, Math.round(Math.max(W, H) / 80)), n = W * H;
  if (tryb === 'kolor') {   // balans bieli i cienie: każdy kanał dzielony przez własne tło; potem lekki kontrast
    for (let c = 0; c < 3; c++) { const v = new Float32Array(n); for (let i = 0; i < n; i++) v[i] = D[i * 4 + c]; const t = skanTlo(v, W, H, B);
      for (let i = 0; i < n; i++) { const x = Math.min(1, v[i] / Math.max(24, t[i]) * 1.04); D[i * 4 + c] = 255 * Math.pow(x, 1.35); } }
  } else {   // „Dokument”: szarość / tło (bez cienia), potem miękki próg Bradleya (średnia w oknie) – gładkie krawędzie liter
    const g = new Float32Array(n); for (let i = 0; i < n; i++) g[i] = D[i * 4] * 0.299 + D[i * 4 + 1] * 0.587 + D[i * 4 + 2] * 0.114;
    const t = skanTlo(g, W, H, B); for (let i = 0; i < n; i++) g[i] = Math.min(255, 255 * g[i] / Math.max(24, t[i]));
    const I = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) { let r = 0; for (let x = 0; x < W; x++) { r += g[y * W + x]; I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1] + r; } }
    const R = Math.max(8, Math.round(Math.max(W, H) / 50));
    for (let y = 0; y < H; y++) { const y0 = Math.max(0, y - R), y1 = Math.min(H, y + R + 1);
      for (let x = 0; x < W; x++) { const x0 = Math.max(0, x - R), x1 = Math.min(W, x + R + 1), s = I[y1 * (W + 1) + x1] - I[y0 * (W + 1) + x1] - I[y1 * (W + 1) + x0] + I[y0 * (W + 1) + x0];
        const m = s / ((x1 - x0) * (y1 - y0)), T = Math.min(m * 0.86, 228), v = g[y * W + x], z = Math.max(0, Math.min(1, (v - (T - 26)) / 40)), q = 255 * z * z * (3 - 2 * z), i = (y * W + x) * 4;
        D[i] = D[i + 1] = D[i + 2] = q; } }
  }
  ox.putImageData(im, 0, 0); return o;
}
function skanRys() {   // widok skanera: wyb (lista stron) / rogi (4 rogi z lupą) / podglad (filtr)
  const k = SKAN.krok;
  $('skanile').textContent = SKAN.strony.length ? `Strony: ${SKAN.strony.length}` : 'Brak stron';
  $('skanpdf').disabled = !SKAN.strony.length; $('skanpdf').textContent = `Zapisz PDF (${SKAN.strony.length})`; $('skanpdf').hidden = k !== 'wyb';
  $('skanwyb').hidden = k !== 'wyb'; $('skanokw').hidden = k !== 'rogi'; $('skanpodw').hidden = k !== 'podglad'; $('skankamw').hidden = $('skankam').hidden = k !== 'kamera';
  document.querySelectorAll('#skan [data-tryb]').forEach(b => b.classList.toggle('on', b.dataset.tryb === SKAN.tryb));
  $('skanstage').hidden = k !== 'rogi'; $('skanpodg').hidden = k !== 'podglad';
  if (k === 'podglad' && SKAN.wynik) { const c = $('skanpodgc'), w = SKAN.wynik; c.width = w.width; c.height = w.height; c.getContext('2d').drawImage(w, 0, 0); }
  if (k !== 'rogi' || !SKAN.img) return;
  const c = $('skancan'), img = SKAN.img, maxW = $('skanstage').clientWidth || 360, maxH = Math.max(200, innerHeight * 0.58);
  const sk = Math.min(maxW / img.naturalWidth, maxH / img.naturalHeight); c.width = Math.round(img.naturalWidth * sk); c.height = Math.round(img.naturalHeight * sk); SKAN.k = sk;
  const x = c.getContext('2d'); x.drawImage(img, 0, 0, c.width, c.height);
  document.querySelectorAll('#skanstage .sr').forEach(el => { el.hidden = !SKAN.rogi; }); $('skanok').disabled = !SKAN.rogi; if (!SKAN.rogi) return;
  const r = SKAN.rogi.map(([a, b]) => [a * sk, b * sk]); x.fillStyle = 'rgba(37,99,235,.18)'; x.strokeStyle = '#38bdf8'; x.lineWidth = 2;
  x.beginPath(); r.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); x.fill(); x.stroke();
  document.querySelectorAll('#skanstage .sr').forEach((el, i) => { el.style.left = (c.offsetLeft + r[i][0]) + 'px'; el.style.top = (c.offsetTop + r[i][1]) + 'px'; });
}
function skanLupa(i) {   // lupa nad palcem: wycinek zdjęcia w pełnej rozdzielczości wokół przeciąganego rogu, krzyżyk w środku
  const L = $('skanlupa'); if (i < 0) { L.hidden = true; return; } const c = $('skancan'), [u, v] = SKAN.rogi[i];
  L.hidden = false; L.width = L.height = 120; const x = L.getContext('2d'); x.fillStyle = '#000'; x.fillRect(0, 0, 120, 120);
  const s = Math.max(40, 120 / (3 * SKAN.k) / 2);   // promień wycinka w pikselach zdjęcia (ok. 3× powiększenia względem ekranu)
  x.drawImage(SKAN.img, u - s, v - s, 2 * s, 2 * s, 0, 0, 120, 120);
  x.strokeStyle = '#38bdf8'; x.lineWidth = 2; x.beginPath(); x.moveTo(60, 0); x.lineTo(60, 120); x.moveTo(0, 60); x.lineTo(120, 60); x.stroke();
  const px = c.offsetLeft + u * SKAN.k, py = c.offsetTop + v * SKAN.k; L.style.left = Math.max(0, px - 60) + 'px'; L.style.top = Math.max(0, py - 190) + 'px';
}
async function skanWczytaj(img) {
  SKAN.img = img; SKAN.rogi = null; SKAN.ostr = skanOstrosc(img); SKAN.krok = 'rogi';
  $('skaninfo').textContent = 'Szukam kartki…'; skanRys();
  const cv = await skanCvTeraz(4000); let rogi = null;
  if (cv) try { rogi = skanCvWykryj(cv, img); } catch (e) { zapiszBlad('skaner – OpenCV', e.message || String(e)); }
  if (rogi) { SKAN.rogi = rogi; SKAN.pewne = true; } else { const w = skanWykryj(img); SKAN.rogi = w.rogi; SKAN.pewne = w.pewne; }
  const nieostre = SKAN.ostr < SKAN_OSTR;
  $('skaninfo').textContent = (nieostre ? 'Zdjęcie nieostre – zrób ponownie (albo popraw rogi i użyj mimo to). ' : '') +
    (SKAN.pewne ? 'Kartka wykryta – popraw rogi, jeśli trzeba.' : 'Nie widać wyraźnie kartki – przesuń 4 rogi na róg kartki.');
  $('skaninfo').classList.toggle('zle', nieostre); skanRys();
}
async function skanPodglad() {
  $('skaninfo').textContent = 'Prostuję stronę…'; $('skaninfo').classList.remove('zle'); await new Promise(r => setTimeout(r, 30));
  SKAN.prost = await skanProstuj(SKAN.img, SKAN.rogi); SKAN.wynik = skanFiltr(SKAN.prost, SKAN.tryb); SKAN.krok = 'podglad';
  $('skaninfo').textContent = 'Wybierz wygląd strony i dodaj ją.'; skanRys();
}
$('skanplik').addEventListener('change', async e => {
  const inp = e.target, f = inp.files[0]; if (!f) return;
  try { const img = await dokImg(f); inp.value = ''; await skanWczytaj(img); }
  catch (er) { msg(er.message || String(er), 3000); }
});
(() => {   // przeciąganie rogów + lupa
  let ak = -1; const st = $('skanstage');
  st.addEventListener('pointerdown', e => { const r = e.target.closest('.sr'); if (!r) return; ak = +r.dataset.r; r.setPointerCapture(e.pointerId); e.preventDefault(); skanLupa(ak); });
  st.addEventListener('pointermove', e => { if (ak < 0 || !SKAN.img) return; const c = $('skancan').getBoundingClientRect();
    const x = Math.max(0, Math.min(c.width, e.clientX - c.left)), y = Math.max(0, Math.min(c.height, e.clientY - c.top)); SKAN.rogi[ak] = [x / SKAN.k, y / SKAN.k]; skanRys(); skanLupa(ak); });
  const kon = () => { ak = -1; skanLupa(-1); }; st.addEventListener('pointerup', kon); st.addEventListener('pointercancel', kon);
})();
$('skan').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'skanx') { if (!SKAN.strony.length || confirm('Zamknąć skaner bez zapisu?')) skanZamknij(); return; }
  if (b.id === 'skandodaj' || b.id === 'skanodrz') { SKAN.img = null; SKAN.krok = 'wyb'; skanRys(); return skanZdjecie(); }
  if (b.id === 'skangal') { kamStop(); SKAN.krok = 'wyb'; skanRys(); return $('skanplik').click(); }
  if (b.id === 'skanspust') return kamZrob();
  if (b.id === 'skanauto') { KAM.auto = !KAM.auto; try { localStorage.setItem('pv_skan_auto', KAM.auto ? '1' : '0'); } catch (er) {} KAM.stab = 0; return kamPrzyciski(); }
  if (b.id === 'skanok') { b.disabled = true; try { await skanPodglad(); } catch (er) { zapiszBlad('skaner – prostowanie', er.message || String(er)); msg('Nie udało się wyprostować strony: ' + (er.message || er), 4000); } finally { b.disabled = false; } return; }
  if (b.dataset.tryb) { SKAN.tryb = b.dataset.tryb; if (SKAN.prost) { SKAN.wynik = skanFiltr(SKAN.prost, SKAN.tryb); } return skanRys(); }
  if (b.id === 'skanwroc') { SKAN.krok = 'rogi'; SKAN.wynik = null; return skanRys(); }
  if (b.id === 'skanstr') { b.disabled = true; try { const c = SKAN.wynik; let bl = await dokBlob(c, SKAN_Q); if (bl.size > 1100 * 1024) bl = await dokBlob(c, 0.75);
      SKAN.strony.push({ b: bl, w: c.width, h: c.height }); Object.assign(SKAN, { img: null, prost: null, wynik: null, krok: 'wyb' });
      $('skaninfo').textContent = `Dodano stronę ${SKAN.strony.length} (${Math.round(bl.size / 1024)} kB). Zrób zdjęcie kolejnej albo zapisz PDF.`; skanRys(); } finally { b.disabled = false; } return; }
  if (b.id === 'skanpdf') { b.disabled = true; try { const pdf = await skanPdf(SKAN.strony), p = SKAN.p, n = SKAN.strony.length; skanZamknij();
      if (pdf.size > 10 * 1048576) return msg('PDF ma ponad 10 MB – zapisz mniej stron naraz.', 5000);
      if (p) await dokDodaj(p, 'pdf', pdf, null, n); msg(`Zapisano PDF (${n} str., ${Math.round(pdf.size / 1024)} kB)`, 3000); } finally { b.disabled = false; } }
});
// ---------- Skaner: podgląd z kamery na żywo (18.12.2026, punkt 4) ----------
// Tylny aparat w najwyższej rozdzielczości, co 0,2 s klatka 640 px -> wykrycie kartki (OpenCV albo zapasowe) -> obrys na
// podglądzie. Auto-zdjęcie, gdy obrys przez KAM_N kolejnych klatek rusza się o mniej niż 2% przekątnej, kartka zajmuje
// co najmniej 20% kadru, a klatka jest ostra. Zdjęcie: ImageCapture.takePhoto (pełna rozdzielczość aparatu), a bez niego
// klatka filmu w jego rozdzielczości. Dalej jak dotąd: rogi (już wykryte), podgląd, filtr. Bez kamery (brak zgody, stara
// przeglądarka) – jak dotąd aparat/galeria przez okno wyboru pliku. Kamera gaśnie przy wyjściu z kroku i przy zgaszeniu ekranu.
const KAM_N = 6, KAM_RUCH = 0.02, KAM_POLE = 0.2;
const KAM = { s: null, t: 0, poprz: null, stab: 0, auto: (() => { try { return localStorage.getItem('pv_skan_auto') !== '0'; } catch (e) { return true; } })(), bierze: false, odmowa: false };
const kamMoze = () => !KAM.odmowa && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
async function skanZdjecie() {   // kamera na żywo, a gdy się nie da – okno wyboru pliku (aparat / galeria)
  if (!kamMoze()) return $('skanplik').click();
  if (await kamStart()) return;
  KAM.odmowa = true; SKAN.krok = 'wyb'; skanRys();
  $('skaninfo').textContent = 'Brak dostępu do kamery w aplikacji – stuknij „Zrób zdjęcie strony”, otworzy się zwykły aparat.';
}
async function kamStart() {
  try { KAM.s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 4096 }, height: { ideal: 3072 } } }); }
  catch (e) { KAM.s = null; return false; }
  if ($('skan').hidden) { kamStop(); return false; }
  const v = $('skanvid'); v.muted = true; v.setAttribute('playsinline', ''); v.srcObject = KAM.s; try { await v.play(); } catch (e) {}
  Object.assign(KAM, { poprz: null, stab: 0, bierze: false }); SKAN.krok = 'kamera'; SKAN.img = null; skanRys(); kamPrzyciski(); skanCv();
  $('skaninfo').textContent = 'Skieruj telefon na kartkę – cała kartka w kadrze.'; $('skaninfo').classList.remove('zle'); kamPetla(); return true;
}
function kamStop() { clearTimeout(KAM.t); KAM.t = 0; if (KAM.s) { KAM.s.getTracks().forEach(t => t.stop()); KAM.s = null; } const v = $('skanvid'); if (v) v.srcObject = null; }
function kamPrzyciski() { $('skanauto').textContent = KAM.auto ? 'Auto-zdjęcie: wł.' : 'Auto-zdjęcie: wył.'; $('skanauto').classList.toggle('on', KAM.auto); }
function kamPetla() {
  clearTimeout(KAM.t); KAM.t = 0; if (!KAM.s || SKAN.krok !== 'kamera' || KAM.bierze) return;
  const v = $('skanvid'), W = v.videoWidth, H = v.videoHeight;
  if (W && H) {
    const c = dokSkala(v, 640, W, H); let q = null;
    try { q = skanCvOk() ? skanCvWykryj(window.cv, c) : (w => w.pewne ? w.rogi : null)(skanWykryj(c)); } catch (e) { q = null; }
    kamRysuj(q, c.width, c.height);
    const d = Math.hypot(c.width, c.height), pole = q ? Math.abs(q.reduce((a, p, i) => { const n = q[(i + 1) % 4]; return a + p[0] * n[1] - n[0] * p[1]; }, 0)) / 2 / (c.width * c.height) : 0;
    const ruch = q && KAM.poprz ? Math.max(...q.map((p, i) => Math.hypot(p[0] - KAM.poprz[i][0], p[1] - KAM.poprz[i][1]))) / d : 1;
    KAM.poprz = q; KAM.stab = q && pole >= KAM_POLE && ruch < KAM_RUCH ? KAM.stab + 1 : 0;
    const ostre = !q || skanOstrosc(c) >= SKAN_OSTR;
    $('skaninfo').classList.toggle('zle', !!q && !ostre);
    $('skaninfo').textContent = !q ? 'Szukam kartki… cała kartka w kadrze, najlepiej na ciemniejszym tle.'
      : pole < KAM_POLE ? 'Podejdź bliżej – kartka jest za mała.'
      : !ostre ? 'Nieostro – przytrzymaj telefon nieruchomo.'
      : KAM.auto ? (KAM.stab >= KAM_N ? 'Robię zdjęcie…' : 'Trzymaj nieruchomo…') : 'Kartka wykryta – stuknij „Zrób zdjęcie”.';
    if (KAM.auto && ostre && KAM.stab >= KAM_N) { kamZrob(); return; }
  }
  KAM.t = setTimeout(kamPetla, 200);
}
function kamRysuj(q, w, h) {   // obrys na przezroczystej kanwie nad filmem (te same proporcje, object-fit: contain)
  const o = $('skanobrys'); if (o.width !== w || o.height !== h) { o.width = w; o.height = h; }
  const x = o.getContext('2d'); x.clearRect(0, 0, w, h); if (!q) return;
  const gotowe = KAM.stab >= 2; x.fillStyle = gotowe ? 'rgba(34,197,94,.22)' : 'rgba(56,189,248,.18)'; x.strokeStyle = gotowe ? '#22c55e' : '#38bdf8'; x.lineWidth = 3;
  x.beginPath(); q.forEach(([a, b], i) => i ? x.lineTo(a, b) : x.moveTo(a, b)); x.closePath(); x.fill(); x.stroke();
  if (KAM.auto && gotowe) { x.fillStyle = '#22c55e'; x.fillRect(0, h - 6, w * Math.min(1, KAM.stab / KAM_N), 6); }   // pasek odliczania
}
async function kamZrob() {
  if (KAM.bierze || !KAM.s) return; KAM.bierze = true; clearTimeout(KAM.t); $('skanspust').disabled = true; $('skaninfo').textContent = 'Robię zdjęcie…';
  let img = null;
  try {
    const tr = KAM.s.getVideoTracks()[0];
    if (window.ImageCapture && tr) try { img = await dokImg(await new ImageCapture(tr).takePhoto()); } catch (e) { img = null; }
    if (!img) { const v = $('skanvid'), c = document.createElement('canvas'); c.width = v.videoWidth; c.height = v.videoHeight;
      c.getContext('2d').drawImage(v, 0, 0); img = await dokImg(await dokBlob(c, 0.95)); }
  } catch (e) { zapiszBlad('skaner – kamera', e.message || String(e)); }
  finally { kamStop(); KAM.bierze = false; $('skanspust').disabled = false; }
  if (!img) { SKAN.krok = 'wyb'; skanRys(); return msg('Nie udało się zrobić zdjęcia – użyj „Z aparatu / galerii”.', 4000); }
  try { if (navigator.vibrate) navigator.vibrate(60); } catch (e) {}
  await skanWczytaj(img);
}
document.addEventListener('visibilitychange', () => { if (document.hidden && KAM.s) { kamStop(); if (SKAN.krok === 'kamera') { SKAN.krok = 'wyb'; skanRys(); } } });
function jpegInfo(u8) { for (let i = 2; i < u8.length - 9;) { if (u8[i] !== 0xFF) { i++; continue; } const m = u8[i + 1];
  if (m >= 0xC0 && m <= 0xC3) return { h: (u8[i + 5] << 8) | u8[i + 6], w: (u8[i + 7] << 8) | u8[i + 8], nc: u8[i + 9] };
  i += 2 + ((u8[i + 2] << 8) | u8[i + 3]); } return null; }
async function skanPdf(strony) {   // PDF 1.4 z obrazami JPEG (DCTDecode) – strona w proporcjach zdjęcia, szerokość 595 pt (A4)
  const enc = new TextEncoder(), parts = [], offs = []; let len = 0;
  const add = x => { const b = typeof x === 'string' ? enc.encode(x) : x; parts.push(b); len += b.length; };
  const obj = (n, f) => { offs[n] = len; add(`${n} 0 obj\n`); f(); add('\nendobj\n'); };
  add('%PDF-1.4\n'); add(new Uint8Array([37, 226, 227, 207, 211, 10]));
  const N = strony.length; obj(1, () => add('<< /Type /Catalog /Pages 2 0 R >>'));
  obj(2, () => add(`<< /Type /Pages /Count ${N} /Kids [${strony.map((_, i) => `${3 + 3 * i} 0 R`).join(' ')}] >>`));
  for (let i = 0; i < N; i++) {
    const u8 = new Uint8Array(await strony[i].b.arrayBuffer()), j = jpegInfo(u8) || { w: strony[i].w, h: strony[i].h, nc: 3 };
    const W = 595, H = Math.round(595 * j.h / j.w), cs = `q ${W} 0 0 ${H} 0 0 cm /Im0 Do Q`;
    obj(3 + 3 * i, () => add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Resources << /XObject << /Im0 ${5 + 3 * i} 0 R >> >> /Contents ${4 + 3 * i} 0 R >>`));
    obj(4 + 3 * i, () => add(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
    obj(5 + 3 * i, () => { add(`<< /Type /XObject /Subtype /Image /Width ${j.w} /Height ${j.h} /ColorSpace /${j.nc === 1 ? 'DeviceGray' : 'DeviceRGB'} /BitsPerComponent 8 /Filter /DCTDecode /Length ${u8.length} >>\nstream\n`); add(u8); add('\nendstream'); });
  }
  const n = 3 + 3 * N, xref = len;
  add(`xref\n0 ${n}\n0000000000 65535 f \n` + offs.slice(1).map(o => String(o).padStart(10, '0') + ' 00000 n \n').join(''));
  add(`trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}

// --- zdjęcie z góry (17.12): wycinek ortofotomapy GUGiK 80 × 80 m wokół domu + rysowanie.
// WMS GUGiK odsyła nagłówek CORS (Access-Control-Allow-Origin), więc kanwa nie jest „skażona” i da się zapisać JPEG.
// Zapis jak zwykłe zdjęcie (typ 'zdjecie', plik {uuid}_mapa.jpg – bez zmiany bazy); w „Zdjecia <Nazwisko>.pdf” idzie jako pierwsza strona.
// Edytor (poprawki użytkownika 17.12 wieczór): elementy są obiektami do końca – Zaznacz: przesuń, zmień rozmiar / obróć
// (uchwyty), usuń, zmień tekst; Pisak (swobodna linia), 3 grubości. Spłaszczenie do JPEG dopiero przy zapisie;
// lista elementów zapisana w JPEG (komentarz COM „PVMZ1…”), więc zapisane zdjęcie można otworzyć i poprawić –
// ortofotomapa pobiera się wtedy na nowo, a stary plik zastępuje nowy.
const MZ_M = 80, MZ_PX = 1000, MZ_KOL = ['#ef4444', '#facc15'], MZ_GR = [[4, 'cienka'], [8, 'średnia'], [14, 'gruba']], MZ_UCH = 45;
const MZ_WMS = r => `https://mapy.geoportal.gov.pl/wss/service/PZGIK/ORTO/WMS/${r}Resolution?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&LAYERS=Raster&STYLES=&SRS=EPSG:2180&FORMAT=image/jpeg&WIDTH=${MZ_PX}&HEIGHT=${MZ_PX}`;
const MZ = { p: null, baza: null, ks: [], hist: [], n: 'strzalka', k: MZ_KOL[0], w: 8, akt: null, sel: -1, drag: null, stary: null };
function mzPusty(img) {   // obraz jednolity (biały/czarny/jedna barwa) = brak zdjęcia w tym miejscu, nigdy jako dane (Z2)
  const c = document.createElement('canvas'); c.width = c.height = 32; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 32, 32);
  const d = x.getImageData(0, 0, 32, 32).data; let s = 0, s2 = 0; for (let i = 0; i < d.length; i += 4) { const v = d[i] + d[i + 1] + d[i + 2]; s += v; s2 += v * v; }
  const n = d.length / 4, m = s / n; return Math.sqrt(Math.max(0, s2 / n - m * m)) < 6;
}
function mzObraz(url) { return new Promise((ok, no) => { const i = new Image(); i.crossOrigin = 'anonymous';
  const t = setTimeout(() => { i.src = ''; no(new Error('czas minął')); }, 25000);
  i.onload = () => { clearTimeout(t); ok(i); }; i.onerror = () => { clearTimeout(t); no(new Error('brak obrazu')); }; i.src = url; }); }
// --- elementy w JPEG (segment COM tuż po SOI); odczyt odporny: brak/zepsuty = brak elementów
function mzZJpeg(u8) { for (let i = 2; i + 4 < u8.length && u8[i] === 0xFF;) { const m = u8[i + 1], L = (u8[i + 2] << 8) | u8[i + 3];
    if (m === 0xFE) { const t = new TextDecoder().decode(u8.slice(i + 4, i + 2 + L)); if (t.startsWith('PVMZ1')) { try { return JSON.parse(t.slice(5)); } catch (e) { return null; } } }
    if (m === 0xDA) break; i += 2 + L; } return null; }
async function mzDoJpeg(blob, dane) { const u8 = new Uint8Array(await blob.arrayBuffer()), t = new TextEncoder().encode('PVMZ1' + JSON.stringify(dane));
  if (t.length > 65000) return blob; const h = new Uint8Array([0xFF, 0xFE, (t.length + 2) >> 8, (t.length + 2) & 255]);
  return new Blob([u8.slice(0, 2), h, t, u8.slice(2)], { type: 'image/jpeg' }); }
// C8 (21.12.2026): „Zdjęcie z góry” na każdej karcie (przed wizytą – pokazać klientowi dach). Przy umowie zapis idzie do
// dokumentacji domu jak dotąd; bez umowy – zdjęcie zapisuje się w telefonie (pobranie albo „Udostępnij”), nic nie trafia do bazy.
$('mzkbtn').onclick = () => { if (cur) mzOtworz(cur); };
async function mzWTelefonie(bl, p) {
  const nazwa = 'dach_' + (title(p) || p.id).replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, '').slice(0, 60) + '.jpg';
  const f = typeof File === 'function' ? new File([bl], nazwa, { type: 'image/jpeg' }) : null;
  if (f && navigator.canShare && navigator.canShare({ files: [f] })) {
    try { await navigator.share({ files: [f], title: 'Zdjęcie z góry – ' + title(p) }); return 'udostępniono'; } catch (e) { if (e && e.name === 'AbortError') return null; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = nazwa; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 4000); return 'pobrano';
}
async function mzOtworz(p, stary) {
  if (!p || p.lat == null) return; if (!navigator.onLine) return msg('Zdjęcie z góry wymaga internetu – zrób je, gdy wróci zasięg.', 4000);
  Object.assign(MZ, { p, ks: [], hist: [], akt: null, sel: -1, drag: null, baza: null, stary: null });
  if (stary) {   // poprawka zapisanego zdjęcia: elementy z pliku
    const r = await sb.storage.from('umowy').download(stary.sciezka); if (r.error) return msg('Nie udało się otworzyć zdjęcia: ' + r.error.message, 4000);
    const dane = mzZJpeg(new Uint8Array(await r.data.arrayBuffer()));
    if (!dane || !Array.isArray(dane.ks)) { const w = window.open(URL.createObjectURL(r.data), '_blank'); if (!w) msg('Tego zdjęcia nie da się poprawiać (zapisane przed 17.12 wieczorem).', 4000); return; }
    MZ.ks = dane.ks; MZ.stary = stary;
  }
  $('mz').hidden = false; $('mzinfo').textContent = 'Pobieram ortofotomapę…'; $('mzzap').textContent = dokMoje(p) || stary ? 'Zapisz' : 'Zapisz w telefonie'; mzNarz();
  const c = crs.projection.project(L.latLng(p.lat, p.lon)), h = MZ_M / 2, bb = `&BBOX=${(c.x - h).toFixed(2)},${(c.y - h).toFixed(2)},${(c.x + h).toFixed(2)},${(c.y + h).toFixed(2)}`;
  let img = null;
  // Tylko StandardResolution = to samo zdjęcie co mapa i model (20.12, DECYZJE pkt 4). HighResolution NIE: w ok. 43% domów pokazuje
  // starszy nalot (17% sprzed 04.2022), nigdy nowszy; tam, gdzie jest tym samym nalotem, Standard daje identyczny obraz w tej samej ostrości.
  try { const i = await mzObraz(MZ_WMS('Standard') + bb); if (!mzPusty(i)) img = i; } catch (e) {}
  if (MZ.p !== p || $('mz').hidden) return;
  if (!img) { $('mz').hidden = true; return msg('Brak ortofotomapy dla tego miejsca albo serwer GUGiK nie odpowiada – spróbuj za chwilę.', 4500); }
  const k = document.createElement('canvas'); k.width = k.height = MZ_PX; const x = k.getContext('2d'); x.drawImage(img, 0, 0, MZ_PX, MZ_PX);
  try { k.getContext('2d').getImageData(0, 0, 1, 1); } catch (e) { $('mz').hidden = true; zapiszBlad('zdjęcie z góry – CORS', e.message || String(e)); return msg('Serwer mapy nie pozwala zapisać obrazu.', 4000); }
  const s = MZ_PX / 2; x.lineWidth = 4; x.strokeStyle = '#fff'; x.fillStyle = '#ef4444';   // pinezka na środku
  x.beginPath(); x.arc(s, s, 11, 0, 7); x.fill(); x.stroke();
  const m20 = 20 * MZ_PX / MZ_M, y0 = MZ_PX - 58;   // podziałka 20 m i podpis
  x.fillStyle = 'rgba(0,0,0,.55)'; x.fillRect(0, y0, MZ_PX, 58); x.fillStyle = '#fff'; x.fillRect(20, y0 + 14, m20, 8); x.font = '600 22px system-ui,sans-serif';
  x.fillText('20 m', 30 + m20, y0 + 26); const adr = [clientName(p), pelnyAdres(p) || title(p)].filter(Boolean).join(' · ');
  x.font = '500 20px system-ui,sans-serif'; x.textAlign = 'right'; x.fillText(adr.slice(0, 70), MZ_PX - 16, y0 + 24); x.font = '15px system-ui,sans-serif';
  x.fillText('Ortofotomapa © GUGiK · N ↑ · ' + new Date().toLocaleDateString('pl-PL'), MZ_PX - 16, y0 + 47); x.textAlign = 'left';
  MZ.baza = k; mzInfo(); mzRys();
}
// --- geometria elementów
const mzTxtW = s => { const x = $('mzcan').getContext('2d'); x.font = `700 ${s.f || 40}px system-ui,sans-serif`; return x.measureText(s.s).width; };
function mzRamka(s) {   // [x0, y0, x1, y1]
  if (s.t === 'pisak') { const xs = s.pts.map(q => q[0]), ys = s.pts.map(q => q[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
  if (s.t === 'tekst') { const f = s.f || 40; return [s.a[0], s.a[1] - f, s.a[0] + mzTxtW(s), s.a[1] + f * 0.25]; }
  return [Math.min(s.a[0], s.b[0]), Math.min(s.a[1], s.b[1]), Math.max(s.a[0], s.b[0]), Math.max(s.a[1], s.b[1])];
}
const mzOdc = (p, a, b) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L)) : 0;
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy); };
function mzTrafia(s, p) {
  if (s.t === 'strzalka') return mzOdc(p, s.a, s.b) < 30;
  if (s.t === 'pisak') return s.pts.some((q, i) => i && mzOdc(p, s.pts[i - 1], q) < 25) || (s.pts.length === 1 && Math.hypot(p[0] - s.pts[0][0], p[1] - s.pts[0][1]) < 25);
  const r = mzRamka(s); return p[0] > r[0] - 20 && p[0] < r[2] + 20 && p[1] > r[1] - 20 && p[1] < r[3] + 20;
}
function mzUchwyty(s) {   // [nazwa, punkt]: strzałka – oba końce (długość i obrót); kółko/prostokąt – narożniki; tekst/pisak – rozmiar
  if (s.t === 'strzalka' || s.t === 'kolo' || s.t === 'prost') return [['a', s.a], ['b', s.b]];
  const r = mzRamka(s); return [['r', [r[2], r[3]]]];
}
function mzKsztalt(x, s) {
  x.strokeStyle = x.fillStyle = s.k; x.lineWidth = s.w || 7; x.lineCap = x.lineJoin = 'round';
  if (s.t === 'pisak') { x.beginPath(); s.pts.forEach((q, i) => i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1])); if (s.pts.length === 1) x.lineTo(s.pts[0][0] + 0.1, s.pts[0][1]); x.stroke(); return; }
  const [a, b] = s.a, [c, d] = s.b || s.a;
  if (s.t === 'strzalka') { const u = Math.atan2(d - b, c - a), L = 22 + 3 * (s.w || 7); x.beginPath(); x.moveTo(a, b); x.lineTo(c - 0.6 * L * Math.cos(u), d - 0.6 * L * Math.sin(u)); x.stroke();
    x.beginPath(); x.moveTo(c, d); x.lineTo(c - L * Math.cos(u - 0.45), d - L * Math.sin(u - 0.45)); x.lineTo(c - L * Math.cos(u + 0.45), d - L * Math.sin(u + 0.45)); x.closePath(); x.fill(); }
  else if (s.t === 'kolo') { x.beginPath(); x.ellipse((a + c) / 2, (b + d) / 2, Math.abs(c - a) / 2 + 1, Math.abs(d - b) / 2 + 1, 0, 0, 7); x.stroke(); }
  else if (s.t === 'prost') x.strokeRect(Math.min(a, c), Math.min(b, d), Math.abs(c - a), Math.abs(d - b));
  else if (s.t === 'tekst') { x.font = `700 ${s.f || 40}px system-ui,sans-serif`; x.lineWidth = Math.max(4, (s.f || 40) / 5); x.strokeStyle = s.k === MZ_KOL[1] ? '#000' : '#fff'; x.strokeText(s.s, a, b); x.fillText(s.s, a, b); }
}
function mzRys(bezZaznaczenia) { const c = $('mzcan'); if (!MZ.baza) return; if (c.width !== MZ_PX) c.width = c.height = MZ_PX;
  const x = c.getContext('2d'); x.drawImage(MZ.baza, 0, 0); MZ.ks.concat(MZ.akt ? [MZ.akt] : []).forEach(s => mzKsztalt(x, s));
  const s = MZ.ks[MZ.sel];
  if (s && !bezZaznaczenia) { const r = mzRamka(s); x.save(); x.setLineDash([12, 8]); x.lineWidth = 3; x.strokeStyle = '#fff'; x.strokeRect(r[0] - 12, r[1] - 12, r[2] - r[0] + 24, r[3] - r[1] + 24); x.restore();
    for (const [, q] of mzUchwyty(s)) { x.beginPath(); x.arc(q[0], q[1], 18, 0, 7); x.fillStyle = '#2563eb'; x.fill(); x.lineWidth = 4; x.strokeStyle = '#fff'; x.stroke(); } }
  mzNarz(); }
function mzNarz() { document.querySelectorAll('#mz [data-mzn]').forEach(b => b.classList.toggle('on', b.dataset.mzn === MZ.n));
  document.querySelectorAll('#mz [data-mzk]').forEach(b => b.classList.toggle('on', b.dataset.mzk === MZ.k));
  $('mzgr').textContent = 'Grubość: ' + (MZ_GR.find(g => g[0] === MZ.w) || MZ_GR[1])[1];
  $('mzcof').disabled = !MZ.hist.length; $('mzusun').disabled = !MZ.ks[MZ.sel]; $('mzzap').disabled = !MZ.baza; }
function mzInfo() { $('mzinfo').textContent = MZ.n === 'zaznacz' ? 'Stuknij element: przesuń palcem, niebieskie kropki – rozmiar i obrót.' : MZ.n === 'tekst' ? 'Stuknij miejsce na tekst.' : 'Rysuj palcem.'; }
const mzZapamietaj = () => { MZ.hist.push(JSON.stringify(MZ.ks)); if (MZ.hist.length > 50) MZ.hist.shift(); };
const mzKopia = s => JSON.parse(JSON.stringify(s));
function mzPrzesun(s, o, dx, dy) {   // s = kopia „o” przesunięta o (dx, dy)
  const m = q => [q[0] + dx, q[1] + dy];
  if (o.pts) s.pts = o.pts.map(m); if (o.a) s.a = m(o.a); if (o.b) s.b = m(o.b);
}
function mzRozmiar(s, o, uch, p) {
  if (uch === 'a' || uch === 'b') { s[uch] = p; return; }
  const r = mzRamka(o), w0 = Math.max(10, r[2] - r[0]), h0 = Math.max(10, r[3] - r[1]);
  if (o.t === 'tekst') { s.f = Math.max(16, Math.min(160, Math.round((o.f || 40) * Math.max(0.2, (p[0] - r[0]) / w0)))); return; }
  const kx = Math.max(0.05, (p[0] - r[0]) / w0), ky = Math.max(0.05, (p[1] - r[1]) / h0);
  s.pts = o.pts.map(q => [r[0] + (q[0] - r[0]) * kx, r[1] + (q[1] - r[1]) * ky]);
}
(() => {
  const c = $('mzcan'), pt = e => { const r = c.getBoundingClientRect(); return [(e.clientX - r.left) * MZ_PX / r.width, (e.clientY - r.top) * MZ_PX / r.height]; };
  c.addEventListener('pointerdown', e => { if (!MZ.baza) return; e.preventDefault(); const p = pt(e), s = MZ.ks[MZ.sel];
    const u = s && mzUchwyty(s).find(([, q]) => Math.hypot(p[0] - q[0], p[1] - q[1]) < MZ_UCH);
    if (u) { mzZapamietaj(); MZ.drag = { tryb: 'uch', uch: u[0], o: mzKopia(s), p0: p }; c.setPointerCapture(e.pointerId); return; }
    if (MZ.n === 'zaznacz') {
      let i = -1; for (let j = MZ.ks.length - 1; j >= 0; j--) if (mzTrafia(MZ.ks[j], p)) { i = j; break; }
      const bylo = MZ.sel; MZ.sel = i;
      if (i >= 0) { mzZapamietaj(); MZ.drag = { tryb: 'ruch', o: mzKopia(MZ.ks[i]), p0: p, ruszony: false, tekst: i === bylo && MZ.ks[i].t === 'tekst' }; c.setPointerCapture(e.pointerId); }
      return mzRys();
    }
    if (MZ.n === 'tekst') { const s2 = (prompt('Tekst na zdjęciu:') || '').trim().slice(0, 40); if (s2) { mzZapamietaj(); MZ.ks.push({ t: 'tekst', k: MZ.k, a: p, s: s2, f: 40 }); MZ.sel = MZ.ks.length - 1; mzRys(); } return; }
    c.setPointerCapture(e.pointerId);
    MZ.akt = MZ.n === 'pisak' ? { t: 'pisak', k: MZ.k, w: MZ.w, pts: [p] } : { t: MZ.n, k: MZ.k, w: MZ.w, a: p, b: p }; });
  c.addEventListener('pointermove', e => { const p = pt(e);
    if (MZ.drag) { const d = MZ.drag, s = MZ.ks[MZ.sel]; if (!s) return;
      if (d.tryb === 'ruch') { if (Math.hypot(p[0] - d.p0[0], p[1] - d.p0[1]) > 6) d.ruszony = true; mzPrzesun(s, d.o, p[0] - d.p0[0], p[1] - d.p0[1]); }
      else mzRozmiar(s, d.o, d.uch, p);
      return mzRys(); }
    if (!MZ.akt) return; if (MZ.akt.t === 'pisak') { const l = MZ.akt.pts[MZ.akt.pts.length - 1]; if (Math.hypot(p[0] - l[0], p[1] - l[1]) > 3) MZ.akt.pts.push(p); } else MZ.akt.b = p; mzRys(); });
  const kon = () => {
    if (MZ.drag) { const d = MZ.drag; MZ.drag = null;
      if (d.tryb === 'ruch' && !d.ruszony) { MZ.hist.pop(); if (d.tekst) { const s = MZ.ks[MZ.sel], t = (prompt('Zmień tekst:', s.s) || '').trim().slice(0, 40); if (t && t !== s.s) { mzZapamietaj(); s.s = t; } } }
      return mzRys(); }
    const s = MZ.akt; MZ.akt = null; if (!s) return;
    const dl = s.t === 'pisak' || Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) > 12;
    if (dl) { mzZapamietaj(); MZ.ks.push(s); MZ.sel = MZ.ks.length - 1; } mzRys(); };
  c.addEventListener('pointerup', kon); c.addEventListener('pointercancel', () => { MZ.akt = null; if (MZ.drag) { MZ.drag = null; MZ.ks = JSON.parse(MZ.hist.pop()); } mzRys(); });
})();
async function mzZapisz(b) {
  b.disabled = true;
  try { mzRys(true); const c = $('mzcan'), dane = { v: 1, ks: MZ.ks }, bl = await mzDoJpeg(await dokJpeg(c, 0.8), dane), m = await dokBlob(dokSkala(c, DOK_MIN), 0.6), p = MZ.p, st = MZ.stary;
    if (!dokMoje(p) && !st) {   // C8: przed umową – do telefonu, nie do dokumentacji
      const w = await mzWTelefonie(bl, p); if (w) { $('mz').hidden = true; MZ.baza = null; msg(w === 'pobrano' ? 'Zdjęcie z góry zapisane w telefonie (Pobrane)' : 'Zdjęcie z góry udostępnione', 2500); }
      return;
    }
    $('mz').hidden = true; MZ.baza = null; await dokDodaj(p, 'zdjecie', bl, m, null, true);
    if (st) await dokUsun(p, st);
    msg(`${st ? 'Poprawiono' : 'Zapisano'} zdjęcie z góry (${Math.round(bl.size / 1024)} kB)`, 2500); }
  catch (er) { zapiszBlad('zdjęcie z góry – zapis', er.message || String(er)); msg('Nie udało się zapisać: ' + (er.message || er), 4000); } finally { b.disabled = false; }
}
$('mz').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.id === 'mzx') { if (!MZ.hist.length || confirm('Zamknąć bez zapisu?')) { $('mz').hidden = true; MZ.baza = null; } return; }
  if (b.dataset.mzn) { MZ.n = b.dataset.mzn; if (MZ.n !== 'zaznacz') MZ.sel = -1; mzInfo(); return mzRys(); }
  if (b.dataset.mzk) { MZ.k = b.dataset.mzk; const s = MZ.ks[MZ.sel]; if (s && s.k !== MZ.k) { mzZapamietaj(); s.k = MZ.k; } return mzRys(); }
  if (b.id === 'mzgr') { const i = MZ_GR.findIndex(g => g[0] === MZ.w); MZ.w = MZ_GR[(i + 1) % MZ_GR.length][0];
    const s = MZ.ks[MZ.sel]; if (s && s.t !== 'tekst') { mzZapamietaj(); s.w = MZ.w; } return mzRys(); }
  if (b.id === 'mzusun') { if (MZ.ks[MZ.sel]) { mzZapamietaj(); MZ.ks.splice(MZ.sel, 1); MZ.sel = -1; } return mzRys(); }
  if (b.id === 'mzcof') { if (MZ.hist.length) { MZ.ks = JSON.parse(MZ.hist.pop()); MZ.sel = -1; } return mzRys(); }
  if (b.id === 'mzzap' && MZ.baza) return mzZapisz(b);
});

// ---------- Szybki status (17.12.2026 wieczór, prośba użytkownika) ----------
// Przytrzymanie pinezki ~0,5 s (lekka wibracja) -> koło statusów wokół palca. Przesunięcie palca na status i puszczenie
// albo stuknięcie – zapis bez otwierania karty, krótki komunikat „Zapisano: …”. Statusy z danymi
// (spotkanie, BZK/BIK) otwierają kartę z formularzem jak dziś. Zapis tą samą drogą co przyciski karty (save: kolejka offline).
// „Nikogo nie ma” = status „Odwiedzić ponownie” + dopisek w notatce (bez nowego statusu w bazie).
// Ruch palca > 10 px albo drugi palec przed upływem 0,5 s = zwykłe przesuwanie / przybliżanie mapy (koło się nie pokazuje).
const QS_MS = 500, QS_RUCH = 10, QS_R = 100;
const QS_LISTA = () => [['nikogo', 'Nikogo nie ma', '#f59e0b', 'home'], ['nie', 'Nie zainte&shy;resowany', STAT.nie.color, 'no'], ['ponownie', 'Ponownie', STAT.ponownie.color, 'again'],
  ['spotkanie', 'Spotkanie', STAT.spotkanie.color, 'meet'], ['potencjal', 'Potencjał', STAT.potencjal.color, 'star'], ['bzk', 'BZK/BIK', STAT.bzk.color, 'bzk']]
  .filter(([k]) => k === 'nikogo' || forMe(k));
const QS = { h: null, x: 0, y: 0, id: null, p: null, otw: false, palce: 0, blok: 0, sel: null, wid: null };
const qsNotatka = p => { const d = new Date(), z = n => String(n).padStart(2, '0');
  return [p.notatka, `Nikogo nie było ${z(d.getDate())}.${z(d.getMonth() + 1)} ${z(d.getHours())}:${z(d.getMinutes())}`].filter(Boolean).join('\n').slice(-2000); };
function qsPinezka(x, y) {   // pinezka pod palcem (punkt w pikselach kontenera mapy): ten sam dom, który otworzyłoby zwykłe dotknięcie (1.01.2027; dawniej liczył się czubek, nie widoczny środek)
  const pt = map.containerPointToLayerPoint([x, y]); let jest = false;
  layer.eachLayer(m => { const r = m.options.hitR + 6; if (m._pvP && (pt.distanceTo(m._point) < r || pt.distanceTo(m._head()) < r)) jest = true; });
  return jest ? najblizszy(pt, null) : null;
}
function qsAnuluj() { clearTimeout(QS.h); QS.h = null; }
function qsZamknij() { QS.otw = false; QS.p = null; QS.sel = null; QS.wid = null; $('qs').hidden = true; $('qs').innerHTML = ''; map.dragging.enable(); }
function qsOtworz(p) {
  if (!$('konf').hidden) return;   // okno konfliktu wyskoczyło w trakcie przytrzymania pinezki
  QS.otw = true; QS.p = p; QS.wid = widok(p); QS.blok = Date.now(); map.dragging.disable(); if (navigator.vibrate) try { navigator.vibrate(25); } catch (e) {}
  const L0 = QS_LISTA(), r = map.getContainer().getBoundingClientRect(), m = QS_R + 40;
  const cx = Math.max(r.left + m, Math.min(r.right - m, QS.x)), cy = Math.max(r.top + m + 20, Math.min(r.bottom - m, QS.y));
  $('qs').innerHTML = `<div class="qsc" style="left:${cx}px;top:${cy}px"><span class="qst">${esc(title(p))}</span>` + L0.map(([k, l, c, i], n) => {
    const a = -Math.PI / 2 + n * 2 * Math.PI / L0.length, x = Math.round(QS_R * Math.cos(a)), y = Math.round(QS_R * Math.sin(a));
    return `<button type="button" class="qsb${p.status === (k === 'nikogo' ? '' : k) ? ' akt' : ''}" data-qs="${k}" style="--c:${c};transform:translate(${x}px,${y}px)">${ic(i)}<small>${l}</small></button>`; }).join('') + '</div>';
  $('qs').hidden = false;
}
function qsZaznacz(x, y) { const el = document.elementFromPoint(x, y), b = el && el.closest('[data-qs]');
  QS.sel = b ? b.dataset.qs : null; document.querySelectorAll('#qs [data-qs]').forEach(z => z.classList.toggle('pod', z === b)); }
async function qsWybierz(k) {
  const p = QS.p; let wid = QS.wid; qsZamknij(); if (!p) return; wid = wid || widok(p);   // wid – stan pokazany w kole
  if (FORM[k]) { if (!(await wyjdzZFormularza())) return; if (!cur || cur.id !== p.id || !$('sheet').classList.contains('open')) open(p); setStatus(k); return; }   // spotkanie, BZK/BIK – karta z formularzem
  if (p.status === k) { msg('Już jest: ' + STAT[k].label, 2000); return; }
  // na karcie tego domu stoi formularz: zapisany po szybkim statusie zastąpiłby go i skasował dopisek „Nikogo nie było” (kontrola 1.01.2027, uwaga 2)
  if (cur && cur.id === p.id && $('sheet').classList.contains('form')) { if (!(await wyjdzZFormularza())) return; closeForm(); }
  if (k === 'nikogo') { nikogo(p, wid); return; }
  ustawStatus(p, k, wid);   // pytanie przy umowie/leadzie/spotkaniu, zapis – jak na karcie
}
(() => {
  const el = map.getContainer();
  el.addEventListener('pointerdown', e => {
    QS.palce++; if (QS.otw) return; qsAnuluj(); if (QS.palce > 1 || (e.pointerType === 'mouse' && e.button !== 0)) return;
    if (editing() || pickStart) return;
    const r = el.getBoundingClientRect(), p = qsPinezka(e.clientX - r.left, e.clientY - r.top); if (!p) return;
    QS.x = e.clientX; QS.y = e.clientY; QS.id = e.pointerId;
    QS.h = setTimeout(() => { QS.h = null; qsOtworz(p); }, QS_MS);
  }, true);
  el.addEventListener('pointermove', e => { if (QS.h && e.pointerId === QS.id && Math.hypot(e.clientX - QS.x, e.clientY - QS.y) > QS_RUCH) qsAnuluj(); }, true);
  const koniec = e => { QS.palce = Math.max(0, QS.palce - 1); if (e.pointerId === QS.id) qsAnuluj(); };
  document.addEventListener('pointerup', koniec, true); document.addEventListener('pointercancel', koniec, true);
  // po otwarciu koła: przesuwanie palca podświetla status, puszczenie na statusie = wybór; puszczenie obok – koło czeka na stuknięcie
  document.addEventListener('pointermove', e => { if (QS.otw && e.pointerId === QS.id) qsZaznacz(e.clientX, e.clientY); }, true);
  document.addEventListener('pointerup', e => { if (!QS.otw || e.pointerId !== QS.id) return; QS.id = null; if (QS.sel) { e.preventDefault(); qsWybierz(QS.sel); } }, true);
  // kliknięcie (i menu kontekstowe) zaraz po przytrzymaniu nie otwiera karty ani menu
  el.addEventListener('click', e => { if (Date.now() - QS.blok < 900) { e.stopPropagation(); e.preventDefault(); } }, true);
  el.addEventListener('contextmenu', e => { if (QS.otw || QS.h || Date.now() - QS.blok < 900) e.preventDefault(); }, true);
  $('qs').addEventListener('click', e => { if (Date.now() - QS.blok < 350) return; const b = e.target.closest('[data-qs]'); if (b) qsWybierz(b.dataset.qs); else qsZamknij(); });
})();

// ---------- Notatka głosowa (17.12.2026 wieczór): mikrofon przy notatce – rozpoznawanie mowy przeglądarki (pl-PL) ----------
// Rozpoznany tekst dopisuje się do pola; można go poprawić. W karcie domu notatka zapisuje się przy wyjściu z pola (jak dotąd).
// Bez rozpoznawania mowy w przeglądarce – podpowiedź: mikrofon na klawiaturze telefonu.
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
// podyktowana notatka karty zapisuje się przy wyjściu z pola, zamknięciu karty albo przejściu do innego domu
function notaDyk() { const n = $('note'); if (n.dataset.dyk || notaZmieniona()) { delete n.dataset.dyk; n.dispatchEvent(new Event('change')); } }
// Nagrywanie kończy WYŁĄCZNIE „Stop” (prośba użytkownika 17.12): Chrome na Androidzie sam kończy rozpoznawanie po ciszy
// albo po ok. minucie – wtedy od razu startujemy je ponownie (przy błędach no-speech/network też, najwyżej 15 razy z rzędu
// bez żadnego tekstu). Tekst dopisuje się na bieżąco; zatwierdzony fragment jednej sesji trafia do „gotowe” dopiero przy jej końcu,
// więc po ponownym starcie nic się nie dubluje. Nagrywanie kończy się też przy zamknięciu karty/formularza i zgaszeniu ekranu.
const MIC = { r: null, pole: null, btn: null, stop: true, t0: 0, h: null, baza: '', gotowe: '', fin: '', tmp: '', bledy: 0, pom: 0, reczne: false };
const micLacz = (...a) => a.map(t => String(t || '').trim()).filter(Boolean).join(' ');
// Tekst poprawiony albo dopisany ręcznie w trakcie nagrywania (B3 kontrolera, 22.12) staje się nową podstawą („baza”), a rozpoznane słowa
// tylko się do niej dopisują. „pom” – ile słów bieżącej sesji jest już w tej podstawie (rozpoznawanie oddaje za każdym razem całą sesję od początku).
const micSlowa = t => String(t || '').split(/\s+/).filter(Boolean);
const micReszta = (s, ...a) => micSlowa(micLacz(...a)).slice(s.pom).join(' ');
const micTekst = (s, ...a) => { const r = micLacz(s.gotowe, micReszta(s, ...a)); return r ? s.baza + (s.baza && !/\s$/.test(s.baza) ? ' ' : '') + r : s.baza; };
function micPokaz() {
  const p = MIC.pole, t = p && micTekst(MIC, MIC.fin, MIC.tmp); if (!p || p.value === t) return;
  const a = p.selectionStart, b = p.selectionEnd; p.value = t;
  if (MIC.reczne && document.activeElement === p) p.setSelectionRange(a, b);   // kursor zostaje tam, gdzie użytkownik pisze
  if (p.id !== 'note') szfZapisz();
}
document.addEventListener('input', e => { if (MIC.pole && e.target === MIC.pole) Object.assign(MIC, { baza: MIC.pole.value, gotowe: '', pom: micSlowa(micLacz(MIC.fin, MIC.tmp)).length, reczne: true }); });
function micWynik(e) {   // w sesji: wszystkie zatwierdzone fragmenty + bieżący roboczy (Android potrafi powtarzać narastająco – zostaje dłuższy)
  const fin = []; let tmp = '';
  for (let i = 0; i < e.results.length; i++) { const t = e.results[i][0].transcript.trim(); if (!e.results[i].isFinal) { tmp += ' ' + t; continue; }
    if (fin.length && t.toLowerCase().startsWith(fin[fin.length - 1].toLowerCase())) fin[fin.length - 1] = t; else if (t) fin.push(t); }
  return [fin.join(' '), tmp.trim()];
}
function micSesja() {   // jedna sesja rozpoznawania; po jej końcu – nowa, dopóki nie ma „Stop”
  const r = new SR(); r.lang = 'pl-PL'; r.interimResults = true; r.continuous = true; r.maxAlternatives = 1;
  r.onresult = e => { [MIC.fin, MIC.tmp] = micWynik(e); if (MIC.fin || MIC.tmp) MIC.bledy = 0; micPokaz(); };
  r.onerror = e => { if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'audio-capture') {
      MIC.stop = true; msg(e.error === 'audio-capture' ? 'Mikrofon zajęty albo niedostępny.' : 'Brak zgody na mikrofon – zezwól w ustawieniach strony albo użyj mikrofonu na klawiaturze.', 5000); }
    else MIC.bledy++; };
  r.onend = () => { MIC.gotowe = micLacz(MIC.gotowe, micReszta(MIC, MIC.fin || MIC.tmp)); MIC.fin = MIC.tmp = ''; MIC.pom = 0; MIC.r = null; micPokaz();
    if (!MIC.stop && MIC.bledy < 15 && document.visibilityState === 'visible') { setTimeout(() => { if (!MIC.stop && !MIC.r) micSesja(); }, 120); return; }
    if (!MIC.stop) msg('Rozpoznawanie mowy przerwane – naciśnij mikrofon, żeby mówić dalej.', 3500);
    micKoniec(); };
  MIC.r = r; try { r.start(); } catch (e) { MIC.r = null; MIC.stop = true; msg('Nie udało się włączyć mikrofonu.', 3000); micKoniec(); }
}
function micKoniec() {   // po Stop (albo awarii): pasek znika, tekst do poprawki
  MIC.stop = true; clearInterval(MIC.h); $('micbar').hidden = true; if (MIC.btn) MIC.btn.classList.remove('nagr');
  const p = MIC.pole; MIC.pole = MIC.btn = null; if (!p) return;
  if (p.value !== MIC.baza) { p.dataset.dyk = '1'; if (p.id === 'note') szkZapisz(); p.focus(); msg('Sprawdź tekst – możesz go poprawić.', 2500); }
}
function micStop() { if (MIC.stop && !MIC.r) return micKoniec(); MIC.stop = true; if (MIC.r) try { MIC.r.stop(); } catch (e) { micKoniec(); } else micKoniec(); }
// Przejście do innego domu albo zamknięcie karty bez „Stop” (R3, 22.12): pole notatki jest wspólne dla wszystkich domów, a mowa kończy się
// z opóźnieniem – dlatego od razu odłączamy pole od nagrywania. Tekst z pola zapisuje przy tym domu notaDyk() (zaraz po tej funkcji),
// a słowa, które rozpoznawanie odda dopiero po chwili, dopisujemy do jego notatki, o ile nikt jej w tym czasie nie zmienił.
function micOdlacz() {
  const r = MIC.r, p = MIC.pole && MIC.pole.id === 'note' ? cur : null;
  if (!p) return micStop();   // nic się nie nagrywa albo pole formularza
  const przed = { baza: MIC.baza, gotowe: MIC.gotowe, pom: MIC.pom }, byl = $('note').value.trim(); let nowy = null;
  MIC.r = MIC.pole = null; MIC.stop = true; clearInterval(MIC.h); $('micbar').hidden = true; if (MIC.btn) MIC.btn.classList.remove('nagr'); MIC.btn = null;
  if (!r) return;
  r.onerror = null; r.onresult = e => { nowy = micTekst(przed, ...micWynik(e)).trim(); };
  r.onend = () => { const d = teraz(p); if (nowy && nowy !== byl && (d.notatka || '').trim() === byl && !(cur && cur.id === d.id && notaZmieniona())) save(d, { notatka: nowy }); };
  try { r.stop(); } catch (e) {}
}
function micStart(pole, btn) {
  if (!MIC.stop || MIC.r) { micStop(); return; }
  if (!SR) { pole.focus(); msg('Ta przeglądarka nie zamienia mowy na tekst – użyj mikrofonu na klawiaturze telefonu (ikonka nad literami).', 5000); return; }
  Object.assign(MIC, { pole, btn, stop: false, t0: Date.now(), baza: pole.value.replace(/\s+$/, ''), gotowe: '', fin: '', tmp: '', bledy: 0, pom: 0, reczne: false });
  btn.classList.add('nagr'); $('micbar').hidden = false;
  const zeg = () => { const s = Math.floor((Date.now() - MIC.t0) / 1000); $('micczas').textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
  zeg(); clearInterval(MIC.h); MIC.h = setInterval(zeg, 500); micSesja();
}
document.addEventListener('click', e => { const b = e.target.closest('[data-mic]'); if (!b) return; e.preventDefault(); const pole = $(b.dataset.mic); if (pole) micStart(pole, b); });
$('micstop').addEventListener('click', () => micStop());
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') micStop(); });
// karta domu: podyktowana notatka zapisuje się przy wyjściu z pola (zmiana z programu nie wywołuje „change”)
$('note').addEventListener('blur', notaDyk);

$('mojeclose').onclick = () => zamknijPytajac($('moje'), () => { $('moje').classList.remove('open'); mojeForm = null; });
$('mojebody').addEventListener('click', e => {
  const mm = e.target.closest('[data-mm]');
  if (mm) { const d = new Date(mojeMies[0], mojeMies[1] + Number(mm.dataset.mm), 1); mojeMies = [d.getFullYear(), d.getMonth()]; fillMoje(); return; }
  const ym = e.target.closest('[data-ym]'); if (ym) { const [a, b] = ym.dataset.ym.split('-').map(Number); mojeMies = [a, b]; fillMoje(); return; }
  if (e.target.closest('#mcelbtn')) { const Y = new Date().getFullYear(); celForm(mojeMies[0] > Y ? mojeMies[0] : Y); fillMoje(); $('mojebody').scrollTop = 0; return; }
  const cr = e.target.closest('[data-celrok]'); if (cr) { mojeForm.rok = Number(cr.dataset.celrok); fillMoje(); return; }
  const pr = e.target.closest('[data-pin]');
  if (pr) { const p = byId[pr.dataset.pin]; if (p) { $('moje').classList.remove('open'); zListy(p, 14); } return; }
  const fb = e.target.closest('[data-f]'); if (!fb) return;
  const a = fb.dataset.f;
  if (a === 'anuluj') { mojeForm = null; celSzkic(); fillMoje(); return; }
  if (a === 'rozloz') {   // rok minus to, co już podpisane i wpisane, po równo na puste miesiące
    const { ms, s, byly, rok } = celSuma(), puste = ms.filter(o => !Number(mojeForm.v[o])), zost = rok - s - byly;
    if (!rok) { msg('Najpierw wpisz cel na cały rok.'); return; }
    if (!puste.length) { msg('Wszystkie miesiące mają już cel.'); return; }
    if (zost <= 0) { msg('Miesiące już dają cel na ten rok.'); return; }
    puste.forEach((o, i) => { const x = Math.floor(zost / puste.length) + (i < zost % puste.length ? 1 : 0); mojeForm.v[o] = x ? String(x) : ''; }); celSzkic(); fillMoje(); return;
  }
  if (a === 'cel') {
    for (const i of $('mojebody').querySelectorAll('[data-okres]')) if (i.validity.badInput) { msg('Cel to liczba, np. 9.'); i.focus(); return; }
    const v = celZmiany(), zle = Object.entries(v).find(([o, n]) => n !== null && !(Number.isInteger(n) && n > 0 && n <= celMax(o)));
    if (zle) { msg(zle[0] === 'dzien' ? 'Cel dzienny: od 0 do 500 domów.' : `Cel na ${zle[0].length > 4 ? 'miesiąc' : 'rok'}: liczba umów od 0 do ${celMax(zle[0])}.`); return; }
    mojeForm = null; celSzkic();
    if (Object.keys(v).length) {
      for (const o in v) if (v[o]) MOJE.cele[o] = v[o]; else delete MOJE.cele[o];
      MQ.push({ op: 'cele', v }); mojeSaveLocal(); msg('Zapisano cele.'); celPokaz(); fillMoje(); mojeWyslij();
    } else fillMoje();
  }
});
window.addEventListener('online', () => { if (started && ME && (localStorage.getItem(mQKey()) || '[]') !== '[]') { mojeLoadLocal(); mojeWyslij(); } });

// ---------- Grafik spotkań ----------
let grafPast = false, grafPow = false;
const dayKey = d => d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate();
function dayLabel(d) {
  const t = new Date(); t.setHours(0, 0, 0, 0); const x = new Date(d); x.setHours(0, 0, 0, 0);
  const diff = Math.round((x - t) / 864e5), long = x.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
  return diff === 0 ? 'Dziś, ' + long : diff === 1 ? 'Jutro, ' + long : diff === -1 ? 'Wczoraj, ' + long : long.charAt(0).toUpperCase() + long.slice(1);
}
// dzisiejsze spotkania: moje = tylko te, które prowadzę; inaczej tak, jak pokazuje je „Grafik”
const dzisSpotkania = moje => { const k = dayKey(new Date());
  return !ME ? [] : P.filter(p => p.status === 'spotkanie' && p.termin && dayKey(new Date(p.termin)) === k && (moje || !szefRola() ? owner(p) === ME.id : byWho(p))); };
function openGrafik() { closeSheets(); fillGrafik(); $('grafik').classList.add('open'); }
function fillGrafik() {
  const pb = $('grafikseg').querySelector('[data-p="2"]'); pb.hidden = !POWROT; $('grafikseg').style.gridTemplateColumns = POWROT ? '1fr 1fr 1fr' : '';
  if (!POWROT) grafPow = false;
  if (grafPow) return fillPowroty();
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const all = P.filter(p => p.status === 'spotkanie' && byWho(p) && (!ME || ME.rola !== 'handlowiec' || owner(p) === ME.id));
  const noDate = all.filter(p => !p.termin);
  const list = all.filter(p => p.termin && (grafPast ? new Date(p.termin) < t0 : new Date(p.termin) >= t0))
    .sort((a, b) => (grafPast ? -1 : 1) * (new Date(a.termin) - new Date(b.termin)));
  $('grafikwho').innerHTML = whoSelect();
  document.querySelectorAll('#grafikseg button').forEach(b => b.classList.toggle('on', b.dataset.p === (grafPast ? '1' : '0')));
  $('grafiksub').textContent = grafPast ? 'Spotkania, które już się odbyły' : 'Umówione spotkania od dziś';
  const lead = ME && ME.rola !== 'handlowiec';
  const slot = p => {
    const d = p.termin ? new Date(p.termin) : null;
    return `<li class="slot${grafPast ? ' past' : ''}" data-id="${esc(p.id)}"><div class="tm"><b>${d ? d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) : '–'}</b>` +
      `<small>${d ? d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' }) : 'bez terminu'}</small></div><div class="bd"><b>${esc(clientName(p) || 'Klient')}</b>` +
      `<div>${esc(title(p))}${p.gmina ? ', gm. ' + esc(p.gmina) : ''}</div>` + (p.notatka ? `<div>${esc(p.notatka)}</div>` : '') +
      `<div class="d4"><small>${lead && owner(p) ? 'Prowadzi: ' + esc(uname(owner(p))) : ''}</small>` +
      (p.klient_telefon ? `<a class="go call" href="tel:${esc(digits(p.klient_telefon))}">${ic('phone')}Zadzwoń</a>` : '') +
      `<a class="go" href="${navUrl(p)}" target="_blank" rel="noopener">${ic('nav')}Jedź</a></div></div></li>`;
  };
  let h = '', last = '';
  for (const p of list) {
    const d = new Date(p.termin), k = dayKey(d);
    if (k !== last) { last = k; h += `<li class="day${k === dayKey(new Date()) ? ' today' : ''}">${esc(dayLabel(d))}</li>`; }
    h += slot(p);
  }
  if (!grafPast && noDate.length) h += '<li class="day">Bez terminu (dopisz go w karcie domu)</li>' + noDate.map(slot).join('');
  $('grafikul').innerHTML = h || `<li class="empty">${grafPast ? 'Brak minionych spotkań.' : 'Brak umówionych spotkań. Pojawią się tu same po nadaniu statusu „Spotkanie umówione”.'}</li>`;
}
function fillPowroty() {   // C4: domy „Odwiedzić ponownie” z terminem powrotu – zaległe, potem po dniach
  document.querySelectorAll('#grafikseg button').forEach(b => b.classList.toggle('on', b.dataset.p === '2'));
  $('grafikwho').innerHTML = whoSelect();
  $('grafiksub').textContent = 'Domy „Odwiedzić ponownie” z terminem powrotu';
  const lead = ME && ME.rola !== 'handlowiec', n = Date.now();
  const list = P.filter(p => p.status === 'ponownie' && p.powrot && byWho(p) && (!ME || ME.rola !== 'handlowiec' || mojPowrot(p)))
    .sort((a, b) => new Date(a.powrot) - new Date(b.powrot));
  const slot = p => { const d = new Date(p.powrot), nota = (p.notatka || '').split('\n').pop();
    return `<li class="slot${d < n ? ' late' : ''}" data-id="${esc(p.id)}"><div class="tm"><b>${d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}</b>` +
      `<small>${d.toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })}</small></div><div class="bd"><b>${esc(title(p))}</b>` +
      (p.gmina ? `<div>gm. ${esc(p.gmina)}</div>` : '') + (nota ? `<div>${esc(nota)}</div>` : '') +
      `<div class="d4"><small>${lead && p.zmienil ? 'Ustawił(a): ' + esc(uname(p.zmienil)) : ''}</small>` +
      `<a class="go" href="${navUrl(p)}" target="_blank" rel="noopener">${ic('nav')}Jedź</a></div></div></li>`; };
  let h = '', last = '';
  const late = list.filter(p => new Date(p.powrot) < n);
  if (late.length) h += '<li class="day late">Zaległe</li>' + late.map(slot).join('');
  for (const p of list.filter(p => new Date(p.powrot) >= n)) {
    const d = new Date(p.powrot), k = dayKey(d);
    if (k !== last) { last = k; h += `<li class="day${k === dayKey(new Date()) ? ' today' : ''}">${esc(dayLabel(d))}</li>`; }
    h += slot(p);
  }
  $('grafikul').innerHTML = h || '<li class="empty">Brak terminów powrotu. Ustawisz je w karcie domu ze statusem „Odwiedzić ponownie” albo po „Nikogo nie ma”.</li>';
}
$('grafikbtn').onclick = () => { grafPow = false; openGrafik(); };
$('grafikclose').onclick = () => $('grafik').classList.remove('open');
$('grafikseg').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) { grafPow = b.dataset.p === '2'; if (!grafPow) grafPast = b.dataset.p === '1'; fillGrafik(); } });
$('grafikul').addEventListener('click', e => {
  if (e.target.closest('a')) return; const li = e.target.closest('li[data-id]'); if (!li) return;
  const p = byId[li.dataset.id]; if (!p) return;
  $('grafik').classList.remove('open'); zListy(p, 14);
});
$('dealsul').addEventListener('click', e => {
  if (e.target.closest('a')) return; const li = e.target.closest('li[data-id]'); if (!li) return;
  const p = byId[li.dataset.id]; if (!p) return;
  $('deals').classList.remove('open'); zListy(p, 14);
});

// ---------- Szukaj adresu (14.12.2026) ----------
// 1) Domy z pinezek, które aplikacja już ma w pamięci (bez internetu, na bieżąco przy pisaniu).
// 2) Na żądanie („Szukaj w całej Polsce” albo Enter): geokoder GUGiK UUG (oficjalne punkty adresowe PRG; bezpłatny, bez klucza
//    i konta; ta sama usługa co adres przy „Dodaj dom”). Wysyłamy WYŁĄCZNIE tekst wpisany przez użytkownika – nic z bazy.
//    Zasada Z2: nie częściej niż 1 zapytanie na 1,5 s, najwyżej 100 na dobę na telefon, treść odpowiedzi sprawdzana (zły JSON = błąd, nie wynik).
const SZ_MIN_MS = 1500, SZ_DOBA = 100, SZ_KEY = 'pv_szuk_licznik';
const szNorm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/ł/g, 'l').replace(/[^a-z0-9]+/g, ' ').trim();
let szLast = 0, szMark = null;
const szBezKodu = t => String(t || '').replace(/\b\d{2}\s*-\s*\d{3}\b/g, ' ').replace(/\s*,\s*(,\s*)+/g, ', ').replace(/^[\s,]+|[\s,]+$/g, '').replace(/\s{2,}/g, ' ');   // kod pocztowy NN-NNN psuje wyszukiwanie – usuwamy
function szLokalne(q) {
  const tok = szNorm(szBezKodu(q)).split(' ').filter(Boolean); if (!tok.length) return [];
  const ref = map.getCenter(), out = [];
  for (const p of P) {
    const h = ' ' + szNorm([p.adres, p.miejscowosc, p.gmina].filter(Boolean).join(' ')) + ' ';
    if (tok.every(t => /^\d/.test(t) ? h.includes(' ' + t + ' ') : h.includes(t))) out.push([dist({ lat: ref.lat, lon: ref.lng }, p), p]);
    if (out.length > 400) break;
  }
  return out.sort((a, b) => a[0] - b[0]).slice(0, 8).map(x => x[1]);
}
function szLicznik() {
  const d = todayStr(); let c; try { c = JSON.parse(localStorage.getItem(SZ_KEY) || 'null'); } catch (e) {}
  return c && c.d === d ? c : { d, n: 0 };
}
async function szUUG(q) {   // zwraca listę {nazwa, lat, lon} albo rzuca błąd z komunikatem dla człowieka
  const c = szLicznik(); if (c.n >= SZ_DOBA) throw new Error('Dzisiejszy limit wyszukiwań w całej Polsce się wyczerpał. Spróbuj jutro.');
  const w = szLast + SZ_MIN_MS - Date.now(); if (w > 0) await new Promise(r => setTimeout(r, w));
  szLast = Date.now(); c.n++; try { localStorage.setItem(SZ_KEY, JSON.stringify(c)); } catch (e) {}
  const u = 'https://services.gugik.gov.pl/uug/?request=GetAddress&srid=4326&address=' + encodeURIComponent(q);
  let d; try { const r = await fetch(u); d = JSON.parse(await r.text()); } catch (e) { throw new Error('Wyszukiwarka adresów nie odpowiada. Sprawdź internet i spróbuj za chwilę.'); }
  if (!d || typeof d !== 'object' || !('results' in d)) throw new Error('Wyszukiwarka adresów zwróciła nieczytelną odpowiedź. Spróbuj za chwilę.');
  return Object.values(d.results || {}).map(v => {
    const lat = parseFloat(v.y), lon = parseFloat(v.x); if (!(lat > 48 && lat < 55.5 && lon > 13.5 && lon < 24.5)) return null;
    const j = String(v.jednostka || '').replace(/[{}"]/g, '').split(',').filter(x => x && x !== 'Polska');
    const gm = j.length > 2 ? j[j.length - 1] : '';
    const nazwa = [v.street ? v.street + (v.number ? ' ' + v.number : '') : (v.number ? (v.city || '') + ' ' + v.number : ''), v.city].filter(Boolean)
      .filter((x, i, a) => !(i && a[0].startsWith(x))).join(', ') || v.city || q;
    return { nazwa, opis: [d.type === 'city' ? 'miejscowość' : d.type === 'street' ? 'ulica' : '', gm ? 'gm. ' + gm : '', j[0] ? 'woj. ' + j[0] : ''].filter(Boolean).join(' · '), lat, lon };
  }).filter(Boolean).slice(0, 8);
}
function szPokaz(lok, zew, stan) {
  const q = szBezKodu($('szq').value);
  let h = lok.map(p => `<li data-id="${esc(p.id)}"><span class="dot" style="background:${(STAT[cat(p)] || STAT.nowe).color}"></span><div class="t"><div>${esc(title(p))}</div><small>${[p.gmina ? 'gm. ' + esc(p.gmina) : '', 'dom na mapie'].filter(Boolean).join(' · ')}</small></div></li>`).join('');
  if (q && !lok.length && !zew) h += `<li class="empty">${isAdmin() ? 'Brak takiego domu wśród domów wczytanych teraz na mapę.' : !CALY ? 'Brak takiego domu w okolicach wczytanych do telefonu. Szukaj w całej Polsce – jeśli dom jest na Twoim terenie, otworzy się jego karta.' : 'Brak domu z takim adresem wśród Twoich pinezek.'}</li>`;
  if (zew) h += zew.map((r, i) => `<li data-g="${i}"><svg class="ic"><use href="#i-pin"/></svg><div class="t"><div>${esc(r.nazwa)}</div><small>${esc(r.opis || 'adres')}</small></div></li>`).join('') ||
    `<li class="empty">Nie znaleziono adresu. Wpisz go tak: „Miejscowość, ulica numer” albo „Miejscowość numer”.</li>`;
  if (stan) h += `<li class="empty">${esc(stan)}</li>`;
  if (q.length >= 3 && !zew && !stan) h += `<li data-a="uug" class="szall">${ic('map')}<div class="t"><div>Szukaj „${esc(q)}” w całej Polsce</div><small>Adresy z państwowego rejestru (GUGiK)</small></div></li>`;
  $('szul').innerHTML = h; szPokaz.zew = zew || null;
}
function szOtworz() { closeSheets(); setAdd(false); $('szuk').classList.add('open'); szPokaz(szLokalne($('szq').value), null); setTimeout(() => $('szq').focus(), 50); }
function szZamknij() { $('szuk').classList.remove('open'); $('szq').blur(); }
async function szCalaPolska() {
  const q = szBezKodu($('szq').value); if (q.length < 3 || szCalaPolska.busy === q) return;   // to samo zapytanie w toku – nie powtarzamy
  const lok = szLokalne(q);
  if (szCalaPolska.last && szCalaPolska.last.q === q) { szPokaz(lok, szCalaPolska.last.r); return; }   // już znalezione – bez ponownego zapytania
  szPokaz(lok, null, 'Szukam…'); szCalaPolska.busy = q;
  try { const r = await szUUG(q); szCalaPolska.last = { q, r }; if (szBezKodu($('szq').value) === q) szPokaz(lok, r); }
  catch (e) { if (szBezKodu($('szq').value) === q) szPokaz(lok, null, e.message); }
  finally { szCalaPolska.busy = null; }
}
function szDoPunktu(r) {   // adres spoza pinezek: mapa do punktu + znacznik; jeśli w pobliżu jest pinezka – otwieramy jej kartę
  szZamknij(); if (szMark) szMark.remove();
  szMark = L.marker([r.lat, r.lon], { icon: L.divIcon({ className: '', html: '<div class="szmark"></div>', iconSize: [26, 26] }), interactive: false, zIndexOffset: 900 }).addTo(map)
    .bindTooltip(esc(r.nazwa), { permanent: true, direction: 'top', offset: [0, -14], className: 'tlabel' });
  map.setView([r.lat, r.lon], Math.max(map.getZoom(), Z_DOM));
  const blisko = () => { let b = null, bd = 30; for (const p of P) { const d = dist(r, p); if (d < bd) { bd = d; b = p; } } return b; };
  const p = blisko(); if (p) { zListy(p, Z_DOM); return; }
  if (!viewMode()) {
    const znak = szMark; kafWczytaj(tBox(r, 60)).then(() => { if (szMark === znak && !cur) { const q = blisko(); if (q) zListy(q, Z_DOM); } }).catch(() => msg('Nie udało się sprawdzić, czy ten dom jest na Twoim terenie.', 4000)); return;
  }
  setTimeout(() => { if (szMark && !cur) { const q = blisko(); if (q) zListy(q, Z_DOM); } }, 2500);   // admin: pinezki obszaru dociągają się po przesunięciu mapy
}
$('szbtn').onclick = szOtworz;
$('szclose').onclick = szZamknij;
$('szq').addEventListener('input', () => { clearTimeout(szOtworz.t); szOtworz.t = setTimeout(() => szPokaz(szLokalne($('szq').value), null), 120); });
$('szq').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); szCalaPolska(); } });
$('szul').addEventListener('click', e => {
  const li = e.target.closest('li'); if (!li) return;
  if (li.dataset.a === 'uug') { szCalaPolska(); return; }
  if (li.dataset.id) { const p = byId[li.dataset.id]; if (!p) return; szZamknij(); if (szMark) { szMark.remove(); szMark = null; } zListy(p, Z_DOM); return; }
  if (li.dataset.g != null && szPokaz.zew) szDoPunktu(szPokaz.zew[+li.dataset.g]);
});
map.on('click', () => { if (szMark && !$('szuk').classList.contains('open')) { szMark.remove(); szMark = null; } });

// ---------- Wizualizacja montażu (27.12.2026) ----------
// Osobny moduł w folderze wizualizacja/. Jego most.js wczytujemy dopiero po dotknięciu przycisku, więc start aplikacji od niego nie zależy;
// gdy pliki się nie pobiorą, jest tylko komunikat. Po podmianie folderu modułu wpisz tu numer z jego most.js.
const WIZ_WERSJA = '202612281200';
const wizCzas = (co, ms) => Promise.race([co, new Promise((ok, no) => setTimeout(() => no(new Error('za długo')), ms))]);
// jedno pobieranie naraz: spóźniony plik wczytany drugi raz podmieniłby otwarty już moduł na nowy, pusty; po błędzie następne dotknięcie próbuje od nowa
const wizMost = () => wizMost.p = wizMost.p || new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = 'wizualizacja/most.js?v=' + WIZ_WERSJA; s.onload = ok; s.onerror = () => { s.remove(); wizMost.p = null; no(new Error('most.js')); }; document.head.append(s); });
const wizAdres = p => p.adres ? title(p) : [kodP(p), p.miejscowosc].filter(Boolean).join(' ');   // bez napisu „Dom z PV (bez adresu)”
// Moduł bierze adres z karty tylko przy innym domu niż ostatnio; przy tym samym czyta szkic, a tego może nie być albo ma pusty adres.
// Dlatego po starcie modułu (WIZ.gotowe) puste pole uzupełniamy; wpisanego adresu nie ruszamy. „change” zapisuje cały szkic: moduł przy odtwarzaniu
// zdjęć zapisuje go bez widoku z góry. Gdy pamięć urządzenia nie odpowiada, adres wpisujemy po 3 s bez zapisu („input”), żeby nie nadpisać szkicu.
function wizAdresPilnuj(adres) {
  const o = document.querySelector('iframe[src*="/wizualizacja/"]'), t0 = Date.now(); let wpisany = false; if (!o) return;
  const t = setInterval(() => {
    if (!o.isConnected) return clearInterval(t);
    try {
      const w = o.contentWindow, a = w.document.getElementById('adres'), gotowe = !!(w.WIZ && w.WIZ.gotowe);
      if (!a || (!gotowe && (wpisany || Date.now() - t0 < 3000))) return;
      if (gotowe) clearInterval(t);
      wpisany = true; if (!a.value.trim()) a.value = adres;
      a.dispatchEvent(new w.Event(gotowe ? 'change' : 'input', { bubbles: true }));
    } catch (e) {}
  }, 50);
}
$('wizbtn').onclick = async () => {
  const id = cur && cur.id, b = $('wizbtn'); if (!id || b.disabled) return;
  if (!navigator.onLine) return msg('Wizualizacja wymaga internetu – otwórz ją, gdy wróci zasięg.', 4000);
  b.disabled = true;
  try {
    // strona modułu musi odpowiadać, zanim zasłoni mapę: bez niej ramka byłaby pusta i bez przycisku powrotu
    await wizCzas(Promise.all([wizMost(), fetch('wizualizacja/index.html', { method: 'HEAD', cache: 'no-store' }).then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); })]), 10000);
    await wizCzas(ensureFull(cur), 3000).catch(() => {});   // administrator: kod pocztowy jest dopiero w pełnym wierszu
    const p = cur; if (!p || p.id !== id) return;   // w tym czasie zamknięto kartę albo otwarto inny dom
    micOdlacz(); notaDyk();
    window.WizualizacjaMontazu.otworz({ klient: p.id, adres: wizAdres(p), lat: p.lat, lon: p.lon, historia: !WST.on, funkcja: cfg.url + '/functions/v1/quick-service', apikey: cfg.key,
      token: async () => { const { data } = await sb.auth.getSession(); return data && data.session && data.session.access_token; } });
    wizAdresPilnuj(wizAdres(p)); wstWpisy();
  } catch (e) { msg('Nie udało się otworzyć wizualizacji. Sprawdź internet i spróbuj ponownie.', 4000); }
  finally { b.disabled = false; }
};
// Wylogowanie: usuwa z urządzenia zdjęcia i formularz ostatniego klienta. Bez wczytanego modułu robi to samo; najwyżej 1 s i nigdy nie zatrzymuje wylogowania.
async function wizWyczysc() {
  try {
    if (window.WizualizacjaMontazu) return await wizCzas(window.WizualizacjaMontazu.wyczysc(), 1000);
    localStorage.removeItem('wiz_klient'); indexedDB.deleteDatabase('wizualizacja');
  } catch (e) {}
}

// ---------- „Wstecz” w telefonie (31.12.2026) ----------
// Zamyka to, co jest na wierzchu: pytanie, skaner, formularz, okno, menu, kartę domu. Dopiero z samej mapy wychodzi z aplikacji, po drugim naciśnięciu.
// Każda otwarta warstwa ma swój wpis w historii przeglądarki, a do tego jest WST.zapas wpisów. Dokładamy je tylko po dotknięciu ekranu: wpis dodany po „wstecz” bez dotknięcia
// sprawia, że Chrome pomija wszystkie wpisy strony i następne „wstecz” wychodzi z aplikacji (weto kontroli 31.12). Kto naciska samo „wstecz”, zużywa zapas; gdy się skończy,
// przeglądarka wyjdzie i tego strona nie zatrzyma – wpisane dane są wtedy w szkicu. Zamknięcie krzyżykiem zostawia wpis na zapas: następne „wstecz” i tak zamyka to, co widać. Zapisywanie bez zmian: okna zamykają ich własne przyciski.
// iPhone nie ma tego przycisku, a przesunięcie palcem od krawędzi mapy uruchamiałoby cofanie, więc tam nic się nie zmienia.
const WST = { on: !/iPhone|iPad|iPod/.test(navigator.userAgent) && !(/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1), n: (history.state && history.state.pvw) || 0, menu: false, leci: false, dotyk: false, zapas: 8 };
const wstOkna = () => [...document.querySelectorAll('.sheet.open')].filter(s => s.id !== 'sheet');
function wstWarstwy() {   // od spodu do wierzchu: co zrobi „wstecz”
  const l = [], kl = id => () => $(id).click(), rk = document.getElementById('radkarta'), W = window.WizualizacjaMontazu;
  if ($('login').style.display !== 'none') return l;
  if (pickStart) l.push(kl('thint'));
  if (tool) l.push(async () => { const t = tool; t.name = ($('toolname') || {}).value;
    if (t.mode !== 'trasa' && t.mode !== 'zespol' && ((t.pts || []).length || t.found || t.name) && !(await pytaj('Wyjść bez zapisania?', 'Teren nie jest jeszcze przydzielony.', 'Tak, wyjdź'))) return;
    if (tool === t) endTool(true); });
  if (addMode) l.push(() => setAdd(false));
  if (rk && !rk.hidden) l.push(() => rk.querySelector('.rx').click());
  if ($('sheet').classList.contains('open')) {
    l.push(close);
    if ($('sheet').classList.contains('form')) l.push(async () => {
      const p = cur; if (formStan() !== openForm.stan && !(await pytaj('Wyjść bez zapisania?', 'Wpisane dane nie są zapisane.', 'Tak, wyjdź'))) return;
      if (cur && p && cur.id === p.id) closeForm(); });
  }
  for (const s of wstOkna()) {
    const w = s.querySelector('[data-wroc]'), wroc = !!w && (s.id === 'team' || s.id === 'track' || WST.menu);   // otwarte z menu wraca do menu, otwarte z mapy – na mapę
    if (wroc) l.push(() => {}); if (s.id === 'track') l.push(() => {});   // miejsce na menu (śledzenie: jeszcze na „Zespół”), do którego wróci
    l.push(() => (wroc ? w : s.querySelector('.x')).click());
    if (s.id === 'deals' && !$('dealsback').hidden) l.push(kl('dealsback'));
    if (s.id === 'moje' && mojeForm) l.push(async () => { if (niezapisane(s) && !(await porzuc(s))) return; mojeForm = null; fillMoje(); });
  }
  if ($('panel').classList.contains('open')) l.push(kl('panelclose'));
  if (QS.otw) l.push(qsZamknij);
  if (!$('konf').hidden) l.push(() => { const b = document.querySelector('#konf [data-kf=pozniej]'); if (!b.disabled) b.click(); });   // „Zdecyduję później”: zmiana czeka w telefonie
  if (!$('pyt').hidden) l.push(() => document.querySelector('#pyt [data-p=nie]').click());
  if (!$('skan').hidden) l.push(() => { if (!(SKAN.strony.length || SKAN.img) || confirm('Zamknąć skaner bez zapisu?')) skanZamknij(); });
  if (!$('mz').hidden) l.push(kl('mzx'));
  if (W && W.otwarta()) l.push(() => W.zamknij());
  return l;
}
function wstWpisy() {
  const men = $('panel').classList.contains('open'); WST.menu = men || (WST.menu && wstOkna().length > 0);
  if (!WST.on || !WST.dotyk || $('login').style.display !== 'none') return;   // dotyk – ekran dotknięty od ostatniego „wstecz”
  const ile = wstWarstwy().length + 1 + WST.zapas;
  while (WST.n < ile) history.pushState({ pvw: ++WST.n }, '');
}
if (WST.on) {
  const mo = new MutationObserver(wstWpisy);
  document.querySelectorAll('.sheet, #panel, #qs, #konf, #pyt, #skan, #mz').forEach(e => mo.observe(e, { attributes: true, attributeFilter: ['class', 'hidden'] }));
  document.addEventListener('click', e => { if (e.isTrusted) WST.dotyk = true; setTimeout(wstWpisy, 0); }, true);   // isTrusted: nie kliknięcia z kodu
  window.addEventListener('popstate', e => {
    const s = (e.state && e.state.pvw) || 0, cofniecie = s < WST.n; WST.n = s; WST.dotyk = false;
    if (WST.leci) { WST.leci = false; return; } if (!cofniecie) return;
    const l = wstWarstwy();
    if (!l.length) { if (s) { WST.leci = true; history.go(-s); } msg('„Wstecz” jeszcze raz, żeby wyjść', 2500); return; }
    const a = document.activeElement; if (a && a !== document.body && a.blur) a.blur();   // jak przy dotknięciu ✕: wyjście z pola zapisuje notatkę
    l[l.length - 1](); setTimeout(wstWpisy, 0);
  });
}

// ---------- Logowanie i start ----------
$('reloadbtn').onclick = async () => { $('panel').classList.remove('open'); TERPOLY.clear(); try { await loadTeam(); } catch (e) {} reload(false, { adm: true, pelne: true }); };
// Wyloguj – tylko to urządzenie (13.12: domyślne signOut() wylogowywało wszystkie urządzenia i narzędzia na tym koncie)
// P8 (21.12): zmiana zrobiona tuż przed wylogowaniem – najpierw wysyłamy kolejkę (do 8 s). Czego się nie da wysłać, zostaje
// w telefonie przypisane do tego konta i wyśle się po ponownym zalogowaniu na nie (nigdy bez konta ani z cudzego).
const wyloguj = async scope => {
  if (navigator.onLine && OQ.some(x => moj(x) && !x.konflikt)) {
    msg('Wysyłam zmiany przed wylogowaniem…', 8000); const kon = new Promise(r => setTimeout(r, 8000));
    await Promise.race([syncQueue(), kon]); if (OQ.some(x => moj(x) && !x.konflikt && !x.inf)) await Promise.race([syncQueue(), kon]);
  }
  const n = OQ.filter(moj).length;
  if (n && !(await pytaj('Niewysłane zmiany: ' + n + '. Wylogować?', msg.brak ? 'Telefon nie ma miejsca na ich zapis – po wylogowaniu te zmiany PRZEPADNĄ.' : 'Zmiany zostaną w tym telefonie i wyślą się po ponownym zalogowaniu na to samo konto. Nie czyść danych przeglądarki.', 'Wyloguj'))) return;
  GEN++; LOADED = null;   // zamykana strona nie zapisze już domów w pamięci telefonu (cacheSave)
  try { localStorage.removeItem(PCACHE); localStorage.removeItem(TRK); if (ME) { localStorage.removeItem('pv_moje_' + ME.id); localStorage.removeItem(vKey()); localStorage.removeItem(szfKl()); localStorage.removeItem(celSzkicKl()); } } catch (e) {} await wizWyczysc(); try { await sb.auth.signOut({ scope }); } catch (e) {} location.reload(); };
const wylogujPytajac = async scope => { if (await wyjdzZFormularza()) wyloguj(scope); };   // wylogowanie kasuje wpisane dane klienta: najpierw pytanie (uwaga 4)
$('logoutbtn').onclick = () => wylogujPytajac('local');
$('logoutallbtn').onclick = () => {
  const b = $('logoutallbtn'), t = b.querySelector('span');
  if (!b.classList.contains('sure')) { b.classList.add('sure'); t.textContent = 'Na pewno? Wyloguje telefon, komputer i inne urządzenia'; setTimeout(() => { b.classList.remove('sure'); t.textContent = 'Wyloguj ze wszystkich urządzeń'; }, 5000); return; }
  wylogujPytajac('global');
};
// Tylko odpowiedź serwera „złe dane” mówi o haśle (31.12): bez internetu nikt hasła nie sprawdził
function bladLogowania(e) {
  if (!navigator.onLine) return 'Brak internetu. Sprawdź zasięg i spróbuj ponownie.';
  if (e.status === 400) return 'Nieprawidłowy e-mail lub hasło.';
  if (e.status === 429) return 'Za dużo prób logowania. Odczekaj kilka minut i spróbuj ponownie.';
  if (e.status >= 500) return 'Serwer teraz nie odpowiada. Spróbuj za chwilę.';
  return e.status ? 'Nie udało się zalogować. Skontaktuj się z administratorem.' : 'Brak połączenia z serwerem. Sprawdź internet i spróbuj ponownie.';
}
$('loginform').addEventListener('submit', async e => {
  e.preventDefault(); $('loginerr').textContent = ''; $('loginbtn').disabled = true;
  let error, data; try { ({ error, data } = await sb.auth.signInWithPassword({ email: $('email').value.trim(), password: $('pass').value })); } catch (x) { error = x; }
  $('loginbtn').disabled = false;
  if (error) { $('loginerr').textContent = bladLogowania(error); return; }
  // Po wygaśnięciu sesji zalogował się ktoś inny: aplikacja startuje od nowa, żeby nic z ekranu poprzedniej osoby (formularz, notatka, cele) nie przeszło na to konto.
  // Szkice poprzedniej osoby zostają pod jej kontem; KARTA = null, żeby zamykana strona nie wysłała jej notatki jako nowy użytkownik.
  if (started && ME && data && data.user && data.user.id !== ME.id) { GEN++; LOADED = null; cur = null; KARTA = null; mojeForm = null; location.reload(); return; }
  $('login').style.display = 'none';
  if (started) { try { await loadMe(); await loadTeam(); } catch (e) {} await reload(true, { adm: true }); syncQueue(); }   // ponowne logowanie po wygaśnięciu sesji
  else start(true);
});
let started = false;
async function start(fresh) {
  if (started) return; started = true;
  try { await loadMe(); poZKolejki(); tLoad(); cacheShow(); await Promise.all([loadTeam(), wykryjPowrot(), wykryjDateUmowy(), powStart()]); }
  catch (e) { msg('Nie udało się pobrać danych konta: ' + (e.message || e), 6000); }
  await reload(true);
  const nota = szkPrzywroc(); syncQueue().then(konfAuto);   // zmiany zapisane w telefonie przed zamknięciem aplikacji
  loadGranice();
  if (ME) { mojeLoadLocal(); vizWczytaj(); celPokaz(); mojeWyslij(); vizSwiez(); dokSync(); }   // cele do pokazania na mapie; niewysłane wpisy – wyślij
  if (!ME || !ME.rola) msg('Twoje konto nie ma jeszcze przypisanej roli. Skontaktuj się z administratorem.', 6000);
  else if (!isAdmin()) {
    const mine = TER.filter(t => t.user_id === ME.id);
    if (!mine.length) msg('Nie masz jeszcze przydzielonego terenu. Poproś ' + (ME.rola === 'manager' ? 'administratora' : 'menedżera') + ' o przydział.', 6000);
    else if (fresh || !localStorage.getItem('pv_view')) fitTer(mine);
  } else if (!localStorage.getItem('pv_view') && P.length) {
    map.fitBounds(L.latLngBounds(P.map(p => [p.lat, p.lon])), { padding: [30, 30], paddingTopLeft: gorny(30), animate: false });
  }
  if (tracked()) sledzenie(); else startGps(false);   // handlowiec/menedżer: GPS tylko w godzinach śledzenia (8–20)
  GOTOWE = true; warstwyStart(); terGran();
  nota.then(szfPrzywroc);
}
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState !== 'visible' || !started) return;
  if ((await ensureSession()) === 'brak') { sessionLost(); return; }   // po uśpieniu: najpierw ważny token
  sledzenie();   // powrót do aplikacji: w godzinach 8–20 śledzenie po cichu
  try { await loadTeam(); } catch (e) {} reload(true, { adm: true });
});
(async () => {
  if (!cfg.url || cfg.url.startsWith('WSTAW')) { $('stats').innerHTML = '<div class="glow"><span class="chip">Brak konfiguracji bazy (config.js).</span></div>'; return; }
  const { data } = await sb.auth.getSession();
  if (data && data.session) start(); else $('login').style.display = 'flex';
})();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js?v=2026121715').catch(() => {});
})();
