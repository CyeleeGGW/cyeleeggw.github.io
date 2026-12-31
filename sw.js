/* Cyelee & GGW SHOT Show Map - offline service worker.
   Precaches shell, scripts, styles, fonts, icons, and all show data so the map works offline across reloads.
   Bump CACHE_VERSION whenever files change. */
const CACHE_VERSION = "v10";
const CACHE = "cyelee-ggw-shot-map-" + CACHE_VERSION;
const PRECACHE = [
  "./",
  "./index.html",
  "./manifest.webmanifest",
  "./css/app.css",
  "./css/native.css",
  "./js/app.js",
  "./js/calendar.js",
  "./js/routing.js",
  "./js/pwa.js",
  "./js/native.js",
  "./js/signup.js",
  "./css/signup.css",
  "./privacy.html",
  "./brand/frontline-healing-foundation.png",
  "./data/floorplan.json",
  "./data/exhibitors.json",
  "./data/deals.json",
  "./data/feed.json",
  "./data/events.json",
  "./brand/cyelee-logo.png",
  "./brand/ggw-horizontal-header-logo.png",
  "./feed/photo-1.jpg",
  "./fonts/Abel-Regular.ttf",
  "./fonts/BarlowCondensed-Bold.ttf",
  "./fonts/BarlowCondensed-SemiBold.ttf",
  "./icons/apple-touch-icon.png",
  "./icons/favicon-32.png",
  "./icons/icon-96.png",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/icon-maskable-192.png",
  "./icons/icon-maskable-512.png",
  "./og.jpg"
];

function shellUrl() {
  return new URL("./index.html", self.registration ? self.registration.scope : self.location.href).href;
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then(async (cache) => {
      await Promise.all(PRECACHE.map(async (rel) => {
        const abs = new URL(rel, self.registration ? self.registration.scope : self.location.href).href;
        try {
          const res = await fetch(new Request(abs, { cache: "reload" }));
          if (res && res.ok) await cache.put(abs, res);
        } catch (_) {
          // Ignore optional asset failures during install; core assets still cache
        }
      }));
    }).then(() => self.skipWaiting())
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
  const isSameOrigin = url.origin === self.location.origin;
  const isShopifyCdn = url.hostname === "cdn.shopify.com";
  if (!isSameOrigin && !isShopifyCdn) return;

  // All page navigations (including /, /index.html, ?booth=, ?from=&to=): cache-first app shell so offline reloads always work.
  if (req.mode === "navigate") {
    event.respondWith(
      caches.open(CACHE).then(async (cache) => {
        const privacy = url.pathname.endsWith("/privacy.html");
        const idx = privacy ? new URL("./privacy.html", self.registration ? self.registration.scope : self.location.href).href : shellUrl();
        const cached = (await cache.match(idx)) || (privacy ? null : (await cache.match("./index.html"))) || (await cache.match(req, { ignoreSearch: true }));
        if (cached) {
          // Refresh shell in background when online
          fetch(req).then((res) => { if (res && res.ok) cache.put(idx, res.clone()); }).catch(() => {});
          return cached;
        }
        try {
          const res = await fetch(req);
          if (res && res.ok) cache.put(idx, res.clone());
          return res;
        } catch (_) {
          return new Response("Offline: map shell not cached yet.", { status: 503, headers: { "Content-Type": "text/plain" } });
        }
      })
    );
    return;
  }

  // Static & data assets: cache-first, fallback to network, cache on fetch.
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = (await cache.match(req, { ignoreSearch: true })) || (await cache.match(url.href));
      if (cached) return cached;
      try {
        const res = await fetch(req);
        if (res && res.ok && (res.type === "basic" || res.type === "cors")) {
          cache.put(req, res.clone());
        }
        return res;
      } catch (_) {
        return new Response("", { status: 504 });
      }
    })
  );
});
