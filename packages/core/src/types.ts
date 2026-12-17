/**
 * Supported regional second-hand marketplace adapters.
 */
export type MarketplaceSource =
  | "sahibinden"
  | "dolap"
  | "letgo"
  | "gardrops"
  | "kleinanzeigen"
  | "leboncoin"
  | "wallapop"
  | "subito"
  | "marktplaats"
  | "ebay_uk"
  | "gumtree"
  | "ebay_us"
  | "mercari_us";

export const ALL_MARKETPLACE_SOURCES: readonly MarketplaceSource[] = [
  "sahibinden",
  "dolap",
  "letgo",
  "gardrops",
  "kleinanzeigen",
  "leboncoin",
  "wallapop",
  "subito",
  "marktplaats",
  "ebay_uk",
  "gumtree",
  "ebay_us",
  "mercari_us",
] as const;

export const SOURCE_LABEL: Record<MarketplaceSource, string> = {
  sahibinden: "Sahibinden",
  dolap: "Dolap",
  letgo: "Letgo",
  gardrops: "Gardrops",
  kleinanzeigen: "Kleinanzeigen",
  leboncoin: "Leboncoin",
  wallapop: "Wallapop",
  subito: "Subito",
  marktplaats: "Marktplaats",
  ebay_uk: "eBay UK",
  gumtree: "Gumtree",
  ebay_us: "eBay US",
  mercari_us: "Mercari US",
};

export const SOURCE_DOMAIN: Record<MarketplaceSource, string> = {
  sahibinden: "sahibinden.com",
  dolap: "dolap.com",
  letgo: "letgo.com",
  gardrops: "gardrops.com",
  kleinanzeigen: "kleinanzeigen.de",
  leboncoin: "leboncoin.fr",
  wallapop: "es.wallapop.com",
  subito: "subito.it",
  marktplaats: "marktplaats.nl",
  ebay_uk: "ebay.co.uk",
  gumtree: "gumtree.com",
  ebay_us: "ebay.com",
  mercari_us: "mercari.com",
};

export type DefectSeverity = "critical" | "major" | "minor";
export type ConditionGrade = "mint" | "good" | "fair" | "defective";
export type FreshnessStatus = "fresh" | "recent" | "aging" | "stale" | "unavailable" | "unknown";
export type AvailabilityStatus =
  "likely_available" | "reserved" | "sold_or_inactive" | "non_listing_page" | "unknown";

export interface TrustMetadata {
  trustLevel: "untrusted_external";
  sanitized: boolean;
  injectionDetected: boolean;
  injectionPatterns: string[];
}

export interface PriceCandidate {
  valueTL: number;
  score: number;
  source: "title" | "labeled" | "description" | "markdown";
  reason: string;
}

export interface PriceExtractionResult {
  priceTL: number | null;
  currency: "TRY";
  confidence: number;
  source: "title" | "labeled" | "description" | "markdown" | "none";
  candidates: PriceCandidate[];
}

export interface DefectCheckResult {
  hasDefect: boolean;
  severity: DefectSeverity | "none";
  matchedTerms: string[];
  negatedTerms: string[];
  hasWarning: boolean;
  warningTerms: string[];
  conditionGrade: ConditionGrade;
  confidence: number;
}

export interface FreshnessCheckResult {
  freshnessStatus: FreshnessStatus;
  availabilityStatus: AvailabilityStatus;
  isListingUrl: boolean;
  ageDays: number | null;
  signals: string[];
  confidence: number;
}

export interface ProductMatchResult {
  matched: boolean;
  matchScore: number;
  matchedTokens: string[];
  variantMismatch: boolean;
  mismatchReasons?: string[];
  rejectedReason: string | null;
}

export type ItemLifecycle = "new" | "used" | "refurbished" | "open_box" | "unknown";

