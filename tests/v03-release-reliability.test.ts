import { mkdtemp, rm, writeFile } from "node:fs/promises";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { describe, expect, it } from "vitest";
import { createUcuzuBulApiHandler } from "@ucuzubul/api";
import {
  MarketplaceSearchEngine,
  MemoryTrackerStore,
  PriceTracker,
  detectDefects,
  estimateMarketValue,
  evaluateProductMatch,
  extractPriceTLDetailed,
  type RawSearchDocument,
  type SearchProvider,
} from "@ucuzubul/core";
import { startHttpMcpServer } from "@ucuzubul/mcp";

const SAMPLE_CATALOG = [
  {
    url: "https://www.sahibinden.com/ilan/iphone-13-128gb-v03-1/detay",
    title: "iPhone 13 128 GB Çiziksiz 23.000 TL",
    description: "İstanbul kutulu faturalı, scratch-free, never repaired.",
  },
  {
    url: "https://dolap.com/urun/iphone-13-128gb-v03-2",
    title: "iPhone 13 128 GB Mint Condition 24.000 TL",
    description: "Ankara no scratches, temiz cihaz.",
  },
  {
    url: "https://www.letgo.com/item/iphone-13-128gb-iid-v03-3",
    title: "iPhone 13 128 GB Broken Screen 11.000 TL",
    description: "İzmir cracked screen, for parts or repair.",
  },
];

describe("v0.3 Shopping Intelligence: Bilingual defects, variants, placeholders & duplicates", () => {
  it("detects English defects and handles English/Turkish negations accurately", () => {
    const clean = detectDefects(
      "Mint condition, scratch-free, defect-free, no cracks, never repaired, çiziksiz arızasız.",
    );
    expect(clean.hasDefect).toBe(false);
    expect(clean.conditionGrade).toBe("mint");
    expect(clean.negatedTerms.length).toBeGreaterThanOrEqual(4);

    const minorEn = detectDefects("Minor dent and light scratch on corner, no box.");
    expect(minorEn.hasDefect).toBe(true);
    expect(minorEn.severity).toBe("minor");
    expect(minorEn.hasWarning).toBe(true);
    expect(minorEn.warningTerms).toContain("no box");

    const criticalEn = detectDefects("Water damage, not working, for parts only.");
    expect(criticalEn.hasDefect).toBe(true);
    expect(criticalEn.severity).toBe("critical");
    expect(criticalEn.conditionGrade).toBe("defective");
  });

  it("recognizes storage, chip, and edition variant mismatches", () => {
    const storageConflict = evaluateProductMatch(
      "iPhone 13 128 GB",
      "iPhone 13 256 GB Kutulu",
      "Temiz",
    );
    expect(storageConflict.matched).toBe(true);
    expect(storageConflict.variantMismatch).toBe(true);
    expect(storageConflict.mismatchReasons).toContain("storage:256gb!=128gb");

    const chipConflict = evaluateProductMatch("MacBook Air M2", "MacBook Air M1 256 GB", "Temiz");
    expect(chipConflict.matched).toBe(true);
    expect(chipConflict.variantMismatch).toBe(true);
    expect(chipConflict.mismatchReasons).toContain("chip:m1!=m2");

    const switchOled = evaluateProductMatch("Nintendo Switch", "Switch OLED Kutulu", "Temiz");
    expect(switchOled.matched).toBe(true);
    expect(switchOled.variantMismatch).toBe(true);
  });

  it("downgrades placeholder/symbolic price confidence and deduplicates only identical listing URLs", async () => {
    const placeholder = extractPriceTLDetailed({
      title: "iPhone 13 128 GB 1.000 TL",
      description: "Fiyat temsili yazılmıştır, teklif usulü satılık.",
    });
    expect(placeholder.priceTL).toBe(1000);
    expect(placeholder.confidence).toBeLessThan(0.5);

    const docs: RawSearchDocument[] = [
      {
        url: "https://www.sahibinden.com/ilan/iphone-13-repost-a/detay",
        title: "iPhone 13 128 GB Temiz 23.500 TL",
        description: "İstanbul kutulu.",
      },
      {
        url: "https://www.sahibinden.com/ilan/iphone-13-repost-a/detay?utm_source=duplicate",
        title: "iPhone 13 128 GB Temiz 23.500 TL",
        description: "İstanbul kutulu.",
      },
      {
        url: "https://www.sahibinden.com/ilan/iphone-13-separate-listing/detay",
        title: "iPhone 13 128 GB Temiz 23.500 TL",
        description: "Kutulu.",
      },
      {
        url: "https://dolap.com/urun/iphone-13-128gb-2",
        title: "iPhone 13 128 GB Temiz 24.500 TL",
        description: "Ankara faturalı.",
      },
    ];

    const engine = new MarketplaceSearchEngine({
      provider: {
        name: "dup-test",
        async search({ query }) {
          const dom = /site:([^\s]+)/.exec(query)?.[1] ?? "";
          return docs.filter((d) => d.url.includes(dom));
        },
      },
    });

    const res = await engine.search({
      query: "iPhone 13 128 GB",
      sources: ["sahibinden", "dolap"],
    });
    const sahibindenRes = res.results.find((r) => r.source === "sahibinden")!;
    expect(sahibindenRes.listings.length).toBe(2);
    expect(sahibindenRes.telemetry?.duplicatesRemoved).toBeGreaterThanOrEqual(1);

    const est = estimateMarketValue(
      res.results.flatMap((r) => r.listings),
      {
        query: "iPhone 13 128 GB",
      },
    );
    expect(est.sampleSize).toBe(3);
    expect(est.medianTL).toBe(23500);
  });
});

