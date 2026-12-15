import assert from "node:assert/strict";
import { OpenPricesProvider, MarketplaceSearchEngine } from "../packages/core/dist/index.js";
process.env.UCUZUBUL_SEARCH_MODE = "keyless";
delete process.env.FIRECRAWL_API_KEY;
delete process.env.UCUZUBUL_CATALOG_FILE;
delete process.env.UCUZUBUL_SEARXNG_URL;
delete process.env.UCUZUBUL_LOCAL_FIRECRAWL_URL;
const blocked = await new MarketplaceSearchEngine().search({
  query: "iPhone 13",
  country: "TR",
  sources: ["sahibinden"],
  maxApiCalls: 1,
});
assert.equal(blocked.status, "unavailable");
assert.equal(blocked.results[0].errorCode, "BLOCKED_URL");
console.log(
  JSON.stringify({ scope: "unconfigured marketplace keyless fail-closed", result: blocked.status }),
);
const lookup = await new OpenPricesProvider().lookup(
  process.argv[2] ?? "3274080005003",
  process.argv[3],
);
console.log(
  JSON.stringify({
    source: lookup.source,
    kind: lookup.kind,
    inventoryVerified: false,
    count: lookup.observations.length,
    first: lookup.observations[0] ?? null,
  }),
);
if (!lookup.observations.length) process.exitCode = 2;
