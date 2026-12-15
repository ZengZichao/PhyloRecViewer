/**
 * Contract for the deployed service worker (`public/sw.js`).
 *
 * The worker is plain JavaScript in `public/`, so no bundler or type checker
 * looks at it, and it only misbehaves in a browser — which is how a cache-first
 * strategy for the entry document survived: every deployment was correct on the
 * server and invisible to a returning visitor, whose cached `index.html` kept
 * naming the previous hashed bundle. These cases read the file and pin the two
 * properties that make a redeploy visible: navigations go to the network first,
 * and the cache name is versioned so `activate` can purge older entries.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

const SOURCE = readFileSync(resolve(__dirname, "../../public/sw.js"), "utf8");

/** The body of the `if (req.mode === "navigate") { ... }` branch. */
function navigationBranch(): string {
  const start = SOURCE.indexOf('if (req.mode === "navigate")');
  expect(start, "the worker must special-case navigations").toBeGreaterThan(-1);
  const end = SOURCE.indexOf("\n  }", start);
  expect(end, "the navigation branch must be a closed block").toBeGreaterThan(start);
  return SOURCE.slice(start, end);
}

describe("service worker: a redeploy reaches a returning visitor", () => {
  it("serves the entry document network-first, with the cache only as fallback", () => {
    const branch = navigationBranch();
    const fetchAt = branch.indexOf("fetch(req)");
    const cacheAt = branch.indexOf("cache.match(");
    expect(fetchAt, "navigations must try the network").toBeGreaterThan(-1);
    expect(cacheAt, "the cached entry must still be available offline").toBeGreaterThan(-1);
    expect(fetchAt, "the network must be asked before the cache is consulted").toBeLessThan(cacheAt);
  });

  it("names its cache with a version, so activate can purge older entries", () => {
    expect(SOURCE).toMatch(/const CACHE = "rpv-assets-v\d+"/);
    expect(SOURCE).toContain("caches.delete");
  });

  it("claims clients and skips waiting, so one reload is enough", () => {
    expect(SOURCE).toContain("skipWaiting");
    expect(SOURCE).toContain("clients.claim");
  });

  it("ignores non-GET and cross-origin requests", () => {
    expect(SOURCE).toContain('req.method !== "GET"');
    expect(SOURCE).toContain("url.origin !== self.location.origin");
  });

  it("keys the cache by URL, so a Vary header cannot hide what it stored", () => {
    // Browsers request module scripts and `crossorigin` stylesheets with an
    // `Origin` header while the pre-cache fetch sends none; a response carrying
    // `Vary: Origin` (Vite's preview server) would then miss if the raw request
    // were used as the key.
    expect(SOURCE).toContain("const cacheKey = (url) => new Request(url");
    expect(SOURCE).not.toMatch(/cache\.(match|put)\(req\b/);
  });
});

/** Minimal stand-in for a `Response`, with the three members the worker uses. */
interface CachedResponse {
  ok: boolean;
  body: string;
  clone(): CachedResponse;
  text(): Promise<string>;
}

function cachedResponse(body: string, ok = true): CachedResponse {
  const res: CachedResponse = {
    ok,
    body,
    clone: () => res,
    text: () => Promise.resolve(body),
  };
  return res;
}

/** The event shape the worker's listeners receive. */
interface WorkerEvent {
  request?: { method: string; mode: string; url: string };
  waitUntil?: (promise: Promise<unknown>) => void;
  respondWith?: (promise: Promise<CachedResponse>) => void;
}

const SCOPE = "https://example.test/PhyloRecViewer/";
const ENTRY = SCOPE;

/** The worker keys its cache with `new Request(url, { method: "GET" })`. */
class FakeRequest {
  readonly method: string;
  constructor(readonly url: string, init?: { method?: string }) {
    this.method = init?.method ?? "GET";
  }
}

const hrefOf = (input: unknown): string => {
  if (typeof input === "string") return input;
  const value = input as { href?: string; url?: string };
  return value.href ?? value.url ?? "";
};

const cacheKey = (request: string | { url: string }): string =>
  typeof request === "string" ? request : request.url;

/**
 * Run `public/sw.js` in a fresh context backed by an in-memory cache and the
 * given `fetch`, and hand back its listeners plus what ended up cached. The
 * worker has no bundler and no type checker, so this is the only place its
 * offline behaviour can be exercised without a browser.
 */
function loadWorker(fetchImpl: (url: string) => Promise<CachedResponse>) {
  const entries = new Map<string, CachedResponse>();
  const listeners = new Map<string, (event: WorkerEvent) => void>();
  const cache = {
    put: (request: string | { url: string }, res: CachedResponse) => {
      entries.set(cacheKey(request), res);
      return Promise.resolve();
    },
    match: (request: string | { url: string }) => Promise.resolve(entries.get(cacheKey(request))),
  };
  const sandbox = {
    URL,
    Request: FakeRequest,
    console,
    Response: { error: () => cachedResponse("", false) },
    caches: {
      open: () => Promise.resolve(cache),
      keys: () => Promise.resolve([...entries.keys()]),
      delete: () => Promise.resolve(true),
    },
    fetch: (input: unknown) => fetchImpl(hrefOf(input)),
    self: {
      addEventListener: (type: string, fn: (event: WorkerEvent) => void) => {
        listeners.set(type, fn);
      },
      registration: { scope: SCOPE },
      location: { origin: new URL(SCOPE).origin },
      skipWaiting: () => {},
      clients: { claim: () => Promise.resolve() },
    },
  };
  runInNewContext(SOURCE, sandbox);
  return { entries, listeners };
}

const SHELL_HTML = [
  "<!doctype html><html><head>",
  '<link rel="stylesheet" href="./assets/index-abc.css">',
  '<link rel="stylesheet" href="https://cdn.example/remote.css">',
  '<script type="module" src="./assets/index-abc.js"></script>',
  "</head></html>",
].join("");

describe("service worker: the first online visit is enough for offline use", () => {
  it("caches the entry document and the same-origin assets it names", async () => {
    const { entries, listeners } = loadWorker((url) =>
      Promise.resolve(cachedResponse(url === ENTRY ? SHELL_HTML : "asset")),
    );
    const waited: Promise<unknown>[] = [];
    listeners.get("install")?.({ waitUntil: (p) => waited.push(p) });
    await Promise.all(waited);

    expect([...entries.keys()].sort()).toEqual([
      ENTRY,
      `${SCOPE}assets/index-abc.css`,
      `${SCOPE}assets/index-abc.js`,
    ]);
  });

  it("serves the cached entry when a navigation cannot reach the network", async () => {
    let online = true;
    const { listeners } = loadWorker((url) => {
      if (!online) return Promise.reject(new Error("offline"));
      return Promise.resolve(cachedResponse(url === ENTRY ? SHELL_HTML : "asset"));
    });
    const waited: Promise<unknown>[] = [];
    listeners.get("install")?.({ waitUntil: (p) => waited.push(p) });
    await Promise.all(waited);

    online = false;
    let answer: Promise<CachedResponse> | undefined;
    listeners.get("fetch")?.({
      request: { method: "GET", mode: "navigate", url: ENTRY },
      respondWith: (p) => {
        answer = p;
      },
    });
    expect(answer).toBeDefined();
    await expect(answer).resolves.toMatchObject({ body: SHELL_HTML });
  });

  it("still installs when the pre-cache cannot reach the network", async () => {
    const { entries, listeners } = loadWorker(() => Promise.reject(new Error("offline")));
    const waited: Promise<unknown>[] = [];
    expect(() =>
      listeners.get("install")?.({ waitUntil: (p) => waited.push(p) }),
    ).not.toThrow();
    await expect(Promise.all(waited)).resolves.toBeDefined();
    expect(entries.size).toBe(0);
  });

  it("answers a request it can neither cache nor fetch with an error response", async () => {
    // `respondWith` must never receive `undefined`: the browser turns that into
    // a thrown TypeError and the page reports ERR_FAILED with no explanation.
    const { entries, listeners } = loadWorker(() => Promise.reject(new Error("offline")));
    let answer: Promise<CachedResponse> | undefined;
    listeners.get("fetch")?.({
      request: { method: "GET", mode: "same-origin", url: `${SCOPE}assets/missing.js` },
      respondWith: (p) => {
        answer = p;
      },
    });
    expect(answer).toBeDefined();
    await expect(answer).resolves.toMatchObject({ ok: false });
    expect(entries.size).toBe(0);
  });
});