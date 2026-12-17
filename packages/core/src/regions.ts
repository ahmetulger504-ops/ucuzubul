// Pure, browser-safe regional selection. Locale/timezone are hints, not GPS.
import type { MarketplaceSource, Listing } from "./types.js";
export { SOURCE_DOMAIN } from "./types.js";
export const REGIONS = {
  TR: { label: "Türkiye", currency: "TRY", sources: ["sahibinden", "dolap", "letgo", "gardrops"] },
  DE: { label: "Almanya", currency: "EUR", sources: ["kleinanzeigen"] },
  FR: { label: "Fransa", currency: "EUR", sources: ["leboncoin"] },
  ES: { label: "İspanya", currency: "EUR", sources: ["wallapop"] },
  IT: { label: "İtalya", currency: "EUR", sources: ["subito"] },
  NL: { label: "Hollanda", currency: "EUR", sources: ["marktplaats"] },
  GB: { label: "Birleşik Krallık", currency: "GBP", sources: ["ebay_uk", "gumtree"] },
  US: { label: "ABD", currency: "USD", sources: ["ebay_us", "mercari_us"] },
} as const;
export type Region = keyof typeof REGIONS;
export function isRegion(value: unknown): value is Region {
  return typeof value === "string" && Object.hasOwn(REGIONS, value);
}
export function regionSources(region: Region): MarketplaceSource[] {
  return [...REGIONS[region].sources];
}
export function sourceRegion(source: MarketplaceSource): Region | undefined {
  return (Object.keys(REGIONS) as Region[]).find((r) => regionSources(r).includes(source));
}
const TZ: Record<string, Region> = {
  "Europe/Istanbul": "TR",
  "Europe/Berlin": "DE",
  "Europe/Busingen": "DE",
  "Europe/Paris": "FR",
  "Europe/Madrid": "ES",
  "Atlantic/Canary": "ES",
  "Europe/Rome": "IT",
  "Europe/Amsterdam": "NL",
  "Europe/London": "GB",
  "America/New_York": "US",
  "America/Chicago": "US",
  "America/Denver": "US",
  "America/Los_Angeles": "US",
  "America/Phoenix": "US",
  "America/Anchorage": "US",
  "Pacific/Honolulu": "US",
};
export function suggestRegion(locale: string, timezone: string): Region | undefined {
  if (Object.hasOwn(TZ, timezone)) return TZ[timezone];
  // An unsupported geographic zone is stronger evidence than a language preference.
  if (timezone && timezone !== "UTC" && timezone !== "GMT" && !timezone.startsWith("Etc/")) {
    return undefined;
  }
  try {
    const region = new Intl.Locale(locale).region;
    return isRegion(region) ? region : undefined;
  } catch {
    return undefined;
  }
}
export function regionalPrice(
  listing: Pick<Listing, "priceTL" | "originalPrice">,
  region: Region,
): number | null {
  const currency = REGIONS[region].currency;
  return currency === "TRY"
    ? listing.priceTL
    : listing.originalPrice?.currency === currency
      ? listing.originalPrice.amount
      : null;
}
