import { sanitizeExternalUrl } from "../security/url-guard.js";
import { foldTurkish } from "../text/turkish.js";
import type {
  AvailabilityStatus,
  FreshnessCheckResult,
  FreshnessStatus,
  MarketplaceSource,
} from "../types.js";

const SOLD_PATTERNS: readonly string[] = [
  "satildi",
  "yayindan kaldirildi",
  "ilan aktif degil",
  "ilan yayinda degil",
  "pasif ilan",
  "stokta yok",
  "tukendi",
  "ilan bulunamadi",
  "sold out",
  "out of stock",
  "listing ended",
  "artikel verkauft",
  "annonce vendue",
  "articulo vendido",
  "articolo venduto",
  "niet meer beschikbaar",
];

const RESERVED_PATTERNS: readonly string[] = ["rezerve", "rezervedir", "kapora alindi"];

const SOURCE_LISTING_PATTERNS: Record<MarketplaceSource, RegExp> = {
  sahibinden: /\/ilan\/.+/i,
  dolap: /\/urun\/.+/i,
  letgo: /\/(?:item|i)\/.+/i,
  kleinanzeigen: /\/s-anzeige\/.+\/\d+-\d+-\d+\/?$/i,
  leboncoin: /\/ad\/[^/]+\/\d+\/?$/i,
  wallapop: /\/item\/.+-\d+\/?$/i,
  subito: /\/[^/]+\/[^/]+-\d+\.htm$/i,
  marktplaats: /\/v\/.+\/m\d+[^/]*$/i,
  ebay_uk: /\/itm\/(?:[^/]+\/)?\d{9,}\/?$/i,
  gumtree: /\/p\/[^/]+\/[^/]+\/\d+\/?$/i,
  ebay_us: /\/itm\/(?:[^/]+\/)?\d{9,}\/?$/i,
  mercari_us: /\/us\/item\/m\d+\/?$/i,
  gardrops: /\/(?:kadin|erkek|unisex|cocuk|urun)\/.+|-\d{5,}/i,
};

const SOURCE_NON_LISTING_PATHS: readonly RegExp[] = [
  /^\/?$/i,
  /^\/(?:arama|search|kategori|kategoriler|magaza|profil|markalar)\b/i,
];

/**
 * Checks whether a marketplace URL corresponds to a specific listing page rather than a hub/category page.
 */
export function isListingDetailUrl(source: MarketplaceSource, url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  const path = parsed.pathname;
  if (SOURCE_NON_LISTING_PATHS.some((re) => re.test(path))) {
    return false;
  }
  return SOURCE_LISTING_PATTERNS[source].test(path);
}

function parseAgeDaysFromText(text: string): { ageDays: number | null; signal: string | null } {
  const folded = foldTurkish(text);

  if (/\bbugun\b|\baz once\b|\bsaat once\b/.test(folded)) {
    return { ageDays: 0, signal: "posted_today" };
  }
  if (/\bdun\b/.test(folded)) {
    return { ageDays: 1, signal: "posted_yesterday" };
  }

  const dayMatch = /\b(\d{1,3})\s+gun\s+once\b/.exec(folded);
  if (dayMatch) {
    return { ageDays: Number(dayMatch[1]), signal: `${dayMatch[1]}_days_ago` };
  }

  const weekMatch = /\b(\d{1,2})\s+hafta\s+once\b/.exec(folded);
  if (weekMatch) {
    return { ageDays: Number(weekMatch[1]) * 7, signal: `${weekMatch[1]}_weeks_ago` };
  }

  const monthMatch = /\b(\d{1,2})\s+ay\s+once\b/.exec(folded);
  if (monthMatch) {
    return { ageDays: Number(monthMatch[1]) * 30, signal: `${monthMatch[1]}_months_ago` };
  }

  const isoMatch = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(folded);
  if (isoMatch) {
    const ts = Date.parse(`${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}T00:00:00Z`);
    if (Number.isFinite(ts)) {
      const diff = Math.max(0, Math.floor((Date.now() - ts) / 86_400_000));
      return { ageDays: diff, signal: `date_${isoMatch[0]}` };
    }
  }

  return { ageDays: null, signal: null };
}

