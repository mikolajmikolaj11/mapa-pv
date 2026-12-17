// Minimalny service worker – pozwala zainstalować aplikację na telefonie. Zawsze pobiera świeże pliki (bez pamięci podręcznej).
// Wersja: zmiana tej linii wymusza aktualizację service workera na telefonach.
const WERSJA = '2026121715';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
// Tylko otwieranie strony: zawsze z sieci, z pominięciem pamięci podręcznej przeglądarki (no-cache = sprawdzenie u serwera,
// incydent 14.12: stary index.html z pamięci + nowy app.js); bez internetu krótki komunikat zamiast błędu przeglądarki.
// Wyjątek (17.12): duża biblioteka skanera OpenCV.js (ok. 10 MB, w sieci ok. 3,4 MB) – raz pobrana zostaje w pamięci telefonu
// (Cache Storage 'pv-lib'); nazwa pliku zawiera wersję, więc nowa wersja = nowy plik, a stare wpisy kasujemy przy aktywacji.
const LIB = /\/lib\/opencv-[\d.]+\.js$/, LIB_TERAZ = 'opencv-4.10.0.js';   // LIB_TERAZ = SKAN_CV w app.js
self.addEventListener('activate', e => e.waitUntil(caches.open('pv-lib').then(c => c.keys().then(ks => Promise.all(ks.filter(r => !new URL(r.url).pathname.endsWith('/lib/' + LIB_TERAZ)).map(r => c.delete(r)))))));
self.addEventListener('fetch', e => {
  if (e.request.method === 'GET' && LIB.test(new URL(e.request.url).pathname)) {
    e.respondWith(caches.open('pv-lib').then(c => c.match(e.request).then(r => r || fetch(e.request).then(f => { if (f.ok) c.put(e.request, f.clone()); return f; }))));
    return;
  }
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(new Request(e.request, { cache: 'no-cache' })).catch(() => new Response(
    '<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Bażant D2D</title><body style="font-family:sans-serif;background:#172033;color:#fff;padding:40px 24px">' +
    '<h2>Brak internetu</h2><p>Połącz się z siecią i otwórz aplikację ponownie.</p></body>',
    {headers: {'Content-Type': 'text/html; charset=utf-8'}})));
});
