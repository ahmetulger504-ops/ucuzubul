import { UcuzuBulError } from "../types.js";
import { isPrivateOrReservedHost, sanitizeExternalUrl } from "../security/url-guard.js";
import type { ProviderSearchParams, RawSearchDocument, SearchProvider } from "./search-provider.js";

export interface SelfHostedSearchOptions {
  endpoint: string;
  allowedDomains: readonly string[];
  timeoutMs?: number;
}

const MAX_BYTES = 512 * 1024;
const HOSTS = ["localhost", "127.0.0.1", "[::1]"] as const;
const LOCALES: Readonly<Record<string, string>> = {
  TR: "tr-TR",
  DE: "de-DE",
  FR: "fr-FR",
  GB: "en-GB",
  US: "en-US",
  ES: "es-ES",
  IT: "it-IT",
  NL: "nl-NL",
};

function invalid(message: string): UcuzuBulError {
  return new UcuzuBulError("INVALID_INPUT", message);
}

function unavailable(message: string, retryable = false): UcuzuBulError {
  return new UcuzuBulError("UPSTREAM_UNAVAILABLE", message, { retryable });
}

function fixedRoute(raw: string, aliases: readonly string[], path: string): URL {
  // Accept only bare operator-configured service origins; do not normalize arbitrary
  // hosts, shorthand IPs, embedded credentials, alternate URL spellings, or paths.
  const parts =
    /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|[a-z][a-z0-9-]*)(?::([0-9]{1,5}))?\/?$/.exec(raw);
  if (
    !parts ||
    ![...HOSTS, ...aliases].includes(parts[1]) ||
    (parts[2] !== undefined && (+parts[2] < 1 || +parts[2] > 65535))
  ) {
    throw invalid("Configure an approved local search service origin.");
  }
  return new URL(path, raw);
}

function approvedDomains(values: readonly string[]): ReadonlySet<string> {
  if (!Array.isArray(values) || values.length < 1 || values.length > 64) {
    throw invalid("Configure 1–64 approved marketplace domains.");
  }
  const domains = new Set<string>();
  for (const raw of values) {
    if (typeof raw !== "string" || raw.length > 253) throw invalid("Invalid marketplace domain.");
    const domain = raw.trim().toLowerCase();
    const labels = domain.split(".");
    if (
      labels.length < 2 ||
      labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)) ||
      !/[a-z]/.test(labels[labels.length - 1]) ||
      isPrivateOrReservedHost(domain)
    ) {
      throw invalid("Invalid marketplace domain.");
    }
    domains.add(domain);
  }
  return domains;
}

async function abortable<T>(operation: Promise<T>, signal: AbortSignal): Promise<T> {
  let onAbort: () => void = () => {};
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_resolve, reject) => {
        onAbort = () => reject(signal.reason);
        if (signal.aborted) onAbort();
        else signal.addEventListener("abort", onAbort, { once: true });
      }),
    ]);
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}

