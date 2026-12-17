import { isRegion, regionSources, sourceRegion } from "../regions.js";
import type { MarketplaceAdapter } from "../adapters/base.js";
import { AdapterRegistry } from "../adapters/marketplaces.js";
import { verifyLiveAvailability } from "../intelligence/freshness.js";
import { CatalogSearchProvider } from "../providers/catalog-provider.js";
import { createKeylessSearchProvider } from "../providers/keyless-search.js";
import { FirecrawlSearchProvider } from "../providers/firecrawl-provider.js";
import type { RawSearchDocument, SearchProvider } from "../providers/search-provider.js";
import { LruTtlCache } from "../resilience/cache.js";
import { TokenBucketRateLimiter } from "../resilience/rate-limiter.js";
import { CircuitBreaker, ConcurrencyLimiter, withRetryAndTimeout } from "../resilience/retry.js";
import { toSafeError } from "../security/secrets.js";
import { sanitizeExternalUrl } from "../security/url-guard.js";
import { trLower } from "../text/turkish.js";
import {
  ALL_MARKETPLACE_SOURCES,
  SOURCE_DOMAIN,
  UcuzuBulError,
  type Listing,
  type MarketplaceSource,
  type SearchOptions,
  type SearchResponse,
  type SourceResult,
} from "../types.js";
import { normalizeSearchDocument } from "./normalize.js";

const LEGACY_VARIANTS_PER_SOURCE = 6;

export interface SearchEngineConfig {
  provider?: SearchProvider;
  registry?: AdapterRegistry;
  cacheTtlMs?: number;
  cacheMaxSize?: number;
  maxConcurrentRequests?: number;
  requestsPerSecond?: number;
  burstCapacity?: number;
  requestTimeoutMs?: number;
  maxRetries?: number;
}

/**
 * Decoupled, cost-optimized, resilient marketplace search engine.
 * Replaces the legacy 24-call Firecrawl fan-out with consolidated queries,
 * adaptive fallback escalation, caching, in-flight coalescing, rate limiting,
 * retries, timeouts, and circuit breaking.
 */
export class MarketplaceSearchEngine {
  private readonly provider: SearchProvider;
  private readonly registry: AdapterRegistry;
  private readonly cache: LruTtlCache<SourceResult>;
  private readonly rateLimiter: TokenBucketRateLimiter;
  private readonly concurrency: ConcurrencyLimiter;
  private readonly breakers = new Map<MarketplaceSource, CircuitBreaker>();
  private readonly requestTimeoutMs: number;
  private readonly maxRetries: number;

  constructor(config?: SearchEngineConfig) {
    this.provider =
      config?.provider ??
      (process.env.UCUZUBUL_SEARCH_MODE === "keyless"
        ? createKeylessSearchProvider()
        : process.env.UCUZUBUL_CATALOG_FILE
          ? new CatalogSearchProvider(process.env.UCUZUBUL_CATALOG_FILE)
          : new FirecrawlSearchProvider());
    this.registry = config?.registry ?? new AdapterRegistry();
    this.cache = new LruTtlCache<SourceResult>({
      maxSize: config?.cacheMaxSize ?? 300,
      ttlMs: config?.cacheTtlMs ?? 5 * 60 * 1000,
    });
    this.rateLimiter = new TokenBucketRateLimiter({
      capacity: config?.burstCapacity ?? 12,
      refillPerSecond: config?.requestsPerSecond ?? 4,
    });
    this.concurrency = new ConcurrencyLimiter(config?.maxConcurrentRequests ?? 4);
    this.requestTimeoutMs = config?.requestTimeoutMs ?? 12_000;
    this.maxRetries = config?.maxRetries ?? 2;
  }

  getCacheStats() {
    return this.cache.getStats();
  }

  getProvider(): SearchProvider {
    return this.provider;
  }

  getProviderName(): string {
    return this.provider.name;
  }

  listAdapters(): MarketplaceAdapter[] {
    return this.registry.list();
  }

  private getBreaker(source: MarketplaceSource): CircuitBreaker {
    let b = this.breakers.get(source);
    if (!b) {
      b = new CircuitBreaker({ threshold: 4, resetTimeoutMs: 30_000 });
      this.breakers.set(source, b);
    }
    return b;
  }

