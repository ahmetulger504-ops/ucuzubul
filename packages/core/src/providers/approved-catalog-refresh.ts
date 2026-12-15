import { Resolver } from "node:dns/promises";
import { request } from "node:https";
import { isIP } from "node:net";
import { isPrivateOrReservedHost } from "../security/url-guard.js";

export type ApprovedFeedFormat = "csv" | "xml" | "rss" | "json";
export interface ApprovedFeed {
  id: string;
  url: string;
  format: ApprovedFeedFormat;
}
export interface ApprovedFeedSnapshot {
  source: string;
  format: ApprovedFeedFormat;
  text: string;
  fetchedAt: string;
}
export interface FeedRefreshResult {
  source: string;
  status: "refreshed" | "unavailable";
}
export interface ApprovedCatalogRefreshOptions {
  /** Server/operator configuration only, never derived from a request or remote document. */
  feeds: readonly ApprovedFeed[];
  /** Exact URLs affirmatively approved by the operator. Redirect destinations are never approved. */
  allowedUrls: readonly string[];
  writeSnapshot(snapshot: ApprovedFeedSnapshot, signal: AbortSignal): Promise<void>;
  timeoutMs?: number;
  /** Absent unless explicitly opted into recurring refresh. */
  schedule?: { intervalMs: number; runOnStart?: boolean };
}

const TYPES: Record<ApprovedFeedFormat, RegExp> = {
  csv: /^(?:text\/csv|application\/csv)(?:\s*;|$)/i,
  xml: /^(?:text\/xml|application\/(?:xml|rss\+xml|atom\+xml))(?:\s*;|$)/i,
  rss: /^(?:text\/xml|application\/(?:xml|rss\+xml|atom\+xml))(?:\s*;|$)/i,
  json: /^application\/json(?:\s*;|$)/i,
};
const MAX_BYTES = 512 * 1024;
const MAX_CHARS = 180_000;
const DAY_MS = 24 * 60 * 60 * 1000;

function approvedUrl(raw: string): string {
  if (
    typeof raw !== "string" ||
    raw.length > 1024 ||
    !/^https:\/\/[a-z0-9.-]+\/[a-zA-Z0-9._~/%-]*$/.test(raw) ||
    /%(?:00|2e|2f|5c)/i.test(raw)
  ) {
    throw new Error("Catalog refresh requires an exact approved HTTPS feed URL.");
  }
  const url = new URL(raw);
  const labels = url.hostname.split(".");
  if (
    url.href !== raw ||
    labels.length < 2 ||
    labels.some((part) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)) ||
    isIP(url.hostname) ||
    isPrivateOrReservedHost(url.hostname)
  ) {
    throw new Error("Catalog refresh requires an exact approved public DNS hostname.");
  }
  return url.href;
}

function validPublicA(address: string): boolean {
  if (isIP(address) !== 4 || isPrivateOrReservedHost(address)) return false;
  const [a, b, c] = address.split(".").map(Number);
  // Conservatively deny remaining IPv4 special-purpose registry allocations in
  // addition to the shared private/reserved guard. AAAA is never used.
  return !(
    a === 192 &&
    ((b === 88 && c === 99) ||
      (b === 31 && c === 196) ||
      (b === 52 && c === 193) ||
      (b === 175 && c === 48))
  );
}

