/**
 * Offline cache for the static web build.
 *
 * The viewer advertises offline operation, but a plain static deploy has no
 * service worker: refreshing while disconnected produced the browser's error
 * page. This worker keeps a cache that is filled during `install`, so the first
 * online visit is enough to open the app offline afterwards.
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
const CACHE = "rpv-assets-v3";

/**
 * Same-origin URLs the entry document references (`<script src>`, `<link href>`,
 * icons). They are what the page needs to render, so `install` caches them along
 * with the document itself; the list comes from the document instead of a build
 * manifest because the build renames its hashed assets on every deploy.
 */
const entryAssets = (html) => {
  const urls = new Set();
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const raw = match[1];
    if (!raw || raw.startsWith("#") || raw.startsWith("data:") || raw.startsWith("mailto:")) {
      continue;
    }
    const url = new URL(raw, self.registration.scope);
    if (url.origin === self.location.origin) urls.add(url.href);
  }
  return [...urls];
};

const putOnSuccess = (cache, request, response) => {
  if (response && response.ok) cache.put(request, response.clone());
  return response;
};

self.addEventListener("install", (event) => {
  // Fill the cache now, not on the second visit: a page that registered a worker
  // after `load` never had its own requests go through it, so caching on demand
  // left the first visit entirely uncached. Best effort — a failed prefetch must
  // not keep the worker from installing.
  event.waitUntil(
    (async () => {
      try {
        const cache = await caches.open(CACHE);
        // `cache: "reload"` so a stale HTTP cache cannot seed the offline copy.
        const request = new Request("./", { cache: "reload" });
        const response = await fetch(request);
        if (response.ok) {
          const html = await response.clone().text();
          await cache.put(request, response.clone());
          // The same document under its file name, for links that name it.
          await cache.put(new Request("./index.html"), response.clone());
          await Promise.all(
            entryAssets(html).map((url) =>
              cache.match(url).then((hit) => hit || cache.add(url).catch(() => {})),
            ),
          );
        }
      } catch {
        /* offline support is best effort */
      } finally {
        // Take over as soon as possible: the page is a single-document app, so a
        // waiting worker would otherwise leave one load on the previous strategy.
        await self.skipWaiting();
      }
    })(),
  );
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