  private async runProtected<T>(
    source: MarketplaceSource,
    fn: (signal: AbortSignal) => Promise<T>,
  ): Promise<T> {
    const breaker = this.getBreaker(source);
    if (breaker.isOpen()) {
      throw new UcuzuBulError(
        "UPSTREAM_UNAVAILABLE",
        `${source} search temporarily paused due to upstream errors.`,
        { retryable: true },
      );
    }

    return this.concurrency.run(async () => {
      try {
        const result = await withRetryAndTimeout(
          async (signal) => {
            await this.rateLimiter.acquire(this.provider.name);
            signal.throwIfAborted();
            return fn(signal);
          },
          {
            timeoutMs: this.requestTimeoutMs,
            maxRetries: this.maxRetries,
          },
        );
        breaker.recordSuccess();
        return result;
      } catch (error) {
        breaker.recordFailure();
        throw error;
      }
    });
  }

  private dedupeAndNormalize(
    source: MarketplaceSource,
    domain: string,
    rawDocs: RawSearchDocument[],
    query: string,
    limit: number,
  ): { listings: Listing[]; duplicatesRemoved: number } {
    const seenUrls = new Set<string>();
    const deduped: RawSearchDocument[] = [];
    let duplicatesRemoved = 0;
    for (const doc of rawDocs) {
      const canonical = sanitizeExternalUrl(doc.url ?? doc.metadata?.sourceURL, [domain]);
      if (!canonical) continue;
      if (seenUrls.has(canonical)) {
        duplicatesRemoved += 1;
        continue;
      }
      seenUrls.add(canonical);
      deduped.push({ ...doc, url: canonical });
    }

    const fetchedAt = new Date().toISOString();
    const normalizedAll = deduped.flatMap((doc): Listing[] => {
      const item = normalizeSearchDocument(doc, {
        source,
        domain,
        query,
        fetchedAt,
        requireListingUrl: true,
        excludeSold: true,
      });
      if (!item) return [];
      const lead = doc.retrieval?.inputType === "index_lead";
      const observed =
        this.provider.name === "authorized_local_catalog" ? doc.observedPrice : undefined;
      return [
        {
          ...item,
          ...(observed
            ? {
                priceTL: observed.currency === "TRY" ? observed.amount : null,
                originalPrice:
                  observed.currency === "TRY"
                    ? undefined
                    : { amount: observed.amount, currency: observed.currency },
                priceSource: "catalog_observation" as const,
                // No confidence score for price extraction from free text applies.
                priceConfidence: 0,
              }
            : {}),
          ...(lead
            ? {
                priceTL: null,
                originalPrice: undefined,
                priceConfidence: 0,
                priceSource: "none",
                availabilityStatus: "unknown",
              }
            : {}),
          evidence: {
            provider: doc.retrieval?.provider ?? this.provider.name,
            inputType: lead ? "index_lead" : "search_result",
            ...(this.provider.name === "authorized_local_catalog" && doc.observedOn
              ? { observedOn: doc.observedOn }
              : {}),
            inventoryVerified: false,
          },
        },
      ];
    });

    // Prioritize priced listings and higher match/price confidence
    normalizedAll.sort((a, b) => {
      const aPriced = a.priceTL !== null || a.originalPrice ? 0 : 1;
      const bPriced = b.priceTL !== null || b.originalPrice ? 0 : 1;
      if (aPriced !== bPriced) return aPriced - bPriced;
      return b.matchScore - a.matchScore;
    });

    return {
      listings: normalizedAll.slice(0, limit),
      duplicatesRemoved,
    };
  }

