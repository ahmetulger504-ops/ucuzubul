import type { MarketplaceSearchEngine } from "../engine/search-engine.js";
import { isComparableListing } from "../intelligence/eligibility.js";
import { assessListingRisk } from "../intelligence/risk-assessment.js";
import { foldTurkish, trLower } from "../text/turkish.js";
import { estimateMarketValue } from "../intelligence/market-value.js";
import { ALL_MARKETPLACE_SOURCES, UcuzuBulError, type MarketplaceSource } from "../types.js";

export interface PriceSnapshot {
  recordedAt: string;
  lowestCleanTL: number | null;
  medianCleanTL: number | null;
  cleanSampleSize: number;
  bestUrl: string | null;
  bestSource: MarketplaceSource | null;
  /** Historical snapshots from old versions may not have provenance. */
  provider?: string;
}

export interface WatchedItem {
  id: string;
  query: string;
  sources: MarketplaceSource[];
  targetPriceTL: number | null;
  city: string | null;
  createdAt: string;
  updatedAt: string;
  snapshots: PriceSnapshot[];
}

export interface TrackerStore {
  loadAll(): Promise<WatchedItem[]>;
  saveAll(items: WatchedItem[]): Promise<void>;
}

/**
 * In-memory TrackerStore for isolated unit tests and stateless environments.
 */
export class MemoryTrackerStore implements TrackerStore {
  private items: WatchedItem[] = [];

  async loadAll(): Promise<WatchedItem[]> {
    return structuredClone(this.items);
  }

  async saveAll(items: WatchedItem[]): Promise<void> {
    this.items = structuredClone(items);
  }
}

/**
 * Lazy Node JSON file persistence store (avoids importing node:fs in edge bundles unless used).
 */
export class JsonFileTrackerStore implements TrackerStore {
  private readonly filePath: string;

  constructor(filePath = process.env.UCUZUBUL_TRACKER_FILE ?? ".ucuzubul/price-tracker.json") {
    this.filePath = filePath;
  }

  async loadAll(): Promise<WatchedItem[]> {
    const fs = await import("node:fs/promises");
    try {
      const content = await fs.readFile(this.filePath, "utf-8");
      const parsed = JSON.parse(content);
      if (!Array.isArray(parsed)) throw new Error("Invalid tracker data");
      return parsed as WatchedItem[];
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw new UcuzuBulError(
        "INTERNAL_ERROR",
        "Tracker data could not be read; refusing to overwrite it.",
      );
    }
  }

  async saveAll(items: WatchedItem[]): Promise<void> {
    const fs = await import("node:fs/promises");
    const path = await import("node:path");
    await fs.mkdir(path.dirname(this.filePath), { recursive: true });
    const { randomUUID } = await import("node:crypto");
    const temporary = `${this.filePath}.${randomUUID()}.tmp`;
    try {
      await fs.writeFile(temporary, JSON.stringify(items, null, 2), {
        encoding: "utf-8",
        mode: 0o600,
        flag: "wx",
      });
      await fs.rename(temporary, this.filePath);
    } finally {
      await fs.rm(temporary, { force: true });
    }
  }
}

export interface TrackPriceCheckResult {
  watch: WatchedItem;
  latestSnapshot: PriceSnapshot;
  priceDeltaTL: number | null;
  targetAlertTriggered: boolean;
}

/**
 * Price watchlist and historical snapshot tracker backed by a pluggable store.
 */
export class PriceTracker {
  private readonly store: TrackerStore;
  private pending: Promise<unknown> = Promise.resolve();

  private serialize<T>(operation: () => Promise<T>): Promise<T> {
    const next = this.pending.then(operation);
    this.pending = next.catch(() => undefined);
    return next;
  }

  constructor(store?: TrackerStore) {
    this.store = store ?? new JsonFileTrackerStore();
  }

