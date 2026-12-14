import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  MarketplaceSearchEngine,
  FixtureSearchProvider,
  CatalogSearchProvider,
  PriceTracker,
  MemoryTrackerStore,
  JsonFileTrackerStore,
  UcuzuBulError,
  estimateMarketValue,
  sanitizeExternalUrl,
  analyzeListing,
  compareMarketplacePrices,
} from "../.ucuzubul/offline-core/index.js";
// Synthetic fixtures used strictly for tests. Never surfaced as live inventory.
const documents = [
  {
    url: "https://www.sahibinden.com/ilan/test-iphone-13-101/detay",
    title: "iPhone 13 128 GB Çiziksiz 23.500 TL",
    description: "Ankara arızasız kutulu faturalı.",
  },
  {
    url: "https://www.sahibinden.com/ilan/test-iphone-13-102/detay",
    title: "iPhone 13 128 GB Temiz 25.500 TL",
    description: "Ankara çizik yok.",
  },
  {
    url: "https://dolap.com/urun/test-iphone-13-201",
    title: "iPhone 13 128 GB Kusursuz 24.000 TL",
    description: "İzmir temiz.",
  },
];
const query = "iPhone 13";
const makeEngine = () =>
  new MarketplaceSearchEngine({ provider: new FixtureSearchProvider(documents), maxRetries: 0 });
test("strict budget counts failed retry attempts", async () => {
  let count = 0;
  const engine = new MarketplaceSearchEngine({
    provider: {
      name: "test",
      async search() {
        count++;
        throw new UcuzuBulError("UPSTREAM_UNAVAILABLE", "Test upstream failure", {
          retryable: true,
        });
      },
    },
    maxRetries: 4,
  });
  const r = await engine.search({ query, sources: ["sahibinden"], maxApiCalls: 2 });
  assert.equal(count, 2);
  assert.equal(r.telemetry.totalApiCalls, 2);
  assert.equal(r.status, "unavailable");
});
test("zero budget never invokes provider", async () => {
  const r = await makeEngine().search({ query, maxApiCalls: 0 });
  assert.equal(r.telemetry.totalApiCalls, 0);
  assert.equal(r.status, "unavailable");
});
test("partial results explicitly indicate skipped marketplace", async () => {
  const r = await makeEngine().search({ query, sources: ["sahibinden", "dolap"], maxApiCalls: 1 });
  assert.equal(r.status, "partial");
  assert.equal(r.results[0].listings.length, 2);
  assert.ok(r.results[1].error);
});
test("cache hits make no new calls", async () => {
  const engine = makeEngine();
  const opts = { query, sources: ["sahibinden"], maxApiCalls: 1 };
  await engine.search(opts);
  const r = await engine.search(opts);
  assert.equal(r.telemetry.totalApiCalls, 0);
  assert.equal(r.telemetry.cacheHits, 1);
});
test("parallel identical requests coalesce and report actual attempts once", async () => {
  let count = 0;
  const fixture = new FixtureSearchProvider(documents);
  const engine = new MarketplaceSearchEngine({
    provider: {
      name: "test",
      async search(p) {
        count++;
        await new Promise((r) => setTimeout(r, 30));
        return fixture.search(p);
      },
    },
  });
  const opts = { query, sources: ["sahibinden"], maxApiCalls: 1 };
  const results = await Promise.all([engine.search(opts), engine.search(opts)]);
  assert.equal(count, 1);
  assert.equal(
    results.reduce((n, r) => n + r.telemetry.totalApiCalls, 0),
    1,
  );
});
test("market estimates deduplicate identical source URLs and reject stale samples", async () => {
  const r = await makeEngine().search({ query, sources: ["sahibinden", "dolap"] });
  const list = r.results.flatMap((s) => s.listings);
  assert.equal(list.length, 3);
  const m = estimateMarketValue(
    [
      ...list,
      list[0],
      {
        ...list[1],
        id: "stale",
        canonicalUrl: "https://dolap.com/urun/stale",
        freshnessStatus: "stale",
      },
    ],
    { query },
  );
  assert.equal(m.sampleSize, 3);
  assert.equal(m.medianTL, 24000);
});
test("even-number median is arithmetic midpoint", async () => {
  const r = await makeEngine().search({ query, sources: ["sahibinden"] });
  const c = compareMarketplacePrices(r);
  assert.equal(c.bySource[0].medianCleanPriceTL, 24500);
});
test("marketplace URLs reject insecure schemes, ports, mapped loopback", () => {
  const allowed = ["dolap.com"];
  assert.equal(sanitizeExternalUrl("http://dolap.com/urun/a", allowed), null);
  assert.equal(sanitizeExternalUrl("https://dolap.com:8443/urun/a", allowed), null);
  assert.equal(sanitizeExternalUrl("https://[::ffff:7f00:1]/"), null);
});
test("source mismatch is rejected before scraping", async () => {
  await assert.rejects(
    analyzeListing({ url: "https://dolap.com/urun/test", source: "letgo", title: "test" }),
    /do not match/,
  );
});
test("concurrent watches preserve all entries and distinguish Turkish queries", async () => {
  const tracker = new PriceTracker(new MemoryTrackerStore());
  await Promise.all(
    ["şişe", "sise", "şömine", "sandalye"].map((query) => tracker.watch({ query })),
  );
  const items = await tracker.list();
  assert.equal(items.length, 4);
  assert.equal(new Set(items.map((i) => i.id)).size, 4);
});
test("corrupted tracker storage is not silently overwritten", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ucuzubul-"));
  try {
    const path = join(dir, "tracker.json");
    await writeFile(path, "invalid json");
    const tracker = new PriceTracker(new JsonFileTrackerStore(path));
    await assert.rejects(tracker.watch({ query }), /refusing to overwrite/);
    assert.equal(await readFile(path, "utf8"), "invalid json");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("catalog search and scrape work with authorized-input contract, missing catalog fails honestly", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ucuzubul-"));
  try {
    const path = join(dir, "catalog.json");
    await writeFile(path, JSON.stringify(documents));
    const provider = new CatalogSearchProvider(path);
    const engine = new MarketplaceSearchEngine({ provider, maxRetries: 0 });
    const r = await engine.search({ query, sources: ["sahibinden", "dolap"] });
    assert.equal(r.telemetry.provider, "authorized_local_catalog");
    assert.equal(r.results.flatMap((s) => s.listings).length, 3);
    assert.equal((await provider.scrape({ url: documents[0].url })).title, documents[0].title);
    const missing = new MarketplaceSearchEngine({
      provider: new CatalogSearchProvider(join(dir, "missing")),
      maxRetries: 0,
    });
    assert.equal((await missing.search({ query, sources: ["dolap"] })).status, "unavailable");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
test("missing live API credentials produce unavailable, not fictional listings", async () => {
  const old = process.env.FIRECRAWL_API_KEY;
  delete process.env.FIRECRAWL_API_KEY;
  try {
    const r = await new MarketplaceSearchEngine({ maxRetries: 0 }).search({
      query,
      sources: ["dolap"],
    });
    assert.equal(r.status, "unavailable");
    assert.equal(r.results[0].errorCode, "MISSING_CREDENTIALS");
    assert.equal(r.results[0].listings.length, 0);
  } finally {
    if (old !== undefined) process.env.FIRECRAWL_API_KEY = old;
  }
});
