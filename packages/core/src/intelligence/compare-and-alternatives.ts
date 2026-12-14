import {
  SOURCE_LABEL,
  type Listing,
  type MarketplaceSource,
  type SearchResponse,
} from "../types.js";
import { calculateDealScore, type DealScoreResult } from "./deal-score.js";
import { estimateMarketValue, type MarketValueEstimate } from "./market-value.js";
import { assessListingRisk, type ListingRiskAssessment } from "./risk-assessment.js";

export interface SourcePriceSummary {
  source: MarketplaceSource;
  label: string;
  totalListings: number;
  cleanPricedListings: number;
  lowestCleanPriceTL: number | null;
  medianCleanPriceTL: number | null;
  cheapestListing: {
    id: string;
    title: string;
    priceTL: number;
    url: string;
    dealScore: number;
  } | null;
  error?: string;
}

export interface PriceComparisonReport {
  query: string;
  marketEstimate: MarketValueEstimate;
  bySource: SourcePriceSummary[];
  bestOverallDeal: {
    listing: Listing;
    deal: DealScoreResult;
    risk: ListingRiskAssessment;
  } | null;
  fetchedAt: string;
}

/**
 * Compares prices across marketplaces, ranking clean listings and highlighting the best overall deal.
 */
export function compareMarketplacePrices(response: SearchResponse): PriceComparisonReport {
  const allListings = response.results.flatMap((r) => r.listings);
  const marketEstimate = estimateMarketValue(allListings, { query: response.query });

  let bestOverallDeal: PriceComparisonReport["bestOverallDeal"] = null;

  const bySource: SourcePriceSummary[] = response.results.map((sr) => {
    const cleanPriced = sr.listings
      .filter(
        (l) => l.priceTL !== null && !l.hasDefect && l.availabilityStatus !== "sold_or_inactive",
      )
      .sort((a, b) => (a.priceTL as number) - (b.priceTL as number));

    const prices = cleanPriced.map((l) => l.priceTL as number);
    const mid = Math.floor(prices.length / 2);
    const median = prices.length
      ? (prices[mid] + prices[Math.floor((prices.length - 1) / 2)]) / 2
      : null;

    let cheapestSummary: SourcePriceSummary["cheapestListing"] = null;
    for (const candidate of cleanPriced) {
      const risk = assessListingRisk(candidate, marketEstimate);
      const deal = calculateDealScore(candidate, marketEstimate, risk);
      if (!cheapestSummary) {
        cheapestSummary = {
          id: candidate.id,
          title: candidate.title,
          priceTL: candidate.priceTL as number,
          url: candidate.canonicalUrl,
          dealScore: deal.dealScore,
        };
      }
      if (
        risk.riskLevel !== "critical" &&
        (!bestOverallDeal || deal.dealScore > bestOverallDeal.deal.dealScore)
      ) {
        bestOverallDeal = { listing: candidate, deal, risk };
      }
    }

    return {
      source: sr.source,
      label: SOURCE_LABEL[sr.source],
      totalListings: sr.listings.length,
      cleanPricedListings: cleanPriced.length,
      lowestCleanPriceTL: prices.length > 0 ? prices[0] : null,
      medianCleanPriceTL: median,
      cheapestListing: cheapestSummary,
      ...(sr.error ? { error: sr.error } : {}),
    };
  });

  return {
    query: response.query,
    marketEstimate,
    bySource,
    bestOverallDeal,
    fetchedAt: response.fetchedAt ?? new Date().toISOString(),
  };
}

export interface AlternativeMatch {
  listing: Listing;
  deal: DealScoreResult;
  risk: ListingRiskAssessment;
  reason: string;
}

export interface FindAlternativesOptions {
  targetListingId?: string;
  targetUrl?: string;
  maxPriceTL?: number;
  preferredCity?: string;
  excludeSources?: MarketplaceSource[];
  limit?: number;
}

/**
 * Ranks cleaner, safer, or better-value alternative listings from a search pool.
 */
export function findCleanAlternatives(
  listings: readonly Listing[],
  query: string,
  options?: FindAlternativesOptions,
): { marketEstimate: MarketValueEstimate; alternatives: AlternativeMatch[] } {
  const marketEstimate = estimateMarketValue(listings, { query });
  const excluded = new Set(options?.excludeSources ?? []);
  const cityLower = options?.preferredCity?.trim().toLowerCase() ?? "";
  const limit = Math.max(1, Math.min(20, options?.limit ?? 5));

  const ranked: AlternativeMatch[] = [];

  for (const item of listings) {
    if (options?.targetListingId && item.id === options.targetListingId) continue;
    if (options?.targetUrl && item.canonicalUrl === options.targetUrl) continue;
    if (excluded.has(item.source)) continue;
    if (item.hasDefect || item.availabilityStatus === "sold_or_inactive") continue;
    if (item.priceTL === null) continue;
    if (options?.maxPriceTL && item.priceTL > options.maxPriceTL) continue;

    const risk = assessListingRisk(item, marketEstimate);
    if (risk.riskLevel === "critical") continue;

    const deal = calculateDealScore(item, marketEstimate, risk);
    const cityBoost = cityLower && (item.city ?? "").toLowerCase().includes(cityLower);
    const reasons: string[] = [];
    if (deal.discountPercentVsMedian !== null && deal.discountPercentVsMedian > 0) {
      reasons.push(`${deal.discountPercentVsMedian}% below market median`);
    }
    if (item.conditionGrade === "mint") reasons.push("mint condition signals");
    if (cityBoost) reasons.push(`located in ${item.city}`);
    if (reasons.length === 0) reasons.push(`clean listing on ${SOURCE_LABEL[item.source]}`);

    ranked.push({
      listing: item,
      deal,
      risk,
      reason: reasons.join(", "),
    });
  }

  ranked.sort((a, b) => {
    const aCity = cityLower && (a.listing.city ?? "").toLowerCase().includes(cityLower) ? 8 : 0;
    const bCity = cityLower && (b.listing.city ?? "").toLowerCase().includes(cityLower) ? 8 : 0;
    return b.deal.dealScore + bCity - (a.deal.dealScore + aCity);
  });

  return {
    marketEstimate,
    alternatives: ranked.slice(0, limit),
  };
}