/**
 * Evaluates listing freshness and availability from URL structure and snippet signals.
 */
export function evaluateFreshness(input: {
  source: MarketplaceSource;
  url: string;
  title?: string;
  description?: string;
  publishedTime?: string | null;
}): FreshnessCheckResult {
  const isListingUrl = isListingDetailUrl(input.source, input.url);
  const folded = foldTurkish(`${input.title ?? ""} ${input.description ?? ""}`);
  const signals: string[] = [];

  if (!isListingUrl) {
    signals.push("non_listing_url");
    return {
      freshnessStatus: "unknown",
      availabilityStatus: "non_listing_page",
      isListingUrl: false,
      ageDays: null,
      signals,
      confidence: 0.75,
    };
  }

  for (const pat of SOLD_PATTERNS) {
    if (folded.includes(pat)) {
      signals.push(`sold_signal:${pat}`);
      return {
        freshnessStatus: "unavailable",
        availabilityStatus: "sold_or_inactive",
        isListingUrl: true,
        ageDays: null,
        signals,
        confidence: 0.88,
      };
    }
  }

  let availabilityStatus: AvailabilityStatus = "unknown";
  for (const pat of RESERVED_PATTERNS) {
    if (folded.includes(pat)) {
      availabilityStatus = "reserved";
      signals.push(`reserved_signal:${pat}`);
      break;
    }
  }

  let ageDays: number | null = null;
  if (input.publishedTime) {
    const parsedTs = Date.parse(input.publishedTime);
    if (Number.isFinite(parsedTs)) {
      ageDays = Math.max(0, Math.floor((Date.now() - parsedTs) / 86_400_000));
      signals.push("metadata_published_time");
    }
  }
  if (ageDays === null) {
    const parsed = parseAgeDaysFromText(`${input.title ?? ""} ${input.description ?? ""}`);
    ageDays = parsed.ageDays;
    if (parsed.signal) signals.push(parsed.signal);
  }

  let freshnessStatus: FreshnessStatus = "unknown";
  if (ageDays !== null) {
    if (ageDays <= 3) freshnessStatus = "fresh";
    else if (ageDays <= 14) freshnessStatus = "recent";
    else if (ageDays <= 45) freshnessStatus = "aging";
    else freshnessStatus = "stale";
  }

  const confidence = signals.length > 0 ? 0.8 : 0.55;
  return {
    freshnessStatus,
    availabilityStatus,
    isListingUrl: true,
    ageDays,
    signals,
    confidence,
  };
}

/**
 * Performs an optional lightweight live HTTP availability check against an allowlisted URL.
 * Anti-bot 403 responses are treated honestly as "unknown" rather than falsely marking sold.
 */
export async function verifyLiveAvailability(
  url: string,
  allowedDomains: readonly string[],
  options?: { timeoutMs?: number; fetchFn?: typeof fetch },
): Promise<{ status: AvailabilityStatus; httpStatus: number | null; note: string }> {
  const safe = allowedDomains.length ? sanitizeExternalUrl(url, allowedDomains) : null;
  if (!safe) {
    return { status: "non_listing_page", httpStatus: null, note: "Disallowed or invalid URL" };
  }

  const fetchImpl = options?.fetchFn ?? fetch;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), options?.timeoutMs ?? 5000);

  try {
    const res = await fetchImpl(safe, {
      method: "HEAD",
      // Never follow unvalidated redirects from external sites.
      redirect: "manual",
      signal: ctrl.signal,
      headers: { "user-agent": "UcuzuBul-AvailabilityCheck/1.0" },
    });

    if (res.status === 404 || res.status === 410) {
      return { status: "sold_or_inactive", httpStatus: res.status, note: `HTTP ${res.status}` };
    }
    if (res.status >= 200 && res.status < 300) {
      return {
        status: "likely_available",
        httpStatus: res.status,
        note: `HTTP ${res.status}; page reachable, item availability not confirmed`,
      };
    }
    return {
      status: "unknown",
      httpStatus: res.status,
      note: `Live check inconclusive (HTTP ${res.status})`,
    };
  } catch (err) {
    return {
      status: "unknown",
      httpStatus: null,
      note: "Live check failed or timed out",
    };
  } finally {
    clearTimeout(timer);
  }
}
