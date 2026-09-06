// Offline and repeat-visit cache.
//
// Strategy: cache-and-revalidate. Every same-origin GET is answered from the
// cache when present, and the entry is refreshed from the network in the
// background — so content is at worst one visit old, and the site keeps
// working with no network at all. The install step precaches the page and
// the phone story path (the stepper and its eight stills, about 250 KB);
// everything else, including the 3D engine, is cached the first time it is
// actually fetched.
const CACHE = 'consolidation-v1';
const PRECACHE = [
  '/',
  '/css/style.css',
  '/js/main.js', '/js/data.js', '/js/model.js', '/js/stepper.js',
  '/js/bubbles.js', '/js/charts.js', '/js/lineage.js', '/js/table.js', '/js/labels.js',
  '/stills/story-prologue.webp', '/stills/story-breakup.webp',
  '/stills/story-freeforall.webp', '/stills/story-reassembly.webp',
  '/stills/story-wireless.webp', '/stills/story-cable.webp',
  '/stills/story-endgame.webp', '/stills/story-epilogue.webp',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE)
    .then((c) => c.addAll(PRECACHE))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    // The root document is one entry whatever its query string, so deep
    // links (/?s=..., ?mode=...) resolve offline too.
    const cached = await cache.match(e.request, { ignoreSearch: url.pathname === '/' });
    const fresh = fetch(e.request).then((res) => {
      if (res && res.ok) cache.put(e.request, res.clone());
      return res;
    }).catch(() => null);
    return cached || (await fresh) || Response.error();
  })());
});
