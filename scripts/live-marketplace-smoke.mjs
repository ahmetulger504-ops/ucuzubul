// Explicit, credit-consuming smoke test. Never use catalog or fixture providers.
import { writeFile } from "node:fs/promises";

if (!process.env.FIRECRAWL_API_KEY?.trim()) {
  console.error("BLOCKED: FIRECRAWL_API_KEY must be configured locally or as a CI secret.");
  process.exit(2);
}
const { MarketplaceSearchEngine, FirecrawlSearchProvider, REGIONS, regionalPrice } =
  await import("../packages/core/dist/index.js");
const engine = new MarketplaceSearchEngine({
  provider: new FirecrawlSearchProvider(),
  maxRetries: 0,
  requestTimeoutMs: 20000,
  maxConcurrentRequests: 2,
});
const allowed = [
  ...new Set(
    (process.env.UCUZUBUL_LIVE_SOURCES ?? "")
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  ),
];
const configured = Object.values(REGIONS).flatMap((r) => r.sources);
if (allowed.length < 1 || allowed.length > 4 || allowed.some((s) => !configured.includes(s))) {
  console.error(
    "BLOCKED: set UCUZUBUL_LIVE_SOURCES to 1–4 configured sources with verified automated-access permission.",
  );
  process.exit(2);
}
const results = [];
for (const [country, region] of Object.entries(REGIONS)) {
  const sources = region.sources.filter((s) => allowed.includes(s));
  if (!sources.length) continue;
  // One search per source, no retries, no scraping, and no cached results.
  const response = await engine.search({
    country,
    query: "iPhone 13",
    limitPerSource: 10,
    maxApiCalls: region.sources.length,
    verifyFreshness: false,
    useCache: false,
  });
  if (response.telemetry?.provider !== "firecrawl") throw new Error("Non-live provider refused");
  for (const source of sources) {
    const result = response.results.find((r) => r.source === source);
    const priced =
      result?.listings.filter((l) => {
        const value = regionalPrice(l, country);
        return typeof value === "number" && Number.isFinite(value) && value > 0;
      }).length ?? 0;
    const status = !result || result.error ? "ERROR" : priced ? "SEARCH_OK" : "INCONCLUSIVE";
    const row = {
      country,
      source,
      status,
      expectedCurrency: region.currency,
      results: result?.listings.length ?? 0,
      priced,
      raw: result?.telemetry?.rawCount ?? 0,
      apiCalls: result?.telemetry?.apiCalls ?? 0,
      errorCode: result?.errorCode ?? null,
    };
    results.push(row);
    console.log(JSON.stringify(row));
  }
}
await writeFile(
  "live-marketplace-report.json",
  JSON.stringify(
    {
      query: "iPhone 13",
      generatedAt: new Date().toISOString(),
      scope:
        "Live search indexing and price normalization; not verified inventory or ground-truth price accuracy",
      results,
    },
    null,
    2,
  ),
);
if (results.some((r) => r.status !== "SEARCH_OK")) process.exitCode = 1;
