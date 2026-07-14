import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SearchResponse, MarketplaceSource } from "./marketplace/types";

const SOURCE_ENUM = z.enum(["sahibinden", "dolap", "letgo", "gardrops"]);

const inputSchema = z.object({
  query: z.string().trim().min(2).max(100),
  sources: z.array(SOURCE_ENUM).min(1).max(4),
  limitPerSource: z.number().int().min(3).max(150).default(100),
});

export const searchMarketplaces = createServerFn({ method: "POST" })
  .inputValidator((data: unknown) => inputSchema.parse(data))
  .handler(async ({ data }): Promise<SearchResponse> => {
    const { searchAllMarketplaces } = await import("./marketplace/search.server");
    const results = await searchAllMarketplaces(
      data.query,
      data.sources as MarketplaceSource[],
      data.limitPerSource,
    );
    return { query: data.query, results };
  });
