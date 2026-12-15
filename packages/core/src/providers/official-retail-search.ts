import { sanitizeExternalUrl } from "../security/url-guard.js";
import { UcuzuBulError } from "../types.js";
import type { ProviderSearchParams, RawSearchDocument, SearchProvider } from "./search-provider.js";

interface Options {
  timeoutMs?: number;
}
export interface RetailOffer {
  url: string;
  title: string;
  source: "bestbuy_us" | "ebay_us" | "ebay_uk";
  price: { amount: number; currency: "USD" | "GBP" } | null;
  condition?: string;
  onlineAvailability?: boolean;
  /** Timestamp of the online availability field only; not a price or item update. */
  onlineAvailabilityUpdatedAt?: string;
}
type RecordValue = Record<string, unknown>;
const BEST_BUY = "https://api.bestbuy.com";
const EBAY = "https://api.ebay.com";
const REQUEST_BYTES = 1024 * 1024;
const EBAY_MARKETS = {
  EBAY_US: { source: "ebay_us", country: "US", host: "ebay.com", currency: "USD" },
  EBAY_GB: { source: "ebay_uk", country: "GB", host: "ebay.co.uk", currency: "GBP" },
} as const;

function input(message: string) {
  return new UcuzuBulError("INVALID_INPUT", message);
}
function upstream(message: string, retryable = false) {
  return new UcuzuBulError("UPSTREAM_UNAVAILABLE", message, { retryable });
}
function requiredKey(value: string, category: string) {
  if (typeof value !== "string" || !/^[\x21-\x7e]{1,512}$/.test(value) || value.includes(":")) {
    throw new UcuzuBulError(
      "MISSING_CREDENTIALS",
      category + " credentials are missing or invalid.",
    );
  }
  return value;
}
function record(value: unknown): RecordValue | undefined {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as RecordValue)
    : undefined;
}
function label(value: unknown, cap = 300): string | undefined {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, cap) : undefined;
}
function timestamp(value: unknown): string | undefined {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:?\d{2})$/.test(value)
  )
    return undefined;
  const millis = Date.parse(value);
  return Number.isFinite(millis) ? new Date(millis).toISOString() : undefined;
}
function safeItem(raw: unknown, host: string, pattern: RegExp): string | null {
  const safe = typeof raw === "string" ? sanitizeExternalUrl(raw, [host]) : null;
  if (!safe) return null;
  const url = new URL(safe);
  if (![host, "www." + host].includes(url.hostname) || !pattern.test(url.pathname)) return null;
  url.search = "";
  return url.toString();
}
function queryFor(params: ProviderSearchParams, host: string, country: string) {
  if (
    typeof params.query !== "string" ||
    params.query.length > 300 ||
    !Number.isInteger(params.limit) ||
    params.limit < 1 ||
    params.limit > 50
  ) {
    throw input("Invalid official retailer search.");
  }
  if (params.country !== undefined && params.country !== country) {
    throw input("This credentialed retailer does not serve the requested marketplace.");
  }
  const raw = params.query.trim();
  const match = /^site:([^\s]+)\s+/i.exec(raw);
  if (match && match[1].toLowerCase() !== host) throw input("Unexpected official retailer domain.");
  // The Best Buy endpoint encodes a query expression in its path. Permit only
  // plain search words/model punctuation, never pass query DSL operators.
  const q = raw
    .slice(match?.[0].length ?? 0)
    .replaceAll('"', " ")
    .replace(/\s+/g, " ")
    .trim();
  if (q.length < 2 || q.length > 140 || !/^[\p{L}\p{M}\p{N} .+_-]+$/u.test(q)) {
    throw input("Official retailer search requires plain product keywords.");
  }
  return q;
}

abstract class OfficialRetailProvider implements SearchProvider {
  abstract readonly name: string;
  abstract searchOffers(params: ProviderSearchParams): Promise<RetailOffer[]>;
  private readonly timeout: number;

  protected constructor(options: Options) {
    this.timeout = options.timeoutMs ?? 7000;
    if (!Number.isInteger(this.timeout) || this.timeout < 100 || this.timeout > 30000) {
      throw input("Invalid official retailer timeout.");
    }
  }

  async search(params: ProviderSearchParams): Promise<RawSearchDocument[]> {
    // Keep official offers separate from indexed leads. Never invent a local
    // currency, a checkout price, historical pricing, or stock.
    return (await this.searchOffers(params)).map((offer) => ({
      url: offer.url,
      title: offer.title,
      description: offer.price
        ? "Price: " + (offer.price.currency === "USD" ? "$" : "£") + offer.price.amount
        : undefined,
    }));
  }

