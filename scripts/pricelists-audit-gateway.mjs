import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const allowed = new Set(["pricelists.org", "www.pricelists.org"]);
function normalizeQuery(value) {
  return value
    .trim()
    .replace(/^site:(www\.)?pricelists\.org\s+/i, "")
    .replace(/^"(.+)"$/, "$1")
    .replace(/\s+/g, " ")
    .toLowerCase();
}
function readSnapshot() {
  const raw = readFileSync("/observed.json", "utf8");
  assert.ok(Buffer.byteLength(raw) <= 65536);
  const doc = JSON.parse(raw);
  assert.equal(doc.source, "pricelists.org");
  assert.equal(doc.observations?.length, 5);
  const queries = new Map();
  for (const row of doc.observations) {
    const query = normalizeQuery(row.query);
    assert.ok(query.length >= 2 && !queries.has(query));
    assert.ok(Array.isArray(row.results) && row.results.length <= 15);
    const results = row.results.map((item) => {
      const url = new URL(item.url);
      assert.equal(url.protocol, "https:");
      assert.ok(allowed.has(url.hostname) && !url.username && !url.password);
      assert.equal(typeof item.title, "string");
      assert.equal(typeof item.content, "string");
      return { url: url.href, title: item.title, content: item.content };
    });
    queries.set(query, results);
  }
  return { observations: doc.observations, queries };
}

const { observations, queries } = readSnapshot();
if (process.argv.includes("--serve")) {
  createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://fixture");
    if (request.method !== "GET" || url.pathname !== "/search") {
      response.writeHead(404).end();
      return;
    }
    const key = normalizeQuery(url.searchParams.get("q") ?? "");
    if (!queries.has(key)) {
      response.writeHead(404).end();
      return;
    }
    response
      .writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ results: queries.get(key) }));
  }).listen(8080, "0.0.0.0");
} else {
  const { SearXngSearchProvider, SelfHostedFirecrawlSearchProvider } =
    await import("/ucuzubul-adapter/providers/self-hosted-search.js");
  const { setTimeout: delay } = await import("node:timers/promises");
  const endpoints = ["http://searxng:8080/config", "http://127.0.0.1:3002/e2e-test"];
  const ready = async (url, index) => {
    for (let i = 0; i < 55; i++) {
      try {
        const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(1500) });
        if (res.ok) {
          if (index === 0) return await res.json();
          if ((await res.text()) === "OK") return true;
        } else {
          await res.body?.cancel().catch(() => {});
        }
      } catch {
        // Wait for the container to become reachable.
      }
      await delay(2000);
    }
    throw new Error("Audit dependency did not become reachable: " + url);
  };
  const settled = await Promise.allSettled(endpoints.map(ready));
  if (settled[0].status === "fulfilled") {
    const config = settled[0].value;
    assert.deepEqual(
      config.engines.map((engine) => engine.name),
      ["ucuzubulfixture"],
    );
  }
  const providers = [
    new SearXngSearchProvider({
      endpoint: "http://searxng:8080",
      allowedDomains: [...allowed],
      timeoutMs: 8000,
    }),
    new SelfHostedFirecrawlSearchProvider({
      endpoint: "http://127.0.0.1:3002",
      allowedDomains: [...allowed],
      timeoutMs: 15000,
    }),
  ];
  let failed = false;
  for (const row of observations) {
    const result = {
      query: row.query,
      observed: row.results.length,
      sourceStatus: row.status,
      sourceHttp: row.httpStatus,
      sourceRawCount: row.rawCount,
      offers: row.results.map(
        ({
          title,
          url,
          merchant,
          price,
          currency,
          condition,
          availability,
          availabilityCheckedAt,
        }) => ({
          title,
          url,
          merchant,
          price,
          currency,
          condition,
          availability,
          availabilityCheckedAt,
        }),
      ),
    };
    for (let i = 0; i < providers.length; i++) {
      const provider = providers[i];
      try {
        if (settled[i].status !== "fulfilled") throw settled[i].reason;
        const docs = await provider.search({
          query: "site:pricelists.org " + row.query,
          limit: 15,
        });
        const expected = new Set(
          row.results.map((item) => new URL(item.url).href.replace(/\/$/, "")),
        );
        assert.ok(docs.every((doc) => expected.has(new URL(doc.url).href.replace(/\/$/, ""))));
        result[provider.name] = { status: docs.length ? "observed" : "empty", count: docs.length };
        if (expected.size > 0 && docs.length === 0) failed = true;
      } catch (err) {
        result[provider.name] = { status: "unverified", code: err?.code ?? "ENGINE_ERROR" };
        failed = true;
      }
    }
    console.log(JSON.stringify(result));
  }
  if (failed) process.exitCode = 1;
}
