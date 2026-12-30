/* Listenwerk service worker.
   All apps on tobi375.github.io share one cache storage, so every cache name here starts
   with "listenwerk-" and only those caches are ever deleted.
   When you change any file, raise VERSION so phones pick up the new version. */
const VERSION = 'v2';
const withTimeout = (p, ms) => Promise.race([p, new Promise((r) => setTimeout(() => r(undefined), ms))]); // schwaches Netz blockiert nichts
const CACHE = 'listenwerk-' + VERSION;
const FONT_CACHE = 'listenwerk-fonts-v1';
const CORE = ['./', './index.html', './manifest.json', './apple-touch-icon.png', './icon-192.png', './icon-512.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(CORE.map((u) => new Request(u, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys
        .filter((k) => k.startsWith('listenwerk-') && k !== CACHE && k !== FONT_CACHE)
        .map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  // Google Fonts: cached on first use, then served from the cache.
  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    event.respondWith(caches.open(FONT_CACHE).then(async (c) => {
      const hit = await c.match(req);
      const net = fetch(req).then((r) => {
        if (r && (r.ok || r.type === 'opaque')) c.put(req, r.clone());
        return r;
      }).catch(() => hit || Response.error());
      if (hit) { event.waitUntil(net.catch(() => {})); return hit; }
      return withTimeout(net, 2500).then((r) => r || Response.error());
    }));
    return;
  }

  // Own files: answer from the cache at once, refresh it in the background.
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return;
  const isPage = req.mode === 'navigate';
  const key = isPage ? new Request('./index.html') : req;
  event.respondWith(caches.open(CACHE).then(async (c) => {
    const hit = await c.match(key, { ignoreSearch: true });
    const net = fetch(new Request(key.url, { cache: 'no-cache' })).then((r) => {
      if (r && r.ok && !r.redirected) c.put(key, r.clone());
      return r;
    });
    if (hit) { event.waitUntil(net.catch(() => {})); return hit; }
    try { return await net; }
    catch (e) { return (await c.match('./index.html')) || Response.error(); }
  }));
});
