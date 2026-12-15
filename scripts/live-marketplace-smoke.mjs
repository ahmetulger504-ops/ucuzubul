import { writeFile } from "node:fs/promises";
import { MAX_RESULTS, livePlan, boundedSearch } from "./live-budget.mjs";
const { MarketplaceSearchEngine, FirecrawlSearchProvider, REGIONS, SOURCE_DOMAIN, regionalPrice } =
  await import("../packages/core/dist/index.js");
let plan;
try {
  plan = livePlan(
    process.env.UCUZUBUL_LIVE_SOURCES,
    process.env.UCUZUBUL_APPROVED_LIVE_SOURCES,
    REGIONS,
  );
  if (
    process.env.UCUZUBUL_FIRECRAWL_FREE_SPEND_CAP !== "8" ||
    !process.env.FIRECRAWL_API_KEY?.trim()
  ) {
    throw new Error("Use a dedicated Free Firecrawl key with an 8-credit dashboard cap.");
  }
} catch (error) {
  console.error("BLOCKED: " + error.message);
  process.exit(2);
}
const forSource = boundedSearch(new FirecrawlSearchProvider(), plan);
const results = [];
for (const entry of plan) {
  const { source, country, currency } = entry;
  const engine = new MarketplaceSearchEngine({
    provider: forSource(entry, SOURCE_DOMAIN[source]),
    maxRetries: 0,
    maxConcurrentRequests: 1,
  });
  const response = await engine.search({
    country,
    sources: [source],
    query: "iPhone 13",
    limitPerSource: MAX_RESULTS,
    maxApiCalls: 1,
    verifyFreshness: false,
    useCache: false,
  });
  const result = response.results.find((row) => row.source === source);
  const priced =
    result?.listings.filter((item) => (regionalPrice(item, country) ?? 0) > 0).length ?? 0;
  const status = !result || result.error ? "ERROR" : priced ? "SEARCH_OK" : "INCONCLUSIVE";
  const row = {
    country,
    source,
    expectedCurrency: currency,
    status,
    priced,
    errorCode: result?.errorCode ?? null,
  };
  results.push(row);
  console.log(JSON.stringify(row));
}
await writeFile(
  "live-marketplace-report.json",
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      maxCredits: 8,
      results,
      scope: "Search indexing only, not inventory verification or audited spend.",
    },
    null,
    2,
  ),
);
if (results.some((row) => row.status !== "SEARCH_OK")) process.exitCode = 1;
