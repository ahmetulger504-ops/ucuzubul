import { SOURCE_LABEL, type Listing, type MarketplaceSource } from "../types.js";

export interface SourceMarketStats {
  source: MarketplaceSource;
  label: string;
  sampleSize: number;
  medianTL: number;
  minTL: number;
  maxTL: number;
}

export interface MarketValueEstimate {
  query: string;
  currency: "TRY";
  sampleSize: number;
  totalInputs: number;
  outliersRemoved: number;
  medianTL: number | null;
  meanTL: number | null;
  p25TL: number | null;
  p75TL: number | null;
  minCleanTL: number | null;
  maxCleanTL: number | null;
  spreadRatio: number | null;
  confidence: number;
  bySource: SourceMarketStats[];
  attribution: Array<{ id: string; source: MarketplaceSource; url: string; priceTL: number }>;
}

function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const pos = (sorted.length - 1) * q;
  const base = Math.floor(pos);
  const rest = pos - base;
  const next = sorted[base + 1];
  return next !== undefined ? sorted[base] + rest * (next - sorted[base]) : sorted[base];
}

/**
 * Estimates fair market value in TRY using clean matched listings and Tukey IQR outlier filtering.
 */
export function estimateMarketValue(
  listings: readonly Listing[],
  options?: { query?: string; includeDefective?: boolean },
): MarketValueEstimate {
  const query = options?.query ?? "";
  const includeDefective = options?.includeDefective ?? false;

  const seen = new Set<string>();
  const eligible = listings.filter((l) => {
    if (
      l.priceTL === null ||
      !Number.isFinite(l.priceTL) ||
      l.priceTL <= 0 ||
      l.priceConfidence < 0.5
    )
      return false;
    if (
      l.freshnessStatus === "stale" ||
      l.freshnessStatus === "unavailable" ||
      l.availabilityStatus === "reserved"
    )
      return false;
    if (
      l.availabilityStatus === "sold_or_inactive" ||
      l.availabilityStatus === "non_listing_page"
    ) {
      return false;
    }
    if (!includeDefective && (l.defectSeverity === "critical" || l.defectSeverity === "major")) {
      return false;
    }
    const key =
      l.canonicalUrl && /^https:\/\/[^/]+\/[^/?#]/.test(l.canonicalUrl) ? l.canonicalUrl : l.id;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });

  if (eligible.length === 0) {
    return {
      query,
      currency: "TRY",
      sampleSize: 0,
      totalInputs: listings.length,
      outliersRemoved: 0,
      medianTL: null,
      meanTL: null,
      p25TL: null,
      p75TL: null,
      minCleanTL: null,
      maxCleanTL: null,
      spreadRatio: null,
      confidence: 0,
      bySource: [],
      attribution: [],
    };
  }

  // Prefer listings with higher matchScore when sample is large enough (>= 5)
  const highMatch = eligible.filter((l) => l.matchScore >= 0.65);
  const pool = highMatch.length >= 4 ? highMatch : eligible;

  const sortedItems = [...pool].sort((a, b) => (a.priceTL ?? 0) - (b.priceTL ?? 0));
  const prices = sortedItems.map((l) => l.priceTL as number);

  let filteredItems = sortedItems;
  let outliersRemoved = 0;

  if (prices.length >= 4) {
    const q1 = quantile(prices, 0.25);
    const q3 = quantile(prices, 0.75);
    const iqr = Math.max(1, q3 - q1);
    const lowFence = Math.max(50, q1 - 1.5 * iqr);
    const highFence = q3 + 1.5 * iqr;
    const trimmed = sortedItems.filter((item) => {
      const p = item.priceTL as number;
      return p >= lowFence && p <= highFence;
    });
    if (trimmed.length >= 2) {
      outliersRemoved = sortedItems.length - trimmed.length;
      filteredItems = trimmed;
    }
  }

  const finalPrices = filteredItems.map((l) => l.priceTL as number);
  const medianTL = Math.round(quantile(finalPrices, 0.5));
  const p25TL = Math.round(quantile(finalPrices, 0.25));
  const p75TL = Math.round(quantile(finalPrices, 0.75));
  const meanTL = Math.round(finalPrices.reduce((a, b) => a + b, 0) / finalPrices.length);
  const minCleanTL = finalPrices[0];
  const maxCleanTL = finalPrices[finalPrices.length - 1];
  const spreadRatio = medianTL > 0 ? Number(((p75TL - p25TL) / medianTL).toFixed(2)) : null;

  // Source breakdown
  const grouped = new Map<MarketplaceSource, number[]>();
  for (const item of filteredItems) {
    const arr = grouped.get(item.source) ?? [];
    arr.push(item.priceTL as number);
    grouped.set(item.source, arr);
  }
  const bySource: SourceMarketStats[] = Array.from(grouped.entries()).map(([source, vals]) => {
    vals.sort((a, b) => a - b);
    return {
      source,
      label: SOURCE_LABEL[source],
      sampleSize: vals.length,
      medianTL: Math.round(quantile(vals, 0.5)),
      minTL: vals[0],
      maxTL: vals[vals.length - 1],
    };
  });

  // Confidence increases with sample size and decreases with high IQR spread
  const sizeScore = Math.min(0.65, finalPrices.length / 12);
  const tightnessScore = spreadRatio !== null ? Math.max(0.05, 0.33 - spreadRatio * 0.4) : 0.15;
  const cap = finalPrices.length < 3 ? 0.35 : finalPrices.length < 5 ? 0.75 : 0.85;
  const confidence = Number(Math.min(cap, Math.max(0.15, sizeScore + tightnessScore)).toFixed(2));

  return {
    query,
    currency: "TRY",
    sampleSize: finalPrices.length,
    totalInputs: listings.length,
    outliersRemoved,
    medianTL,
    meanTL,
    p25TL,
    p75TL,
    minCleanTL,
    maxCleanTL,
    spreadRatio,
    confidence,
    bySource,
    attribution: filteredItems.slice(0, 15).map((l) => ({
      id: l.id,
      source: l.source,
      url: l.canonicalUrl,
      priceTL: l.priceTL as number,
    })),
  };
}
