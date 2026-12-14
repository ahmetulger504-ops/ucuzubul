import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  FixtureSearchProvider,
  MarketplaceSearchEngine,
  MemoryTrackerStore,
  PriceTracker,
  type RawSearchDocument,
} from "@ucuzubul/core";
import { startUcuzuBulApiServer } from "@ucuzubul/api";
import { startHttpMcpServer } from "@ucuzubul/mcp";
import { UcuzuBulApiError, UcuzuBulClient } from "@ucuzubul/sdk";

const FIXTURES: RawSearchDocument[] = [
  {
    url: "https://www.sahibinden.com/ilan/ps5-slim-1tb-1001/detay",
    title: "PlayStation 5 Slim 1 TB Çiziksiz 19.500 TL",
    description: "İstanbul kutulu faturalı arızasız iki kol.",
  },
  {
    url: "https://dolap.com/urun/ps5-slim-1tb-2001",
    title: "PS5 Slim 1 TB 20.500 TL",
    description: "Ankara temiz sorunsuz.",
  },
  {
    url: "https://www.letgo.com/item/ps5-slim-1tb-iid-3001",
    title: "PS5 Slim 1 TB 21.000 TL",
    description: "İzmir kutusu yok faturası yok.",
  },
  {
    url: "https://www.gardrops.com/kadin/ps5-slim-1tb-4001",
    title: "PS5 Slim 1 TB 22.000 TL",
    description: "Bursa sıfır ayarında.",
  },
];

describe("Phase 3 REST API, OpenAPI, TypeScript SDK & HTTP MCP", () => {
  let apiServer: Awaited<ReturnType<typeof startUcuzuBulApiServer>>;
  let apiBaseUrl: string;
  let mcpHttpServer: Awaited<ReturnType<typeof startHttpMcpServer>>;
  let mcpBaseUrl: string;
  const token = "ucuzubul-secret-token";

  beforeAll(async () => {
    const provider = new FixtureSearchProvider(FIXTURES);
    const engine = new MarketplaceSearchEngine({ provider });
    const tracker = new PriceTracker(new MemoryTrackerStore());

    apiServer = await startUcuzuBulApiServer({
      host: "127.0.0.1",
      port: 0,
      engine,
      tracker,
      provider,
      apiToken: token,
    });
    const addr = apiServer.address() as AddressInfo;
    apiBaseUrl = `http://127.0.0.1:${addr.port}`;

    mcpHttpServer = await startHttpMcpServer({
      host: "127.0.0.1",
      port: 0,
      deps: { engine, tracker, provider },
    });
    const mcpAddr = mcpHttpServer.address() as AddressInfo;
    mcpBaseUrl = `http://127.0.0.1:${mcpAddr.port}`;
  });

  afterAll(async () => {
    await Promise.all([
      new Promise<void>((resolve) => apiServer.close(() => resolve())),
      new Promise<void>((resolve) => mcpHttpServer.close(() => resolve())),
    ]);
  });

  it("enforces Bearer auth and serves OpenAPI 3.1 + health", async () => {
    const unauthClient = new UcuzuBulClient({ baseUrl: apiBaseUrl, maxRetries: 0 });
    const health = await unauthClient.health();
    expect(health.status).toBe("ok");

    const spec = (await unauthClient.openapi()) as {
      openapi: string;
      paths: Record<string, unknown>;
    };
    expect(spec.openapi).toBe("3.1.0");
    expect(spec.paths["/v1/search"]).toBeTruthy();

    await expect(unauthClient.detectDefects("çiziksiz")).rejects.toThrow(UcuzuBulApiError);
  });

  it("executes all REST endpoints via UcuzuBulClient SDK", async () => {
    const client = new UcuzuBulClient({ baseUrl: apiBaseUrl, apiToken: token });

    const search = (await client.searchProducts({ query: "PS5 Slim", mode: "safe" })) as {
      totalCount: number;
      listings: Array<{ priceTL: number }>;
    };
    expect(search.totalCount).toBe(4);
    expect(search.listings[0].priceTL).toBe(19500);

    const compare = (await client.comparePrices({ query: "PS5 Slim" })) as {
      bySource: unknown[];
      bestOverallDeal: { listing: { priceTL: number } };
    };
    expect(compare.bySource.length).toBe(4);
    expect(compare.bestOverallDeal.listing.priceTL).toBe(19500);

    const defects = (await client.detectDefects("Ekran çatlak ama çizik yok")) as {
      hasDefect: boolean;
      matchedTerms: string[];
    };
    expect(defects.hasDefect).toBe(true);
    expect(defects.matchedTerms).toContain("çatlak");

    const analyzed = (await client.analyzeListing({
      url: "https://www.sahibinden.com/ilan/ps5-slim-1tb-1001/detay",
      compareToMarket: true,
      query: "PS5 Slim",
    })) as { listing: { priceTL: number }; deal: { dealScore: number } };
    expect(analyzed.listing.priceTL).toBe(19500);
    expect(analyzed.deal.dealScore).toBeGreaterThan(50);

    const mkt = (await client.estimateMarketValue({ query: "PS5 Slim" })) as {
      medianTL: number;
      sampleSize: number;
    };
    expect(mkt.sampleSize).toBe(4);
    expect(mkt.medianTL).toBeGreaterThanOrEqual(20500);

    const deal = (await client.calculateDealScore({
      query: "PS5 Slim",
      listing: { title: "PS5 Slim 1 TB 18.000 TL", description: "Temiz kutulu", source: "dolap" },
    })) as { deal: { dealScore: number } };
    expect(deal.deal.dealScore).toBeGreaterThan(60);

    const risk = (await client.assessListingRisk({
      query: "PS5 Slim",
      listing: {
        title: "PS5 Slim 5.000 TL",
        description: "Kapora gönderin whatsapp yazın",
        source: "sahibinden",
      },
    })) as { riskLevel: string };
    expect(["high", "critical"]).toContain(risk.riskLevel);

    const alts = (await client.findAlternatives({
      query: "PS5 Slim",
      maxPriceTL: 21500,
      limit: 2,
    })) as {
      alternatives: unknown[];
    };
    expect(alts.alternatives.length).toBe(2);

    const watch = (await client.trackPrice({
      action: "watch",
      query: "PS5 Slim",
      targetPriceTL: 20000,
    })) as { watch: { id: string } };
    const checked = (await client.trackPrice({
      action: "check",
      idOrQuery: watch.watch.id,
    })) as { targetAlertTriggered: boolean };
    expect(checked.targetAlertTriggered).toBe(true);
    const list = (await client.listWatches()) as { count: number };
    expect(list.count).toBe(1);
    const removed = (await client.removeWatch(watch.watch.id)) as { removed: boolean };
    expect(removed.removed).toBe(true);
  });

  it("blocks SSRF URLs on REST /v1/listings/analyze and serves MCP HTTP health", async () => {
    const client = new UcuzuBulClient({ baseUrl: apiBaseUrl, apiToken: token, maxRetries: 0 });
    await expect(
      client.analyzeListing({ url: "http://169.254.169.254/latest/meta-data" }),
    ).rejects.toMatchObject({ status: 400, code: "BLOCKED_URL" });

    const mcpHealth = await fetch(`${mcpBaseUrl}/health`);
    expect(mcpHealth.status).toBe(200);
    const json = (await mcpHealth.json()) as { status: string; transport: string };
    expect(json.status).toBe("ok");
    expect(json.transport).toBe("streamable-http");
  });
});