  private slugId(query: string, city?: string | null): string {
    const base = `${query}-${city ?? "all"}`
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    let hash = 0x811c9dc5;
    for (const char of `${query.trim().toLocaleLowerCase("tr-TR")}\0${(city ?? "").trim().toLocaleLowerCase("tr-TR")}`) {
      hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193) >>> 0;
    }
    return `${base.slice(0, 100) || "watch"}-${hash.toString(16).padStart(8, "0")}`;
  }

  async watch(input: {
    query: string;
    sources?: MarketplaceSource[];
    targetPriceTL?: number | null;
    city?: string | null;
  }): Promise<WatchedItem> {
    return this.serialize(async () => {
      const query = input.query.trim();
      if (query.length < 2 || query.length > 120) {
        throw new UcuzuBulError("INVALID_INPUT", "Watch query must be 2–120 characters.");
      }
      if (
        input.targetPriceTL != null &&
        (!Number.isFinite(input.targetPriceTL) ||
          input.targetPriceTL <= 0 ||
          input.targetPriceTL > 500_000_000)
      ) {
        throw new UcuzuBulError("INVALID_INPUT", "Invalid target price.");
      }
      if (input.sources?.some((source) => !ALL_MARKETPLACE_SOURCES.slice(0, 4).includes(source))) {
        throw new UcuzuBulError("INVALID_INPUT", "Unknown marketplace source.");
      }

      const items = await this.store.loadAll();
      const id = this.slugId(query, input.city);
      const now = new Date().toISOString();
      const sources = input.sources?.length
        ? [...new Set(input.sources)]
        : (["sahibinden", "dolap", "letgo", "gardrops"] as MarketplaceSource[]);

      const idx = items.findIndex(
        (item) =>
          item.id === id ||
          (item.query.trim().toLocaleLowerCase("tr-TR") === query.toLocaleLowerCase("tr-TR") &&
            (item.city ?? "").trim().toLocaleLowerCase("tr-TR") ===
              (input.city ?? "").trim().toLocaleLowerCase("tr-TR")),
      );
      if (idx >= 0) {
        items[idx] = {
          ...items[idx],
          sources: input.sources?.length ? sources : items[idx].sources,
          targetPriceTL:
            input.targetPriceTL === undefined ? items[idx].targetPriceTL : input.targetPriceTL,
          updatedAt: now,
        };
        await this.store.saveAll(items);
        return items[idx];
      }

      const created: WatchedItem = {
        id,
        query,
        sources,
        targetPriceTL: input.targetPriceTL ?? null,
        city: input.city?.trim() || null,
        createdAt: now,
        updatedAt: now,
        snapshots: [],
      };
      if (items.length >= 500)
        throw new UcuzuBulError("RATE_LIMITED", "Watchlist capacity reached.");
      items.push(created);
      await this.store.saveAll(items);
      return created;
    });
  }

  async list(): Promise<WatchedItem[]> {
    return this.store.loadAll();
  }

  private resolveWatch(items: WatchedItem[], idOrQuery: string): WatchedItem {
    const exact = items.find((item) => item.id === idOrQuery);
    if (exact) return exact;
    const matches = items.filter((item) => trLower(item.query) === trLower(idOrQuery.trim()));
    if (matches.length > 1) {
      throw new UcuzuBulError("INVALID_INPUT", "Multiple watches match; use the watch ID.");
    }
    if (!matches.length) throw new UcuzuBulError("NOT_FOUND", "Watched item not found.");
    return matches[0];
  }

  async history(idOrQuery: string): Promise<WatchedItem> {
    return this.resolveWatch(await this.store.loadAll(), idOrQuery);
  }

  async remove(idOrQuery: string): Promise<{ removed: boolean; id: string }> {
    return this.serialize(async () => {
      const items = await this.store.loadAll();
      const watch = this.resolveWatch(items, idOrQuery);
      await this.store.saveAll(items.filter((item) => item.id !== watch.id));
      return { removed: true, id: watch.id };
    });
  }

  async check(idOrQuery: string, engine: MarketplaceSearchEngine): Promise<TrackPriceCheckResult> {
    return this.serialize(async () => {
      const items = await this.store.loadAll();
      const watch = this.resolveWatch(items, idOrQuery);
      const idx = items.findIndex((item) => item.id === watch.id);
      const searchRes = await engine.search({
        query: watch.query,
        sources: watch.sources,
        limitPerSource: 20,
        useCache: false,
      });

      if (searchRes.status === "unavailable" || searchRes.status === "partial") {
        throw new UcuzuBulError(
          "UPSTREAM_UNAVAILABLE",
          "Incomplete provider results; no price snapshot recorded.",
        );
      }
      let listings = searchRes.results.flatMap((r) => r.listings);
      if (watch.city) {
        const cityLower = foldTurkish(watch.city);
        listings = listings.filter((l) => foldTurkish(l.city ?? "").includes(cityLower));
      }

      const market = estimateMarketValue(listings, { query: watch.query });
      const cleanPriced = listings
        .filter(
          (l) =>
            isComparableListing(l, watch.query) &&
            assessListingRisk(l, market).riskLevel !== "critical",
        )
        .sort((a, b) => (a.priceTL as number) - (b.priceTL as number));

      const best = cleanPriced[0] ?? null;
      const prev = watch.snapshots[watch.snapshots.length - 1] ?? null;

      const snapshot: PriceSnapshot = {
        recordedAt: new Date().toISOString(),
        lowestCleanTL: best?.priceTL ?? null,
        medianCleanTL: market.medianTL,
        cleanSampleSize: market.sampleSize,
        bestUrl: best?.canonicalUrl ?? null,
        bestSource: best?.source ?? null,
        provider: searchRes.telemetry?.provider ?? engine.getProviderName(),
      };

      const priceDeltaTL =
        prev?.lowestCleanTL !== null &&
        prev?.lowestCleanTL !== undefined &&
        snapshot.lowestCleanTL !== null
          ? snapshot.lowestCleanTL - prev.lowestCleanTL
          : null;

      const targetAlertTriggered =
        watch.targetPriceTL !== null &&
        snapshot.lowestCleanTL !== null &&
        snapshot.lowestCleanTL <= watch.targetPriceTL;

      watch.snapshots = [...watch.snapshots.slice(-49), snapshot];
      watch.updatedAt = snapshot.recordedAt;
      items[idx] = watch;
      await this.store.saveAll(items);

      return {
        watch,
        latestSnapshot: snapshot,
        priceDeltaTL,
        targetAlertTriggered,
      };
    });
  }
}
