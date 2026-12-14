import type { MarketplaceSearchEngine } from "../engine/search-engine.js";
import { estimateMarketValue } from "../intelligence/market-value.js";
import { ALL_MARKETPLACE_SOURCES, UcuzuBulError, type MarketplaceSource } from "../types.js";

export interface PriceSnapshot {
  recordedAt: string;
  lowestCleanTL: number | null;
  medianCleanTL: number | null;
  cleanSampleSize: number;
  bestUrl: string | null;
  bestSource: MarketplaceSource | null;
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
    return `${base || "watch"}-${hash.toString(16).padStart(8, "0")}`;
  }

  async watch(input: {
    query: string;
    sources?: MarketplaceSource[];
    targetPriceTL?: number | null;
    city?: string | null;
  }): Promise<WatchedItem> {
    return this.serialize(async () => {
      const query = input.query.trim();
      if (query.length < 2) {
        throw new UcuzuBulError("INVALID_INPUT", "Watch query must be at least 2 characters.");
      }

      const items = await this.store.loadAll();
      const id = this.slugId(query, input.city);
      const now = new Date().toISOString();
      const sources = input.sources?.length ? input.sources : [...ALL_MARKETPLACE_SOURCES];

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
          sources,
          targetPriceTL: input.targetPriceTL ?? items[idx].targetPriceTL,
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
      items.push(created);
      await this.store.saveAll(items);
      return created;
    });
  }

  async list(): Promise<WatchedItem[]> {
    return this.store.loadAll();
  }

  async history(idOrQuery: string): Promise<WatchedItem> {
    const items = await this.store.loadAll();
    const found = items.find(
      (item) => item.id === idOrQuery || item.query.toLowerCase() === idOrQuery.toLowerCase(),
    );
    if (!found) {
      throw new UcuzuBulError("NOT_FOUND", `Watched item not found: ${idOrQuery}`);
    }
    return found;
  }

  async remove(idOrQuery: string): Promise<{ removed: boolean; id: string }> {
    return this.serialize(async () => {
      const items = await this.store.loadAll();
      const next = items.filter(
        (item) => item.id !== idOrQuery && item.query.toLowerCase() !== idOrQuery.toLowerCase(),
      );
      if (next.length === items.length) {
        throw new UcuzuBulError("NOT_FOUND", `Watched item not found: ${idOrQuery}`);
      }
      await this.store.saveAll(next);
      return { removed: true, id: idOrQuery };
    });
  }

  async check(idOrQuery: string, engine: MarketplaceSearchEngine): Promise<TrackPriceCheckResult> {
    return this.serialize(async () => {
      const items = await this.store.loadAll();
      const idx = items.findIndex(
        (item) => item.id === idOrQuery || item.query.toLowerCase() === idOrQuery.toLowerCase(),
      );
      if (idx < 0) {
        throw new UcuzuBulError("NOT_FOUND", `Watched item not found: ${idOrQuery}`);
      }

      const watch = items[idx];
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
        const cityLower = watch.city.toLowerCase();
        listings = listings.filter((l) => (l.city ?? "").toLowerCase().includes(cityLower));
      }

      const cleanPriced = listings
        .filter(
          (l) => l.priceTL !== null && !l.hasDefect && l.availabilityStatus !== "sold_or_inactive",
        )
        .sort((a, b) => (a.priceTL as number) - (b.priceTL as number));

      const market = estimateMarketValue(listings, { query: watch.query });
      const best = cleanPriced[0] ?? null;
      const prev = watch.snapshots[watch.snapshots.length - 1] ?? null;

      const snapshot: PriceSnapshot = {
        recordedAt: new Date().toISOString(),
        lowestCleanTL: best?.priceTL ?? null,
        medianCleanTL: market.medianTL,
        cleanSampleSize: market.sampleSize,
        bestUrl: best?.canonicalUrl ?? null,
        bestSource: best?.source ?? null,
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
