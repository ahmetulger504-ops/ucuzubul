import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import {
  ALL_MARKETPLACE_SOURCES,
  CatalogSearchProvider,
  LOCAL_LISTING_MODEL,
  MarketplaceSearchEngine,
  SOURCE_DOMAIN,
  analyzeListing,
  analyzeListingLocally,
  compareNewAndUsed,
  discoverMarketplaces,
  isListingDetailUrl,
  regionSources,
  sanitizeExternalUrl,
  sanitizeUntrustedText,
  translateListingLocally,
  type ComparisonOffer,
  type MarketplaceSource,
  type PriceTracker,
  type Region,
  type SearchResponse,
} from "@ucuzubul/core";
import {
  UCUZUBUL_CHATGPT_WIDGET_META,
  UCUZUBUL_CHATGPT_WIDGET_URI,
  widgetResource,
} from "./chatgpt-widget.js";

import {
  externalDescriptions,
  externalSchemas,
  runExternal,
  type ExternalTool,
} from "./external-listings.js";

const Country = z.enum(["TR", "DE", "FR", "ES", "IT", "NL", "GB", "US"]);
const Market = z.enum(ALL_MARKETPLACE_SOURCES);
const Money = z.enum(["TRY", "EUR", "USD", "GBP"]);
const Target = z.enum(["tr", "en"]);
const Url = z.string().trim().max(2048).url();
const Text = {
  title: z.string().trim().min(1).max(300),
  description: z.string().max(1200).default(""),
};
const Evidence = z.object({ source: z.string().trim().min(1).max(200), observedOn: z.iso.date() });
const Offer = z.object({
  id: z.string().trim().min(1).max(120),
  modelKey: z.string().trim().min(1).max(150),
  condition: z.enum(["new", "used", "refurbished", "unknown"]),
  provenance: z.enum(["authorized_catalog", "verified_manual", "unverified"]),
  exactModelEvidence: Evidence,
  conditionEvidence: Evidence,
  price: Evidence.extend({ currency: Money, minor: z.number().int().positive().max(1e12) }),
});
const annotations = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false,
};
type SnapshotSearch = {
  query: string;
  country: Region;
  sources: MarketplaceSource[];
  limit: number;
};
export interface ChatGptMcpDependencies {
  catalogFile?: string;
  tracker?: Pick<PriceTracker, "history">;
  /** Implementation must read already approved observations. It must not contact live paid sources. */
  readSearch?: (input: SnapshotSearch) => Promise<SearchResponse>;
  enableLocalGemma?: boolean;
}

function result(payload: Record<string, unknown>): CallToolResult {
  const data = {
    ...payload,
    firecrawlRequests: 0,
    inventoryVerified: false,
    priceFreshnessVerified: false,
  };
  return { content: [{ type: "text", text: JSON.stringify(data) }], structuredContent: data };
}

function clean(value: string, limit: number): string {
  const safe = sanitizeUntrustedText(value, limit);
  return safe.trust.injectionDetected ? "" : safe.text;
}

function listingUrl(url: string, source?: MarketplaceSource) {
  for (const candidate of source ? [source] : ALL_MARKETPLACE_SOURCES) {
    const safe = sanitizeExternalUrl(url, [SOURCE_DOMAIN[candidate]]);
    if (safe && isListingDetailUrl(candidate, safe)) return { url: safe, source: candidate };
  }
  return null;
}

function quote(offer: ComparisonOffer | null) {
  return (
    offer && {
      id: clean(offer.id, 120),
      condition: offer.condition,
      price: {
        minor: offer.price.minor,
        currency: offer.price.currency,
        observedOn: offer.price.observedOn,
      },
      modelObservedOn: offer.exactModelEvidence.observedOn,
      conditionObservedOn: offer.conditionEvidence.observedOn,
    }
  );
}

