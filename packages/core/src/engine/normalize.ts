import { sourceRegion } from "../regions.js";
import { extractForeignPrice } from "../intelligence/foreign-price.js";
import {
  classifyItemLifecycle,
  hasRequestedHandsetStorage,
  requestsUsedItem,
} from "../intelligence/item-lifecycle.js";
import { detectDefects } from "../intelligence/defect-detector.js";
import { evaluateFreshness } from "../intelligence/freshness.js";
import { extractPriceTLDetailed } from "../intelligence/price-extractor.js";
import { evaluateProductMatch, matchesExactDeviceTitle } from "../intelligence/product-matcher.js";
import type { RawSearchDocument } from "../providers/search-provider.js";
import { sanitizeUntrustedText } from "../security/sanitizer.js";
import { sanitizeExternalUrl } from "../security/url-guard.js";
import { extractCity } from "../text/turkish.js";
import type { Listing, MarketplaceSource } from "../types.js";

/**
 * Produces a deterministic, runtime-agnostic 64-bit hex ID from source + canonical URL.
 */
export function deterministicListingId(source: MarketplaceSource, canonicalUrl: string): string {
  const input = `${source}:${canonicalUrl}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= ch + i;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `${source}-${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

export interface NormalizeDocumentOptions {
  source: MarketplaceSource;
  domain: string;
  query: string;
  fetchedAt?: string;
  requireListingUrl?: boolean;
  excludeSold?: boolean;
}

/**
 * Sanitizes, validates, extracts prices/defects/freshness, and normalizes an untrusted
 * marketplace search document into a structured Listing.
 */
export function normalizeSearchDocument(
  doc: RawSearchDocument,
  options: NormalizeDocumentOptions,
): Listing | null {
  const canonicalUrl = sanitizeExternalUrl(doc.url ?? doc.metadata?.sourceURL, [options.domain]);
  if (!canonicalUrl) return null;

  const rawTitle = sanitizeUntrustedText(doc.title, 260);
  const rawDesc = sanitizeUntrustedText(doc.description ?? doc.markdown, 900);
  const rawMarkdown = sanitizeUntrustedText(doc.markdown, 1800);

  const title = rawTitle.text;
  const description = rawDesc.text;
  if (!title && !description) return null;
  const requestedUsed = requestsUsedItem(options.query);
  const productQuery = requestedUsed
    ? options.query
        .replace(
          /(?:^|\s)(?:ikinci el|2\.?\s*el|second[- ]hand|pre[- ]owned|used|gebraucht|occasion)(?=\s|$)/gi,
          " ",
        )
        .trim()
    : options.query;
  if (!matchesExactDeviceTitle(productQuery, title)) return null;
  const itemLifecycle = classifyItemLifecycle(title, description);
  if (
    requestedUsed &&
    (itemLifecycle !== "used" || !hasRequestedHandsetStorage(options.query, title))
  )
    return null;

  const match = evaluateProductMatch(productQuery, title, description);
  if (!match.matched) return null;

  const published = doc.publishedTime ?? doc.metadata?.publishedTime ?? null;
  const explicitPublishedMs =
    typeof published === "string" &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/i.test(published)
      ? Date.parse(published)
      : NaN;
  const publishedAt =
    Number.isFinite(explicitPublishedMs) && explicitPublishedMs <= Date.now()
      ? new Date(explicitPublishedMs).toISOString()
      : null;
  const freshness = evaluateFreshness({
    source: options.source,
    url: canonicalUrl,
    title,
    description,
    publishedTime: doc.publishedTime ?? doc.metadata?.publishedTime ?? null,
  });

  if (options.requireListingUrl !== false && !freshness.isListingUrl) {
    return null;
  }
  if (options.excludeSold && freshness.availabilityStatus === "sold_or_inactive") {
    return null;
  }

  const priceInfo = extractPriceTLDetailed({
    title,
    description,
    markdown: rawMarkdown.text,
  });
  const region = sourceRegion(options.source);
  const foreign = region !== undefined && region !== "TR";
  const originalPrice = foreign ? extractForeignPrice(title, description, region) : undefined;
  const city = foreign ? null : extractCity(title, description);
  const safeImageUrl = sanitizeExternalUrl(
    doc.image ?? doc.metadata?.ogImage ?? doc.metadata?.["og:image"] ?? null,
  );
  const defect = detectDefects(`${title}\n${description}\n${rawMarkdown.text}`, region);

  const injectionPatterns = Array.from(
    new Set([
      ...rawTitle.trust.injectionPatterns,
      ...rawDesc.trust.injectionPatterns,
      ...rawMarkdown.trust.injectionPatterns,
    ]),
  );

  return {
    id: deterministicListingId(options.source, canonicalUrl),
    source: options.source,
    title: title || "(No title)",
    priceTL: foreign ? null : priceInfo.priceTL,
    ...(originalPrice ? { originalPrice } : {}),
    city,
    imageUrl: safeImageUrl,
    url: canonicalUrl,
    canonicalUrl,
    description,
    hasDefect: defect.hasDefect,
    matchedDefectTerms: defect.matchedTerms,
    hasWarning: defect.hasWarning,
    matchedWarningTerms: defect.warningTerms,
    negatedDefectTerms: defect.negatedTerms,
    defectSeverity: defect.severity,
    conditionGrade: defect.conditionGrade,
    itemLifecycle,
    publishedAt,
    priceConfidence: foreign ? (originalPrice ? 0.55 : 0) : priceInfo.confidence,
    priceSource: foreign ? "none" : priceInfo.source,
    matchScore: match.matchScore,
    matchedTokens: match.matchedTokens,
    variantMismatch: match.variantMismatch,
    ...(match.mismatchReasons?.length ? { mismatchReasons: match.mismatchReasons } : {}),
    freshnessStatus: freshness.freshnessStatus,
    availabilityStatus: freshness.availabilityStatus,
    ageDays: freshness.ageDays,
    trust: {
      trustLevel: "untrusted_external",
      sanitized: true,
      injectionDetected: injectionPatterns.length > 0,
      injectionPatterns,
    },
    fetchedAt: options.fetchedAt ?? new Date().toISOString(),
  };
}
