// Runs Everplay from the phone's own copy. app.js fetches each new version whole into a cache of its own and
// then moves the pointer, so a half-finished update is never used.
const META = 'everplay-meta';
let current;
const live = async () => current ??= (await (await (await caches.open(META)).match('/current'))?.text()) || '';

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));
self.addEventListener('message', (e) => { if (e.data === 'moved') { current = undefined; e.ports[0]?.postMessage('ok'); } });
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname === '/files.json' || /^\?[0-9a-f]{64}$/.test(url.search)) return;      // an update asks past the kept copy
  const engine = /^\/engine\/(\w+)\//.exec(url.pathname)?.[1];       // a game engine the player added by hand: it is on the phone or nowhere
  if (engine) { e.respondWith((async () => (await caches.match(url.pathname, { cacheName: `everplay-engine-${engine}` })) || new Response('', { status: 404 }))()); return; }
  e.respondWith((async () => {
    const v = await live();
    const kept = v && await (await caches.open(v)).match(url.pathname === '/' ? '/index.html' : url.pathname);
    return kept || fetch(e.request);
  })());
});
