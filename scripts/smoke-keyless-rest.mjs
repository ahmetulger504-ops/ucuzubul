import assert from "node:assert/strict";
import { startUcuzuBulApiServer } from "../packages/api/dist/cli.js";
import { PriceTracker, MemoryTrackerStore } from "../packages/core/dist/index.js";
import { randomUUID } from "node:crypto";
process.env.UCUZUBUL_SEARCH_MODE = "keyless";
process.env.UCUZUBUL_LOCAL_LISTING_AI = "1";
delete process.env.FIRECRAWL_API_KEY;
delete process.env.UCUZUBUL_SEARXNG_URL;
delete process.env.UCUZUBUL_LOCAL_FIRECRAWL_URL;
const token = randomUUID();
const api = await startUcuzuBulApiServer({
  host: "127.0.0.1",
  port: 0,
  apiToken: token,
  tracker: new PriceTracker(new MemoryTrackerStore()),
});
const base = "http://127.0.0.1:" + api.address().port;
const post = async (path, body) => {
  const response = await fetch(base + path, {
    method: "POST",
    headers: { "content-type": "application/json", authorization: "Bearer " + token },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(40000),
  });
  assert.equal(response.status, 200, path);
  return response.json();
};
try {
  const result = await post("/v1/listings/local-ai", {
    title: "Synthetic headphone listing",
    description: "Battery defective. Charging cable included.",
    target: "en",
  });
  assert.equal(result.analysis.model, "gemma4:12b");
  assert.equal(result.inventoryVerified, false);
  console.log(
    JSON.stringify({
      scope: "genuine loopback model inference, synthetic input",
      signals: result.analysis.signals,
    }),
  );
  const priced = await post("/v1/products/observed-prices", { barcode: "3274080005003" });
  assert.ok(priced.observations.length > 0);
  assert.equal(priced.inventoryVerified, false);
  console.log(
    JSON.stringify({
      scope: "actual public product price observations, no Firecrawl",
      source: priced.source,
      observations: priced.observations.length,
      first: priced.observations[0],
    }),
  );
} finally {
  await new Promise((resolve, reject) => {
    api.close((e) => (e ? reject(e) : resolve()));
    api.closeAllConnections();
  });
}
