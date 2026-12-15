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
  query: z.string().trim().min(2).max(120),
  country: z.enum(["TR", "DE", "FR", "ES", "IT", "NL", "GB", "US"]).optional(),
  sources: z.array(SOURCE_ENUM).min(1).max(4),
  limitPerSource: z.number().int().min(3).max(100).default(25),
});

export const searchMarketplaces = createServerFn({ method: "POST" })
  .validator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data }): Promise<SearchResponse> => {
    const { getDefaultSearchEngine } = await import("@ucuzubul/core");
    return getDefaultSearchEngine().search({
      query: data.query,
      country: data.country,
      sources: data.sources as MarketplaceSource[],
      limitPerSource: data.limitPerSource,
    });
  });
