// ======== [1/1] Service Worker 離線快取 ========
const CACHE_NAME = 'hk-transit-pwa-v1';
const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/base.css',
  './css/components.css',
  './js/main.js',
  './js/state.js',
  './js/api-kmb.js',
  './js/api-ctb.js',
  './js/api-mtr.js',
  './js/local-file.js',
  './js/ui.js'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(ASSETS))
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.url.startsWith(self.location.origin)) {
    event.respondWith(
      caches.match(event.request).then((res) => res || fetch(event.request))
    );
  }
});
// ======== [1/1] END ========
