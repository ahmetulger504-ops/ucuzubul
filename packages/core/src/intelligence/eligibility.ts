import type { Listing } from "../types.js";
import { evaluateProductMatch } from "./product-matcher.js";

/** Conservative eligibility for price estimates and recommendations, not a safety guarantee. */
export function isComparableListing(
  listing: Listing,
  query = "",
  includeDefective = false,
): boolean {
  if (
    listing.priceTL === null ||
    !Number.isFinite(listing.priceTL) ||
    listing.priceTL <= 0 ||
    !Number.isFinite(listing.priceConfidence) ||
    listing.priceConfidence < 0.5 ||
    listing.freshnessStatus === "stale" ||
    listing.freshnessStatus === "unavailable" ||
    ["sold_or_inactive", "reserved", "non_listing_page"].includes(listing.availabilityStatus) ||
    (!includeDefective && listing.hasDefect)
  ) {
    return false;
  }
  if (query.trim()) {
    const match = evaluateProductMatch(query, listing.title, listing.description);
    if (!match.matched || match.variantMismatch || match.matchScore < 0.65) return false;
  }
  return true;
}