  protected async json(
    url: URL,
    options: RequestInit,
    external?: AbortSignal,
  ): Promise<RecordValue> {
    const timeout = AbortSignal.timeout(this.timeout);
    const signal = external ? AbortSignal.any([timeout, external]) : timeout;
    try {
      const result = await fetch(url, { ...options, signal, redirect: "error" });
      if (!result.ok) {
        void result.body?.cancel().catch(() => {});
        if (result.status === 401 || result.status === 403) {
          throw new UcuzuBulError(
            "MISSING_CREDENTIALS",
            "Retail API denied access; verify credentials, quota and production approval.",
          );
        }
        if (result.status === 429) {
          throw new UcuzuBulError("RATE_LIMITED", "Retail API quota exceeded.", {
            retryable: true,
          });
        }
        throw upstream("Official retailer request failed.", result.status >= 500);
      }
      if (
        !result.body ||
        !/^application\/json(?:\s*;|$)/i.test(result.headers.get("content-type") ?? "") ||
        Number(result.headers.get("content-length")) > REQUEST_BYTES
      ) {
        void result.body?.cancel().catch(() => {});
        throw upstream("Official retailer response was not bounded JSON.");
      }
      const reader = result.body.getReader();
      let bytes = 0;
      let text = "";
      const decoder = new TextDecoder("utf-8", { fatal: true });
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          bytes += part.value.byteLength;
          if (bytes > REQUEST_BYTES) throw upstream("Official retailer response was too large.");
          text += decoder.decode(part.value, { stream: true });
        }
        const parsed = record(JSON.parse(text + decoder.decode()) as unknown);
        if (!parsed) throw upstream("Official retailer returned invalid JSON.");
        return parsed;
      } finally {
        void reader.cancel().catch(() => {});
        reader.releaseLock();
      }
    } catch (error) {
      if (error instanceof UcuzuBulError) throw error;
      if (signal.aborted) {
        throw new UcuzuBulError("TIMEOUT", "Official retailer request timed out or was canceled.", {
          retryable: timeout.aborted && !external?.aborted,
        });
      }
      // Never attach fetch errors/causes: a Best Buy URI contains the API key.
      throw upstream("Official retailer request failed or returned invalid JSON.");
    }
  }
}

/** Standalone, server-only, explicit operator use. No global registry wiring. */
export class BestBuyProductsSearchProvider extends OfficialRetailProvider {
  readonly name = "bestbuy_products";
  readonly #key: string;

  constructor(options: Options & { apiKey: string }) {
    super(options);
    this.#key = requiredKey(options.apiKey, "Best Buy");
  }

