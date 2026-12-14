import {
  getDefaultSearchEngine,
  type MarketplaceSource,
  type SearchResponse,
  type SourceResult,
} from "@ucuzubul/core";

export async function searchAllMarketplaces(
  query: string,
  sources: MarketplaceSource[],
  limitPerSource: number,
): Promise<SourceResult[]> {
  const response: SearchResponse = await getDefaultSearchEngine().search({
    query,
    sources,
    limitPerSource,
  });
  return response.results;
}
