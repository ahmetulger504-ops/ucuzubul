import { describe, expect, it, vi } from "vitest";
import { KeylessSearchProvider } from "../packages/core/src/providers/keyless-search.js";
import { MarketplaceSearchEngine } from "../packages/core/src/engine/search-engine.js";
import { UcuzuBulError } from "../packages/core/src/types.js";

const primary = () => ({
  name: "searxng",
  search: vi.fn(async () => {
    throw new UcuzuBulError("UPSTREAM_UNAVAILABLE", "unavailable", { retryable: true });
  }),
});
const standby = () => ({
  name: "firecrawl_self_hosted",
  search: vi.fn(async () => [
    {
      url: "https://www.sahibinden.com/ilan/test-telefon-12345678/detay",
      title: "iPhone 13 128 GB",
      description: "Fiyat 16000 TL",
    },
  ]),
});
const opts = { query: "iPhone 13 128 GB", sources: ["sahibinden" as const], limitPerSource: 10 };

describe("permission- and budget-aware keyless search", () => {
  it("changes providers after a retryable outage, accounts for both calls and suppresses indexed price", async () => {
    const a = primary();
    const b = standby();
    const engine = new MarketplaceSearchEngine({
      provider: new KeylessSearchProvider([
        { provider: a, sources: ["sahibinden"] },
        { provider: b, sources: ["sahibinden"] },
      ]),
      maxRetries: 0,
    });
    const r = await engine.search({ ...opts, maxApiCalls: 2 });
    expect(a.search).toHaveBeenCalledTimes(1);
    expect(b.search).toHaveBeenCalledTimes(1);
    expect(r.telemetry?.totalApiCalls).toBe(2);
    expect(r.telemetry?.configuredProvider).toBe("keyless_fallback");
    expect(r.results[0].telemetry?.provider).toBe("firecrawl_self_hosted");
    expect(r.results[0].listings[0]).toMatchObject({
      priceTL: null,
      availabilityStatus: "unknown",
      evidence: {
        provider: "firecrawl_self_hosted",
        inputType: "index_lead",
        inventoryVerified: false,
      },
    });
  });
  it("does not spend past budget or send unsupported marketplace queries", async () => {
    const a = primary(),
      b = standby();
    const provider = new KeylessSearchProvider([
      { provider: a, sources: ["sahibinden"] },
      { provider: b, sources: ["sahibinden"] },
    ]);
    const engine = new MarketplaceSearchEngine({ provider, maxRetries: 0 });
    expect((await engine.search({ ...opts, maxApiCalls: 1 })).status).toBe("unavailable");
    await expect(
      provider.search({ query: "site:dolap.com item", country: "TR", limit: 10 }),
    ).rejects.toMatchObject({ code: "BLOCKED_URL" });
    expect(a.search).toHaveBeenCalledTimes(1);
    expect(b.search).not.toHaveBeenCalled();
  });
  it("does not fallback after a denial, rate limit, or successful empty search", async () => {
    const b = standby();
    for (const code of ["BLOCKED_URL", "RATE_LIMITED"] as const) {
      const a = {
        name: "searxng",
        search: vi.fn(async () => {
          throw new UcuzuBulError(code, "stop", { retryable: true });
        }),
      };
      const provider = new KeylessSearchProvider([
        { provider: a, sources: ["sahibinden"] },
        { provider: b, sources: ["sahibinden"] },
      ]);
      await expect(
        provider.search({
          query: "site:sahibinden.com item",
          country: "TR",
          limit: 10,
          reserveAdditionalRequest: () => true,
        }),
      ).rejects.toMatchObject({ code });
    }
    const empty = { name: "searxng", search: vi.fn(async () => []) };
    const provider = new KeylessSearchProvider([
      { provider: empty, sources: ["sahibinden"] },
      { provider: b, sources: ["sahibinden"] },
    ]);
    expect(
      await provider.search({
        query: "site:sahibinden.com item",
        country: "TR",
        limit: 10,
        reserveAdditionalRequest: () => true,
      }),
    ).toEqual([]);
    expect(b.search).not.toHaveBeenCalled();
  });
});
