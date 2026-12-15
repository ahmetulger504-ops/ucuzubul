import {
  analyzeListingLocally,
  LOCAL_LISTING_MODEL,
  type LocalListingAnalysis,
} from "./listing-local-ai.js";

type ListingText = { title: string; description: string };
type Target = LocalListingAnalysis["target"];
type Finding = LocalListingAnalysis["signals"][number] & { listingIndex: number };

export type LocalListingComparison = {
  provenance: "ai_interpretation";
  model: typeof LOCAL_LISTING_MODEL;
  target: Target;
  listings: { listingIndex: number; status: "interpreted" | "unavailable" }[];
  findings: Finding[];
};

let comparing = false;

/**
 * Side-by-side extracted seller claims. Keep evidence attributed per listing;
 * no winner, price estimate, or deterministic score is provided by the model.
 */
export async function compareListingsLocally(
  listings: readonly ListingText[],
  target: Target,
  options: { enabled?: boolean; fetcher?: typeof fetch } = {},
): Promise<LocalListingComparison | null> {
  if (
    !(options.enabled ?? process.env.UCUZUBUL_LOCAL_LISTING_AI === "1") ||
    comparing ||
    (target !== "tr" && target !== "en") ||
    !Array.isArray(listings) ||
    listings.length < 2 ||
    listings.length > 4 ||
    listings.some(
      (item) => !item || typeof item.title !== "string" || typeof item.description !== "string",
    )
  ) {
    return null;
  }
  const deadline = AbortSignal.timeout(50_000);
  const fetcher: typeof fetch = (request, init) =>
    (options.fetcher ?? fetch)(request, {
      ...init,
      signal: init?.signal ? AbortSignal.any([deadline, init.signal]) : deadline,
    });
  comparing = true;
  try {
    const statuses: LocalListingComparison["listings"] = [];
    const findings: Finding[] = [];
    // Sequential inference limits local GPU load and prevents evidence bleeding across listings.
    for (let listingIndex = 0; listingIndex < listings.length; listingIndex++) {
      const analysis = deadline.aborted
        ? null
        : await analyzeListingLocally(listings[listingIndex], target, {
            enabled: true,
            fetcher,
          });
      statuses.push({ listingIndex, status: analysis ? "interpreted" : "unavailable" });
      for (const signal of analysis?.signals ?? []) findings.push({ ...signal, listingIndex });
    }
    if (!statuses.some(({ status }) => status === "interpreted")) return null;
    return {
      provenance: "ai_interpretation",
      model: LOCAL_LISTING_MODEL,
      target,
      listings: statuses,
      findings,
    };
  } finally {
    comparing = false;
  }
}
