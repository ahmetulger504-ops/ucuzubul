import { foldTurkish } from "../text/turkish.js";
import type { Listing } from "../types.js";
import type { MarketValueEstimate } from "./market-value.js";

export type RiskLevel = "low" | "medium" | "high" | "critical";

export interface RiskSignal {
  code: string;
  severity: RiskLevel;
  weight: number;
  detail: string;
}

export interface ListingRiskAssessment {
  listingId: string;
  riskScore: number;
  riskLevel: RiskLevel;
  confidence: number;
  signals: RiskSignal[];
  recommendation: string;
  untrustedExternalContent: true;
}

const OFF_PLATFORM_PAYMENT_SIGNALS: readonly string[] = [
  "kapora",
  "onden odeme",
  "havale ile",
  "eft ile",
  "whatsapp",
  "telegram",
  "param guvende disi",
  "link gondereyim",
  "kargo ucreti pesin",
];

/**
 * Assesses fraud, price-anomaly, defect, freshness, and prompt-injection risks for a listing.
 */
export function assessListingRisk(
  listing: Listing,
  marketEstimate?: MarketValueEstimate,
): ListingRiskAssessment {
  const signals: RiskSignal[] = [];
  const foldedText = foldTurkish(`${listing.title} ${listing.description}`);

  // 1. Price anomaly vs market median
  if (listing.priceTL === null) {
    signals.push({
      code: "missing_price",
      severity: "low",
      weight: 10,
      detail: "No verified TRY price was extracted from the listing.",
    });
  } else if (marketEstimate?.medianTL && marketEstimate.sampleSize >= 3) {
    const ratio = listing.priceTL / marketEstimate.medianTL;
    if (ratio < 0.4) {
      signals.push({
        code: "extreme_low_price_anomaly",
        severity: "critical",
        weight: 45,
        detail: `Listed price (${listing.priceTL} TL) is >60% below market median (${marketEstimate.medianTL} TL).`,
      });
    } else if (ratio < 0.6 && !listing.hasDefect) {
      signals.push({
        code: "suspiciously_low_price",
        severity: "high",
        weight: 28,
        detail: `Listed price (${listing.priceTL} TL) is >40% below market median without disclosed defects.`,
      });
    }
  }

  // 2. Defect severity risk
  if (listing.defectSeverity === "critical") {
    signals.push({
      code: "critical_defect_disclosed",
      severity: "critical",
      weight: 42,
      detail: `Critical defect indicators: ${listing.matchedDefectTerms.join(", ")}.`,
    });
  } else if (listing.defectSeverity === "major") {
    signals.push({
      code: "major_defect_disclosed",
      severity: "high",
      weight: 26,
      detail: `Major defect indicators: ${listing.matchedDefectTerms.join(", ")}.`,
    });
  } else if (listing.defectSeverity === "minor") {
    signals.push({
      code: "minor_cosmetic_wear",
      severity: "low",
      weight: 10,
      detail: `Minor cosmetic indicators: ${listing.matchedDefectTerms.join(", ")}.`,
    });
  }

  // 3. Off-platform payment / contact red flags
  const matchedOffPlatform = OFF_PLATFORM_PAYMENT_SIGNALS.filter((p) => foldedText.includes(p));
  if (matchedOffPlatform.length > 0) {
    signals.push({
      code: "off_platform_contact_or_deposit",
      severity: "high",
      weight: 30,
      detail: `Off-platform payment/contact terms detected: ${matchedOffPlatform.join(", ")}.`,
    });
  }

  // 4. Availability / freshness warnings
  if (listing.availabilityStatus === "sold_or_inactive") {
    signals.push({
      code: "sold_or_inactive",
      severity: "high",
      weight: 35,
      detail: "Listing appears sold or inactive.",
    });
  } else if (listing.availabilityStatus === "reserved") {
    signals.push({
      code: "reserved_listing",
      severity: "medium",
      weight: 16,
      detail: "Listing appears reserved for another buyer.",
    });
  } else if (listing.freshnessStatus === "stale") {
    signals.push({
      code: "stale_listing",
      severity: "low",
      weight: 12,
      detail: "Listing age appears older than 45 days and may no longer be active.",
    });
  }

  // 5. Untrusted content injection flag
  if (listing.trust.injectionDetected) {
    signals.push({
      code: "prompt_injection_detected",
      severity: "high",
      weight: 25,
      detail: `Prompt-injection patterns neutralized: ${listing.trust.injectionPatterns.join(", ")}.`,
    });
  }

  // 6. Soft warning keywords (missing box/invoice)
  if (listing.hasWarning && listing.matchedWarningTerms.length > 0) {
    signals.push({
      code: "missing_accessories_or_docs",
      severity: "low",
      weight: 8,
      detail: `Missing items noted: ${listing.matchedWarningTerms.join(", ")}.`,
    });
  }

  const riskScore = Math.min(
    100,
    signals.reduce((sum, s) => sum + s.weight, 0),
  );

  let riskLevel: RiskLevel = "low";
  if (riskScore >= 65) riskLevel = "critical";
  else if (riskScore >= 40) riskLevel = "high";
  else if (riskScore >= 18) riskLevel = "medium";

  const recommendation =
    riskLevel === "critical"
      ? "Avoid or verify thoroughly in person; high risk of defect, unavailability, or anomaly."
      : riskLevel === "high"
        ? "Proceed with caution; use platform escrow (Param Güvende / Dolap) and verify condition."
        : riskLevel === "medium"
          ? "Verify missing accessories/freshness and prefer in-person inspection or buyer protection."
          : "Low detected risk; still inspect the live marketplace listing before purchasing.";

  const confidence = Number(
    Math.min(
      0.95,
      0.45 +
        (marketEstimate && marketEstimate.sampleSize >= 3 ? 0.25 : 0) +
        Math.min(0.25, listing.description.length / 400),
    ).toFixed(2),
  );

  return {
    listingId: listing.id,
    riskScore,
    riskLevel,
    confidence,
    signals,
    recommendation,
    untrustedExternalContent: true,
  };
}
