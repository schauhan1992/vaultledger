const CACHE_NAME = 'vaultledger-v6';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './assets/icon.svg',
  './css/styles.css?v=6',
  './js/utils.js?v=6',
  './js/crypto.js?v=6',
  './js/cards.js?v=6',
  './js/secrets.js?v=6',
  './js/seed.js?v=6',
  './js/store.js?v=6',
  './js/splits.js?v=6',
  './js/parser.js?v=6',
  './js/ui-core.js?v=6',
  './js/ui-views.js?v=6',
  './js/ui-modals.js?v=6',
  './js/app.js?v=6'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

// Network-first so updates appear immediately online, falling back to cache offline
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.status === 200 && res.type === 'basic') {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request).then((c) => c || caches.match('./index.html')))
  );
});
