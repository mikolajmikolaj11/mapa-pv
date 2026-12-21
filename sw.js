// Service worker aplikacji. Wersja: zmiana tej linii wymusza aktualizację service workera na telefonach.
const WERSJA = '2026122202';
// Zasada od 21.12 (C6 – start bez zasięgu): NAJPIERW SIEĆ, pamięć telefonu tylko wtedy, gdy sieci nie ma.
//  * Otwieranie strony (index.html): zawsze z sieci z pominięciem pamięci przeglądarki (no-cache – incydent 14.12: stary
//    index.html z pamięci + nowy app.js); udana odpowiedź zostaje w pamięci 'pv-app'. Bez internetu – zapamiętana strona,
//    a gdy jej nie ma – krótki komunikat „Brak internetu”.
//  * Pliki aplikacji (app.js, config.js, biblioteki z lib/, ikony, granice): z sieci jak dotąd (ta sama pamięć przeglądarki
//    i ten sam ?v= co bez service workera), kopia w 'pv-app' pod adresem bez ?v= (jedna, zawsze ostatnia). Bez internetu – kopia.
//    Strona i skrypty są zapisywane przy każdym otwarciu z internetem, więc kopia w telefonie to jedna, spójna wersja.
//  * Strony do oceniania (ocena/) i wszystko spoza aplikacji (baza, mapy) – bez zmian: tylko sieć.
// Duża biblioteka skanera OpenCV.js (ok. 10 MB, w sieci ok. 3,4 MB, od 17.12): raz pobrana zostaje w 'pv-lib' (pamięć pierwsza);
// nazwa pliku zawiera wersję, więc nowa wersja = nowy plik, a stare wpisy kasujemy przy aktywacji.
const LIB = /\/lib\/opencv-[\d.]+\.js$/, LIB_TERAZ = 'opencv-4.10.0.js';   // LIB_TERAZ = SKAN_CV w app.js
const APP_C = 'pv-app';
const POWLOKA = /^(app\.js|config\.js|manifest\.webmanifest|icon-\d+\.png|logo\.svg|granice_(pow|woj)\.json|miasta_pow\.json|lib\/[^/]+)$/;
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(Promise.all([
  self.clients.claim(),
  caches.open('pv-lib').then(c => c.keys().then(ks => Promise.all(ks.filter(r => !new URL(r.url).pathname.endsWith('/lib/' + LIB_TERAZ)).map(r => c.delete(r))))),
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== 'pv-lib' && k !== APP_C).map(k => caches.delete(k))))])));
const BRAK = () => new Response(
  '<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
  '<title>Bażant D2D</title><body style="font-family:sans-serif;background:#172033;color:#fff;padding:40px 24px">' +
  '<h2>Brak internetu</h2><p>Połącz się z siecią i otwórz aplikację ponownie.</p></body>',
  {headers: {'Content-Type': 'text/html; charset=utf-8'}});
const bezV = u => { const x = new URL(u); x.search = ''; x.hash = ''; return x.href; };
function zapisz(klucz, f) {   // tylko pełne, udane odpowiedzi z tej samej domeny
  if (!f || !f.ok || f.status !== 200 || f.type !== 'basic') return Promise.resolve();
  return caches.open(APP_C).then(c => c.put(klucz, f)).catch(() => {});
}
const zPamieci = klucz => caches.open(APP_C).then(c => c.match(klucz));
self.addEventListener('fetch', e => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (LIB.test(u.pathname)) {
    e.respondWith(caches.open('pv-lib').then(c => c.match(r).then(x => x || fetch(r).then(f => { if (f.ok) c.put(r, f.clone()); return f; }))));
    return;
  }
  if (u.origin !== self.location.origin) return;
  const baza = new URL(self.registration.scope).pathname, wzgl = u.pathname.startsWith(baza) ? u.pathname.slice(baza.length) : null;
  if (r.mode === 'navigate') {
    const app = wzgl === '' || wzgl === 'index.html', klucz = new URL('index.html', self.registration.scope).href;
    e.respondWith(fetch(new Request(r, {cache: 'no-cache'})).then(f => { if (app) e.waitUntil(zapisz(klucz, f.clone())); return f; })
      .catch(() => (app ? zPamieci(klucz) : Promise.resolve(null)).then(x => x || BRAK())));
    return;
  }
  if (wzgl === null || !POWLOKA.test(wzgl)) return;
  const klucz = bezV(r.url);
  e.respondWith(fetch(r).then(f => { e.waitUntil(zapisz(klucz, f.clone())); return f; })
    .catch(err => zPamieci(klucz).then(x => x || Promise.reject(err))));
});
