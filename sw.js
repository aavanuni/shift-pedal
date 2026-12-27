const CACHE_NAME = 'shift-pedal-v1.3.1';
const ASSETS = [
  './',
  './index.html',
  './style.css?v=1.3.1',
  './calc.js?v=1.3.1',
  './db.js?v=1.3.1',
  './excel.js?v=1.3.1',
  './ui-diary.js?v=1.3.1',
  './app.js?v=1.3.1',
  './manifest.json?v=1.3.1',
  './icon-512.png',
  './xlsx.full.min.js?v=1.2.1'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});
