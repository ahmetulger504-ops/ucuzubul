/**
 * Reproducible offline quick-start using the synthetic sample catalog (no paid API calls).
 * Run: npm run build:packages && node examples/quickstart.mjs
 */
import path from "node:path";
import {
  CatalogSearchProvider,
  MarketplaceSearchEngine,
  compareMarketplacePrices,
  detectDefects,
  estimateMarketValue,
} from "../packages/core/dist/index.js";

const catalogPath = path.resolve("examples/catalog/sample-catalog.json");
const engine = new MarketplaceSearchEngine({
  provider: new CatalogSearchProvider(catalogPath),
});

const searchRes = await engine.search({ query: "iPhone 13 128 GB", mode: "safe" });
const comparison = compareMarketplacePrices(searchRes);
const allListings = searchRes.results.flatMap((r) => r.listings);
const market = estimateMarketValue(allListings, { query: "iPhone 13 128 GB" });

console.log("Search Status:", searchRes.status);
console.log("Clean Priced Sample Size:", market.sampleSize);
console.log("Median Market Value (TRY):", market.medianTL, "Confidence:", market.confidence);
console.log(
  "Best Overall Deal:",
  comparison.bestOverallDeal?.listing.title,
  "Score:",
  comparison.bestOverallDeal?.deal.dealScore,
);
console.log(
  "Bilingual Defect Check (EN+TR):",
  detectDefects("Scratch-free, tamir görmemiş, no box"),
);
