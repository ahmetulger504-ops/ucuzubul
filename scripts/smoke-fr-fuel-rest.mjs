import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { startUcuzuBulApiServer } from "../packages/api/dist/cli.js";
import { MemoryTrackerStore, PriceTracker } from "../packages/core/dist/index.js";
process.env.UCUZUBUL_SEARCH_MODE = "keyless";
delete process.env.FIRECRAWL_API_KEY;
delete process.env.UCUZUBUL_SEARXNG_URL;
delete process.env.UCUZUBUL_LOCAL_FIRECRAWL_URL;
const token = randomUUID();
const server = await startUcuzuBulApiServer({
  host: "127.0.0.1",
  port: 0,
  apiToken: token,
  tracker: new PriceTracker(new MemoryTrackerStore()),
});
try {
  const response = await fetch(
    "http://127.0.0.1:" + server.address().port + "/v1/products/fuel-prices",
    {
      method: "POST",
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      body: JSON.stringify({ postcode: "75015", fuel: "gazole" }),
      signal: AbortSignal.timeout(10000),
    },
  );
  assert.equal(response.status, 200);
  const published = await response.json();
  assert.equal(published.source, "fr-government-fuel");
  assert.equal(published.inventoryVerified, false);
  assert.equal(published.currency, "EUR");
  assert.equal(published.unit, "litre");
  assert.ok(published.prices.length > 0);
  console.log(
    JSON.stringify({
      ...published,
      prices: published.prices.slice(0, 2),
      count: published.prices.length,
    }),
  );
} finally {
  await new Promise((resolve, reject) => {
    server.close((e) => (e ? reject(e) : resolve()));
    server.closeAllConnections();
  });
}
