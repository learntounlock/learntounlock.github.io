// Page garant hors ligne : les fichiers sont gardés en cache, puis mis à jour en arrière-plan.
const CACHE = 'ltu-garant-1';
const FILES = ['./', 'index.html', 'core.js', 'qr.js', 'app.js', 'manifest.webmanifest', 'icon-192.png',
  'fonts/Bricolage-ExtraBold.ttf', 'fonts/Figtree-Regular.ttf', 'fonts/Figtree-SemiBold.ttf', 'fonts/Figtree-Bold.ttf'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(
    caches.open(CACHE).then(async (c) => {
      const hit = await c.match(req, { ignoreSearch: true });
      const net = fetch(req)
        .then((res) => {
          if (res.ok) c.put(req, res.clone());
          return res;
        })
        .catch(() => hit);
      return hit || net;
    }),
  );
});
