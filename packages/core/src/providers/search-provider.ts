export interface RawSearchDocument {
  url: string;
  /** Set only by trusted adapter code; never read this marker from remote JSON. */
  retrieval?: { provider: string; inputType: "index_lead" };
  title?: string;
  description?: string;
  markdown?: string;
  image?: string | null;
  publishedTime?: string | null;
  observedOn?: string;
  /** Manually recorded amount, only accepted from an explicit local catalog. */
  observedPrice?: { amount: number; currency: "TRY" | "EUR" | "USD" | "GBP" };
  metadata?: {
    ogImage?: string;
    "og:image"?: string;
    sourceURL?: string;
    publishedTime?: string;
  };
}

export interface ProviderSearchParams {
  query: string;
  limit: number;
  country?: string;
  signal?: AbortSignal;
  /** Reserve an extra upstream attempt, including provider failover. */
  reserveAdditionalRequest?: () => boolean;
}

export interface ProviderScrapeParams {
  url: string;
  signal?: AbortSignal;
}

/**
 * Provider-agnostic search backend contract (Firecrawl, official APIs, fixtures, etc.).
 */
export interface SearchProvider {
  readonly name: string;
  search(params: ProviderSearchParams): Promise<RawSearchDocument[]>;
  scrape?(params: ProviderScrapeParams): Promise<RawSearchDocument | null>;
}
