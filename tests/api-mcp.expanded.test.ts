import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  FixtureSearchProvider,
  MarketplaceSearchEngine,
  MemoryTrackerStore,
  PriceTracker,
} from "@ucuzubul/core";
import { createUcuzuBulApiHandler } from "@ucuzubul/api";
import { createUcuzuBulMcpServer } from "@ucuzubul/mcp";

type Case = {
  name: string;
  route: string;
  tool: string;
  args: Record<string, unknown>;
  expected?: Record<string, unknown>;
  error?: string;
};

// Every case is exercised through both actual service entry points. No live providers.
const cases: Case[] = [
  ...(
    [
      ["Çizik veya leke yok", false],
      ["Çizik yok ama ekran çatlak", true],
      ["Telefon şarj olmuyor", true],
      ["Kumanda stick drift", true],
      ["Hasar bulunmamaktadır", false],
      ["No box but broken", true],
      ["Scratch-free screen", false],
      ["Kırığı var", true],
      ["CIZIK YOK", false],
      ["Water damage, no scratches", true],
    ] as const
  ).map(([text, hasDefect]) => ({
    name: `defect: ${text}`,
    route: "/v1/defects/detect",
    tool: "detect_defects",
    args: { text },
    expected: { hasDefect },
  })),
  ...(
    [
      ["iPhone 13 15000 TL", "Kargo 90 TL", 15000, false],
      ["Telefon", "Fiyat: 1000 dolar", null, false],
      ["Telefon", "Kasa çatlak; fiyat: 3000 TL", 3000, true],
      ["Konsol", "32,5 bin TL; çizik yok", 32500, false],
    ] as const
  ).map(([title, description, priceTL, hasDefect]) => ({
    name: `analyze: ${title} ${description}`,
    route: "/v1/listings/analyze",
    tool: "analyze_listing",
    args: { title, description },
    expected: { listing: { priceTL, hasDefect } },
  })),
  ...[
    { name: "private URL", args: { url: "http://127.0.0.1/" }, error: "BLOCKED_URL" },
    { name: "off-marketplace URL", args: { url: "https://example.com/" }, error: "BLOCKED_URL" },
    {
      name: "source mismatch",
      args: { url: "https://dolap.com/urun/test", source: "letgo" },
      error: "INVALID_INPUT",
    },
    { name: "empty listing", args: {}, error: "INVALID_INPUT" },
  ].map((c) => ({ ...c, route: "/v1/listings/analyze", tool: "analyze_listing" })),
  {
    name: "reversed price range",
    route: "/v1/search",
    tool: "search_products",
    args: { query: "iPhone 13", minPriceTL: 10000, maxPriceTL: 5000 },
    error: "INVALID_INPUT",
  },
  ...(
    [
      ["safe mode", { query: "iPhone 13", mode: "safe" }, 1],
      ["all mode", { query: "iPhone 13", mode: "all" }, 2],
      ["price range", { query: "iPhone 13", mode: "all", maxPriceTL: 12000 }, 1],
    ] as const
  ).map(([name, args, totalCount]) => ({
    name,
    route: "/v1/search",
    tool: "search_products",
    args,
    expected: { totalCount },
  })),
  ...["watch", "check", "history"].map((action) => ({
    name: `tracker ${action} without identifier`,
    route: "/v1/tracker",
    tool: "track_price",
    args: { action },
    error: "INVALID_INPUT",
  })),
];

const provider = new FixtureSearchProvider([
  {
    url: "https://dolap.com/urun/test-phone-clean",
    title: "iPhone 13 15000 TL",
    description: "Çiziksiz, Ankara",
  },
  {
    url: "https://dolap.com/urun/test-phone-damaged",
    title: "iPhone 13 10000 TL",
    description: "Ekran çatlak, Ankara",
  },
]);
const engine = new MarketplaceSearchEngine({ provider, maxRetries: 0 });
const tracker = new PriceTracker(new MemoryTrackerStore());
const token = "synthetic-integration-token";
const api = createUcuzuBulApiHandler({ engine, tracker, provider, apiToken: token });
const server = createUcuzuBulMcpServer({ engine, tracker, provider });
const client = new Client({ name: "expanded-test-client", version: "1.0.0" });

beforeAll(async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
});
afterAll(async () => {
  try {
    await client.close();
  } finally {
    await server.close();
  }
});

describe("Expanded REST API integration", () => {
  it.each(cases)("$name", async (c) => {
    const response = await api(
      new Request(`http://localhost${c.route}`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify(c.args),
      }),
    );
    const body: unknown = await response.json();
    expect(response.status).toBe(c.error ? 400 : 200);
    expect(body).toMatchObject(c.error ? { error: true, code: c.error } : c.expected!);
  });
});

describe("Expanded MCP integration", () => {
  it.each(cases)("$name", async (c) => {
    const result = await client.callTool({ name: c.tool, arguments: c.args });
    if (c.error) {
      expect(result.isError).toBe(true);
      const content = result.content as Array<{ type: string; text?: string }>;
      expect(JSON.parse(content[0].text!)).toMatchObject({ error: true, code: c.error });
    } else {
      expect(result.isError ?? false).toBe(false);
      expect(result.structuredContent).toMatchObject(c.expected!);
    }
  });
});
