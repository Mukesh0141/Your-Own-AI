const CACHE_NAME = 'mukesh-ai-shell-v1';
const APP_SHELL = [
  '/',
  '/assets/css/tokens.css',
  '/assets/css/app.css',
  '/assets/css/mobile.css',
  '/assets/js/theme.js',
  '/assets/js/stage.js',
  '/assets/js/docs.js',
  '/assets/js/chat.js',
  '/assets/js/docgen.js',
  '/assets/js/robot.js',
  '/assets/js/particles.js',
  '/assets/js/app.js',
  '/assets/icon.svg',
  '/assets/manifest.webmanifest'
];

const API_ROUTE_RE = /^\/(search|insert|insert-batch|delete|items|benchmark|hnsw-info|doc|status|stats|ollama)(\/|$)/;

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (API_ROUTE_RE.test(url.pathname)) return;

  event.respondWith(
    caches.match(req).then(cached => {
      if (cached) {
        // Refresh cached shell entry in background so edits propagate without breaking offline support
        fetch(req).then(res => {
          if (res && res.ok) {
            caches.open(CACHE_NAME).then(c => c.put(req, res.clone()));
          }
        }).catch(() => {});
        return cached;
      }
      return fetch(req).then(res => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then(c => c.put(req, copy));
        }
        return res;
      });
    })
  );
});
