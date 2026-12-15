import { sourceRegion } from "../regions.js";
import { extractForeignPrice } from "./foreign-price.js";
import { deterministicListingId } from "../engine/normalize.js";
import type { SearchProvider } from "../providers/search-provider.js";
import { sanitizeUntrustedText } from "../security/sanitizer.js";
import { assertSafeExternalUrl, sanitizeExternalUrl } from "../security/url-guard.js";
import { extractCity } from "../text/turkish.js";
import {
  ALL_MARKETPLACE_SOURCES,
  SOURCE_DOMAIN,
  UcuzuBulError,
  type Listing,
  type MarketplaceSource,
} from "../types.js";
import { detectDefects } from "./defect-detector.js";
import { evaluateFreshness, verifyLiveAvailability } from "./freshness.js";
import { extractPriceTLDetailed } from "./price-extractor.js";
import { assessListingRisk, type ListingRiskAssessment } from "./risk-assessment.js";
import { calculateDealScore, type DealScoreResult } from "./deal-score.js";
import { estimateMarketValue, type MarketValueEstimate } from "./market-value.js";

export interface AnalyzeListingInput {
  url?: string;
  source?: MarketplaceSource;
  title?: string;
  description?: string;
  priceTL?: number | null;
  city?: string | null;
  query?: string;
  verifyAvailability?: boolean;
  marketContextListings?: Listing[];
}

export interface AnalyzeListingResult {
  listing: Listing;
  risk: ListingRiskAssessment;
  deal?: DealScoreResult;
  marketEstimate?: MarketValueEstimate;
  liveAvailability?: { status: string; httpStatus: number | null; note: string };
  attribution: {
    source: MarketplaceSource;
    url: string | null;
    inspectedVia: "provided_text" | "provider_scrape";
    analyzedAt: string;
  };
}

function inferSourceFromUrl(url: string): MarketplaceSource {
  const host = new URL(url).hostname.toLowerCase();
  for (const src of ALL_MARKETPLACE_SOURCES) {
    const dom = SOURCE_DOMAIN[src];
    if (host === dom || host.endsWith(`.${dom}`)) return src;
  }
  return "sahibinden";
}

/**
 * Performs deep untrusted-boundary analysis of a listing from provided text or an allowlisted URL.
 */