  private async searchOneSource(
    source: MarketplaceSource,
    query: string,
    limit: number,
    options: { useCache: boolean; budget: number; verifyFreshness: boolean },
  ): Promise<{ result: SourceResult; coalesced: boolean }> {
    if (options.budget === 0) {
      return {
        coalesced: false,
        result: {
          source,
          listings: [],
          error: "Search budget did not cover this source.",
          errorCode: "RATE_LIMITED",
        },
      };
    }
    const adapter = this.registry.get(source);
    if (!adapter) {
      return {
        coalesced: false,
        result: {
          source,
          listings: [],
          error: `No adapter registered for ${source}`,
          errorCode: "INVALID_INPUT",
        },
      };
    }

    const cacheKey = `${this.provider.name}:${source}:${trLower(query.trim())}:${limit}:${options.budget}`;
    let coalescedHit = false;

    const loaded = await this.cache.getOrLoad(
      cacheKey,
      async () => {
        const start = Date.now();
        const plan = adapter.buildQueryPlan(query, limit);
        const rawDocs: RawSearchDocument[] = [];
        let apiCalls = 0;
        let escalated = false;
        let lastError: unknown = null;
        const reserve = () => {
          if (apiCalls >= options.budget) return false;
          apiCalls += 1;
          return true;
        };
        const provider: SearchProvider = {
          name: this.provider.name,
          search: (params) =>
            this.provider.search({ ...params, reserveAdditionalRequest: reserve }),
        };
        const attempt = <T>(fn: (signal: AbortSignal) => Promise<T>) =>
          this.runProtected(source, (signal) => {
            if (!reserve()) {
              throw new UcuzuBulError("RATE_LIMITED", "Search request budget exhausted.");
            }
            return fn(signal);
          });

        try {
          const primaryDocs = await attempt((signal) =>
            adapter.fetchPrimary(provider, plan, signal),
          );
          rawDocs.push(...primaryDocs);
        } catch (err) {
          lastError = err;
        }

        let { listings, duplicatesRemoved } = this.dedupeAndNormalize(
          source,
          adapter.domain,
          rawDocs,
          query,
          limit,
        );
        const pricedCount = listings.filter((l) => l.priceTL !== null || l.originalPrice).length;
        const minDesiredPriced = Math.min(4, Math.max(2, Math.ceil(limit * 0.2)));

        // Adaptive Stage 2 escalation: only run fallback query if primary yielded too few priced items
        if (
          apiCalls < options.budget &&
          pricedCount < minDesiredPriced &&
          plan.fallbackQueries.length > 0 &&
          !(
            lastError instanceof UcuzuBulError &&
            ["MISSING_CREDENTIALS", "BLOCKED_URL", "RATE_LIMITED"].includes(lastError.code)
          )
        ) {
          try {
            const fallbackDocs = await attempt((signal) =>
              adapter.fetchFallback(provider, plan, 0, signal),
            );
            escalated = true;
            rawDocs.push(...fallbackDocs);
            lastError = null;
            ({ listings, duplicatesRemoved } = this.dedupeAndNormalize(
              source,
              adapter.domain,
              rawDocs,
              query,
              limit,
            ));
          } catch (err) {
            if (!lastError) lastError = err;
          }
        }

        if (listings.length === 0 && lastError) {
          const safe = toSafeError(lastError);
          return {
            source,
            listings: [],
            error: safe.message,
            errorCode: safe.code,
            telemetry: {
              apiCalls,
              cacheHit: false,
              escalated,
              rawCount: rawDocs.length,
              filteredCount: 0,
              duplicatesRemoved,
              durationMs: Date.now() - start,
            },
          };
        }

        return {
          source,
          listings,
          ...(lastError
            ? { error: toSafeError(lastError).message, errorCode: toSafeError(lastError).code }
            : {}),
          telemetry: {
            apiCalls,
            cacheHit: false,
            escalated,
            rawCount: rawDocs.length,
            filteredCount: listings.length,
            provider: listings.length
              ? [
                  ...new Set(listings.flatMap((r) => (r.evidence ? [r.evidence.provider] : []))),
                ].join(", ")
              : undefined,
            duplicatesRemoved,
            durationMs: Date.now() - start,
          },
        };
      },
      {
        bypassCache: !options.useCache,
        shouldCache: (res) => !res.error && res.listings.length > 0,
      },
    );

    coalescedHit = loaded.coalesced;
    let finalResult = structuredClone(loaded.value);

    if ((loaded.cacheHit || loaded.coalesced) && finalResult.telemetry) {
      finalResult = {
        ...finalResult,
        telemetry: {
          ...finalResult.telemetry,
          apiCalls: 0,
          cacheHit: loaded.cacheHit,
        },
      };
    }

    // Optional live availability verification on top candidates
    if (
      options.verifyFreshness &&
      this.provider.name !== "authorized_local_catalog" &&
      this.provider.name !== "keyless_fallback" &&
      finalResult.listings.length > 0
    ) {
      const topSlice = finalResult.listings.slice(0, 5);
      const restSlice = finalResult.listings.slice(5);
      const checked = await Promise.all(
        topSlice.map(async (item) => {
          const check = await verifyLiveAvailability(item.canonicalUrl, [SOURCE_DOMAIN[source]]);
          if (check.status === "sold_or_inactive") {
            return {
              ...item,
              availabilityStatus: check.status,
              freshnessStatus: "unavailable" as const,
            };
          }
          if (check.status === "likely_available") {
            return { ...item, availabilityStatus: check.status };
          }
          return item;
        }),
      );
      finalResult = {
        ...finalResult,
        listings: [...checked, ...restSlice].filter(
          (l) => l.availabilityStatus !== "sold_or_inactive",
        ),
      };
    }

    return { result: finalResult, coalesced: coalescedHit };
  }

