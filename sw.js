const CACHE_NAME = "taredial-v2-20261227";
const PRECACHE = [
  "/",
  "/flour-cups-to-grams",
  "/butter-cups-to-grams",
  "/sugar-cups-to-grams",
  "/brown-sugar-cups-to-grams",
  "/powdered-sugar-cups-to-grams",
  "/oats-cups-to-grams",
  "/rice-cups-to-grams",
  "/honey-cups-to-grams",
  "/cocoa-powder-cups-to-grams",
  "/australian-cups-to-grams",
  "/recipe-scaler",
  "/grams-to-cups",
  "/about",
  "/privacy",
  "/styles/site.css",
  "/js/engine.js",
  "/js/app.js",
  "/fonts/bitter-latin-400-normal.woff2",
  "/fonts/bitter-latin-700-normal.woff2",
  "/fonts/dm-sans-latin-400-normal.woff2",
  "/fonts/dm-sans-latin-500-normal.woff2",
  "/fonts/dm-sans-latin-700-normal.woff2",
  "/favicon.svg",
  "/manifest.webmanifest"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/_vercel/")) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached;
      return fetch(event.request).then((response) => {
        if (response && response.status === 200 && response.type === "basic") {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
        }
        return response;
      }).catch(() => caches.match("/"));
    })
  );
});
