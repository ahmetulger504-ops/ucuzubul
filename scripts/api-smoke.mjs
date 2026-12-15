// Offline-only acceptance check against the running demo API.
import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";

const base = `http://127.0.0.1:${process.env.UCUZUBUL_API_PORT || 3001}`;
const token = process.env.UCUZUBUL_API_TOKEN;
assert.ok(token, "Set UCUZUBUL_API_TOKEN first");
const query = "iPhone 13 128 GB";
const watchQuery = "UcuzuBul offline smoke persistence";
async function request(path, { body, auth = true, method = body ? "POST" : "GET" } = {}) {
  return fetch(`${base}${path}`, {
    method,
    headers: {
      ...(auth ? { authorization: `Bearer ${token}` } : {}),
      ...(body ? { "content-type": "application/json" } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(10000),
  });
}
async function json(path, opts) {
  const res = await request(path, opts);
  assert.equal(res.status, 200, `${path} HTTP status`);
  return res.json();
}
let health;
for (let i = 0; i < 30; i++) {
  try {
    health = await json("/health", { auth: false });
    break;
  } catch {
    await delay(1000);
  }
}
assert.equal(health?.status, "ok", "API did not become ready");
assert.equal(health.provider, "authorized_local_catalog", "Refusing non-demo provider");
if (process.argv.includes("--verify-persistence")) {
  const data = await json("/v1/tracker");
  const watch = data.watches.find((item) => item.query === watchQuery);
  assert.ok(watch, "Watch did not survive API restart");
  await json("/v1/tracker", { body: { action: "remove", idOrQuery: watch.id } });
  console.log("PASS: tracker persisted across restart and was removed");
} else {
  assert.equal((await request("/v1/tracker", { auth: false })).status, 401);
  const search = await json("/v1/search", {
    body: {
      query,
      mode: "safe",
      sources: ["sahibinden", "dolap", "letgo", "gardrops"],
      verifyFreshness: false,
    },
  });
  assert.equal(search.status, "ok");
  assert.equal(search.telemetry.provider, "authorized_local_catalog");
  assert.equal(search.totalCount, 3);
  assert.deepEqual(
    search.listings.map((item) => item.priceTL),
    [23500, 24000, 24800],
  );
  assert.ok(search.listings.every((item) => !item.hasDefect));
  const all = await json("/v1/search", {
    body: {
      query,
      mode: "all",
      sources: ["sahibinden", "dolap", "letgo", "gardrops"],
      verifyFreshness: false,
    },
  });
  assert.equal(all.totalCount, 4);
  assert.ok(all.listings.some((item) => item.priceTL === 14500 && item.hasDefect));
  const spec = await json("/openapi.json", { auth: false });
  assert.ok(spec.paths["/v1/search"]);
  assert.ok(spec.paths["/v1/commerce/landed-cost"]);
  const evidence = { source: "synthetic carrier quote", observedOn: "2026-12-15" };
  const discovered = await json("/v1/commerce/marketplaces", { body: { country: "de" } });
  assert.equal(discovered.country, "DE");
  assert.ok(
    discovered.candidates.some((item) => item.source === "kleinanzeigen" && !item.liveVerified),
  );
  const landed = await json("/v1/commerce/landed-cost", {
    body: {
      currency: "TRY",
      dispatchCountry: "DE",
      destinationCountry: "TR",
      originCountry: null,
      regime: "personal",
      restriction: "unknown",
      components: {
        item: { kind: "quoted", quote: { ...evidence, currency: "TRY", minor: 10000 } },
      },
    },
  });
  assert.equal(landed.knownSubtotalMinor, 10000);
  assert.equal(landed.totalMinor, null);
  assert.equal(landed.evidenceBasis, "caller_supplied_not_independently_verified");
  const offer = (id, condition, minor) => ({
    id,
    condition,
    modelKey: "iphone13-128",
    exactModelEvidence: evidence,
    conditionEvidence: evidence,
    provenance: "authorized_catalog",
    price: { ...evidence, currency: "TRY", minor },
  });
  const compared = await json("/v1/commerce/compare-conditions", {
    body: {
      modelKey: "iphone13-128",
      currency: "TRY",
      offers: [offer("new", "new", 12000), offer("used", "used", 9500)],
    },
  });
  assert.equal(compared.differenceMinor, 2500);
  assert.equal(
    (await request("/v1/commerce/compare-conditions", { body: { currency: "TRY" } })).status,
    400,
  );
  console.log("PASS: commerce discovery, incomplete landed cost and condition comparison routes");
  const watch = await json("/v1/tracker", {
    body: { action: "watch", query: watchQuery, targetPriceTL: 20000 },
  });
  assert.ok(watch.watch.id);
  console.log("PASS: demo API health, auth, safe/all search, OpenAPI and tracker write");
}
