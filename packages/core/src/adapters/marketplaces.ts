import { sourceRegion } from "../regions.js";
import { isListingDetailUrl } from "../intelligence/freshness.js";
import type { RawSearchDocument, SearchProvider } from "../providers/search-provider.js";
import { SOURCE_DOMAIN, SOURCE_LABEL, type MarketplaceSource } from "../types.js";
import type { AdapterCapabilities, MarketplaceAdapter, QueryPlan } from "./base.js";

function sanitizeQueryForSearchOperator(query: string): string {
  return query
    .replace(/["'()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

class StandardSearchMarketplaceAdapter implements MarketplaceAdapter {
  readonly source: MarketplaceSource;
  readonly label: string;
  readonly domain: string;
  readonly capabilities: AdapterCapabilities = {
    search: true,
    listingDetails: true,
    officialApi: false,
    requiresSearchProvider: true,
  };
  private readonly primaryModifiers: string;
  private readonly fallbackModifiers: string[];

  constructor(
    source: MarketplaceSource,
    options?: { primaryModifiers?: string; fallbackModifiers?: string[] },
  ) {
    this.source = source;
    this.label = SOURCE_LABEL[source];
    this.domain = SOURCE_DOMAIN[source];
    this.primaryModifiers = options?.primaryModifiers ?? '(TL OR fiyat OR satılık OR "ikinci el")';
    this.fallbackModifiers = options?.fallbackModifiers ?? ["temiz OR kutulu OR faturalı"];
  }

  buildQueryPlan(query: string, limit: number): QueryPlan {
    const clean = sanitizeQueryForSearchOperator(query);
    const perQueryLimit = Math.min(35, Math.max(10, limit));
    return {
      primaryQuery: `site:${this.domain} "${clean}" ${this.primaryModifiers}`,
      fallbackQueries: this.fallbackModifiers.map((mod) => `site:${this.domain} "${clean}" ${mod}`),
      perQueryLimit,
    };
  }

  isListingUrl(url: string): boolean {
    return isListingDetailUrl(this.source, url);
  }

  async fetchPrimary(
    provider: SearchProvider,
    queryPlan: QueryPlan,
    signal?: AbortSignal,
  ): Promise<RawSearchDocument[]> {
    return provider.search({
      query: queryPlan.primaryQuery,
      limit: queryPlan.perQueryLimit,
      country: sourceRegion(this.source),
      signal,
    });
  }

  async fetchFallback(
    provider: SearchProvider,
    queryPlan: QueryPlan,
    index: number,
    signal?: AbortSignal,
  ): Promise<RawSearchDocument[]> {
    const fallbackQuery = queryPlan.fallbackQueries[index];
    if (!fallbackQuery) return [];
    return provider.search({
      query: fallbackQuery,
      limit: queryPlan.perQueryLimit,
      country: sourceRegion(this.source),
      signal,
    });
  }
}

export class SahibindenAdapter extends StandardSearchMarketplaceAdapter {
  constructor() {
    super("sahibinden", {
      primaryModifiers: '(TL OR fiyat OR "ikinci el" OR satılık)',
      fallbackModifiers: ["temiz OR kutulu OR faturalı"],
    });
  }
}

export class DolapAdapter extends StandardSearchMarketplaceAdapter {
  constructor() {
    super("dolap", {
      primaryModifiers: "(TL OR fiyat OR az kullanılmış OR temiz)",
      fallbackModifiers: ["kutulu OR orijinal"],
    });
  }
}

export class LetgoAdapter extends StandardSearchMarketplaceAdapter {
  constructor() {
    super("letgo", {
      primaryModifiers: '(TL OR fiyat OR satılık OR "ikinci el")',
      fallbackModifiers: ["temiz OR sorunsuz"],
    });
  }
}

export class GardropsAdapter extends StandardSearchMarketplaceAdapter {
  constructor() {
    super("gardrops", {
      primaryModifiers: "(TL OR fiyat OR yeni gibi OR temiz)",
      fallbackModifiers: ["orijinal OR etiketli"],
    });
  }
}

export class AdapterRegistry {
  private readonly adapters = new Map<MarketplaceSource, MarketplaceAdapter>();

  constructor(initialAdapters?: MarketplaceAdapter[]) {
    const defaults = initialAdapters ?? [
      new SahibindenAdapter(),
      new DolapAdapter(),
      new LetgoAdapter(),
      new GardropsAdapter(),
      new StandardSearchMarketplaceAdapter("kleinanzeigen", {
        primaryModifiers: "(gebraucht OR Preis)",
        fallbackModifiers: [""],
      }),
      new StandardSearchMarketplaceAdapter("leboncoin", {
        primaryModifiers: "(occasion OR prix)",
        fallbackModifiers: [""],
      }),
      new StandardSearchMarketplaceAdapter("wallapop", {
        primaryModifiers: "(segunda mano OR precio)",
        fallbackModifiers: [""],
      }),
      new StandardSearchMarketplaceAdapter("subito", {
        primaryModifiers: "(usato OR prezzo)",
        fallbackModifiers: [""],
      }),
      new StandardSearchMarketplaceAdapter("marktplaats", {
        primaryModifiers: "(tweedehands OR prijs)",
        fallbackModifiers: [""],
      }),
      new StandardSearchMarketplaceAdapter("ebay_uk", {
        primaryModifiers: "(used OR pre-owned)",
        fallbackModifiers: [""],
      }),
      new StandardSearchMarketplaceAdapter("gumtree", {
        primaryModifiers: "(used OR price)",
        fallbackModifiers: [""],
      }),
      new StandardSearchMarketplaceAdapter("ebay_us", {
        primaryModifiers: "(used OR pre-owned)",
        fallbackModifiers: [""],
      }),
      new StandardSearchMarketplaceAdapter("mercari_us", {
        primaryModifiers: "(used OR price)",
        fallbackModifiers: [""],
      }),
    ];
    for (const adapter of defaults) {
      this.register(adapter);
    }
  }

  register(adapter: MarketplaceAdapter): void {
    this.adapters.set(adapter.source, adapter);
  }

  get(source: MarketplaceSource): MarketplaceAdapter | undefined {
    return this.adapters.get(source);
  }

  list(): MarketplaceAdapter[] {
    return Array.from(this.adapters.values());
  }
}
