import type { Listing } from "../types.js";
import type { MarketValueEstimate } from "./market-value.js";
import { assessListingRisk, type ListingRiskAssessment } from "./risk-assessment.js";

export type DealTier = "exceptional" | "good" | "fair" | "overpriced" | "avoid";

export interface DealScoreBreakdown {
  pricePositionScore: number;
  conditionScore: number;
  freshnessScore: number;
  riskPenalty: number;
}

export interface DealScoreResult {
  listingId: string;
  dealScore: number;
  tier: DealTier;
  discountPercentVsMedian: number | null;
  confidence: number;
  breakdown: DealScoreBreakdown;
  summary: string;
}

/**
 * Scores listing attractiveness (0-100) relative to market median, condition, freshness, and risk.
 */
export function calculateDealScore(
  listing: Listing,
  marketEstimate: MarketValueEstimate,
  riskInput?: ListingRiskAssessment,
): DealScoreResult {
  const risk = riskInput ?? assessListingRisk(listing, marketEstimate);

  if (
    listing.priceTL === null ||
    !Number.isFinite(listing.priceTL) ||
    listing.priceTL <= 0 ||
    listing.priceConfidence < 0.5
  ) {
    return {
      listingId: listing.id,
      dealScore: 15,
      tier: "avoid",
      discountPercentVsMedian: null,
      confidence: 0.25,
      breakdown: {
        pricePositionScore: 0,
        conditionScore: listing.hasDefect ? 5 : 20,
        freshnessScore: listing.freshnessStatus === "fresh" ? 10 : 5,
        riskPenalty: risk.riskScore,
      },
      summary: "Cannot reliably score deal because listing price could not be verified.",
    };
  }

  let pricePositionScore = 30;
  let discountPercentVsMedian: number | null = null;

  if (marketEstimate.medianTL && marketEstimate.medianTL > 0) {
    const diffRatio = (marketEstimate.medianTL - listing.priceTL) / marketEstimate.medianTL;
    discountPercentVsMedian = Number((diffRatio * 100).toFixed(1));
    // +30% below median -> ~60 pts; at median -> 38 pts; +30% above median -> 10 pts
    pricePositionScore = Math.round(Math.max(0, Math.min(60, 38 + diffRatio * 75)));
  }

  let conditionScore = 25;
  if (listing.conditionGrade === "mint") conditionScore = 28;
  else if (listing.conditionGrade === "fair") conditionScore = 16;
  else if (listing.conditionGrade === "defective") conditionScore = 2;
  if (listing.hasWarning) conditionScore = Math.max(0, conditionScore - 4);

  let freshnessScore = 6;
  if (listing.freshnessStatus === "fresh") freshnessScore = 12;
  else if (listing.freshnessStatus === "recent") freshnessScore = 10;
  else if (listing.freshnessStatus === "aging") freshnessScore = 5;
  else if (listing.freshnessStatus === "stale" || listing.freshnessStatus === "unavailable") {
    freshnessScore = 0;
  }

  const riskPenalty = Math.round(risk.riskScore * 0.45);
  const rawScore = pricePositionScore + conditionScore + freshnessScore - riskPenalty;
  const dealScore = Math.max(0, Math.min(100, rawScore));

  let tier: DealTier = "fair";
  if (
    risk.riskLevel === "critical" ||
    listing.defectSeverity === "critical" ||
    listing.freshnessStatus === "unavailable" ||
    listing.availabilityStatus === "sold_or_inactive" ||
    listing.availabilityStatus === "reserved" ||
    listing.availabilityStatus === "non_listing_page"
  ) {
    tier = "avoid";
  } else if (dealScore >= 80) {
    tier = "exceptional";
  } else if (dealScore >= 62) {
    tier = "good";
  } else if (dealScore >= 42) {
    tier = "fair";
  } else {
    tier = "overpriced";
  }

  const confidence = Number(
    Math.min(
      0.95,
      Math.max(0.3, listing.priceConfidence * 0.5 + marketEstimate.confidence * 0.5),
    ).toFixed(2),
  );

  const summary =
    discountPercentVsMedian !== null
      ? `Deal score ${dealScore}/100 (${tier}): ${discountPercentVsMedian >= 0 ? `${discountPercentVsMedian}% below` : `${Math.abs(discountPercentVsMedian)}% above`} market median (${marketEstimate.medianTL} TL), condition=${listing.conditionGrade}, risk=${risk.riskLevel}.`
      : `Deal score ${dealScore}/100 (${tier}), condition=${listing.conditionGrade}, risk=${risk.riskLevel}.`;

  return {
    listingId: listing.id,
    dealScore,
    tier,
    discountPercentVsMedian,
    confidence,
    breakdown: {
      pricePositionScore,
      conditionScore,
      freshnessScore,
      riskPenalty,
    },
    summary,
  };
}
