import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import {
  createUcuzuBulChatGptMcpServer,
  type ChatGptMcpDependencies,
} from "../packages/mcp/src/chatgpt-tools.js";

import { startHttpMcpServer } from "../packages/mcp/src/cli.js";

const names = [
  "analyze_external_listings",
  "calculate_market_value",
  "compare_external_listings",
  "extract_listing_defects",
  "rank_listings",
  "validate_product_match",
  "analyze_listing",
  "compare_products",
  "get_price_history",
  "get_search_diagnostics",
  "get_supported_marketplaces",
  "search_products",
  "translate_listing",
  "verify_listing",
].sort();
async function connected(deps: ChatGptMcpDependencies, work: (client: Client) => Promise<void>) {
  const server = createUcuzuBulChatGptMcpServer(deps);
  const client = new Client({ name: "offline-read-only-test", version: "1.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  await server.connect(a);
  try {
    await client.connect(b);
    await work(client);
  } finally {
    await client.close();
    await server.close();
  }
}

afterEach(() => vi.unstubAllGlobals());

it("registers the fourteen read-only tools and gracefully handles every one with no egress", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  await connected({ catalogFile: "", enableLocalGemma: false }, async (client) => {
    const { tools } = await client.listTools();
    expect(tools.map(({ name }) => name).sort()).toEqual(names);
    expect(
      tools.every(
        (tool) => tool.annotations?.readOnlyHint && tool.annotations.destructiveHint === false,
      ),
    ).toBe(true);
    const search = await client.callTool({
      name: "search_products",
      arguments: { query: "iPhone 13 Pro" },
    });
    expect(search.structuredContent).toMatchObject({
      status: "unavailable",
      listings: [],
      firecrawlRequests: 0,
    });
    const verification = await client.callTool({
      name: "verify_listing",
      arguments: { url: "https://www.sahibinden.com/ilan/telefon-123456789/detay" },
    });
    expect(verification.structuredContent).toMatchObject({
      pageVerified: false,
      inventoryVerified: false,
    });
    const analysis = await client.callTool({
      name: "analyze_listing",
      arguments: { title: "iPhone 13 Pro", description: "Kullanılmış, 7000 TL." },
    });
    expect(analysis.structuredContent).toMatchObject({
      status: "analyzed",
      condition: "unknown",
      provenance: "caller_supplied_text",
    });
    const translation = await client.callTool({
      name: "translate_listing",
      arguments: { title: "iPhone 13 Pro", target: "tr" },
    });
    expect(translation.structuredContent).toMatchObject({ status: "client_translation_required" });
    const history = await client.callTool({
      name: "get_price_history",
      arguments: { idOrQuery: "iphone" },
    });
    expect(history.structuredContent).toMatchObject({
      status: "history_unconfigured",
      snapshots: [],
    });
    const markets = await client.callTool({
      name: "get_supported_marketplaces",
      arguments: { country: "GB" },
    });
    expect(markets.structuredContent).toMatchObject({
      country: "GB",
      marketplaces: expect.arrayContaining([
        expect.objectContaining({ source: "ebay_uk", canCheckLive: false }),
      ]),
    });
    const diagnostics = await client.callTool({ name: "get_search_diagnostics", arguments: {} });
    expect(diagnostics.structuredContent).toMatchObject({
      dataMode: "unconfigured",
      lastSearch: { status: "unavailable" },
      firecrawlRequests: 0,
    });
    const comparison = await client.callTool({
      name: "compare_products",
      arguments: { modelKey: "iphone-13-pro-128", currency: "TRY", offers: [] },
    });
    expect(comparison.structuredContent).toMatchObject({
      status: "empty",
      newOffer: null,
      usedOffer: null,
      refurbishedOffer: null,
      differenceMinor: null,
    });
  });
  expect(fetcher).not.toHaveBeenCalled();
});

it("honors explicitly supplied local catalog, with provenance and no claim of availability", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const dir = await mkdtemp(join(tmpdir(), "ucuzubul-chatgpt-fixture-"));
  const file = join(dir, "catalog.json");
  try {
    await writeFile(
      file,
      JSON.stringify([
        {
          url: "https://www.sahibinden.com/ilan/iphone-13-pro-128gb-123456789/detay",
          title: "iPhone 13 Pro 128GB 12000 TL",
          description: "iPhone 13 Pro 128GB",
        },
      ]),
    );
    await connected({ catalogFile: file, enableLocalGemma: false }, async (client) => {
      const search = await client.callTool({
        name: "search_products",
        arguments: { query: "iPhone 13 Pro 128 GB", sources: ["sahibinden"] },
      });
      expect(search.structuredContent).toMatchObject({
        status: "found",
        totalCount: 1,
        dataMode: "operator_supplied_local_catalog",
        listings: [
          expect.objectContaining({
            price: { amount: 12000, currency: "TRY" },
            observedAt: null,
            inventoryVerified: false,
            condition: "unknown",
          }),
        ],
      });
      const verification = await client.callTool({
        name: "verify_listing",
        arguments: { url: "https://www.sahibinden.com/ilan/iphone-13-pro-128gb-123456789/detay" },
      });
      expect(verification.structuredContent).toMatchObject({
        status: "listed_in_local_catalog",
        pageVerified: false,
      });
    });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  expect(fetcher).not.toHaveBeenCalled();
});

it("reports hybrid exclusions and serves a read-only comparison card via MCP", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  await connected({ catalogFile: "", enableLocalGemma: false }, async (client) => {
    const { tools } = await client.listTools();
    const compare = tools.find(({ name }) => name === "compare_external_listings");
    const uri = (compare?._meta?.ui as { resourceUri?: string } | undefined)?.resourceUri;
    expect(uri).toEqual(expect.stringMatching(/^ui:\/\//));
    const r = await client.readResource({ uri: uri! });
    expect(r.contents[0]).toMatchObject({ mimeType: "text/html;profile=mcp-app" });
    const row = {
      title: "iPhone 13 Pro 128 GB",
      description: "",
      price: { amount: 500, currency: "EUR" },
      condition: "used",
      country: "DE",
      evidence: "opened_listing_page",
      observedOn: new Date().toISOString().slice(0, 10),
    };
    const outcome = await client.callTool({
      name: "compare_external_listings",
      arguments: {
        product: { brand: "Apple", model: "iPhone 13 Pro", capacityGb: 128 },
        condition: "used",
        country: "DE",
        currency: "EUR",
        listings: [
          { ...row, url: "https://test.example.com/item/1" },
          { ...row, url: "https://test.example.com/item/2", description: "Generalüberholt." },
        ],
      },
    });
    expect(outcome.structuredContent).toMatchObject({
      status: "observations",
      listings: [expect.objectContaining({ condition: "used", inventoryVerified: false })],
      excludedByReason: { conflicting_condition: 1 },
      networkRequests: 0,
    });
  });
  expect(fetcher).not.toHaveBeenCalled();
});

it("runs the read-only hybrid comparison over the authenticated HTTP MCP transport", async () => {
  const credential = "offline-hybrid-http-fixture-only";
  const server = await startHttpMcpServer({
    port: 0,
    host: "127.0.0.1",
    authToken: credential,
    serverFactory: () =>
      createUcuzuBulChatGptMcpServer({ catalogFile: "", enableLocalGemma: false }),
  });
  const address = server.address();
  if (!address || typeof address === "string") throw Error("missing loopback address");
  const url = new URL(`http://127.0.0.1:${address.port}/mcp`);
  const client = new Client({ name: "hybrid-evidence-http-qa", version: "1.0.0" });
  try {
    const unauthorized = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    });
    expect(unauthorized.status).toBe(401);
    await client.connect(
      new StreamableHTTPClientTransport(url, {
        requestInit: { headers: { authorization: `Bearer ${credential}` } },
      }),
    );
    expect((await client.listTools()).tools.map((x) => x.name).sort()).toEqual(names);
    const record = {
      title: "Vivo X200Pro 16/512 Global",
      description: "Akku: 88 %. Nur Abholung.",
      price: { amount: 500, currency: "EUR" },
      condition: "used",
      country: "DE",
      evidence: "opened_listing_page",
      observedOn: new Date().toISOString().slice(0, 10),
    };
    const result = await client.callTool({
      name: "compare_external_listings",
      arguments: {
        product: { brand: "Vivo", model: "X200 Pro", capacityGb: 512, variant: "global" },
        condition: "used",
        country: "DE",
        currency: "EUR",
        listings: [
          { ...record, url: "https://test.example.com/item/1" },
          { ...record, url: "https://test.example.com/item/2", reportedAvailability: "sold" },
        ],
      },
    });
    expect(result.structuredContent).toMatchObject({
      status: "observations",
      listings: [
        {
          match: { status: "match", capacitySignals: [512], observedVariant: "global" },
          defects: { reportedBatteryHealth: 88 },
          fulfillment: { shipping: "unavailable", pickup: "available" },
          inventoryVerified: false,
        },
      ],
      excludedByReason: { inactive_listing_notice: 1 },
      networkRequests: 0,
    });
  } finally {
    await client.close();
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

it("uses the dated archive only on request, inside the requested market and variant", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  await connected({ catalogFile: "", enableLocalGemma: false }, async (client) => {
    const prompt = await client.getPrompt({
      name: "ikinci_el_arastir",
      arguments: { product: "PlayStation 5", country: "tr" },
    });
    expect(prompt.messages[0].content).toMatchObject({
      type: "text",
      text: expect.stringContaining("compare_external_listings"),
    });
    const lookup = (query: string, country: string, mode?: string) =>
      client.callTool({ name: "search_products", arguments: { query, country, mode } });
    for (const [query, country, amount, currency] of [
      ["iPhone 13 Pro 128 GB", "TR", 33000, "TRY"],
      ["Vivo X200 Pro 512 GB", "DE", 500, "EUR"],
      ["PlayStation 5", "TR", 38000, "TRY"],
    ] as const) {
      expect((await lookup(query, country, "archive")).structuredContent).toMatchObject({
        historicalOnly: true,
        archiveDate: "2026-12-16",
        inventoryVerified: false,
        dataMode: "recorded_archive",
        listings: [
          {
            condition: "used",
            price: { amount, currency },
            observedAt: "2026-12-16",
            availabilityStatus: "unverified",
          },
        ],
      });
      expect((await lookup(query, country)).structuredContent).toMatchObject({
        status: "unavailable",
        dataMode: "unconfigured",
        listings: [],
      });
    }
    for (const [query, country] of [
      ["iPhone 13 Pro 256 GB", "TR"],
      ["Vivo X200 Pro 512 GB", "TR"],
      ["PlayStation 5", "US"],
      ["PlayStation 4", "TR"],
    ]) {
      expect((await lookup(query, country, "archive")).structuredContent).toMatchObject({
        status: "empty",
        listings: [],
      });
    }
  });
  expect(fetcher).not.toHaveBeenCalled();
});

it("does not invent a marketplace for pasted text or echo credentials in signed links", async () => {
  await connected({ catalogFile: "", enableLocalGemma: false }, async (client) => {
    const title = "iPhone 13 Pro";
    const analysis = await client.callTool({
      name: "analyze_listing",
      arguments: { title, description: "Ekran çatlak." },
    });
    expect(analysis.structuredContent).toMatchObject({
      analysis: { listing: { hasDefect: true, id: null, url: null, source: null } },
    });
    for (const name of ["verify_listing", "analyze_listing"]) {
      const url = "https://www.letgo.com/item/iphone-iid-123456789?signature=hidden-value";
      const result = await client.callTool({
        name,
        arguments: name === "verify_listing" ? { url } : { title, url },
      });
      expect(result.structuredContent).toMatchObject({ status: "unsupported_or_invalid_url" });
      expect(JSON.stringify(result)).not.toContain("hidden-value");
    }
  });
});