export async function analyzeListing(
  input: AnalyzeListingInput,
  provider?: SearchProvider,
): Promise<AnalyzeListingResult> {
  let inspectedVia: "provided_text" | "provider_scrape" = "provided_text";
  let rawTitle = input.title ?? "";
  let rawDescription = input.description ?? "";
  let rawMarkdown = "";
  let canonicalUrl: string | null = null;
  let source: MarketplaceSource = input.source ?? "sahibinden";
  let imageUrl: string | null = null;
  let publishedTime: string | null = null;

  const allowedDomains = Object.values(SOURCE_DOMAIN);

  if (input.url) {
    const parsedSafe = assertSafeExternalUrl(input.url, allowedDomains);
    canonicalUrl = parsedSafe.toString();
    source = inferSourceFromUrl(canonicalUrl);
    if (input.source && input.source !== source) {
      throw new UcuzuBulError("INVALID_INPUT", "URL and marketplace source do not match.");
    }

    if (!rawTitle && !rawDescription) {
      if (!provider?.scrape) {
        throw new UcuzuBulError(
          "INVALID_INPUT",
          "Provide listing title/description or configure a search provider supporting scrape().",
        );
      }
      const scraped = await provider.scrape({ url: canonicalUrl });
      if (!scraped) {
        throw new UcuzuBulError("NOT_FOUND", "Could not retrieve listing content from URL.");
      }
      inspectedVia = "provider_scrape";
      rawTitle = scraped.title ?? "";
      rawDescription = scraped.description ?? "";
      rawMarkdown = scraped.markdown ?? "";
      imageUrl = sanitizeExternalUrl(scraped.image ?? null);
      publishedTime = scraped.publishedTime ?? null;
    }
  }

  if (!rawTitle && !rawDescription && !rawMarkdown) {
    throw new UcuzuBulError(
      "INVALID_INPUT",
      "Either listing text (title/description) or an allowlisted marketplace URL must be supplied.",
    );
  }

  const cleanTitle = sanitizeUntrustedText(rawTitle, 260);
  const cleanDesc = sanitizeUntrustedText(rawDescription || rawMarkdown, 1200);
  const cleanMd = sanitizeUntrustedText(rawMarkdown, 1800);
  if (!cleanTitle.text && !cleanDesc.text && !cleanMd.text) {
    throw new UcuzuBulError("INVALID_INPUT", "Listing has no usable text.");
  }

  if (
    input.priceTL != null &&
    (!Number.isFinite(input.priceTL) || input.priceTL <= 0 || input.priceTL > 500_000_000)
  ) {
    throw new UcuzuBulError("INVALID_INPUT", "Invalid listing price.");
  }
  const priceRes =
    input.priceTL !== undefined && input.priceTL !== null
      ? {
          priceTL: input.priceTL,
          confidence: 0.5,
          source: "title" as const,
        }
      : extractPriceTLDetailed({
          title: cleanTitle.text,
          description: cleanDesc.text,
          markdown: cleanMd.text,
        });

  const region = sourceRegion(source);
  const foreign = region !== undefined && region !== "TR";
  const originalPrice = foreign
    ? extractForeignPrice(cleanTitle.text, cleanDesc.text, region)
    : undefined;
  const defects = detectDefects(`${cleanTitle.text}\n${cleanDesc.text}\n${cleanMd.text}`);
  const freshness = canonicalUrl
    ? evaluateFreshness({
        source,
        url: canonicalUrl,
        title: cleanTitle.text,
        description: cleanDesc.text,
        publishedTime,
      })
    : {
        freshnessStatus: "unknown" as const,
        availabilityStatus: "unknown" as const,
        isListingUrl: true,
        ageDays: null,
        signals: [],
        confidence: 0.4,
      };

  const injectionPatterns = Array.from(
    new Set([
      ...cleanTitle.trust.injectionPatterns,
      ...cleanDesc.trust.injectionPatterns,
      ...cleanMd.trust.injectionPatterns,
    ]),
  );

  const now = new Date().toISOString();
  const listing: Listing = {
    id: deterministicListingId(source, canonicalUrl ?? `${cleanTitle.text}:${cleanDesc.text}`),
    source,
    title: cleanTitle.text || "(No title)",
    priceTL: foreign ? null : priceRes.priceTL,
    ...(originalPrice ? { originalPrice } : {}),
    city: input.city ?? (foreign ? null : extractCity(cleanTitle.text, cleanDesc.text)),
    imageUrl,
    url: canonicalUrl ?? `https://${SOURCE_DOMAIN[source]}`,
    canonicalUrl: canonicalUrl ?? `https://${SOURCE_DOMAIN[source]}`,
    description: cleanDesc.text,
    hasDefect: defects.hasDefect,
    matchedDefectTerms: defects.matchedTerms,
    hasWarning: defects.hasWarning,
    matchedWarningTerms: defects.warningTerms,
    negatedDefectTerms: defects.negatedTerms,
    defectSeverity: defects.severity,
    conditionGrade: defects.conditionGrade,
    priceConfidence: foreign ? (originalPrice ? 0.55 : 0) : priceRes.confidence,
    priceSource: foreign ? "none" : priceRes.source,
    matchScore: 1,
    matchedTokens: [],
    freshnessStatus: freshness.freshnessStatus,
    availabilityStatus: freshness.availabilityStatus,
    ageDays: freshness.ageDays,
    trust: {
      trustLevel: "untrusted_external",
      sanitized: true,
      injectionDetected: injectionPatterns.length > 0,
      injectionPatterns,
    },
    fetchedAt: now,
    evidence: {
      provider: inspectedVia === "provider_scrape" ? (provider?.name ?? "unknown") : "user_input",
      inputType: inspectedVia,
      publishedTime,
      inventoryVerified: false,
    },
  };

  let liveAvailability: AnalyzeListingResult["liveAvailability"];
  if (
    input.verifyAvailability &&
    canonicalUrl &&
    !["authorized_local_catalog", "keyless_fallback"].includes(provider?.name ?? "")
  ) {
    liveAvailability = await verifyLiveAvailability(canonicalUrl, allowedDomains);
    if (liveAvailability.status === "sold_or_inactive") {
      listing.availabilityStatus = "sold_or_inactive";
      listing.freshnessStatus = "unavailable";
    }
  }

  let marketEstimate: MarketValueEstimate | undefined;
  let deal: DealScoreResult | undefined;
  if (input.marketContextListings && input.marketContextListings.length > 0) {
    marketEstimate = estimateMarketValue(input.marketContextListings, {
      query: input.query ?? "",
    });
    deal = calculateDealScore(listing, marketEstimate);
  }

  const risk = assessListingRisk(listing, marketEstimate);

  return {
    listing,
    risk,
    ...(deal ? { deal } : {}),
    ...(marketEstimate ? { marketEstimate } : {}),
    ...(liveAvailability ? { liveAvailability } : {}),
    attribution: {
      source,
      url: canonicalUrl,
      inspectedVia,
      analyzedAt: now,
    },
  };
}
