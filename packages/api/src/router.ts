import { createOfficialOffersService, OfficialOfferSearchSchema } from "./official-offers.js";
import {
  createProductFeedStore,
  ProductFeedImportSchema,
  ProductFeedForgetSchema,
  validFeedImportToken,
} from "./product-feed.js";
import { compareNewAndUsed, discoverMarketplaces, estimateLandedCost } from "@ucuzubul/core";
import { ConditionCompareSchema, DiscoverySchema, LandedCostSchema } from "./commerce-schema.js";
import { sourceRegion, extractForeignPrice, regionalPrice, type Region } from "@ucuzubul/core";
import {
  OpenPricesProvider,
  parseProductJsonLd,
  analyzeListingLocally,
  FrenchFuelProvider,
} from "@ucuzubul/core";
import { timingSafeEqual } from "node:crypto";
import {
  MarketplaceSearchEngine,
  PriceTracker,
  SOURCE_DOMAIN,
  TokenBucketRateLimiter,
  UcuzuBulError,
  analyzeListing,
  assessListingRisk,
  calculateDealScore,
  compareMarketplacePrices,
  detectDefects,
  deterministicListingId,
  estimateMarketValue,
  evaluateFreshness,
  extractCity,
  extractPriceTLDetailed,
  findCleanAlternatives,
  foldTurkish,
  sanitizeExternalUrl,
  sanitizeUntrustedText,
  toSafeError,
  type Listing,
  type MarketplaceSource,
  type SearchProvider,
} from "@ucuzubul/core";
import { z } from "zod";
import { buildOpenApiSpec } from "./openapi.js";

const SourceEnum = z.enum([
  "sahibinden",
  "dolap",
  "letgo",
  "gardrops",
  "kleinanzeigen",
  "leboncoin",
  "wallapop",
  "subito",
  "marktplaats",
  "ebay_uk",
  "gumtree",
  "ebay_us",
  "mercari_us",
]);

const ListingBodySchema = z.object({
  id: z.string().min(1).max(120).optional(),
  source: SourceEnum.default("sahibinden"),
  title: z.string().min(1).max(300),
  description: z.string().max(3000).default(""),
  priceTL: z.number().positive().max(500_000_000).nullable().optional(),
  city: z.string().max(80).nullable().optional(),
  url: z.string().url().max(2048).optional(),
});

const SearchSchema = z.object({
  country: z.enum(["TR", "DE", "FR", "ES", "IT", "NL", "GB", "US"]).optional(),
  query: z.string().trim().min(2).max(120),
  sources: z.array(SourceEnum).min(1).max(4).optional(),
  mode: z.enum(["safe", "all"]).default("safe"),
  minPriceTL: z.number().min(0).optional(),
  maxPriceTL: z.number().min(0).optional(),
  city: z.string().trim().max(60).optional(),
  limitPerSource: z.number().int().min(3).max(50).default(15),
  verifyFreshness: z.boolean().default(false),
  maxApiCalls: z.number().int().min(0).max(32).optional(),
  useCache: z.boolean().default(true),
});

const CompareSchema = z.object({
  query: z.string().trim().min(2).max(120),
  sources: z.array(SourceEnum).min(1).max(4).optional(),
  limitPerSource: z.number().int().min(3).max(40).default(15),
  maxApiCalls: z.number().int().min(0).max(32).optional(),
  useCache: z.boolean().default(true),
});

const AnalyzeSchema = z.object({
  url: z.string().url().max(2048).optional(),
  source: SourceEnum.optional(),
  title: z.string().max(300).optional(),
  description: z.string().max(4000).optional(),
  priceTL: z.number().positive().max(500_000_000).nullable().optional(),
  city: z.string().max(80).nullable().optional(),
  query: z.string().trim().min(2).max(120).optional(),
  verifyAvailability: z.boolean().default(false),
  compareToMarket: z.boolean().default(false),
});

const DefectSchema = z.object({
  text: z.string().trim().min(2).max(5000),
});

