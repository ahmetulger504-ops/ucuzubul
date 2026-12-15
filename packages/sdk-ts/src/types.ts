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

export interface ListingInput {
  id?: string;
  source?: MarketplaceSource;
  title: string;
  description?: string;
  priceTL?: number | null;
  city?: string | null;
  url?: string;
}

export interface SearchProductsRequest {
  query: string;
  country?: "TR" | "DE" | "FR" | "ES" | "IT" | "NL" | "GB" | "US";
  sources?: MarketplaceSource[];
  mode?: "safe" | "all";
  minPriceTL?: number;
  maxPriceTL?: number;
  city?: string;
  limitPerSource?: number;
  verifyFreshness?: boolean;
  maxApiCalls?: number;
  useCache?: boolean;
}

export interface ComparePricesRequest {
  query: string;
  sources?: MarketplaceSource[];
  limitPerSource?: number;
  maxApiCalls?: number;
  useCache?: boolean;
}

export interface AnalyzeListingRequest {
  url?: string;
  source?: MarketplaceSource;
  title?: string;
  description?: string;
  priceTL?: number | null;
  city?: string | null;
  query?: string;
  verifyAvailability?: boolean;
  compareToMarket?: boolean;
}

export interface EstimateMarketValueRequest {
  query: string;
  sources?: MarketplaceSource[];
  listings?: ListingInput[];
  includeDefective?: boolean;
  limitPerSource?: number;
}

export interface CalculateDealScoreRequest {
  listing: ListingInput;
  query?: string;
  benchmarkListings?: ListingInput[];
  sources?: MarketplaceSource[];
}

export interface AssessListingRiskRequest {
  listing: ListingInput;
  query?: string;
  benchmarkListings?: ListingInput[];
}

export interface FindAlternativesRequest {
  query: string;
  sources?: MarketplaceSource[];
  excludeSources?: MarketplaceSource[];
  targetUrl?: string;
  maxPriceTL?: number;
  preferredCity?: string;
  limit?: number;
  listings?: ListingInput[];
}

export interface TrackPriceRequest {
  action: "watch" | "check" | "list" | "history" | "remove";
  idOrQuery?: string;
  query?: string;
  sources?: MarketplaceSource[];
  targetPriceTL?: number | null;
  city?: string | null;
}

export interface ClientOptions {
  baseUrl?: string;
  apiToken?: string;
  timeoutMs?: number;
  maxRetries?: number;
  fetchFn?: typeof fetch;
}
