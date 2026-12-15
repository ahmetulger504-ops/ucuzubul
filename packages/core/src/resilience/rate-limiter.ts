import { UcuzuBulError } from "../types.js";

interface Bucket {
  tokens: number;
  lastRefillAt: number;
}

/**
 * Per-key token-bucket rate limiter protecting upstream API quotas and marketplace endpoints.
 */
export class TokenBucketRateLimiter {
  private readonly buckets = new Map<string, Bucket>();
  private readonly capacity: number;
  private readonly refillPerSecond: number;
  private readonly maxBuckets: number;

  constructor(options?: { capacity?: number; refillPerSecond?: number; maxBuckets?: number }) {
    this.capacity = Math.max(1, options?.capacity ?? 10);
    this.refillPerSecond = Math.max(0.1, options?.refillPerSecond ?? 3);
    this.maxBuckets = Math.max(100, options?.maxBuckets ?? 5000);
  }

  private refill(bucket: Bucket, now: number): void {
    const elapsedSec = Math.max(0, (now - bucket.lastRefillAt) / 1000);
    bucket.tokens = Math.min(this.capacity, bucket.tokens + elapsedSec * this.refillPerSecond);
    bucket.lastRefillAt = now;
  }

  async acquire(key: string, maxWaitMs = 5000): Promise<void> {
    const deadline = Date.now() + maxWaitMs;
    while (true) {
      const now = Date.now();
      let bucket = this.buckets.get(key);
      if (!bucket) {
        if (this.buckets.size >= this.maxBuckets) {
          const oldest = this.buckets.keys().next().value;
          if (oldest !== undefined) this.buckets.delete(oldest);
        }
        bucket = { tokens: this.capacity, lastRefillAt: now };
        this.buckets.set(key, bucket);
      }
      this.refill(bucket, now);

      if (bucket.tokens >= 1) {
        bucket.tokens -= 1;
        return;
      }

      const waitMs = Math.ceil(((1 - bucket.tokens) / this.refillPerSecond) * 1000);
      if (now + waitMs > deadline) {
        throw new UcuzuBulError("RATE_LIMITED", `Rate limit exceeded for ${key}.`, {
          retryable: true,
        });
      }
      await new Promise((resolve) => setTimeout(resolve, Math.min(waitMs, 250)));
    }
  }
}