const MarketValueSchema = z.object({
  query: z.string().trim().min(2).max(120),
  sources: z.array(SourceEnum).min(1).max(4).optional(),
  listings: z.array(ListingBodySchema).min(1).max(100).optional(),
  includeDefective: z.boolean().default(false),
  limitPerSource: z.number().int().min(3).max(40).default(15),
});

const DealScoreSchema = z.object({
  listing: ListingBodySchema,
  query: z.string().trim().min(2).max(120).optional(),
  benchmarkListings: z.array(ListingBodySchema).min(1).max(100).optional(),
  sources: z.array(SourceEnum).min(1).max(4).optional(),
});

const RiskSchema = z.object({
  listing: ListingBodySchema,
  query: z.string().trim().min(2).max(120).optional(),
  benchmarkListings: z.array(ListingBodySchema).min(1).max(100).optional(),
});

const AlternativesSchema = z.object({
  query: z.string().trim().min(2).max(120),
  sources: z.array(SourceEnum).min(1).max(4).optional(),
  excludeSources: z.array(SourceEnum).optional(),
  targetUrl: z.string().url().optional(),
  maxPriceTL: z.number().positive().optional(),
  preferredCity: z.string().trim().max(60).optional(),
  limit: z.number().int().min(1).max(20).default(5),
  listings: z.array(ListingBodySchema).min(1).max(100).optional(),
});

const TrackerSchema = z.object({
  action: z.enum(["watch", "check", "list", "history", "remove"]),
  idOrQuery: z.string().trim().min(2).max(256).optional(),
  query: z.string().trim().min(2).max(120).optional(),
  sources: z.array(SourceEnum).min(1).max(4).optional(),
  targetPriceTL: z.number().positive().max(500_000_000).nullable().optional(),
  city: z.string().trim().max(60).nullable().optional(),
});

function hydrateListing(input: z.infer<typeof ListingBodySchema>): Listing {
  const cleanTitle = sanitizeUntrustedText(input.title, 260);
  const cleanDesc = sanitizeUntrustedText(input.description, 1200);
  const domain = SOURCE_DOMAIN[input.source];
  const safeUrl = sanitizeExternalUrl(input.url, [domain]);
  if (input.url && !safeUrl)
    throw new UcuzuBulError("BLOCKED_URL", "Listing URL does not match its marketplace.");
  const canonicalUrl = safeUrl ?? `https://${domain}/`;
  const price =
    input.priceTL !== undefined && input.priceTL !== null
      ? { priceTL: input.priceTL, confidence: 0.5, source: "title" as const }
      : extractPriceTLDetailed({ title: cleanTitle.text, description: cleanDesc.text });
  const region = sourceRegion(input.source);
  const foreign = region !== undefined && region !== "TR";
  const originalPrice = foreign
    ? extractForeignPrice(cleanTitle.text, cleanDesc.text, region)
    : undefined;
  const defects = detectDefects(`${cleanTitle.text}\n${cleanDesc.text}`, region);
  const freshness = input.url
    ? evaluateFreshness({
        source: input.source,
        url: canonicalUrl,
        title: cleanTitle.text,
        description: cleanDesc.text,
      })
    : {
        freshnessStatus: "unknown" as const,
        availabilityStatus: "unknown" as const,
        ageDays: null,
      };
  const patterns = Array.from(
    new Set([...cleanTitle.trust.injectionPatterns, ...cleanDesc.trust.injectionPatterns]),
  );

  return {
    id:
      input.id ??
      deterministicListingId(input.source, safeUrl ?? `${cleanTitle.text}:${cleanDesc.text}`),
    source: input.source,
    title: cleanTitle.text || "(No title)",
    priceTL: foreign ? null : price.priceTL,
    ...(originalPrice ? { originalPrice } : {}),
    city: input.city ?? (foreign ? null : extractCity(cleanTitle.text, cleanDesc.text)),
    imageUrl: null,
    url: canonicalUrl,
    canonicalUrl,
    description: cleanDesc.text,
    hasDefect: defects.hasDefect,
    matchedDefectTerms: defects.matchedTerms,
    hasWarning: defects.hasWarning,
    matchedWarningTerms: defects.warningTerms,
    negatedDefectTerms: defects.negatedTerms,
    defectSeverity: defects.severity,
    conditionGrade: defects.conditionGrade,
    priceConfidence: foreign ? (originalPrice ? 0.55 : 0) : price.confidence,
    priceSource: foreign ? "none" : price.source,
    matchScore: 1,
    matchedTokens: [],
    freshnessStatus: freshness.freshnessStatus,
    availabilityStatus: freshness.availabilityStatus,
    ageDays: freshness.ageDays,
    trust: {
      trustLevel: "untrusted_external",
      sanitized: true,
      injectionDetected: patterns.length > 0,
      injectionPatterns: patterns,
    },
    fetchedAt: new Date().toISOString(),
    evidence: { provider: "user_input", inputType: "provided_text", inventoryVerified: false },
  };
}

function tokensEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export interface ApiHandlerOptions {
  productFeedImportToken?: string;
  productFeedFile?: string;
  productFeedStore?: ReturnType<typeof createProductFeedStore>;
  openPrices?: Pick<OpenPricesProvider, "lookup">;
  frFuel?: Pick<FrenchFuelProvider, "lookup">;
  engine?: MarketplaceSearchEngine;
  tracker?: PriceTracker;
  provider?: SearchProvider;
  apiToken?: string;
  corsOrigin?: string;
  rateLimitPerSecond?: number;
  rateLimitBurst?: number;
  publicBaseUrl?: string;
}

const MAX_BODY_BYTES = 512 * 1024;

/**
 * Creates a Web-Standard Fetch handler implementing the UcuzuBul REST API.
 */
export function createUcuzuBulApiHandler(options?: ApiHandlerOptions) {
  const engine =
    options?.engine ??
    new MarketplaceSearchEngine(options?.provider ? { provider: options.provider } : undefined);
  const tracker = options?.tracker ?? new PriceTracker();
  const openPrices = options?.openPrices ?? new OpenPricesProvider();
  const frFuel = options?.frFuel ?? new FrenchFuelProvider();
  const apiToken = options?.apiToken ?? process.env.UCUZUBUL_API_TOKEN;
  const officialOffers = createOfficialOffersService({ apiToken });
  const feedStore =
    options?.productFeedStore ??
    createProductFeedStore(options?.productFeedFile ?? process.env.UCUZUBUL_PRODUCT_FEED_FILE);
  const feedImportToken =
    options?.productFeedImportToken ?? process.env.UCUZUBUL_PRODUCT_FEED_IMPORT_TOKEN ?? "";
  const corsOrigin = options?.corsOrigin ?? process.env.UCUZUBUL_CORS_ORIGIN ?? "";
  const rateLimiter = new TokenBucketRateLimiter({
    capacity: options?.rateLimitBurst ?? 60,
    refillPerSecond: options?.rateLimitPerSecond ?? 20,
  });

  const baseHeaders = (): Record<string, string> => ({
    "content-type": "application/json; charset=utf-8",
    ...(corsOrigin && corsOrigin !== "*"
      ? { "access-control-allow-origin": corsOrigin, vary: "Origin" }
      : {}),
    "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
    "access-control-allow-headers": "Content-Type, Authorization, X-Product-Feed-Import-Token",
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    "cache-control": "no-store",
  });

  const json = (status: number, body: unknown, extraHeaders?: Record<string, string>) =>
    new Response(JSON.stringify(body, null, 2), {
      status,
      headers: { ...baseHeaders(), ...extraHeaders },
    });

  async function parseBody<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
    const reader = req.body?.getReader();
    const chunks: Uint8Array[] = [];
    let total = 0;
    if (reader) {
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          total += value.byteLength;
          if (total > MAX_BODY_BYTES) {
            await reader.cancel().catch(() => undefined);
            throw new UcuzuBulError("INVALID_INPUT", "Request body exceeds 512KB limit.", {
              statusCode: 413,
            });
          }
          chunks.push(value);
        }
      } finally {
        reader.releaseLock();
      }
    }
    const raw = Buffer.concat(chunks).toString("utf-8");
    let parsedJson: unknown;
    try {
      parsedJson = raw ? JSON.parse(raw) : {};
    } catch {
      throw new UcuzuBulError("INVALID_INPUT", "Malformed JSON request body.");
    }
    const result = schema.safeParse(parsedJson);
    if (!result.success) {
      throw new UcuzuBulError(
        "INVALID_INPUT",
        result.error.issues.map((i) => `${i.path.join(".") || "body"}: ${i.message}`).join("; "),
      );
    }
    return result.data;
  }

  return async function handleRequest(req: Request): Promise<Response> {
    const originHeader = req.headers.get("origin");
    if (originHeader && (corsOrigin === "*" || originHeader !== corsOrigin)) {
      return json(403, { error: true, code: "FORBIDDEN", message: "Origin not allowed." });
    }
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: baseHeaders() });
    }

    const url = new URL(req.url);
    const path = url.pathname.replace(/\/+$/, "") || "/";

    try {
      // Shared budget: never trust client-supplied forwarding headers.
      await rateLimiter.acquire("api-global", 250);

      // Public metadata routes
      if (path === "/health" && req.method === "GET") {
        return json(200, {
          status: "ok",
          service: "ucuzubul-api",
          provider: engine.getProviderName(),
          cache: engine.getCacheStats(),
          timestamp: new Date().toISOString(),
        });
      }

      if (path === "/openapi.json" && req.method === "GET") {
        const origin = options?.publicBaseUrl ?? `${url.protocol}//${url.host}`;
        return json(200, buildOpenApiSpec(origin));
      }

      // Optional Bearer token authentication for /v1/*
      if (apiToken && apiToken.trim()) {
        const auth = req.headers.get("authorization") ?? "";
        const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
        if (!token || !tokensEqual(token, apiToken.trim())) {
          return json(401, {
            error: true,
            code: "UNAUTHORIZED",
            message: "Valid Bearer token required.",
          });
        }
      }

      if (path === "/v1/products/official-offers" && req.method === "POST") {
        const result = await officialOffers(await parseBody(req, OfficialOfferSearchSchema));
        return json(result.status, result.body);
      }
      if (
        path === "/v1/product-feeds/import" ||
        path === "/v1/product-feeds/search" ||
        path === "/v1/product-feeds/forget"
      ) {
        if (!apiToken?.trim())
          return json(403, {
            error: true,
            code: "FORBIDDEN",
            message: "Feed storage requires API authentication.",
          });
        if ((path.endsWith("/import") || path.endsWith("/forget")) && req.method === "POST") {
          if (
            !feedImportToken ||
            feedImportToken === apiToken.trim() ||
            !validFeedImportToken(req.headers.get("x-product-feed-import-token"), feedImportToken)
          ) {
            return json(403, {
              error: true,
              code: "FORBIDDEN",
              message: "Separate feed import token required.",
            });
          }
          if (path.endsWith("/forget")) {
            const { source } = await parseBody(req, ProductFeedForgetSchema);
            return json(200, await feedStore.forget(source));
          }
          return json(201, await feedStore.import(await parseBody(req, ProductFeedImportSchema)));
        }
        if (path.endsWith("/search") && req.method === "GET")
          return json(200, await feedStore.search(url.searchParams));
        return json(405, {
          error: true,
          code: "METHOD_NOT_ALLOWED",
          message: "Unsupported feed route method.",
        });
      }
      if (path === "/v1/products/fuel-prices" && req.method === "POST") {
        const body = await parseBody(
          req,
          z.object({
            postcode: z
              .string()
              .trim()
              .regex(/^\d{5}$/),
            fuel: z.enum(["gazole", "sp95", "sp98", "e10", "e85", "gplc"]),
          }),
        );
        try {
          return json(200, {
            ...(await frFuel.lookup(body.postcode, body.fuel)),
            inventoryVerified: false,
          });
        } catch (error) {
          if (error instanceof RangeError)
            throw new UcuzuBulError("INVALID_INPUT", "Invalid French postcode or fuel.");
          return json(503, {
            status: "unavailable",
            provider: "fr-government-fuel",
            inventoryVerified: false,
          });
        }
      }
      if (path === "/v1/products/observed-prices" && req.method === "POST") {
        const body = await parseBody(
          req,
          z.object({
            barcode: z
              .string()
              .trim()
              .regex(/^(?:\d{8}|\d{12,14})$/),
            country: z
              .string()
              .regex(/^[A-Za-z]{2}$/)
              .optional(),
          }),
        );
        try {
          return json(200, {
            ...(await openPrices.lookup(body.barcode, body.country)),
            inventoryVerified: false,
          });
        } catch (error) {
          if (error instanceof RangeError)
            throw new UcuzuBulError("INVALID_INPUT", "Invalid barcode or country.");
          return json(503, {
            status: "unavailable",
            provider: "open-prices",
            inventoryVerified: false,
          });
        }
      }
      if (path === "/v1/products/json-ld" && req.method === "POST") {
        const { html } = await parseBody(req, z.object({ html: z.string().min(1).max(240_000) }));
        return json(200, {
          inputType: "provided_html",
          inventoryVerified: false,
          products: parseProductJsonLd(html),
        });
      }
      if (path === "/v1/listings/local-ai" && req.method === "POST") {
        const body = await parseBody(
          req,
          z.object({
            title: z.string().trim().min(1).max(300),
            description: z.string().max(1200),
            target: z.enum(["tr", "en"]),
          }),
        );
        const analysis = await analyzeListingLocally(body, body.target);
        return analysis
          ? json(200, { analysis, inventoryVerified: false })
          : json(503, { status: "unavailable", model: "gemma4:12b" });
      }
      if (path === "/v1/commerce/marketplaces" && req.method === "POST") {
        const body = await parseBody(req, DiscoverySchema);
        return json(200, {
          country: body.country,
          candidates: discoverMarketplaces(body.country),
          publicPriceFeeds:
            body.country === "FR"
              ? [
                  {
                    provider: "fr-government-fuel",
                    sector: "fuel",
                    requiresProviderApiKey: false,
                    endpoint: "/v1/products/fuel-prices",
                    inventoryVerified: false,
                  },
                ]
              : [],
        });
      }
      if (path === "/v1/commerce/landed-cost" && req.method === "POST") {
        const body = await parseBody(req, LandedCostSchema);
        return json(200, {
          ...estimateLandedCost(body),
          evidenceBasis: "caller_supplied_not_independently_verified",
        });
      }
      if (path === "/v1/commerce/compare-conditions" && req.method === "POST") {
        const body = await parseBody(req, ConditionCompareSchema);
        return json(200, {
          ...compareNewAndUsed(body.modelKey, body.currency, body.offers),
          evidenceBasis: "caller_supplied_not_independently_verified",
        });
      }

      if (path === "/v1/search" && req.method === "POST") {
        const body = await parseBody(req, SearchSchema);
        if (
          body.minPriceTL !== undefined &&
          body.maxPriceTL !== undefined &&
          body.minPriceTL > body.maxPriceTL
        ) {
          throw new UcuzuBulError("INVALID_INPUT", "Minimum price must not exceed maximum price.");
        }
        const searchRes = await engine.search({
          query: body.query,
          country: body.country,
          sources: body.sources,
          limitPerSource: body.limitPerSource,
          maxApiCalls: body.maxApiCalls,
          useCache: body.useCache,
          verifyFreshness: body.verifyFreshness,
        });
        if (
          searchRes.country !== "TR" &&
          (body.minPriceTL !== undefined || body.maxPriceTL !== undefined || body.city)
        )
          throw new UcuzuBulError(
            "INVALID_INPUT",
            "TRY price and Turkish city filters require country TR.",
          );
        let listings = searchRes.results.flatMap((r) => r.listings);
        if (body.mode === "safe") listings = listings.filter((l) => !l.hasDefect);
        if (body.minPriceTL !== undefined) {
          listings = listings.filter((l) => l.priceTL !== null && l.priceTL >= body.minPriceTL!);
        }
        if (body.maxPriceTL !== undefined) {
          listings = listings.filter((l) => l.priceTL !== null && l.priceTL <= body.maxPriceTL!);
        }
        if (body.city) {
          const targetCity = foldTurkish(body.city);
          listings = listings.filter((l) => foldTurkish(l.city ?? "").includes(targetCity));
        }
        listings.sort(
          (a, b) =>
            (regionalPrice(a, (searchRes.country ?? "TR") as Region) ?? Number.POSITIVE_INFINITY) -
            (regionalPrice(b, (searchRes.country ?? "TR") as Region) ?? Number.POSITIVE_INFINITY),
        );
        const marketEstimate = estimateMarketValue(listings, { query: body.query });
        return json(200, {
          query: searchRes.query,
          country: searchRes.country,
          status: searchRes.status,
          mode: body.mode,
          totalCount: listings.length,
          listings,
          marketEstimate,
          telemetry: searchRes.telemetry,
          sourceErrors: searchRes.results
            .filter((r) => r.error)
            .map((r) => ({ source: r.source, errorCode: r.errorCode, error: r.error })),
          fetchedAt: searchRes.fetchedAt,
        });
      }

      if (path === "/v1/compare" && req.method === "POST") {
        const body = await parseBody(req, CompareSchema);
        const searchRes = await engine.search({
          query: body.query,
          sources: body.sources,
          limitPerSource: body.limitPerSource,
          maxApiCalls: body.maxApiCalls,
          useCache: body.useCache,
        });
        return json(200, {
          ...compareMarketplacePrices(searchRes),
          status: searchRes.status,
          telemetry: searchRes.telemetry,
        });
      }

      if (path === "/v1/listings/analyze" && req.method === "POST") {
        const body = await parseBody(req, AnalyzeSchema);
        let marketContextListings: Listing[] | undefined;
        if (body.compareToMarket && (body.query || body.title)) {
          const bench = await engine.search({
            query: body.query ?? body.title!.slice(0, 80),
            limitPerSource: 10,
            useCache: true,
          });
          marketContextListings = bench.results.flatMap((r) => r.listings);
        }
        const analyzed = await analyzeListing(
          {
            url: body.url,
            source: body.source,
            title: body.title,
            description: body.description,
            priceTL: body.priceTL,
            city: body.city,
            query: body.query,
            verifyAvailability: body.verifyAvailability,
            marketContextListings,
          },
          options?.provider ?? engine.getProvider(),
        );
        return json(200, analyzed);
      }

      if (path === "/v1/defects/detect" && req.method === "POST") {
        const body = await parseBody(req, DefectSchema);
        const clean = sanitizeUntrustedText(body.text, 5000);
        return json(200, {
          ...detectDefects(clean.text),
          trust: clean.trust,
        });
      }

      if (path === "/v1/market-value" && req.method === "POST") {
        const body = await parseBody(req, MarketValueSchema);
        let listings: Listing[];
        if (body.listings && body.listings.length > 0) {
          listings = body.listings.map(hydrateListing);
        } else {
          const res = await engine.search({
            query: body.query,
            sources: body.sources,
            limitPerSource: body.limitPerSource,
            useCache: true,
          });
          listings = res.results.flatMap((r) => r.listings);
        }
        return json(
          200,
          estimateMarketValue(listings, {
            query: body.query,
            includeDefective: body.includeDefective,
          }),
        );
      }

      if (path === "/v1/deal-score" && req.method === "POST") {
        const body = await parseBody(req, DealScoreSchema);
        const target = hydrateListing(body.listing);
        let benchmark: Listing[];
        if (body.benchmarkListings && body.benchmarkListings.length > 0) {
          benchmark = body.benchmarkListings.map(hydrateListing);
        } else {
          const res = await engine.search({
            query: body.query ?? target.title.slice(0, 80),
            sources: body.sources,
            limitPerSource: 10,
            useCache: true,
          });
          benchmark = res.results.flatMap((r) => r.listings);
        }
        const marketEstimate = estimateMarketValue(benchmark, {
          query: body.query ?? "",
        });
        const risk = assessListingRisk(target, marketEstimate);
        const deal = calculateDealScore(target, marketEstimate, risk);
        return json(200, { deal, risk, marketEstimate });
      }

      if (path === "/v1/risk/assess" && req.method === "POST") {
        const body = await parseBody(req, RiskSchema);
        const target = hydrateListing(body.listing);
        let marketEstimate;
        if (body.benchmarkListings && body.benchmarkListings.length > 0) {
          marketEstimate = estimateMarketValue(body.benchmarkListings.map(hydrateListing), {
            query: body.query ?? "",
          });
        } else if (body.query) {
          const res = await engine.search({
            query: body.query,
            limitPerSource: 10,
            useCache: true,
          });
          marketEstimate = estimateMarketValue(
            res.results.flatMap((r) => r.listings),
            { query: body.query },
          );
        }
        return json(200, {
          ...assessListingRisk(target, marketEstimate),
          listing: target,
          ...(marketEstimate ? { marketEstimate } : {}),
        });
      }

      if (path === "/v1/alternatives" && req.method === "POST") {
        const body = await parseBody(req, AlternativesSchema);
        let pool: Listing[];
        if (body.listings && body.listings.length > 0) {
          pool = body.listings.map(hydrateListing);
        } else {
          const res = await engine.search({
            query: body.query,
            sources: body.sources,
            limitPerSource: 15,
            useCache: true,
          });
          pool = res.results.flatMap((r) => r.listings);
        }
        return json(
          200,
          findCleanAlternatives(pool, body.query, {
            targetUrl: body.targetUrl,
            maxPriceTL: body.maxPriceTL,
            preferredCity: body.preferredCity,
            excludeSources: body.excludeSources,
            limit: body.limit,
          }),
        );
      }

      if (path === "/v1/tracker" && req.method === "GET") {
        const watches = await tracker.list();
        return json(200, { count: watches.length, watches });
      }

      if (path === "/v1/tracker" && req.method === "POST") {
        const body = await parseBody(req, TrackerSchema);
        switch (body.action) {
          case "watch": {
            const q = body.query ?? body.idOrQuery;
            if (!q)
              throw new UcuzuBulError("INVALID_INPUT", "query is required for action='watch'.");
            const watch = await tracker.watch({
              query: q,
              sources: body.sources as MarketplaceSource[] | undefined,
              targetPriceTL: body.targetPriceTL,
              city: body.city,
            });
            return json(200, { action: "watch", watch });
          }
          case "check": {
            const key = body.idOrQuery ?? body.query;
            if (!key)
              throw new UcuzuBulError("INVALID_INPUT", "idOrQuery is required for action='check'.");
            return json(200, { action: "check", ...(await tracker.check(key, engine)) });
          }
          case "list": {
            const watches = await tracker.list();
            return json(200, { action: "list", count: watches.length, watches });
          }
          case "history": {
            const key = body.idOrQuery ?? body.query;
            if (!key)
              throw new UcuzuBulError(
                "INVALID_INPUT",
                "idOrQuery is required for action='history'.",
              );
            return json(200, { action: "history", watch: await tracker.history(key) });
          }
          case "remove": {
            const key = body.idOrQuery ?? body.query;
            if (!key)
              throw new UcuzuBulError(
                "INVALID_INPUT",
                "idOrQuery is required for action='remove'.",
              );
            return json(200, { action: "remove", ...(await tracker.remove(key)) });
          }
        }
      }

      if (path.startsWith("/v1/tracker/") && req.method === "DELETE") {
        let id: string;
        try {
          id = decodeURIComponent(path.slice("/v1/tracker/".length));
        } catch {
          throw new UcuzuBulError("INVALID_INPUT", "Malformed watch ID.");
        }
        if (!id) throw new UcuzuBulError("INVALID_INPUT", "Watch ID is required.");
        return json(200, await tracker.remove(id));
      }

      return json(404, {
        error: true,
        code: "NOT_FOUND",
        message: `Route not found: ${req.method} ${path}`,
      });
    } catch (error) {
      const safe = toSafeError(error);
      const status =
        error instanceof UcuzuBulError
          ? error.statusCode
          : safe.code === "RATE_LIMITED"
            ? 429
            : safe.code === "TIMEOUT"
              ? 504
              : 500;
      return json(
        status,
        { error: true, code: safe.code, message: safe.message, retryable: safe.retryable },
        status === 429 ? { "retry-after": "2" } : undefined,
      );
    }
  };
}
