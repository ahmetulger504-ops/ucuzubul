import { UcuzuBulError } from "../types.js";

export interface RetryTimeoutOptions {
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  shouldRetry?: (error: unknown) => boolean;
}

/**
 * Bounded concurrency semaphore for fan-out control.
 */
export class ConcurrencyLimiter {
  private active = 0;
  private readonly queue: Array<() => void> = [];
  private readonly maxConcurrent: number;

  constructor(maxConcurrent = 4) {
    this.maxConcurrent = Math.max(1, maxConcurrent);
  }

  async run<T>(task: () => Promise<T>): Promise<T> {
    if (this.active >= this.maxConcurrent) {
      await new Promise<void>((resolve) => this.queue.push(resolve));
    } else {
      this.active += 1;
    }
    try {
      return await task();
    } finally {
      const next = this.queue.shift();
      if (next) next();
      else this.active -= 1;
    }
  }
}

/**
 * Simple circuit breaker preventing repeated calls to a failing upstream provider/source.
 */
export class CircuitBreaker {
  private failures = 0;
  private openUntil = 0;
  private readonly threshold: number;
  private readonly resetTimeoutMs: number;

  constructor(options?: { threshold?: number; resetTimeoutMs?: number }) {
    this.threshold = Math.max(1, options?.threshold ?? 4);
    this.resetTimeoutMs = Math.max(1000, options?.resetTimeoutMs ?? 30_000);
  }

  isOpen(): boolean {
    if (this.openUntil === 0) return false;
    if (Date.now() >= this.openUntil) {
      // Half-open: allow probe
      return false;
    }
    return true;
  }

  recordSuccess(): void {
    this.failures = 0;
    this.openUntil = 0;
  }

  recordFailure(): void {
    this.failures += 1;
    if (this.failures >= this.threshold) {
      this.openUntil = Date.now() + this.resetTimeoutMs;
    }
  }
}

export function isRetryableError(error: unknown): boolean {
  if (error instanceof UcuzuBulError) {
    return error.retryable;
  }
  const msg = (error instanceof Error ? error.message : String(error ?? "")).toLowerCase();
  if (
    msg.includes("401") ||
    msg.includes("403") ||
    msg.includes("400") ||
    msg.includes("unauthorized")
  ) {
    return false;
  }
  return (
    msg.includes("429") ||
    msg.includes("502") ||
    msg.includes("503") ||
    msg.includes("504") ||
    msg.includes("timeout") ||
    msg.includes("timed out") ||
    msg.includes("econnreset") ||
    msg.includes("etimedout") ||
    msg.includes("fetch failed") ||
    msg.includes("network")
  );
}

/**
 * Executes an async operation with a hard per-attempt timeout and exponential backoff + jitter retries.
 */
export async function withRetryAndTimeout<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  options?: RetryTimeoutOptions,
): Promise<T> {
  const timeoutMs = Math.max(200, options?.timeoutMs ?? 12_000);
  const maxRetries = Math.max(0, options?.maxRetries ?? 2);
  const baseDelayMs = Math.max(50, options?.baseDelayMs ?? 350);
  const maxDelayMs = Math.max(baseDelayMs, options?.maxDelayMs ?? 4_000);
  const retryCheck = options?.shouldRetry ?? isRetryableError;

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;

    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(
            new UcuzuBulError("TIMEOUT", `Operation timed out after ${timeoutMs}ms`, {
              retryable: true,
            }),
          );
        }, timeoutMs);
      });

      const result = await Promise.race([operation(controller.signal), timeoutPromise]);
      return result;
    } catch (error) {
      lastError = error;
      if (attempt >= maxRetries || !retryCheck(error)) {
        throw error;
      }
      const exp = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt));
      const jitter = Math.floor(Math.random() * Math.max(50, exp * 0.4));
      await new Promise((resolve) => setTimeout(resolve, exp + jitter));
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  throw lastError;
}
