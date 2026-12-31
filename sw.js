/* Cyelee & GGW SHOT Show Map - offline service worker.
   Precaches every file in the site so the map works with no connection after the first visit.
   Bump CACHE_VERSION whenever files change. */
const CACHE_VERSION = "v2";
const CACHE = "cyelee-ggw-shot-map-" + CACHE_VERSION;
const PRECACHE = [
  "./",
  "./LICENSE",
  "./README.md",
  "./brand/cyelee-logo.png",
  "./brand/ggw-horizontal-header-logo.png",
  "./css/app.css",
  "./css/native.css",
  "./data/deals.json",
  "./data/exhibitors.json",
  "./data/feed.json",
  "./data/events.json",
  "./data/floorplan.json",
  "./feed/photo-1.jpg",
  "./fonts/Abel-Regular.ttf",
  "./fonts/BarlowCondensed-Bold.ttf",
  "./fonts/BarlowCondensed-SemiBold.ttf",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-96.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
  "./index.html",
  "./js/app.js",
  "./js/native.js",
  "./js/pwa.js",
  "./js/routing.js",
  "./manifest.webmanifest",
  "./og.jpg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) =>
      // cache: "reload" bypasses the HTTP cache so fresh copies are stored.
      Promise.all(PRECACHE.map((url) =>
        fetch(new Request(url, { cache: "reload" })).then((res) => {
          if (!res.ok) throw new Error("Precache failed: " + url + " (" + res.status + ")");
          return cache.put(url, res);
        })
      ))
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("cyelee-ggw-shot-map-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data === "SKIP_WAITING") self.skipWaiting();
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // external links open in the browser normally

  // Page navigations (including ?booth= share links): serve the cached app shell.
  if (req.mode === "navigate") {
    event.respondWith(
      caches.open(CACHE).then((cache) => cache.match("./index.html")).then((cached) =>
        cached || fetch(req).catch(() => caches.match("./index.html"))
      ).then((res) => res || fetch(req))
    );
    return;
  }

  // Everything else: cache first, then network (and store new same-origin files).
  event.respondWith(
    caches.open(CACHE).then((cache) =>
      cache.match(req, { ignoreSearch: true }).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (res && res.ok && res.type === "basic") cache.put(req, res.clone());
          return res;
        });
      })
    )
  );
});
