// Minimalny service worker – pozwala zainstalować aplikację na telefonie. Zawsze pobiera świeże pliki (bez pamięci podręcznej).
// Wersja: zmiana tej linii wymusza aktualizację service workera na telefonach.
const WERSJA = '2026121310';
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
// Tylko otwieranie strony: zawsze z sieci, z pominięciem pamięci podręcznej przeglądarki (no-cache = sprawdzenie u serwera,
// incydent 14.12: stary index.html z pamięci + nowy app.js); bez internetu krótki komunikat zamiast błędu przeglądarki.
self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;
  e.respondWith(fetch(new Request(e.request, { cache: 'no-cache' })).catch(() => new Response(
    '<!DOCTYPE html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
    '<title>Bażant D2D</title><body style="font-family:sans-serif;background:#172033;color:#fff;padding:40px 24px">' +
    '<h2>Brak internetu</h2><p>Połącz się z siecią i otwórz aplikację ponownie.</p></body>',
    {headers: {'Content-Type': 'text/html; charset=utf-8'}})));
});
