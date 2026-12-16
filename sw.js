/* Offline support. Pages, code, and data are network-first (so a new calendar.txt or bells.json
   reaches every phone on its next visit) with the cached copy as a fallback when offline.
   Images and icons are cache-first, so a changed map or icon only reaches phones after VERSION changes.
   Bump VERSION on every release. */
const VERSION = 'cms-2026-12-15e';
const SHELL = ['./', 'index.html', 'styles.css', 'js/app.js', 'manifest.webmanifest',
  'data/bells.json', 'data/calendar.txt', 'data/map.json',
  'assets/campus-map-web.png', 'icons/logo-160.png', 'icons/icon-192.png', 'icons/favicon-32.png'];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSION).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

function timeout(ms) { return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)); }

async function networkFirst(req) {
  const cache = await caches.open(VERSION);
  try {
    const res = await Promise.race([fetch(req, { cache: 'no-cache' }), timeout(4000)]);
    if (res.ok) cache.put(req.mode === 'navigate' ? 'index.html' : req, res.clone());
    return res;
  } catch (err) {
    const hit = await cache.match(req.mode === 'navigate' ? 'index.html' : req, { ignoreSearch: true });
    if (hit) return hit;
    throw err;
  }
}
async function cacheFirst(req) {
  const hit = await caches.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) (await caches.open(VERSION)).put(req, res.clone());
  return res;
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  const isImage = /\.(png|jpg|jpeg|svg|webp|ico)$/i.test(new URL(req.url).pathname);
  e.respondWith(isImage ? cacheFirst(req) : networkFirst(req));
});