export interface Listing {
  id: string;
  source: MarketplaceSource;
  title: string;
  priceTL: number | null;
  /** Explicit price in original foreign currency; never interpreted as TRY. */
  originalPrice?: { amount: number; currency: "EUR" | "USD" | "GBP" };
  city: string | null;
  imageUrl: string | null;
  url: string;
  canonicalUrl: string;
  description: string;
  hasDefect: boolean;
  matchedDefectTerms: string[];
  hasWarning: boolean;
  matchedWarningTerms: string[];
  negatedDefectTerms: string[];
  defectSeverity: DefectSeverity | "none";
  conditionGrade: ConditionGrade;
  /** Lifecycle explicitly indicated by the listing; distinct from cosmetic/defect grade. */
  itemLifecycle?: ItemLifecycle;
  /** Publication timestamp reported by the document, not its observation time. */
  publishedAt?: string | null;
  priceConfidence: number;
  priceSource: PriceExtractionResult["source"] | "catalog_observation";
  matchScore: number;
  matchedTokens: string[];
  variantMismatch?: boolean;
  mismatchReasons?: string[];
  freshnessStatus: FreshnessStatus;
  availabilityStatus: AvailabilityStatus;
  ageDays: number | null;
  trust: TrustMetadata;
  fetchedAt: string;
  /** Retrieval provenance; never implies verified inventory or seller identity. */
  evidence?: {
    provider: string;
    inputType: "search_result" | "provider_scrape" | "provided_text" | "index_lead";
    /** Calendar date reported for a saved observation. Distinct from listing publication. */
    observedOn?: string;
    publishedTime?: string | null;
    inventoryVerified: false;
  };
}

export interface SourceTelemetry {
  provider?: string;
  apiCalls: number;
  cacheHit: boolean;
  escalated: boolean;
  rawCount: number;
  filteredCount: number;
  duplicatesRemoved?: number;
  durationMs: number;
}

export interface SourceResult {
  source: MarketplaceSource;
  listings: Listing[];
  error?: string;
  errorCode?: UcuzuBulErrorCode;
  telemetry?: SourceTelemetry;
}

export interface SearchTelemetry {
  configuredProvider?: string;
  totalApiCalls: number;
  cacheHits: number;
  coalesced: boolean;
  estimatedLegacyApiCalls: number;
  apiCallsSaved: number;
  durationMs: number;
  provider: string;
}

export interface SearchResponse {
  query: string;
  country?: string;
  status?: "ok" | "partial" | "unavailable";
  results: SourceResult[];
  telemetry?: SearchTelemetry;
  fetchedAt?: string;
}

export interface SearchOptions {
  query: string;
  country?: string;
  sources?: MarketplaceSource[];
  limitPerSource?: number;
  useCache?: boolean;
  verifyFreshness?: boolean;
  maxApiCalls?: number;
  mode?: "safe" | "all";
}

export type UcuzuBulErrorCode =
  | "INVALID_INPUT"
  | "MISSING_CREDENTIALS"
  | "RATE_LIMITED"
  | "TIMEOUT"
  | "BLOCKED_URL"
  | "UPSTREAM_UNAVAILABLE"
  | "NOT_FOUND"
  | "INTERNAL_ERROR";

/**
 * Structured domain error safe to serialize across API and MCP boundaries.
 */
export class UcuzuBulError extends Error {
  readonly code: UcuzuBulErrorCode;
  readonly retryable: boolean;
  readonly statusCode: number;

  constructor(
    code: UcuzuBulErrorCode,
    message: string,
    options?: { retryable?: boolean; statusCode?: number; cause?: unknown },
  ) {
    super(message, options?.cause ? { cause: options.cause } : undefined);
    this.name = "UcuzuBulError";
    this.code = code;
    this.retryable = options?.retryable ?? false;
    this.statusCode = options?.statusCode ?? defaultStatusForCode(code);
  }
}

function defaultStatusForCode(code: UcuzuBulErrorCode): number {
  switch (code) {
    case "INVALID_INPUT":
    case "BLOCKED_URL":
      return 400;
    case "MISSING_CREDENTIALS":
      return 503;
    case "NOT_FOUND":
      return 404;
    case "RATE_LIMITED":
      return 429;
    case "TIMEOUT":
      return 504;
    case "UPSTREAM_UNAVAILABLE":
      return 502;
    case "INTERNAL_ERROR":
    default:
      return 500;
  }
}
