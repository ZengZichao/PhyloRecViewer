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
});

describe("service worker: one online visit is enough to work offline", () => {
  /** The `install` handler, up to the `activate` handler that follows it. */
  function installBranch(): string {
    const start = SOURCE.indexOf('self.addEventListener("install"');
    const end = SOURCE.indexOf('self.addEventListener("activate"');
    expect(start, "the worker must fill its cache on install").toBeGreaterThan(-1);
    expect(end, "install must be followed by activate").toBeGreaterThan(start);
    return SOURCE.slice(start, end);
  }

  it("precaches the entry document and the assets it names", () => {
    // Caching only while controlling a page starts at the second visit, because
    // the worker is registered after `load`; the first visit stays uncached
    // unless `install` fetches the document and its hashed assets itself.
    const install = installBranch();
    expect(install).toContain("caches.open(CACHE)");
    expect(install).toContain("cache.put(");
    expect(install).toContain("entryAssets(");
  });

  it("waits for the prefetch before taking over", () => {
    const install = installBranch();
    const waitAt = install.indexOf("event.waitUntil");
    expect(waitAt, "install must keep the event alive while it caches").toBeGreaterThan(-1);
    expect(waitAt).toBeLessThan(install.indexOf("skipWaiting"));
  });
});