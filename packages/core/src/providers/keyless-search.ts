import { sourceRegion } from "../regions.js";
import { toSafeError } from "../security/secrets.js";
import {
  SOURCE_DOMAIN,
  ALL_MARKETPLACE_SOURCES,
  UcuzuBulError,
  type MarketplaceSource,
} from "../types.js";
import type { ProviderSearchParams, RawSearchDocument, SearchProvider } from "./search-provider.js";
import { SearXngSearchProvider, SelfHostedFirecrawlSearchProvider } from "./self-hosted-search.js";

export type KeylessRoute = {
  provider: SearchProvider;
  sources: readonly MarketplaceSource[];
};

/** Routing is restricted to this reviewed registry, not user-supplied URLs or credentials. */
function marketplace(params: ProviderSearchParams): MarketplaceSource | undefined {
  const host = /^site:([a-z0-9.-]+)\s/i.exec(params.query)?.[1]?.toLowerCase();
  return ALL_MARKETPLACE_SOURCES.find(
    (source) => SOURCE_DOMAIN[source] === host && sourceRegion(source) === params.country,
  );
}

export class KeylessSearchProvider implements SearchProvider {
  readonly name = "keyless_fallback";
  constructor(private readonly routes: readonly KeylessRoute[]) {}

  async search(params: ProviderSearchParams): Promise<RawSearchDocument[]> {
    const requested = marketplace(params);
    const candidates = this.routes.filter((r) => requested && r.sources.includes(requested));
    if (!candidates.length) {
      throw new UcuzuBulError("BLOCKED_URL", "No approved keyless provider for this marketplace.", {
        retryable: false,
      });
    }
    let lastError: unknown;
    for (const [index, route] of candidates.entries()) {
      params.signal?.throwIfAborted();
      if (index > 0 && !params.reserveAdditionalRequest?.()) break;
      try {
        const results = await route.provider.search(params);
        return results.map((doc) => ({
          ...doc,
          retrieval: { provider: route.provider.name, inputType: "index_lead" },
        }));
      } catch (error) {
        lastError = error;
        const safe = toSafeError(error);
        if (!safe.retryable || (safe.code !== "TIMEOUT" && safe.code !== "UPSTREAM_UNAVAILABLE"))
          break;
      }
    }
    const safe = toSafeError(lastError);
    throw new UcuzuBulError(safe.code, "Approved keyless search did not complete.", {
      retryable: false,
    });
  }
}

function approved(input?: string): MarketplaceSource[] {
  const values = new Set(
    input
      ?.split(",")
      .map((value) => value.trim())
      .filter(Boolean),
  );
  if ([...values].some((value) => !ALL_MARKETPLACE_SOURCES.includes(value as MarketplaceSource))) {
    throw new UcuzuBulError("INVALID_INPUT", "Invalid keyless marketplace approval configuration.");
  }
  return ALL_MARKETPLACE_SOURCES.filter((source) => values.has(source));
}

export function createKeylessSearchProvider(
  env: NodeJS.ProcessEnv = process.env,
): KeylessSearchProvider {
  const routes: KeylessRoute[] = [];
  const sear = approved(env.UCUZUBUL_SEARXNG_APPROVED_SOURCES);
  const fire = approved(env.UCUZUBUL_LOCAL_FIRECRAWL_APPROVED_SOURCES);
  if (env.UCUZUBUL_SEARXNG_URL && sear.length) {
    routes.push({
      provider: new SearXngSearchProvider({
        endpoint: env.UCUZUBUL_SEARXNG_URL,
        allowedDomains: sear.map((source) => SOURCE_DOMAIN[source]),
        timeoutMs: 3200,
      }),
      sources: sear,
    });
  }
  if (env.UCUZUBUL_LOCAL_FIRECRAWL_URL && fire.length) {
    routes.push({
      provider: new SelfHostedFirecrawlSearchProvider({
        endpoint: env.UCUZUBUL_LOCAL_FIRECRAWL_URL,
        allowedDomains: fire.map((source) => SOURCE_DOMAIN[source]),
        timeoutMs: 5000,
      }),
      sources: fire,
    });
  }
  return new KeylessSearchProvider(routes);
}
