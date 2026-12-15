import { z } from "zod";

export const MarketplaceSourceSchema = z.enum([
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
]);

export const ListingInputSchema = z.object({
  id: z.string().min(1).max(120).optional(),
  source: MarketplaceSourceSchema.default("sahibinden"),
  title: z.string().min(1).max(300),
  description: z.string().max(3000).default(""),
  priceTL: z.number().positive().max(500_000_000).nullable().optional(),
  city: z.string().max(80).nullable().optional(),
  url: z.string().url().max(2048).optional(),
});

export const SearchProductsInputSchema = {
  country: z.enum(["TR", "DE", "FR", "ES", "IT", "NL", "GB", "US"]).optional(),
  query: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .describe("Product search query, e.g. 'iPhone 13 128 GB'"),
  sources: z
    .array(MarketplaceSourceSchema)
    .min(1)
    .max(4)
    .optional()
    .describe(
      "Target marketplaces for the selected country (defaults to Turkey if no sources/country specified)",
    ),
  mode: z
    .enum(["safe", "all"])
    .default("safe")
    .describe(
      "'safe' excludes detected defects, not all fraud or condition risks; 'all' includes flagged listings",
    ),
  minPriceTL: z.number().min(0).optional().describe("Minimum price filter in TRY"),
  maxPriceTL: z.number().min(0).optional().describe("Maximum price filter in TRY"),
  city: z.string().trim().max(60).optional().describe("Optional Turkish province filter"),
  limitPerSource: z
    .number()
    .int()
    .min(3)
    .max(50)
    .default(15)
    .describe("Maximum results per marketplace"),
  verifyFreshness: z
    .boolean()
    .default(false)
    .describe("Perform live HTTP availability probe on top candidates"),
  maxApiCalls: z
    .number()
    .int()
    .min(0)
    .max(32)
    .optional()
    .describe(
      "Maximum provider search attempts, including retries; excludes optional HTTP availability probes",
    ),
  useCache: z.boolean().default(true).describe("Allow cached results within TTL"),
};

export const ComparePricesInputSchema = {
  query: z.string().trim().min(2).max(120).describe("Product query to compare across marketplaces"),
  sources: z.array(MarketplaceSourceSchema).min(1).max(4).optional(),
  limitPerSource: z.number().int().min(3).max(40).default(15),
  maxApiCalls: z
    .number()
    .int()
    .min(0)
    .max(32)
    .optional()
    .describe(
      "Maximum provider search attempts, including retries; excludes optional HTTP availability probes",
    ),
  useCache: z.boolean().default(true),
};

export const AnalyzeListingInputSchema = {
  url: z
    .string()
    .url()
    .max(2048)
    .optional()
    .describe("Marketplace listing URL (allowlisted domains only; SSRF-protected)"),
  source: MarketplaceSourceSchema.optional().describe("Marketplace source if known"),
  title: z.string().max(300).optional().describe("Listing title (optional when URL is scraped)"),
  description: z.string().max(4000).optional().describe("Listing description text"),
  priceTL: z
    .number()
    .positive()
    .max(500_000_000)
    .nullable()
    .optional()
    .describe("Explicit TRY price override"),
  city: z.string().max(80).nullable().optional(),
  query: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .optional()
    .describe("Optional benchmark query to compute deal score against live market median"),
  verifyAvailability: z.boolean().default(false),
  compareToMarket: z.boolean().default(false),
};

export const DetectDefectsInputSchema = {
  text: z
    .string()
    .trim()
    .min(2)
    .max(5000)
    .describe("Turkish listing title and/or description text"),
};

export const EstimateMarketValueInputSchema = {
  query: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .describe("Product query used to search marketplaces or label supplied listings"),
  sources: z.array(MarketplaceSourceSchema).min(1).max(4).optional(),
  listings: z
    .array(ListingInputSchema)
    .min(1)
    .max(100)
    .optional()
    .describe("Optional pre-fetched listings; if omitted, performs a live search"),
  includeDefective: z.boolean().default(false),
  limitPerSource: z.number().int().min(3).max(40).default(15),
};

export const CalculateDealScoreInputSchema = {
  listing: ListingInputSchema.describe("Target listing to evaluate"),
  query: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .optional()
    .describe("Product query used for market median when benchmarkListings is omitted"),
  benchmarkListings: z
    .array(ListingInputSchema)
    .min(1)
    .max(100)
    .optional()
    .describe("Optional peer listings for market value estimation"),
  sources: z.array(MarketplaceSourceSchema).min(1).max(4).optional(),
};

export const AssessListingRiskInputSchema = {
  listing: ListingInputSchema.describe("Target listing to evaluate for risk"),
  query: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .optional()
    .describe("Optional product query for price-anomaly comparison"),
  benchmarkListings: z.array(ListingInputSchema).min(1).max(100).optional(),
};

export const FindAlternativesInputSchema = {
  query: z.string().trim().min(2).max(120).describe("Product query to search alternatives for"),
  sources: z.array(MarketplaceSourceSchema).min(1).max(4).optional(),
  excludeSources: z.array(MarketplaceSourceSchema).optional(),
  targetUrl: z
    .string()
    .url()
    .optional()
    .describe("Optional listing URL to exclude from alternatives"),
  maxPriceTL: z.number().positive().optional(),
  preferredCity: z.string().trim().max(60).optional(),
  limit: z.number().int().min(1).max(20).default(5),
  listings: z
    .array(ListingInputSchema)
    .min(1)
    .max(100)
    .optional()
    .describe("Optional pre-fetched listings; if omitted, performs a live search"),
};

export const TrackPriceInputSchema = {
  action: z
    .enum(["watch", "check", "list", "history", "remove"])
    .describe("Price tracker operation"),
  idOrQuery: z.string().trim().min(2).max(256).optional().describe("Watch ID or query string"),
  query: z
    .string()
    .trim()
    .min(2)
    .max(120)
    .optional()
    .describe("Search query when creating a watch"),
  sources: z.array(MarketplaceSourceSchema).min(1).max(4).optional(),
  targetPriceTL: z.number().positive().max(500_000_000).nullable().optional(),
  city: z.string().trim().max(60).nullable().optional(),
};
