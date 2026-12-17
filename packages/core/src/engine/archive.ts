import observations from "../data/observations-2026-12-16.json" with { type: "json" };
import { regionSources, type Region } from "../regions.js";
import { SOURCE_DOMAIN, type MarketplaceSource, type SearchResponse } from "../types.js";
import { normalizeSearchDocument } from "./normalize.js";

// Summaries from docs/USED-DISCOVERY-2026-12-16.md. Only for an explicit archive request.
// The observation date and publication date are distinct. Neither proves availability today.
export const ARCHIVE = {
  observedOn: observations[0].observedOn,
  products: [
    { query: "iPhone 13 Pro 128 GB", country: "TR" },
    { query: "PlayStation 5", country: "TR" },
    { query: "Vivo X200 Pro 512 GB", country: "DE" },
  ],
} as const;

export function searchArchive(input: {
  query: string;
  country: Region;
  sources?: MarketplaceSource[];
  limit?: number;
}): SearchResponse {
  const { query, country, sources } = input;
  const selected = regionSources(country).filter((source) => !sources || sources.includes(source));
  return {
    query,
    country,
    status: "ok",
    results: selected.map((source) => ({
      source,
      listings: observations
        .flatMap((doc) => {
          const item = normalizeSearchDocument(doc, {
            source,
            domain: SOURCE_DOMAIN[source],
            query,
            excludeSold: true,
          });
          if (!item || item.variantMismatch || item.trust.injectionDetected) return [];
          return [
            {
              ...item,
              evidence: {
                provider: "recorded_archive",
                inputType: "provided_text" as const,
                observedOn: doc.observedOn,
                inventoryVerified: false as const,
              },
            },
          ];
        })
        .slice(0, input.limit ?? observations.length),
    })),
  };
}