async function resolvePinnedA(host: string, signal: AbortSignal): Promise<string> {
  signal.throwIfAborted();
  const resolver = new Resolver({ timeout: 2000, tries: 1 });
  const cancel = () => resolver.cancel();
  signal.addEventListener("abort", cancel, { once: true });
  try {
    const addresses = await resolver.resolve4(host);
    signal.throwIfAborted();
    if (addresses.length === 0 || addresses.length > 32 || !addresses.every(validPublicA)) {
      throw new Error(
        "Catalog feed DNS did not resolve exclusively to approved public IPv4 addresses.",
      );
    }
    return addresses[0];
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

function getBoundedFeed(
  url: URL,
  address: string,
  format: ApprovedFeedFormat,
  signal: AbortSignal,
): Promise<string> {
  return new Promise((resolve, reject) => {
    const req = request(
      url,
      {
        method: "GET",
        agent: false,
        family: 4,
        signal,
        servername: url.hostname,
        rejectUnauthorized: true,
        // Never perform a second DNS resolution after validation. Keep the public
        // hostname for the Host header/SNI and normal TLS certificate verification.
        lookup: (_hostname, options, callback) => {
          if (options.all) callback(null, [{ address, family: 4 }]);
          else callback(null, address, 4);
        },
        headers: {
          Accept:
            format === "csv"
              ? "text/csv"
              : format === "rss"
                ? "application/rss+xml, application/xml"
                : "application/" + format,
          "Accept-Encoding": "identity",
        },
      },
      (res) => {
        // Node HTTPS does not automatically follow redirects. Abort any response
        // other than HTTP 200 and never inspect or resolve Location.
        const size = Number(res.headers["content-length"] ?? 0);
        const encoding = res.headers["content-encoding"];
        const mime = res.headers["content-type"];
        if (
          res.statusCode !== 200 ||
          typeof mime !== "string" ||
          !TYPES[format].test(mime) ||
          !Number.isFinite(size) ||
          size < 0 ||
          size > MAX_BYTES ||
          (encoding !== undefined && encoding !== "identity")
        ) {
          res.destroy();
          reject(new Error("Catalog feed returned an unsupported response."));
          return;
        }
        const decoder = new TextDecoder("utf-8", { fatal: true });
        let bytes = 0;
        let contents = "";
        res.on("error", reject);
        res.on("aborted", () => reject(new Error("Catalog feed response was interrupted.")));
        res.on("data", (chunk: Buffer) => {
          try {
            bytes += chunk.byteLength;
            if (bytes > MAX_BYTES) throw new Error("Catalog feed exceeded its byte limit.");
            contents += decoder.decode(chunk, { stream: true });
            if (contents.length > MAX_CHARS)
              throw new Error("Catalog feed exceeded its text limit.");
          } catch (error) {
            res.destroy();
            reject(error);
          }
        });
        res.on("end", () => {
          try {
            contents += decoder.decode();
            if (contents.length > MAX_CHARS)
              throw new Error("Catalog feed exceeded its text limit.");
            resolve(contents);
          } catch (error) {
            reject(error);
          }
        });
      },
    );
    req.on("error", reject);
    req.end();
  });
}

/**
 * A fixed, one-feed-at-a-time server-side refresh. Supply a transactional
 * writer that only admits licensed content, validates offer URLs without ever
 * following them, and leaves prior data untouched if parsing/writing fails.
 * Enforce egress policy separately at deployment; the library pins each TLS
 * connection and does not provide a network firewall.
 */
export class ApprovedCatalogRefresher {
  private readonly feeds: readonly ApprovedFeed[];
  private readonly writer: ApprovedCatalogRefreshOptions["writeSnapshot"];
  private readonly timeoutMs: number;
  private readonly schedule?: { intervalMs: number; runOnStart?: boolean };
  private inFlight?: Promise<FeedRefreshResult[]>;
  private controller?: AbortController;
  private timer?: ReturnType<typeof setInterval>;

  constructor(options: ApprovedCatalogRefreshOptions) {
    if (
      !Array.isArray(options.feeds) ||
      options.feeds.length === 0 ||
      options.feeds.length > 12 ||
      !Array.isArray(options.allowedUrls) ||
      options.allowedUrls.length === 0 ||
      options.allowedUrls.length > 12 ||
      typeof options.writeSnapshot !== "function"
    ) {
      throw new Error("Configure 1 to 12 explicitly approved catalog feeds and a trusted writer.");
    }
    const allow = new Set(options.allowedUrls.map(approvedUrl));
    const ids = new Set<string>();
    const urls = new Set<string>();
    this.feeds = options.feeds.map((feed) => {
      const url = approvedUrl(feed.url);
      if (
        !allow.has(url) ||
        !/^[a-z][a-z0-9_-]{1,63}$/.test(feed.id) ||
        ids.has(feed.id) ||
        urls.has(url) ||
        !Object.hasOwn(TYPES, feed.format)
      ) {
        throw new Error("Catalog feed is not approved or has a duplicated/invalid identity.");
      }
      ids.add(feed.id);
      urls.add(url);
      return { id: feed.id, url, format: feed.format };
    });
    this.writer = options.writeSnapshot;
    this.timeoutMs = options.timeoutMs ?? 10000;
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 1000 || this.timeoutMs > 30000) {
      throw new Error("Catalog feed timeout must be 1 to 30 seconds.");
    }
    if (options.schedule) {
      const interval = options.schedule.intervalMs;
      if (!Number.isInteger(interval) || interval < 15 * 60_000 || interval > 7 * DAY_MS) {
        throw new Error("Catalog refresh interval must be 15 minutes to 7 days.");
      }
      this.schedule = { intervalMs: interval, runOnStart: options.schedule.runOnStart === true };
    }
  }

  runOnce(): Promise<FeedRefreshResult[]> {
    if (this.inFlight) return this.inFlight;
    const controller = new AbortController();
    this.controller = controller;
    this.inFlight = this.refresh(controller.signal).finally(() => {
      this.inFlight = undefined;
      this.controller = undefined;
    });
    return this.inFlight;
  }

  private async refresh(parent: AbortSignal): Promise<FeedRefreshResult[]> {
    const results: FeedRefreshResult[] = [];
    for (const feed of this.feeds) {
      if (parent.aborted) break;
      const signal = AbortSignal.any([parent, AbortSignal.timeout(this.timeoutMs)]);
      try {
        const url = new URL(feed.url);
        const address = await resolvePinnedA(url.hostname, signal);
        const text = await getBoundedFeed(url, address, feed.format, signal);
        signal.throwIfAborted();
        if (
          !text.trim() ||
          ((feed.format === "xml" || feed.format === "rss") && /<!DOCTYPE|<!ENTITY/i.test(text))
        ) {
          throw new Error("Invalid catalog snapshot.");
        }
        await this.writer(
          { source: feed.id, format: feed.format, text, fetchedAt: new Date().toISOString() },
          signal,
        );
        results.push({ source: feed.id, status: "refreshed" });
      } catch {
        // Never expose upstream bodies, endpoints, DNS results, or errors.
        results.push({ source: feed.id, status: "unavailable" });
      }
    }
    return results;
  }

  start(): void {
    if (!this.schedule || this.timer) return;
    this.timer = setInterval(() => {
      void this.runOnce();
    }, this.schedule.intervalMs);
    this.timer.unref();
    if (this.schedule.runOnStart) void this.runOnce();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
    this.controller?.abort();
  }
}
