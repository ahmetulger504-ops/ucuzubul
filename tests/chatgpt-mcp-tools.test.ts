import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import {
  createUcuzuBulChatGptMcpServer,
  type ChatGptMcpDependencies,
} from "../packages/mcp/src/chatgpt-tools.js";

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