export function createUcuzuBulChatGptMcpServer(deps: ChatGptMcpDependencies = {}): McpServer {
  const server = new McpServer({ name: "ucuzubul-chatgpt-readonly", version: "0.3.0-rc.2" });
  server.registerResource(
    "ucuzubul-chatgpt-listings",
    UCUZUBUL_CHATGPT_WIDGET_URI,
    { title: "UcuzuBul listing results", mimeType: widgetResource().mimeType },
    async () => ({ contents: [widgetResource()] }),
  );
  for (const name of Object.keys(externalSchemas) as ExternalTool[]) {
    if (name === "translate_listing") continue;
    server.registerTool(
      name,
      {
        description: externalDescriptions[name],
        inputSchema: externalSchemas[name].shape,
        annotations,
        ...(name === "compare_external_listings" || name === "rank_listings"
          ? { _meta: UCUZUBUL_CHATGPT_WIDGET_META }
          : {}),
      },
      (args: unknown) => result(runExternal(name, args)),
    );
  }
  const file = deps.catalogFile ?? process.env.UCUZUBUL_CATALOG_FILE;
  const catalog = file?.trim() ? new CatalogSearchProvider(file) : undefined;
  const engine = catalog
    ? new MarketplaceSearchEngine({ provider: catalog, maxRetries: 0 })
    : undefined;
  // Never instantiate the default engine: it can resolve to Firecrawl.
  const read =
    deps.readSearch ??
    (engine
      ? (input: SnapshotSearch) =>
          engine.search({
            query: input.query,
            country: input.country,
            sources: input.sources,
            limitPerSource: input.limit,
            maxApiCalls: input.sources.length,
            verifyFreshness: false,
            useCache: true,
          })
      : undefined);
  const dataMode = deps.readSearch
    ? "approved_recorded_observations"
    : catalog
      ? "operator_supplied_local_catalog"
      : "unconfigured";
  const gemma = deps.enableLocalGemma ?? process.env.UCUZUBUL_CHATGPT_LOCAL_GEMMA === "1";
  let latest: {
    status: string;
    sources: { source: string; status: string; count: number }[];
  } | null = null;

  server.registerTool(
    "search_products",
    {
      title: "Search products",
      description:
        "Search approved saved or local catalog observations. No live scraping or Firecrawl.",
      inputSchema: {
        query: z.string().trim().min(2).max(120),
        country: Country.default("TR"),
        sources: z.array(Market).min(1).max(4).optional(),
        limit: z.number().int().min(1).max(20).default(10),
      },
      annotations,
      _meta: UCUZUBUL_CHATGPT_WIDGET_META,
    },
    async ({ query, country, sources, limit }) => {
      const trimmed = clean(query, 120);
      const allowed = regionSources(country);
      const selected = [...new Set(sources ?? allowed)];
      const base = {
        query: trimmed,
        country,
        dataMode,
        origin: "ucuzubul_provider",
        listings: [],
        totalCount: 0,
      };
      if (!trimmed || selected.some((source) => !allowed.includes(source))) {
        return result({ ...base, sources: [], status: "invalid_input" });
      }
      if (!read) {
        latest = {
          status: "unavailable",
          sources: selected.map((source) => ({ source, status: "unconfigured", count: 0 })),
        };
        return result({ ...base, ...latest });
      }
      try {
        const snapshot = await read({
          query: trimmed,
          country,
          sources: selected,
          limit: Math.max(limit, 3),
        });
        const listings: Record<string, unknown>[] = [];
        const seen = new Set<string>();
        const sourceStates: { source: string; status: string; count: number }[] = [];
        for (const run of snapshot.results) {
          if (!selected.includes(run.source)) continue;
          let count = 0;
          for (const item of run.listings) {
            const safe = listingUrl(item.url, run.source);
            const title = clean(item.title, 260);
            if (
              !safe ||
              !title ||
              item.variantMismatch ||
              item.mismatchReasons?.length ||
              item.trust.injectionDetected ||
              seen.has(safe.url) ||
              listings.length >= limit
            )
              continue;
            seen.add(safe.url);
            const price =
              item.originalPrice ??
              (country === "TR" && item.priceTL != null
                ? { amount: item.priceTL, currency: "TRY" }
                : null);
            listings.push({
              id: clean(item.id, 120),
              source: run.source,
              title,
              url: safe.url,
              price:
                price &&
                Number.isFinite(price.amount) &&
                price.amount > 0 &&
                Money.safeParse(price.currency).success
                  ? price
                  : null,
              condition: "unknown",
              availabilityStatus: "unverified",
              observedAt: null,
              provenance: dataMode,
              origin: "ucuzubul_provider",
              inventoryVerified: false,
            });
            count++;
          }
          sourceStates.push({
            source: run.source,
            status: run.error ? "unavailable" : count ? "found" : "empty",
            count,
          });
        }
        const omitted = selected.filter(
          (source) => !sourceStates.some((state) => state.source === source),
        );
        sourceStates.push(
          ...omitted.map((source) => ({ source, status: "not_checked", count: 0 })),
        );
        const failed = sourceStates.filter((state) => state.status === "unavailable").length;
        const status =
          snapshot.status === "unavailable" || failed === selected.length
            ? "unavailable"
            : snapshot.status === "partial" || omitted.length || failed
              ? "partial"
              : listings.length
                ? "found"
                : "empty";
        latest = { status, sources: sourceStates };
        return result({ ...base, ...latest, listings, totalCount: listings.length });
      } catch {
        latest = {
          status: "unavailable",
          sources: selected.map((source) => ({ source, status: "unavailable", count: 0 })),
        };
        return result({ ...base, ...latest });
      }
    },
  );

  server.registerTool(
    "compare_products",
    {
      title: "Compare dated product price observations",
      description:
        "Compare equal-model, same-currency caller-supplied quotes; separates new, used, and refurbished.",
      inputSchema: {
        modelKey: z.string().trim().min(1).max(150),
        currency: Money,
        offers: z.array(Offer).max(60),
      },
      annotations,
    },
    ({ modelKey, currency, offers }) => {
      const today = new Date().toISOString().slice(0, 10);
      const valid = offers.filter((offer) =>
        [offer.price, offer.exactModelEvidence, offer.conditionEvidence].every(
          (item) => item.observedOn <= today && Boolean(clean(item.source, 200)),
        ),
      );
      const byId = new Map<string, Set<string>>();
      for (const offer of valid) {
        const set = byId.get(offer.id) ?? new Set<string>();
        set.add(
          JSON.stringify([
            offer.condition,
            offer.modelKey,
            offer.price.currency,
            offer.price.minor,
          ]),
        );
        byId.set(offer.id, set);
      }
      const comparable = valid.filter((offer) => byId.get(offer.id)?.size === 1);
      const { newOffer, usedOffer, differenceMinor } = compareNewAndUsed(
        modelKey,
        currency,
        comparable,
      );
      const ref = compareNewAndUsed(
        modelKey,
        currency,
        comparable
          .filter((offer) => offer.condition === "refurbished")
          .map((offer) => ({ ...offer, condition: "new" as const })),
      ).newOffer;
      return result({
        modelKey: clean(modelKey, 150),
        currency,
        status: newOffer || usedOffer || ref ? "observations" : "empty",
        newOffer: quote(newOffer),
        usedOffer: quote(usedOffer),
        refurbishedOffer: quote(ref ? { ...ref, condition: "refurbished" } : null),
        differenceMinor,
        evidenceBasis: "caller_supplied_not_independently_verified",
      });
    },
  );

  server.registerTool(
    "verify_listing",
    {
      title: "Check listing link and local evidence",
      description:
        "Validate a known marketplace URL and look for it in local catalog. Never opens the page or verifies stock.",
      inputSchema: { url: Url, source: Market.optional() },
      annotations,
    },
    async ({ url, source }) => {
      const safe = listingUrl(url, source);
      if (!safe) return result({ status: "unsupported_or_invalid_url", pageVerified: false });
      try {
        const known = await catalog?.scrape({ url: safe.url });
        return result({
          status: known ? "listed_in_local_catalog" : "recognized_url_not_live_checked",
          ...safe,
          pageVerified: false,
          provenance: known ? "operator_supplied_local_catalog" : "url_structure_only",
        });
      } catch {
        return result({ status: "local_catalog_unavailable", ...safe, pageVerified: false });
      }
    },
  );

  server.registerTool(
    "analyze_listing",
    {
      title: "Analyze supplied listing text",
      description:
        "Analyze seller claims and price cues from supplied text. Never opens links; optional approved local Gemma evidence.",
      inputSchema: {
        ...Text,
        source: Market.optional(),
        url: Url.optional(),
        localAi: z.boolean().default(false),
        target: Target.default("tr"),
      },
      annotations,
    },
    async ({ title, description, source, url, localAi, target }) => {
      if (url && !listingUrl(url, source)) return result({ status: "unsupported_or_invalid_url" });
      try {
        const analysis = await analyzeListing({
          title,
          description,
          source,
          url,
          verifyAvailability: false,
        });
        const localEvidence =
          gemma && localAi
            ? await analyzeListingLocally({ title, description }, target, { enabled: true })
            : null;
        return result({
          status: "analyzed",
          analysis,
          condition: "unknown",
          provenance: "caller_supplied_text",
          localEvidence,
        });
      } catch {
        return result({ status: "input_not_analyzable" });
      }
    },
  );

  server.registerTool(
    "translate_listing",
    {
      title: "Translate supplied listing text locally",
      description: "Optional local Gemma translation for display only. No cloud fallback.",
      inputSchema: { ...Text, target: Target },
      annotations,
    },
    async ({ title, description, target }) => {
      const handoff = runExternal("translate_listing", { title, description, target });
      if (!gemma || handoff.status === "rejected_input") return result(handoff);
      const translation = await translateListingLocally({ title, description }, target, {
        model: LOCAL_LISTING_MODEL,
      });
      return result({
        ...handoff,
        status: translation ? "translated" : "client_translation_required",
        translation,
        original: { title: clean(title, 260), description: clean(description, 900) },
        evidenceBasis: "display_only_not_verification",
      });
    },
  );

  server.registerTool(
    "get_price_history",
    {
      title: "Read saved price history",
      description:
        "Read saved asking-price snapshots only. Does not subscribe, check prices, or fetch old transactions.",
      inputSchema: { idOrQuery: z.string().trim().min(1).max(120) },
      annotations,
    },
    async ({ idOrQuery }) => {
      if (!deps.tracker) return result({ status: "history_unconfigured", snapshots: [] });
      try {
        const watch = await deps.tracker.history(idOrQuery);
        return result({
          status: watch.snapshots.length ? "recorded_observations" : "empty",
          currency: "TRY",
          snapshots: watch.snapshots
            .slice(-30)
            .map(({ recordedAt, lowestCleanTL, medianCleanTL, cleanSampleSize }) => ({
              recordedAt,
              lowestCleanTL,
              medianCleanTL,
              cleanSampleSize,
            })),
          evidenceBasis: "saved_asking_price_snapshots",
        });
      } catch {
        return result({ status: "history_unavailable", snapshots: [] });
      }
    },
  );

  server.registerTool(
    "get_supported_marketplaces",
    {
      title: "Get configured marketplace capabilities",
      description: "List configured sources without contacting any marketplace.",
      inputSchema: { country: Country.default("TR") },
      annotations,
    },
    ({ country }) =>
      result({
        status: "configured_registry",
        country,
        marketplaces: discoverMarketplaces(country).map((market) => ({
          ...market,
          dataMode,
          canCheckLive: false,
        })),
      }),
  );

  server.registerTool(
    "get_search_diagnostics",
    {
      title: "Get read-only search diagnostics",
      description:
        "Read configuration capabilities and last result counts without running a search.",
      inputSchema: {},
      annotations,
    },
    () =>
      result({
        dataMode,
        localGemmaConfigured: gemma,
        localGemmaAvailabilityChecked: false,
        cache: engine?.getCacheStats() ?? null,
        lastSearch: latest,
        capabilities: {
          catalogConfigured: Boolean(catalog),
          recordedReaderConfigured: Boolean(deps.readSearch),
          paidProvidersEnabled: false,
          directListingRequestsEnabled: false,
        },
      }),
  );
  return server;
}
