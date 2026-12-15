import type {
  AnalyzeListingRequest,
  AssessListingRiskRequest,
  CalculateDealScoreRequest,
  ClientOptions,
  ComparePricesRequest,
  EstimateMarketValueRequest,
  FindAlternativesRequest,
  SearchProductsRequest,
  TrackPriceRequest,
} from "./types.js";

/**
 * Error thrown when the UcuzuBul REST API returns a structured error or fails after retries.
 */
export class UcuzuBulApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;

  constructor(message: string, options: { status: number; code?: string; retryable?: boolean }) {
    super(message);
    this.name = "UcuzuBulApiError";
    this.status = options.status;
    this.code = options.code ?? "API_ERROR";
    this.retryable = options.retryable ?? false;
  }
}

/**
 * Official typed TypeScript client for the UcuzuBul REST API.
 */
export class UcuzuBulClient {
  private readonly baseUrl: string;
  private readonly apiToken?: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly fetchFn: typeof fetch;

  constructor(options?: ClientOptions) {
    this.baseUrl = (options?.baseUrl ?? "http://localhost:3001").replace(/\/+$/, "");
    this.apiToken = options?.apiToken;
    this.timeoutMs = options?.timeoutMs ?? 20_000;
    this.maxRetries = Math.min(5, Math.max(0, Math.trunc(options?.maxRetries ?? 2) || 0));
    this.fetchFn = options?.fetchFn ?? fetch;
  }

  private async request<T>(
    method: "GET" | "POST" | "DELETE",
    path: string,
    body?: unknown,
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      accept: "application/json",
    };
    if (body !== undefined) {
      headers["content-type"] = "application/json";
    }
    if (this.apiToken) {
      headers.authorization = `Bearer ${this.apiToken}`;
    }

    // Tracker mutations are not safe to replay if a response was lost.
    const retries = path.startsWith("/v1/tracker") && method !== "GET" ? 0 : this.maxRetries;
    let lastError: unknown;
    for (let attempt = 0; attempt <= retries; attempt += 1) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);

      try {
        const res = await this.fetchFn(url, {
          method,
          headers,
          body: body !== undefined ? JSON.stringify(body) : undefined,
          signal: controller.signal,
          redirect: "manual",
        });

        const text = await res.text();
        let data: Record<string, unknown> = {};
        if (text) {
          try {
            const parsed: unknown = JSON.parse(text);
            if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
              throw new Error("Invalid response");
            }
            data = parsed as Record<string, unknown>;
          } catch {
            if (res.ok) {
              throw new UcuzuBulApiError("Invalid JSON response from API", {
                status: res.status,
                code: "INVALID_RESPONSE",
              });
            }
            data = {};
          }
        }

        if (!res.ok) {
          const retryable = [429, 502, 503, 504].includes(res.status);
          const apiErr = new UcuzuBulApiError(
            typeof data.message === "string" ? data.message : `HTTP ${res.status}`,
            {
              status: res.status,
              code: typeof data.code === "string" ? data.code : undefined,
              retryable,
            },
          );
          if (retryable && attempt < retries) {
            lastError = apiErr;
            await new Promise((r) => setTimeout(r, 200 * Math.pow(2, attempt)));
            continue;
          }
          throw apiErr;
        }

        return data as T;
      } catch (err) {
        if (err instanceof UcuzuBulApiError && !err.retryable) {
          throw err;
        }
        lastError = err;
        if (attempt >= retries) break;
        await new Promise((r) => setTimeout(r, 200 * Math.pow(2, attempt)));
      } finally {
        clearTimeout(timer);
      }
    }

    if (lastError instanceof UcuzuBulApiError) throw lastError;
    throw new UcuzuBulApiError(lastError instanceof Error ? lastError.message : "Request failed", {
      status: 0,
      code: "NETWORK_ERROR",
      retryable: true,
    });
  }

  health<T = Record<string, unknown>>(): Promise<T> {
    return this.request<T>("GET", "/health");
  }

  openapi<T = Record<string, unknown>>(): Promise<T> {
    return this.request<T>("GET", "/openapi.json");
  }

  searchProducts<T = Record<string, unknown>>(params: SearchProductsRequest): Promise<T> {
    return this.request<T>("POST", "/v1/search", params);
  }

  comparePrices<T = Record<string, unknown>>(params: ComparePricesRequest): Promise<T> {
    return this.request<T>("POST", "/v1/compare", params);
  }

  analyzeListing<T = Record<string, unknown>>(params: AnalyzeListingRequest): Promise<T> {
    return this.request<T>("POST", "/v1/listings/analyze", params);
  }

  detectDefects<T = Record<string, unknown>>(text: string): Promise<T> {
    return this.request<T>("POST", "/v1/defects/detect", { text });
  }

  estimateMarketValue<T = Record<string, unknown>>(params: EstimateMarketValueRequest): Promise<T> {
    return this.request<T>("POST", "/v1/market-value", params);
  }

  calculateDealScore<T = Record<string, unknown>>(params: CalculateDealScoreRequest): Promise<T> {
    return this.request<T>("POST", "/v1/deal-score", params);
  }

  assessListingRisk<T = Record<string, unknown>>(params: AssessListingRiskRequest): Promise<T> {
    return this.request<T>("POST", "/v1/risk/assess", params);
  }

  findAlternatives<T = Record<string, unknown>>(params: FindAlternativesRequest): Promise<T> {
    return this.request<T>("POST", "/v1/alternatives", params);
  }

  trackPrice<T = Record<string, unknown>>(params: TrackPriceRequest): Promise<T> {
    return this.request<T>("POST", "/v1/tracker", params);
  }

  listWatches<T = Record<string, unknown>>(): Promise<T> {
    return this.request<T>("GET", "/v1/tracker");
  }

  removeWatch<T = Record<string, unknown>>(id: string): Promise<T> {
    return this.request<T>("DELETE", `/v1/tracker/${encodeURIComponent(id)}`);
  }
}