  async searchOffers(params: ProviderSearchParams): Promise<RetailOffer[]> {
    const query = queryFor(params, "bestbuy.com", "US");
    const url = new URL("/v1/products(search=" + encodeURIComponent(query) + ")", BEST_BUY);
    url.searchParams.set("apiKey", this.#key);
    url.searchParams.set("format", "json");
    url.searchParams.set(
      "show",
      "sku,name,url,salePrice,onlineAvailability,onlineAvailabilityUpdateDate",
    );
    url.searchParams.set("pageSize", String(params.limit));
    url.searchParams.set("page", "1");
    const payload = await this.json(
      url,
      { headers: { Accept: "application/json" } },
      params.signal,
    );
    if (!Array.isArray(payload.products))
      throw upstream("Best Buy returned an unexpected response.");
    const seen = new Set<string>();
    const offers: RetailOffer[] = [];
    for (const row of payload.products) {
      const product = record(row);
      if (!product) continue;
      const title = label(product.name);
      const url = safeItem(
        product.url,
        "bestbuy.com",
        /^(?:\/site\/[^/]+\/\d+\.p|\/product\/[^/]+\/\w+)\/?$/i,
      );
      if (!title || !url || title.includes(this.#key) || url.includes(this.#key) || seen.has(url))
        continue;
      seen.add(url);
      const sale =
        typeof product.salePrice === "number" &&
        Number.isFinite(product.salePrice) &&
        product.salePrice > 0
          ? { amount: product.salePrice, currency: "USD" as const }
          : null;
      offers.push({
        url,
        title,
        source: "bestbuy_us",
        price: sale,
        onlineAvailability:
          typeof product.onlineAvailability === "boolean" ? product.onlineAvailability : undefined,
        ...(timestamp(product.onlineAvailabilityUpdateDate)
          ? { onlineAvailabilityUpdatedAt: timestamp(product.onlineAvailabilityUpdateDate) }
          : {}),
      });
      if (offers.length === params.limit) break;
    }
    return offers;
  }
}

/** Standalone, server-only; production eBay Buy API approval remains required. */
export class EbayBrowseSearchProvider extends OfficialRetailProvider {
  readonly name = "ebay_browse";
  readonly #clientId: string;
  readonly #clientSecret: string;
  readonly #market: keyof typeof EBAY_MARKETS;
  #token?: { value: string; expiresAt: number };
  #pending?: Promise<string>;

  constructor(
    options: Options & {
      clientId: string;
      clientSecret: string;
      marketplace: keyof typeof EBAY_MARKETS;
    },
  ) {
    super(options);
    this.#clientId = requiredKey(options.clientId, "eBay");
    this.#clientSecret = requiredKey(options.clientSecret, "eBay");
    if (!Object.hasOwn(EBAY_MARKETS, options.marketplace))
      throw input("Unsupported eBay marketplace.");
    this.#market = options.marketplace;
  }

  private token(params: ProviderSearchParams): Promise<string> {
    if (this.#token && Date.now() < this.#token.expiresAt)
      return Promise.resolve(this.#token.value);
    if (this.#pending) return this.#pending;
    if (params.reserveAdditionalRequest && !params.reserveAdditionalRequest()) {
      throw new UcuzuBulError(
        "RATE_LIMITED",
        "Search budget did not cover the eBay OAuth token request.",
      );
    }
    const authorization = Buffer.from(this.#clientId + ":" + this.#clientSecret).toString("base64");
    const work = this.json(
      new URL("/identity/v1/oauth2/token", EBAY),
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/x-www-form-urlencoded",
          Authorization: "Basic " + authorization,
        },
        body: new URLSearchParams({
          grant_type: "client_credentials",
          scope: EBAY + "/oauth/api_scope",
        }),
      },
      params.signal,
    )
      .then((data) => {
        if (
          typeof data.access_token !== "string" ||
          !/^[\x21-\x7e]{1,8192}$/.test(data.access_token) ||
          typeof data.token_type !== "string" ||
          !["bearer", "application access token"].includes(data.token_type.toLowerCase()) ||
          typeof data.expires_in !== "number" ||
          !Number.isInteger(data.expires_in) ||
          data.expires_in < 1
        ) {
          throw upstream("eBay returned an unexpected token response.");
        }
        this.#token = {
          value: data.access_token,
          expiresAt: Date.now() + Math.max(0, Math.min(data.expires_in, 3600) - 30) * 1000,
        };
        return data.access_token;
      })
      .finally(() => {
        this.#pending = undefined;
      });
    this.#pending = work;
    return work;
  }

  async searchOffers(params: ProviderSearchParams): Promise<RetailOffer[]> {
    const market = EBAY_MARKETS[this.#market];
    const query = queryFor(params, market.host, market.country);
    const token = await this.token(params);
    const endpoint = new URL("/buy/browse/v1/item_summary/search", EBAY);
    endpoint.searchParams.set("q", query);
    endpoint.searchParams.set("limit", String(params.limit));
    const payload = await this.json(
      endpoint,
      {
        headers: {
          Accept: "application/json",
          Authorization: "Bearer " + token,
          "X-EBAY-C-MARKETPLACE-ID": this.#market,
        },
      },
      params.signal,
    ).catch((error: unknown) => {
      if (
        error instanceof UcuzuBulError &&
        error.code === "MISSING_CREDENTIALS" &&
        this.#token?.value === token
      )
        this.#token = undefined;
      throw error;
    });
    if (!Array.isArray(payload.itemSummaries)) {
      if (payload.total === 0 && payload.itemSummaries === undefined) return [];
      throw upstream("eBay returned an unexpected response.");
    }
    const offers: RetailOffer[] = [];
    const seen = new Set<string>();
    for (const row of payload.itemSummaries) {
      const item = record(row);
      if (!item) continue;
      const title = label(item.title);
      const condition = label(item.condition, 120);
      const url = safeItem(item.itemWebUrl, market.host, /^\/itm\/(?:[^/]+\/)?\d{9,15}\/?$/);
      const privateValues = [token, this.#clientSecret, this.#clientId];
      if (
        !title ||
        !url ||
        seen.has(url) ||
        privateValues.some((secret) => title.includes(secret) || url.includes(secret))
      )
        continue;
      seen.add(url);
      const price = record(item.price);
      // Bid prices, auctions and foreign market conversions are not retail offers.
      const amount =
        typeof price?.value === "string" && /^\d{1,12}(?:\.\d{1,2})?$/.test(price.value)
          ? Number(price.value)
          : 0;
      const fixed = Array.isArray(item.buyingOptions) && item.buyingOptions.includes("FIXED_PRICE");
      offers.push({
        url,
        title,
        source: market.source,
        price:
          fixed && amount > 0 && price?.currency === market.currency
            ? { amount, currency: market.currency }
            : null,
        condition:
          condition && !privateValues.some((secret) => condition.includes(secret))
            ? condition
            : undefined,
      });
      if (offers.length === params.limit) break;
    }
    return offers;
  }
}
