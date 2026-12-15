export interface RawSearchDocument {
  url: string;
  title?: string;
  description?: string;
  markdown?: string;
  image?: string | null;
  publishedTime?: string | null;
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
