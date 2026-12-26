// Kino-X service worker: app-shell offline, streams altijd via netwerk.
const V = 'kinox-v53';
const SHELL = ['./', 'index.html', 'style.css', 'app.js', 'youtube.js', 'radio.js', 'subs.js', 'vendor/hls.min.js', 'vendor/qrcode.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => Promise.allSettled(SHELL.map(u => c.add(u)))).then(() => self.skipWaiting())));   // één ontbrekend bestand mag de hele installatie niet laten mislukken
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  // netwerk eerst (altijd nieuwste versie), cache als je offline bent
  e.respondWith(fetch(e.request).then(r => { if (r.ok && r.status === 200) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)).catch(() => {}); } return r; })
    .catch(() => caches.match(e.request)));
});