describe("v0.3 Real MCP Transports (stdio & Streamable HTTP) & Security", () => {
  it("connects a real MCP Client over stdio transport and exercises core tools", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ucuzubul-stdio-"));
    const catalogPath = join(dir, "catalog.json");
    const trackerPath = join(dir, "tracker.json");
    await writeFile(catalogPath, JSON.stringify(SAMPLE_CATALOG), "utf8");

    const cliPath = resolve(process.cwd(), "packages/mcp/dist/cli.js");
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [cliPath],
      env: {
        ...process.env,
        ELECTRON_RUN_AS_NODE: "1",
        UCUZUBUL_CATALOG_FILE: catalogPath,
        UCUZUBUL_TRACKER_FILE: trackerPath,
      },
    });
    const client = new Client({ name: "stdio-e2e-client", version: "0.3.0-rc.2" });

    try {
      await client.connect(transport);
      const listed = await client.listTools();
      expect(listed.tools.length).toBe(9);

      const search = await client.callTool({
        name: "search_products",
        arguments: { query: "iPhone 13", mode: "safe" },
      });
      const data = search.structuredContent as { totalCount: number; status: string };
      expect(data.totalCount).toBe(2);

      const defect = await client.callTool({
        name: "detect_defects",
        arguments: { text: "Cracked screen and water damage" },
      });
      expect((defect.structuredContent as { severity: string }).severity).toBe("critical");

      const watch = await client.callTool({
        name: "track_price",
        arguments: { action: "watch", query: "iPhone 13", targetPriceTL: 24000 },
      });
      const watchId = (watch.structuredContent as { watch: { id: string } }).watch.id;
      const checked = await client.callTool({
        name: "track_price",
        arguments: { action: "check", idOrQuery: watchId },
      });
      expect(
        (checked.structuredContent as { targetAlertTriggered: boolean }).targetAlertTriggered,
      ).toBe(true);
    } finally {
      await client.close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("validates Streamable HTTP MCP client interoperability and security controls", async () => {
    const server = await startHttpMcpServer({
      host: "127.0.0.1",
      port: 0,
      authToken: "mcp-secret-token",
      allowedOrigin: "https://trusted.example.com",
      rateLimitCapacity: 15,
      rateLimitRefillPerSecond: 10,
      deps: {
        tracker: new PriceTracker(new MemoryTrackerStore()),
        provider: {
          name: "http-mcp-fixture",
          async search({ query }) {
            const dom = /site:([^\s]+)/.exec(query)?.[1] ?? "";
            return SAMPLE_CATALOG.filter((d) => d.url.includes(dom));
          },
        },
      },
    });

    const addr = server.address() as AddressInfo;
    const baseUrl = `http://127.0.0.1:${addr.port}`;

    try {
      // Security checks before connecting client
      const noAuth = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize" }),
      });
      expect(noAuth.status).toBe(401);

      const badOrigin = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          authorization: "Bearer mcp-secret-token",
          origin: "https://evil.example.com",
          "content-type": "application/json",
        },
        body: JSON.stringify({}),
      });
      expect(badOrigin.status).toBe(403);

      const badJson = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          authorization: "Bearer mcp-secret-token",
          "content-type": "application/json",
        },
        body: "{bad-json",
      });
      expect(badJson.status).toBe(400);

      const unknownSession = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          authorization: "Bearer mcp-secret-token",
          "mcp-session-id": "non-existent-session",
          "content-type": "application/json",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" }),
      });
      expect(unknownSession.status).toBe(404);

      const uninitPost = await fetch(`${baseUrl}/mcp`, {
        method: "POST",
        headers: {
          authorization: "Bearer mcp-secret-token",
          "content-type": "application/json",
        },
        body: JSON.stringify({ jsonrpc: "2.0", id: 3, method: "tools/list" }),
      });
      expect(uninitPost.status).toBe(400);

      // Connect real StreamableHTTPClientTransport
      const client = new Client({ name: "http-e2e-client", version: "0.3.0-rc.2" });
      const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
        requestInit: {
          headers: { authorization: "Bearer mcp-secret-token" },
        },
      });
      await client.connect(transport);
      try {
        const listed = await client.listTools();
        expect(listed.tools.length).toBe(9);

        const [compareRes, defectRes] = await Promise.all([
          client.callTool({ name: "compare_prices", arguments: { query: "iPhone 13" } }),
          client.callTool({ name: "detect_defects", arguments: { text: "scratch-free mint" } }),
        ]);
        expect(
          (compareRes.structuredContent as { marketEstimate: { medianTL: number } }).marketEstimate
            .medianTL,
        ).toBe(23500);
        expect((defectRes.structuredContent as { hasDefect: boolean }).hasDefect).toBe(false);
      } finally {
        await client.close();
      }
    } finally {
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    }
  });
});