async function boundedJson(response: Response, signal: AbortSignal): Promise<unknown> {
  if (!response.body) throw unavailable("Local search returned no body.");
  if (Number(response.headers.get("content-length")) > MAX_BYTES) {
    void response.body.cancel().catch(() => {});
    throw unavailable("Local search response exceeded the size limit.");
  }
  if (!/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")) {
    void response.body.cancel().catch(() => {});
    throw unavailable("Local search did not return JSON.");
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let bytes = 0;
  let text = "";
  try {
    for (;;) {
      const { done, value } = await abortable(reader.read(), signal);
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BYTES) throw unavailable("Local search response exceeded the size limit.");
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return JSON.parse(text) as unknown;
  } finally {
    void reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function snippet(value: unknown, max: number): string | undefined {
  return typeof value === "string" ? value.slice(0, max) : undefined;
}

abstract class PrivateSearchProvider implements SearchProvider {
  abstract readonly name: string;
  protected readonly route: URL;
  private readonly domains: ReadonlySet<string>;
  private readonly timeoutMs: number;

  constructor(options: SelfHostedSearchOptions, aliases: readonly string[], path: string) {
    this.route = fixedRoute(options.endpoint, aliases, path);
    this.domains = approvedDomains(options.allowedDomains);
    this.timeoutMs = options.timeoutMs ?? 6000;
    if (!Number.isInteger(this.timeoutMs) || this.timeoutMs < 100 || this.timeoutMs > 30_000) {
      throw invalid("Local search timeout must be between 100 and 30000 ms.");
    }
  }

  protected abstract request(
    query: string,
    domain: string,
    limit: number,
    country?: string,
  ): [URL, RequestInit];
  protected abstract items(body: unknown): unknown;
  protected abstract description(item: Record<string, unknown>): unknown;

  async search(params: ProviderSearchParams): Promise<RawSearchDocument[]> {
    const limit = params.limit;
    if (typeof params.query !== "string" || !Number.isInteger(limit) || limit < 1 || limit > 100) {
      throw invalid("Invalid local search query or result limit.");
    }
    const raw = params.query.trim();
    const site = /^site:([^\s]+)\s+/i.exec(raw);
    const domain =
      site?.[1].toLowerCase() ??
      (this.domains.size === 1 ? this.domains.values().next().value : undefined);
    const query = raw.slice(site?.[0].length ?? 0).trim();
    // A product search never transports arbitrary URLs or engine/category bang operators.
    const tokens = query.split(/\s+/);
    if (
      !domain ||
      !this.domains.has(domain) ||
      raw.length > 320 ||
      query.length < 2 ||
      Array.from(query).some((char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127) ||
      /:\/\/|\bsite\s*:/iu.test(query) ||
      tokens.some((token) => /^[!?:]/.test(token))
    ) {
      throw invalid("Local search requires a product query on one approved marketplace.");
    }
    const [url, init] = this.request(query, domain, limit, params.country);
    const abort = new AbortController();
    const deadline = abort.signal;
    const timer = setTimeout(
      () => abort.abort(new DOMException("Search deadline exceeded.", "TimeoutError")),
      this.timeoutMs,
    );
    const signal = params.signal ? AbortSignal.any([params.signal, deadline]) : deadline;
    try {
      const response = await abortable(fetch(url, { ...init, redirect: "error", signal }), signal);
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        if (response.status === 429)
          throw new UcuzuBulError("RATE_LIMITED", "Local search is rate limited.", {
            retryable: true,
          });
        throw unavailable("Local search returned an HTTP error.", response.status >= 500);
      }
      const rows = this.items(await boundedJson(response, signal));
      if (!Array.isArray(rows)) throw unavailable("Local search returned an unexpected response.");
      const docs: RawSearchDocument[] = [];
      const seen = new Set<string>();
      for (const row of rows) {
        const item = record(row);
        if (!item || typeof item.url !== "string") continue;
        const url = sanitizeExternalUrl(item.url, [domain]);
        if (!url || seen.has(url)) continue;
        seen.add(url);
        docs.push({
          url,
          title: snippet(item.title, 320),
          description: snippet(this.description(item), 1200),
        });
        if (docs.length === limit) break;
      }
      return docs;
    } catch (error) {
      if (error instanceof UcuzuBulError) throw error;
      if (signal.aborted)
        throw new UcuzuBulError("TIMEOUT", "Local search timed out or was canceled.", {
          retryable: deadline.aborted && !params.signal?.aborted,
        });
      const cause =
        error instanceof Error ? (error.cause as { code?: string } | undefined)?.code : undefined;
      const connectionFailure =
        cause !== undefined &&
        ["ECONNREFUSED", "ECONNRESET", "ENETUNREACH", "EHOSTUNREACH"].includes(cause);
      throw unavailable("Local search failed or returned invalid JSON.", connectionFailure);
    } finally {
      clearTimeout(timer);
    }
  }
}

export class SearXngSearchProvider extends PrivateSearchProvider {
  readonly name = "searxng";

  constructor(options: SelfHostedSearchOptions) {
    super(options, ["searxng"], "/search");
  }

  protected request(
    query: string,
    domain: string,
    _limit: number,
    country?: string,
  ): [URL, RequestInit] {
    const url = new URL(this.route);
    url.searchParams.set("q", "site:" + domain + " " + query);
    url.searchParams.set("format", "json");
    url.searchParams.set("categories", "general");
    if (country && Object.hasOwn(LOCALES, country))
      url.searchParams.set("language", LOCALES[country]);
    return [url, { headers: { Accept: "application/json" } }];
  }

  protected items(body: unknown): unknown {
    const result = record(body);
    if (
      Array.isArray(result?.unresponsive_engines) &&
      result.unresponsive_engines.length > 0 &&
      Array.isArray(result.results) &&
      result.results.length === 0
    ) {
      throw unavailable("No available engine returned local search results.");
    }
    return result?.results;
  }

  protected description(item: Record<string, unknown>): unknown {
    return item.content;
  }
}

export class SelfHostedFirecrawlSearchProvider extends PrivateSearchProvider {
  readonly name = "firecrawl_self_hosted";

  constructor(options: SelfHostedSearchOptions) {
    super(options, ["firecrawl", "firecrawl-api"], "/v2/search");
  }

  protected request(query: string, domain: string, limit: number): [URL, RequestInit] {
    return [
      this.route,
      {
        method: "POST",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: JSON.stringify({
          query: "site:" + domain + " " + query,
          limit,
          sources: [{ type: "web" }],
          includeDomains: [domain],
        }),
      },
    ];
  }

  protected items(body: unknown): unknown {
    const envelope = record(body);
    return envelope?.success === true ? record(envelope.data)?.web : undefined;
  }

  protected description(item: Record<string, unknown>): unknown {
    return item.description;
  }
}
