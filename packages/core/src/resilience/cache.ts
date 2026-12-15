interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface CacheStats {
  size: number;
  maxSize: number;
  hits: number;
  misses: number;
  coalesced: number;
}

/**
 * Bounded LRU + TTL cache with in-flight promise coalescing to avoid duplicate upstream requests.
 */
export class LruTtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly inflight = new Map<string, Promise<T>>();
  private readonly maxSize: number;
  private readonly ttlMs: number;
  private hits = 0;
  private misses = 0;
  private coalesced = 0;

  constructor(options?: { maxSize?: number; ttlMs?: number }) {
    this.maxSize = Math.max(1, options?.maxSize ?? 250);
    this.ttlMs = Math.max(100, options?.ttlMs ?? 5 * 60 * 1000);
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) {
      this.misses += 1;
      return undefined;
    }
    if (Date.now() > entry.expiresAt) {
      this.store.delete(key);
      this.misses += 1;
      return undefined;
    }
    // Refresh LRU order
    this.store.delete(key);
    this.store.set(key, entry);
    this.hits += 1;
    return entry.value;
  }

  set(key: string, value: T, ttlMs?: number): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxSize) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      expiresAt: Date.now() + (ttlMs ?? this.ttlMs),
    });
  }

  /**
   * Returns cached value if fresh, coalesces concurrent calls for the same key,
   * or invokes loader and caches the resolved value.
   */
  async getOrLoad(
    key: string,
    loader: () => Promise<T>,
    options?: { ttlMs?: number; bypassCache?: boolean; shouldCache?: (value: T) => boolean },
  ): Promise<{ value: T; cacheHit: boolean; coalesced: boolean }> {
    if (!options?.bypassCache) {
      const cached = this.get(key);
      if (cached !== undefined) {
        return { value: cached, cacheHit: true, coalesced: false };
      }
    }

    const existing = this.inflight.get(key);
    if (existing) {
      this.coalesced += 1;
      const value = await existing;
      return { value, cacheHit: false, coalesced: true };
    }

    const promise = Promise.resolve().then(async () => {
      try {
        const result = await loader();
        const allowCache = options?.shouldCache ? options.shouldCache(result) : true;
        if (allowCache && this.inflight.get(key) === promise) {
          this.set(key, result, options?.ttlMs);
        }
        return result;
      } finally {
        if (this.inflight.get(key) === promise) this.inflight.delete(key);
      }
    });

    this.inflight.set(key, promise);
    const value = await promise;
    return { value, cacheHit: false, coalesced: false };
  }

  clear(): void {
    this.store.clear();
    this.inflight.clear();
  }

  getStats(): CacheStats {
    return {
      size: this.store.size,
      maxSize: this.maxSize,
      hits: this.hits,
      misses: this.misses,
      coalesced: this.coalesced,
    };
  }
}