describe("v0.3 REST API Reliability: malformed input, timeouts, secret redaction, rate limits & coalescing", () => {
  it("handles malformed JSON, oversized payloads, secret redaction, timeouts, and rate limits", async () => {
    let providerCalls = 0;
    const flakyProvider: SearchProvider = {
      name: "flaky-test",
      async search({ query }) {
        providerCalls += 1;
        if (query.includes("secret-fail")) {
          throw new Error("Upstream failed with key fc-supersecret1234567890");
        }
        if (query.includes("slow-timeout")) {
          await new Promise((r) => setTimeout(r, 400));
          return [];
        }
        await new Promise((r) => setTimeout(r, 25));
        return [
          {
            url: "https://dolap.com/urun/iphone-13-128gb-1",
            title: "iPhone 13 128 GB 23.000 TL",
            description: "Temiz çiziksiz",
          },
        ];
      },
    };

    const engine = new MarketplaceSearchEngine({
      provider: flakyProvider,
      requestTimeoutMs: 200,
      maxRetries: 0,
    });
    const handler = createUcuzuBulApiHandler({
      engine,
      tracker: new PriceTracker(new MemoryTrackerStore()),
      apiToken: "api-token-123",
      rateLimitBurst: 8,
      rateLimitPerSecond: 1,
    });

    // 1. Malformed JSON -> 400
    const badJsonRes = await handler(
      new Request("http://127.0.0.1/v1/defects/detect", {
        method: "POST",
        headers: { authorization: "Bearer api-token-123", "content-type": "application/json" },
        body: "{not-valid-json",
      }),
    );
    expect(badJsonRes.status).toBe(400);

    // 2. Oversized body -> 413
    const hugeRes = await handler(
      new Request("http://127.0.0.1/v1/defects/detect", {
        method: "POST",
        headers: { authorization: "Bearer api-token-123", "content-type": "application/json" },
        body: JSON.stringify({ text: "a".repeat(600_000) }),
      }),
    );
    expect(hugeRes.status).toBe(413);

    // Reject inverted price bounds before making upstream calls.
    const reversedRange = await handler(
      new Request("http://127.0.0.1/v1/search", {
        method: "POST",
        headers: { authorization: "Bearer api-token-123", "content-type": "application/json" },
        body: JSON.stringify({ query: "iPhone 13", minPriceTL: 30000, maxPriceTL: 10000 }),
      }),
    );
    expect(reversedRange.status).toBe(400);

    // 3. Secret redaction on upstream failure (use maxApiCalls: 1 so breaker doesn't trip prematurely)
    const failSearchRes = await handler(
      new Request("http://127.0.0.1/v1/search", {
        method: "POST",
        headers: { authorization: "Bearer api-token-123", "content-type": "application/json" },
        body: JSON.stringify({ query: "secret-fail", sources: ["dolap"], maxApiCalls: 1 }),
      }),
    );
    const failJson = (await failSearchRes.json()) as { sourceErrors: Array<{ error: string }> };
    expect(failSearchRes.status).toBe(200);
    expect(failJson.sourceErrors[0].error).not.toContain("fc-supersecret1234567890");

    // 4. Timeout surfaced safely as TIMEOUT errorCode
    const timeoutRes = await handler(
      new Request("http://127.0.0.1/v1/search", {
        method: "POST",
        headers: { authorization: "Bearer api-token-123", "content-type": "application/json" },
        body: JSON.stringify({ query: "slow-timeout", sources: ["dolap"], maxApiCalls: 1 }),
      }),
    );
    const timeoutJson = (await timeoutRes.json()) as { sourceErrors: Array<{ errorCode: string }> };
    expect(timeoutJson.sourceErrors[0].errorCode).toBe("TIMEOUT");

    // 5. Concurrent identical requests coalesce upstream calls (still < 4 failures so breaker is closed)
    const beforeCalls = providerCalls;
    const reqInit = () =>
      new Request("http://127.0.0.1/v1/search", {
        method: "POST",
        headers: { authorization: "Bearer api-token-123", "content-type": "application/json" },
        body: JSON.stringify({ query: "iPhone 13", sources: ["dolap"], maxApiCalls: 1 }),
      });
    const [r1, r2] = await Promise.all([handler(reqInit()), handler(reqInit())]);
    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(providerCalls - beforeCalls).toBe(1);

    // 6. Exhaust rate limit -> 429
    let got429 = false;
    for (let i = 0; i < 6; i += 1) {
      const res = await handler(
        new Request("http://127.0.0.1/v1/defects/detect", {
          method: "POST",
          headers: { authorization: "Bearer api-token-123", "content-type": "application/json" },
          body: JSON.stringify({ text: "çiziksiz" }),
        }),
      );
      if (res.status === 429) {
        got429 = true;
        break;
      }
    }
    expect(got429).toBe(true);
  });
});
