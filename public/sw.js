/**
 * Offline cache for the static web build.
 *
 * The viewer advertises offline operation, but a plain static deploy has no
 * service worker: refreshing while disconnected produced the browser's error
 * page. This worker keeps a cache so that the viewer opens offline.
 *
 * Strategy, by request kind — the distinction matters on a site that is
 * redeployed:
 *
 *   * `install` caches the entry document and every same-origin file it names.
 *     This is what makes the FIRST online visit enough: the page's own requests
 *     happen before this worker controls it, so without an explicit pre-cache
 *     the cache stayed empty until a second load.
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
 * Cache key for one URL.
 *
 * The entry is deliberately a header-less request: browsers fetch module
 * scripts and `crossorigin` stylesheets with an `Origin` header, while a fetch
 * from this worker carries none. A server that answers with `Vary: Origin`
 * (Vite's preview server does) would then make `cache.match(request)` miss the
 * very copy this worker wrote, leaving the page without its script. Matching on
 * the URL alone keeps both sides identical.
 */
const cacheKey = (url) => new Request(url, { method: "GET" });

const putOnSuccess = (cache, url, response) => {
  if (response && response.ok) cache.put(cacheKey(url), response.clone());
  return response;
};

/** Absolute URL of the entry document, resolved against this worker's scope. */
const shellUrl = () => new URL("./", self.registration.scope);

/**
 * Cache the entry document plus every same-origin file it references (the
 * hashed script and stylesheet of this deployment), so one online visit is
 * enough for offline use.
 */
async function precacheShell() {
  const entry = shellUrl();
  const response = await fetch(entry, { cache: "reload" });
  if (!response.ok) return;
  const cache = await caches.open(CACHE);
  await cache.put(cacheKey(entry.href), response.clone());
  const html = await response.text();
  const assets = new Set();
  for (const match of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
    const url = new URL(match[1], entry);
    if (url.origin === self.location.origin && url.href !== entry.href) {
      assets.add(url.href);
    }
  }
  await Promise.all(
    [...assets].map(async (url) => {
      const asset = await fetch(url);
      if (asset.ok) await cache.put(cacheKey(url), asset.clone());
    }),
  );
}

self.addEventListener("install", (event) => {
  // Take over as soon as possible: the page is a single-document app, so a
  // waiting worker would otherwise leave one load on the previous strategy.
  self.skipWaiting();
  // Best effort: when a file cannot be fetched (offline install, a server
  // error) the worker still installs and the fetch handler below fills the
  // cache on the next load, instead of the whole install being rejected.
  event.waitUntil(precacheShell().catch(() => {}));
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
          .then((res) => putOnSuccess(cache, req.url, res))
          .catch(() => {
            const key = cacheKey(req.url);
            return cache.match(key, { ignoreSearch: true }).then((hit) => hit || Response.error());
          }),
      ),
    );
    return;
  }

  // Hashed build assets never change under one URL: serve the cached copy and
  // refresh it in the background. A request that is neither cached nor
  // reachable has to answer with a real error response — resolving to
  // `undefined` would make `respondWith` throw and surface as `ERR_FAILED`.
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      const cached = await cache.match(cacheKey(req.url));
      if (cached) {
        fetch(req)
          .then((res) => putOnSuccess(cache, req.url, res))
          .catch(() => {});
        return cached;
      }
      return fetch(req)
        .then((res) => putOnSuccess(cache, req.url, res))
        .catch(() => Response.error());
    }),
  );
});
