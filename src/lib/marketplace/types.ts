import type {
  Listing as CoreListing,
  MarketplaceSource as CoreMarketplaceSource,
  SearchResponse as CoreSearchResponse,
  SourceResult as CoreSourceResult,
} from "@ucuzubul/core";

export type MarketplaceSource = CoreMarketplaceSource;
export type Listing = CoreListing;
export type SourceResult = CoreSourceResult;
export type SearchResponse = CoreSearchResponse;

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
