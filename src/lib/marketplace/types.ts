export type MarketplaceSource =
  | "sahibinden"
  | "dolap"
  | "letgo"
  | "gardrops";

export type Listing = {
  id: string;
  source: MarketplaceSource;
  title: string;
  priceTL: number | null;
  city: string | null;
  imageUrl: string | null;
  url: string;
  description: string;
  hasDefect: boolean;
  matchedDefectTerms: string[];
  hasWarning: boolean;
  matchedWarningTerms: string[];
};

export type SourceResult = {
  source: MarketplaceSource;
  listings: Listing[];
  error?: string;
};

export type SearchResponse = {
  query: string;
  results: SourceResult[];
};

export const SOURCE_LABEL: Record<MarketplaceSource, string> = {
  sahibinden: "Sahibinden",
  dolap: "Dolap",
  letgo: "Letgo",
  gardrops: "Gardrops",
};
