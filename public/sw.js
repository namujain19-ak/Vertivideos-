/* Landscape service worker: keeps the app working offline.
   When you change any file, bump VERSION so phones pick up the new copy. */
const VERSION = '1.1.0';
const CACHE = `landscape-${VERSION}`;
const ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.webmanifest',
  './fonts/jost-latin.woff2',
  './icons/favicon.svg',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/badge-96.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('landscape-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', event => {
  if (event.data === 'skipWaiting') self.skipWaiting();
});

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.includes('/api/')) return;      // never cache the reminder service

  // Pages: try the network first so updates arrive, fall back to the cached shell offline.
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then(res => {
          if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put('./index.html', copy)); }
          return res;
        })
        .catch(() => caches.match('./index.html'))
    );
    return;
  }

  // Everything else: cache first, then network (and keep a copy).
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(hit => hit || fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }))
  );
});

/* Time's-up reminders: the Landscape Worker sends an empty push when a "watch on purpose" limit ends.
   The text comes from a note the app saved when the limit was chosen. */
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let note = null;
    try {
      const c = await caches.open('ls-state');
      const r = await c.match(new URL('ls-watch-note', self.registration.scope));
      if (r) note = await r.json();
    } catch (e) { /* use the generic text */ }
    const mins = note && note.limitMin;
    await self.registration.showNotification(mins ? `Your ${mins} minutes are up` : 'Your watch time is up', {
      body: 'You chose this break. Ready to look up?',
      icon: 'icons/icon-192.png',
      badge: 'icons/badge-96.png',
      tag: 'landscape-watch',
      renotify: true,
      vibrate: [90, 60, 90],
      data: { url: './' },
    });
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = wins.find(w => w.url.startsWith(self.registration.scope));
    if (app) return app.focus();
    return self.clients.openWindow('./');
  })());
});
