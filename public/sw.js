/* Landscape service worker.
   - Network first, cache as the offline fallback, so updates always arrive.
   - Shows the time's-up reminder (sent as an empty push by the Landscape Worker). */
const VERSION = '2.0.0';
const CACHE = `landscape-${VERSION}`;
const ASSETS = [
  './',
  './index.html',
  './main.css',
  './main.js',
  './manifest.webmanifest',
  './fonts/jost-latin.woff2',
  './icons/favicon.svg',
  './icons/apple-touch-icon.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/maskable-512.png',
  './icons/badge-96.png',
  './icons/reminder-banner.png',
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(ASSETS)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith('landscape-') && k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE);
  try {
    const res = await Promise.race([
      fetch(request),
      new Promise((_, reject) => setTimeout(() => reject(new Error('slow network')), 4000)),
    ]);
    if (res && res.ok && res.type === 'basic') cache.put(request, res.clone());
    return res;
  } catch (e) {
    const hit = (await cache.match(request)) || (request.mode === 'navigate' ? await cache.match('./index.html') : null);
    if (hit) return hit;
    throw e;
  }
}

self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin || url.pathname.includes('/api/')) return;
  event.respondWith(networkFirst(req));
});

/* The reminder */
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    let note = null;
    try {
      const c = await caches.open('ls-state');
      const r = await c.match(new URL('ls-watch-note', self.registration.scope));
      if (r) note = await r.json();
    } catch (e) { /* use the generic text */ }
    const mins = note && note.limitMin;
    await self.registration.showNotification("Time's up. Stop vertiphubbing?", {
      body: mins ? `You said ${mins} ${mins === 1 ? 'minute' : 'minutes'}. Put the phone down and look up.` : 'Put the phone down and look up.',
      icon: 'icons/icon-192.png',
      badge: 'icons/badge-96.png',
      image: 'icons/reminder-banner.png',
      tag: 'landscape-reminder',
      renotify: true,
      requireInteraction: true,
      vibrate: [220, 120, 220, 120, 420],
      actions: [
        { action: 'stop', title: 'Stop it' },
        { action: 'keep', title: 'I will not stop it' },
      ],
      data: { url: './' },
    });
  })());
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const to = event.action === 'stop' ? 'stop' : event.action === 'keep' ? 'keep-going' : 'times-up';
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const app = wins.find(w => w.url.startsWith(self.registration.scope));
    if (app) {
      await app.focus();
      app.postMessage({ type: 'go', to });
      return;
    }
    await self.clients.openWindow(`./#${to}`);
  })());
});
