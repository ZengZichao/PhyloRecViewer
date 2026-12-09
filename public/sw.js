/**
 * Offline cache for the static web build.
 *
 * The viewer advertises offline operation, but a plain static deploy has no
 * service worker: refreshing while disconnected produced the browser's error
 * page. This worker keeps a cache so that the second visit works offline.
 *
 * Strategy, by request kind — the distinction matters on a site that is
 * redeployed:
 *
 *   * Navigations (the HTML entry) are NETWORK FIRST. The entry document names
 *     the hashed bundle of the deployment it belongs to, so serving it from the
 *     cache would pin a returning visitor to the build they first loaded: the
 *     page would keep requesting an asset hash that the new deployment no longer
 *     serves. The cache is only the offline fallback.
 *   * Build assets under `assets/` are cache-first: Vite gives them a
 *     content hash, so a URL never changes content, and a repeat visit costs no
 *     network.
 *   * Anything else same-origin is stale-while-revalidate.
 *
 * The cache name carries a version. Changing it — which should accompany any
 * change to this file's strategy — makes `activate` delete every older cache,
 * so a bad entry cannot outlive the worker that wrote it.
 */
const CACHE = "rpv-assets-v2";

const putOnSuccess = (cache, request, response) => {
  if (response && response.ok) cache.put(request, response.clone());
  return response;
};

self.addEventListener("install", () => {
  // Take over as soon as possible: the page is a single-document app, so a
  // waiting worker would otherwise leave one load on the previous strategy.
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // The entry document: always ask the network when there is one, so a
  // redeployment is visible on the next load; fall back to the cache offline.
  if (req.mode === "navigate") {
    event.respondWith(
      caches.open(CACHE).then((cache) =>
        fetch(req)
          .then((res) => putOnSuccess(cache, req, res))
          .catch(() => cache.match(req, { ignoreSearch: true }).then((hit) => hit || Response.error())),
      ),
    );
    return;
  }

  // Hashed build assets never change under one URL: serve the cached copy and
  // refresh it in the background.
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(req);
      const network = fetch(req)
        .then((res) => putOnSuccess(cache, req, res))
        .catch(() => cached);
      return cached || network;
    }),
  );
});