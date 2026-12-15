import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { setTimeout as delay } from "node:timers/promises";

const feed = process.env.UCUZUBUL_RUNTIME_FEED;
const marker = "UcuzuBul Synthetic Fixture 9263";
const syntheticDomain = "example.com";
const synthetic = {
  url: "https://example.com/synthetic-ci-fixture-9263",
  title: marker,
  content: "Synthetic fixture only; not a live listing.",
};
const item = feed ? JSON.parse(readFileSync(feed, "utf8")) : synthetic;
const domain = feed ? "www.prix-carburants.gouv.fr" : syntheticDomain;
const expectedQuery = feed ? item.title : marker;
if (process.argv.includes("--fixture")) {
  createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://fixture");
    if (url.pathname !== "/search" || req.method !== "GET") {
      res.writeHead(404).end();
      return;
    }
    const query = url.searchParams.get("q")?.toLowerCase() ?? "";
    const results = query.includes(expectedQuery.toLowerCase())
      ? [item, { ...item, url: "https://example.org/synthetic-outside-allowlist" }]
      : [];
    res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ results }));
  }).listen(8080, "0.0.0.0");
} else {
  const { SearXngSearchProvider } =
    await import("../packages/core/dist/providers/self-hosted-search.js");
  const base = "http://searxng:8080";
  let configuration;
  for (let i = 0; i < 30; i++) {
    try {
      const res = await fetch(base + "/config", {
        redirect: "error",
        signal: AbortSignal.timeout(2000),
      });
      if (res.ok) {
        configuration = await res.json();
        break;
      }
    } catch {
      // The service is not ready yet.
    }
    await delay(1000);
  }

  assert.ok(configuration, "SearXNG did not reach /config before the deadline");
  assert.deepEqual(
    configuration.engines?.map((engine) => engine.name),
    ["ucuzubulfixture"],
    "Refusing to run a query unless only the fixture engine is present",
  );
  const provider = new SearXngSearchProvider({ endpoint: base, allowedDomains: [domain] });
  const actual = await provider.search({ query: expectedQuery, limit: 10, country: "US" });
  assert.deepEqual(actual, [{ url: item.url, title: item.title, description: item.content }]);
  const none = await provider.search({ query: "No such synthetic listing", limit: 1 });
  assert.deepEqual(none, []);
  console.log(
    feed
      ? "PASS: real SearXNG and UcuzuBul adapter with a dated government fuel snapshot, no marketplace I/O"
      : "PASS: real SearXNG and UcuzuBul adapter; synthetic fixture only, no marketplace I/O",
  );
}
