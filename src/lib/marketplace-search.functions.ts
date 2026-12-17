import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { MarketplaceSource, SearchResponse } from "./marketplace/types";

const SOURCE_ENUM = z.enum([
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

const inputSchema = z.object({
  archive: z.boolean().optional(),
  query: z.string().trim().min(2).max(120),
  country: z.enum(["TR", "DE", "FR", "ES", "IT", "NL", "GB", "US"]).optional(),
  sources: z.array(SOURCE_ENUM).min(1).max(4),
  limitPerSource: z.number().int().min(3).max(100).default(25),
});

export const searchMarketplaces = createServerFn({ method: "POST" })
  .validator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data }): Promise<SearchResponse> => {
    const { getDefaultSearchEngine, searchArchive } = await import("@ucuzubul/core");
    if (data.archive)
      return searchArchive({
        query: data.query,
        country: data.country ?? "TR",
        sources: data.sources,
        limit: data.limitPerSource,
      });
    if (
      process.env.UCUZUBUL_SEARCH_MODE !== "keyless" &&
      !process.env.UCUZUBUL_CATALOG_FILE?.trim() &&
      !process.env.FIRECRAWL_API_KEY?.trim()
    ) {
      // Don't invoke the cloud engine or trip a circuit breaker in a fresh install.
      return {
        query: data.query,
        country: data.country,
        status: "unavailable",
        results: data.sources.map((source) => ({
          source,
          listings: [],
          errorCode: "MISSING_CREDENTIALS",
        })),
      };
    }
    return getDefaultSearchEngine().search({
      query: data.query,
      country: data.country,
      sources: data.sources as MarketplaceSource[],
      limitPerSource: data.limitPerSource,
    });
  });
