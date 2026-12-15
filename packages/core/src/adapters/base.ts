import type { RawSearchDocument, SearchProvider } from "../providers/search-provider.js";
import type { MarketplaceSource } from "../types.js";

export interface AdapterCapabilities {
  search: boolean;
  listingDetails: boolean;
  officialApi: boolean;
  requiresSearchProvider: boolean;
}

export interface QueryPlan {
  primaryQuery: string;
  fallbackQueries: string[];
  perQueryLimit: number;
}

export interface MarketplaceAdapter {
  readonly source: MarketplaceSource;
  readonly label: string;
  readonly domain: string;
  readonly capabilities: AdapterCapabilities;
  buildQueryPlan(query: string, limit: number): QueryPlan;
  isListingUrl(url: string): boolean;
  fetchPrimary(
    provider: SearchProvider,
    queryPlan: QueryPlan,
    signal?: AbortSignal,
  ): Promise<RawSearchDocument[]>;
  fetchFallback(
    provider: SearchProvider,
    queryPlan: QueryPlan,
    index: number,
    signal?: AbortSignal,
  ): Promise<RawSearchDocument[]>;
}