  async search(options: SearchOptions): Promise<SearchResponse> {
    const start = Date.now();
    const query = options.query.trim();
    if (query.length < 2 || query.length > 120) {
      throw new UcuzuBulError("INVALID_INPUT", "Query must be between 2 and 120 characters.");
    }

    if (options.country !== undefined && !isRegion(options.country))
      throw new UcuzuBulError("INVALID_INPUT", "Unsupported country.");
    const inferred = options.sources?.length ? sourceRegion(options.sources[0]!) : undefined;
    const region = options.country ?? inferred ?? "TR";
    const sources =
      options.sources && options.sources.length > 0
        ? Array.from(new Set(options.sources))
        : regionSources(region);
    if (
      sources.some(
        (source) =>
          !ALL_MARKETPLACE_SOURCES.includes(source) || !regionSources(region).includes(source),
      )
    ) {
      throw new UcuzuBulError("INVALID_INPUT", "Unknown marketplace source.");
    }
    if (
      options.limitPerSource !== undefined &&
      (!Number.isInteger(options.limitPerSource) ||
        options.limitPerSource < 3 ||
        options.limitPerSource > 100)
    ) {
      throw new UcuzuBulError("INVALID_INPUT", "limitPerSource must be an integer from 3 to 100.");
    }
    const limitPerSource = options.limitPerSource ?? 25;
    const useCache = options.useCache ?? true;
    const verifyFreshness = options.verifyFreshness ?? false;
    const maxApiCalls = options.maxApiCalls ?? Math.min(32, sources.length * 2);
    if (!Number.isInteger(maxApiCalls) || maxApiCalls < 0 || maxApiCalls > 32) {
      throw new UcuzuBulError("INVALID_INPUT", "maxApiCalls must be an integer from 0 to 32.");
    }
    const baseBudget = Math.floor(maxApiCalls / sources.length);
    const extra = maxApiCalls % sources.length;

    const settled = await Promise.allSettled(
      sources.map((src, index) =>
        this.searchOneSource(src, query, limitPerSource, {
          useCache,
          budget: baseBudget + (index < extra ? 1 : 0),
          verifyFreshness,
        }),
      ),
    );

    let totalApiCalls = 0;
    let cacheHits = 0;
    let coalesced = false;

    const results: SourceResult[] = settled.map((s, idx) => {
      const source = sources[idx];
      if (s.status === "fulfilled") {
        const res = s.value.result;
        if (s.value.coalesced) coalesced = true;
        if (res.telemetry) {
          totalApiCalls += res.telemetry.apiCalls;
          if (res.telemetry.cacheHit) cacheHits += 1;
        }
        return res;
      }
      const safe = toSafeError(s.reason);
      return {
        source,
        listings: [],
        error: safe.message,
        errorCode: safe.code,
      };
    });

    // Merge results only when their already-validated canonical listing URLs agree.
    // Similar titles or identical prices across marketplaces do not prove a cross-post.
    const seenAcrossSources = new Set<string>();
    const uniqueResults = results.map((result): SourceResult => {
      const listings = result.listings.filter((item) => {
        if (seenAcrossSources.has(item.canonicalUrl)) return false;
        seenAcrossSources.add(item.canonicalUrl);
        return true;
      });
      const removed = result.listings.length - listings.length;
      if (removed === 0) return result;
      return {
        ...result,
        listings,
        ...(result.telemetry
          ? {
              telemetry: {
                ...result.telemetry,
                filteredCount: listings.length,
                duplicatesRemoved: (result.telemetry.duplicatesRemoved ?? 0) + removed,
              },
            }
          : {}),
      };
    });

    const estimatedLegacyApiCalls = sources.length * LEGACY_VARIANTS_PER_SOURCE;
    return {
      query,
      country: region,
      results: uniqueResults,
      status: results.every((r) => r.error && r.listings.length === 0)
        ? "unavailable"
        : results.some((r) => r.error)
          ? "partial"
          : "ok",
      fetchedAt: new Date().toISOString(),
      telemetry: {
        totalApiCalls,
        cacheHits,
        coalesced,
        estimatedLegacyApiCalls,
        apiCallsSaved: Math.max(0, estimatedLegacyApiCalls - totalApiCalls),
        durationMs: Date.now() - start,
        provider:
          this.provider.name === "keyless_fallback"
            ? [
                ...new Set(
                  results.flatMap((r) =>
                    r.telemetry?.provider ? r.telemetry.provider.split(", ") : [],
                  ),
                ),
              ].join(", ")
            : this.provider.name,
        configuredProvider: this.provider.name,
      },
    };
  }
}

let defaultEngine: MarketplaceSearchEngine | null = null;

export function getDefaultSearchEngine(): MarketplaceSearchEngine {
  if (!defaultEngine) {
    defaultEngine = new MarketplaceSearchEngine();
  }
  return defaultEngine;
}
