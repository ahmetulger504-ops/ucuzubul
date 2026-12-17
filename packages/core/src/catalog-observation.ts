import { isListingDetailUrl } from "./intelligence/freshness.js";
import { REGIONS, sourceRegion } from "./regions.js";
import { sanitizeUntrustedText } from "./security/sanitizer.js";
import { sanitizeExternalUrl } from "./security/url-guard.js";
import { ALL_MARKETPLACE_SOURCES, SOURCE_DOMAIN } from "./types.js";

export function isObservationDate(value: unknown): value is string {
  return (
    typeof value === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value &&
    value <= new Date().toISOString().slice(0, 10)
  );
}

// Shared by the local export and the catalog reader. Preserve an explicitly observed
// price even when a title contains a different number, such as a previous price.
export function catalogObservation(input: {
  title: string;
  url: string;
  observedOn: unknown;
  amount: unknown;
  currency: unknown;
}) {
  const { amount, observedOn } = input;
  if (
    !isObservationDate(observedOn) ||
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    amount <= 0 ||
    amount >= 1_000_000_000
  )
    return null;
  const title = sanitizeUntrustedText(input.title, 260);
  if (!title.text || title.trust.injectionDetected) return null;
  for (const source of ALL_MARKETPLACE_SOURCES) {
    const url = sanitizeExternalUrl(input.url, [SOURCE_DOMAIN[source]]);
    if (!url || new URL(url).search || !isListingDetailUrl(source, url)) continue;
    const region = sourceRegion(source);
    if (!region || REGIONS[region].currency !== input.currency) return null;
    return {
      title: title.text,
      url,
      observedOn,
      observedPrice: { amount, currency: REGIONS[region].currency },
    };
  }
  return null;
}
