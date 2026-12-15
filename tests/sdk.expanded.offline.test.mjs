import test from "node:test";
import assert from "node:assert/strict";
import { UcuzuBulClient } from "../.ucuzubul/offline-sdk/client.js";
const listing = { title: "iPhone 13 15000 TL", source: "dolap" };
const requestCases = [
  ["health", [], "GET", "/health", undefined],
  ["openapi", [], "GET", "/openapi.json", undefined],
  [
    "searchProducts",
    [{ query: "iPhone 13", minPriceTL: 5000, maxPriceTL: 20000 }],
    "POST",
    "/v1/search",
    { query: "iPhone 13", minPriceTL: 5000, maxPriceTL: 20000 },
  ],
  [
    "comparePrices",
    [{ query: "PS5", sources: ["dolap"] }],
    "POST",
    "/v1/compare",
    { query: "PS5", sources: ["dolap"] },
  ],
  ["analyzeListing", [listing], "POST", "/v1/listings/analyze", listing],
  ["detectDefects", ["Ekran çatlak"], "POST", "/v1/defects/detect", { text: "Ekran çatlak" }],
  [
    "estimateMarketValue",
    [{ query: "iPhone 13", listings: [listing] }],
    "POST",
    "/v1/market-value",
    { query: "iPhone 13", listings: [listing] },
  ],
  ["calculateDealScore", [{ listing }], "POST", "/v1/deal-score", { listing }],
  ["assessListingRisk", [{ listing }], "POST", "/v1/risk/assess", { listing }],
  [
    "findAlternatives",
    [{ query: "iPhone 13", limit: 2 }],
    "POST",
    "/v1/alternatives",
    { query: "iPhone 13", limit: 2 },
  ],
  [
    "trackPrice",
    [{ action: "watch", query: "iPhone 13" }],
    "POST",
    "/v1/tracker",
    { action: "watch", query: "iPhone 13" },
  ],
  ["listWatches", [], "GET", "/v1/tracker", undefined],
  ["removeWatch", ["a/b ?"], "DELETE", "/v1/tracker/a%2Fb%20%3F", undefined],
];
for (const [name, args, method, path, body] of requestCases) {
  test(`SDK contract ${name}`, async () => {
    let calls = 0;
    const client = new UcuzuBulClient({
      baseUrl: "https://example.com/",
      apiToken: "synthetic-test",
      maxRetries: 0,
      fetchFn: async (url, init) => {
        calls++;
        assert.equal(url, `https://example.com${path}`);
        assert.equal(init.method, method);
        assert.equal(init.headers.authorization, "Bearer synthetic-test");
        assert.equal(init.redirect, "manual");
        if (body === undefined) assert.equal(init.body, undefined);
        else {
          assert.equal(init.headers["content-type"], "application/json");
          assert.deepEqual(JSON.parse(init.body), body);
        }
        return Response.json({ success: true });
      },
    });
    assert.deepEqual(await client[name](...args), { success: true });
    assert.equal(calls, 1);
  });
}
for (const status of [400, 401, 403, 404, 429, 502, 503, 504]) {
  test(`SDK HTTP ${status} error mapping`, async () => {
    const client = new UcuzuBulClient({
      maxRetries: 0,
      fetchFn: async () =>
        Response.json({ code: "TEST_ERROR", message: "Synthetic error" }, { status }),
    });
    await assert.rejects(
      client.health(),
      (e) =>
        e.status === status &&
        e.code === "TEST_ERROR" &&
        e.retryable === [429, 502, 503, 504].includes(status),
    );
  });
}
for (const body of ["null", "[]", "42", '"text"', "{invalid JSON"]) {
  test(`SDK rejects non-object response ${body}`, async () => {
    const client = new UcuzuBulClient({ maxRetries: 0, fetchFn: async () => new Response(body) });
    await assert.rejects(client.health(), (e) => e.code === "INVALID_RESPONSE");
  });
}
test("SDK omits authorization when no token is configured", async () => {
  const client = new UcuzuBulClient({
    maxRetries: 0,
    fetchFn: async (_url, init) => {
      assert.equal(init.headers.authorization, undefined);
      return Response.json({ status: "ok" });
    },
  });
  assert.equal((await client.health()).status, "ok");
});
test("SDK retries a transient read failure exactly once", async () => {
  let calls = 0;
  const client = new UcuzuBulClient({
    maxRetries: 1,
    fetchFn: async () =>
      ++calls === 1 ? new Response(null, { status: 503 }) : Response.json({ status: "ok" }),
  });
  assert.equal((await client.health()).status, "ok");
  assert.equal(calls, 2);
});
test("SDK does not retry unauthorized responses", async () => {
  let calls = 0;
  const client = new UcuzuBulClient({
    maxRetries: 3,
    fetchFn: async () => {
      calls++;
      return new Response(null, { status: 401 });
    },
  });
  await assert.rejects(client.health(), (e) => e.status === 401);
  assert.equal(calls, 1);
});
test("SDK reports network failure without pretending it was HTTP success", async () => {
  const client = new UcuzuBulClient({
    maxRetries: 0,
    fetchFn: async () => {
      throw new Error("synthetic network failure");
    },
  });
  await assert.rejects(client.health(), (e) => e.code === "NETWORK_ERROR" && e.status === 0);
});
