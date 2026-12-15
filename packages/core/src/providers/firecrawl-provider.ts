import type Firecrawl from "@mendable/firecrawl-js";
import type { SearchRequest } from "@mendable/firecrawl-js";
import { toSafeError } from "../security/secrets.js";
import { assertSafeExternalUrl } from "../security/url-guard.js";
import { UcuzuBulError } from "../types.js";
import type {
  ProviderScrapeParams,
  ProviderSearchParams,
  RawSearchDocument,
  SearchProvider,
} from "./search-provider.js";

type FirecrawlWebItem = {
  url?: string;
  title?: string;
  description?: string;
  markdown?: string;
  image?: string;
  metadata?: {
    ogImage?: string;
    "og:image"?: string;
    sourceURL?: string;
    publishedTime?: string;
  };
};

function extractWebItems(res: unknown): FirecrawlWebItem[] {
  if (!res || typeof res !== "object") return [];
  const anyRes = res as {
    web?: FirecrawlWebItem[];
    data?: FirecrawlWebItem[] | { web?: FirecrawlWebItem[] };
  };
  if (Array.isArray(anyRes.web)) return anyRes.web;
  if (Array.isArray(anyRes.data)) return anyRes.data;
  if (anyRes.data && typeof anyRes.data === "object" && Array.isArray(anyRes.data.web)) {
    return anyRes.data.web;
  }
  return [];
}

function mapFirecrawlItem(item: FirecrawlWebItem, fallbackUrl = ""): RawSearchDocument | null {
  const url = item.url ?? item.metadata?.sourceURL ?? fallbackUrl;
  if (!url) return null;
  return {
    url,
    title: item.title,
    description: item.description,
    markdown: item.markdown,
    image: item.image ?? item.metadata?.ogImage ?? item.metadata?.["og:image"] ?? null,
    publishedTime: item.metadata?.publishedTime ?? null,
    metadata: item.metadata,
  };
}

const FIRECRAWL_API = "https://api.firecrawl.dev";
const calls: Record<"search" | "scrape", number[]> = { search: [], scrape: [] };

function reserveRequest(operation: "search" | "scrape"): void {
  const window = calls[operation];
  const now = Date.now();
  while (window.length && window[0] <= now - 60_000) window.shift();
  if (window.length >= 10) {
    throw new UcuzuBulError(
      "RATE_LIMITED",
      "Firecrawl local request limit reached. Try again in a minute.",
      {
        retryable: false,
      },
    );
  }
  window.push(now);
}

export interface FirecrawlProviderOptions {
  apiKey?: string;
  timeoutMs?: number;
}

/**
 * Firecrawl-backed SearchProvider reusing a single configured SDK instance
 * and mapping failures through safe credential-redacting errors.
 */
export class FirecrawlSearchProvider implements SearchProvider {
  readonly name = "firecrawl";
  private client: Firecrawl | null = null;
  private readonly apiKeyOverride?: string;
  private readonly timeoutMs: number;

  constructor(options?: FirecrawlProviderOptions) {
    this.apiKeyOverride = options?.apiKey;
    this.timeoutMs = options?.timeoutMs ?? 12_000;
  }

  private async getClient(): Promise<Firecrawl> {
    const apiKey = this.apiKeyOverride ?? process.env.FIRECRAWL_API_KEY;
    if (!apiKey || !apiKey.trim()) {
      throw new UcuzuBulError(
        "MISSING_CREDENTIALS",
        "FIRECRAWL_API_KEY environment variable is not configured.",
        { retryable: false },
      );
    }
    if (!this.client) {
      const { default: FirecrawlClient } = await import("@mendable/firecrawl-js");
      this.client ??= new FirecrawlClient({
        apiKey: apiKey.trim(),
        apiUrl: FIRECRAWL_API,
        timeoutMs: this.timeoutMs,
        // The SDK uses this value as total attempts; zero sends nothing.
        maxRetries: 1,
      });
    }
    return this.client;
  }

  async search(params: ProviderSearchParams): Promise<RawSearchDocument[]> {
    const client = await this.getClient();
    try {
      params.signal?.throwIfAborted();
      const queryOptions: Omit<SearchRequest, "query"> = {
        limit: params.limit,
        sources: [{ type: "web" }],
        ...(params.country ? { country: params.country } : {}),
        timeout: this.timeoutMs,
        enrichment: false,
        domainTools: false,
        highlights: false,
      };
      reserveRequest("search");
      const response = await client.search(params.query, queryOptions);
      params.signal?.throwIfAborted();
      return extractWebItems(response)
        .map((item) => mapFirecrawlItem(item))
        .filter((doc): doc is RawSearchDocument => doc !== null);
    } catch (error) {
      const safe = toSafeError(error);
      throw new UcuzuBulError(safe.code, safe.message, { retryable: safe.retryable });
    }
  }

  async scrape(params: ProviderScrapeParams): Promise<RawSearchDocument | null> {
    const safeUrl = assertSafeExternalUrl(params.url);
    const client = await this.getClient();
    try {
      params.signal?.throwIfAborted();
      reserveRequest("scrape");
      const response = (await client.scrape(safeUrl.toString(), {
        formats: ["markdown"],
        timeout: this.timeoutMs,
      })) as FirecrawlWebItem & { data?: FirecrawlWebItem };
      params.signal?.throwIfAborted();

      const payload = response?.data ?? response;
      return mapFirecrawlItem(payload ?? {}, safeUrl.toString());
    } catch (error) {
      const safe = toSafeError(error);
      throw new UcuzuBulError(safe.code, safe.message, { retryable: safe.retryable });
    }
  }
}

/**
 * Deterministic in-memory fixture provider for automated tests, offline development, and benchmarks.
 */
export class FixtureSearchProvider implements SearchProvider {
  readonly name = "fixture";
  private readonly fixtures: RawSearchDocument[];

  constructor(fixtures: RawSearchDocument[]) {
    this.fixtures = fixtures;
  }

  async search(params: ProviderSearchParams): Promise<RawSearchDocument[]> {
    const siteMatch = /site:([^\s]+)/i.exec(params.query);
    const domainFilter = siteMatch ? siteMatch[1].toLowerCase() : null;

    const stripped = params.query
      .replace(/site:[^\s]+/gi, "")
      .replace(/\([^)]*\)/g, "")
      .replace(/["']/g, "")
      .toLowerCase()
      .split(/\s+/)
      .filter(
        (t) =>
          t.length >= 2 &&
          ![
            "or",
            "and",
            "tl",
            "fiyat",
            "satılık",
            "ikinci",
            "el",
            "temiz",
            "kutulu",
            "faturalı",
          ].includes(t),
      );

    const matched = this.fixtures.filter((doc) => {
      if (domainFilter && !doc.url.toLowerCase().includes(domainFilter)) return false;
      if (stripped.length === 0) return true;
      const hay = `${doc.title ?? ""} ${doc.description ?? ""} ${doc.markdown ?? ""}`.toLowerCase();
      return stripped.some((tok) => hay.includes(tok));
    });

    return matched.slice(0, params.limit);
  }

  async scrape(params: ProviderScrapeParams): Promise<RawSearchDocument | null> {
    return this.fixtures.find((f) => f.url === params.url) ?? null;
  }
}
