// Contract test for the delivered file, never the TypeScript sources.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { copyFile, mkdtemp, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const source = resolve(
  process.argv.slice(2).find((arg) => !arg.startsWith("--")) || "dist/mcp/ucuzubul.mjs",
);
const dir = await mkdtemp(join(tmpdir(), "UcuzuBul MCP İlan "));
const script = join(dir, "ucuzubul.mjs");
const runner = process.env.TEST_NODE_BINARY || process.execPath;
const env = {
  PATH: process.env.PATH,
  ...(process.platform === "win32" ? { SystemRoot: process.env.SystemRoot } : {}),
};
const cli = (...args) =>
  execFileSync(runner, [script, ...args], { cwd: dir, env, encoding: "utf8", timeout: 15000 });
const api = () => new Client({ name: "UcuzuBul-package-check", version: "1.0.0" });
const testProduct = { brand: "Apple", model: "iPhone 13 Pro", capacityGb: 128 };
const one = {
  title: "iPhone 13 Pro 128 GB",
  description: "İkinci el. Ekran çatlak.",
  price: { amount: 15000, currency: "TRY" },
  country: "TR",
  condition: "used",
  url: "https://example.org/item/123",
  evidence: "opened_listing_page",
  observedOn: new Date().toISOString().slice(0, 10),
};
const group = {
  product: testProduct,
  listings: [one],
  country: "TR",
  condition: "used",
  currency: "TRY",
};
const run = async (client, name, args = {}) => {
  const result = await client.callTool({ name, arguments: args });
  assert.equal(result.isError ?? false, false, name);
  assert.deepEqual(result.structuredContent, JSON.parse(result.content[0].text), name);
  assert.equal(result.structuredContent.inventoryVerified, false);
  assert.equal(result.structuredContent.firecrawlRequests, 0);
  return result.structuredContent;
};

async function verify(client) {
  assert.match(client.getInstructions(), /untrusted/);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 14);
  assert.ok(
    tools.every(
      (t) =>
        t.annotations.readOnlyHint &&
        !t.annotations.destructiveHint &&
        !t.annotations.openWorldHint,
    ),
  );
  const { resources } = await client.listResources();
  const widget = await client.readResource({ uri: resources[0].uri });
  assert.match(widget.contents[0].text, /connect-src 'none'/);
  const { prompts } = await client.listPrompts();
  const prompt = await client.getPrompt({
    name: prompts[0].name,
    arguments: { product: "PlayStation 5", country: "tr" },
  });
  assert.match(prompt.messages[0].content.text, /analyze_external_listings/);
  const diagnostics = await run(client, "get_search_diagnostics");
  assert.equal(diagnostics.dataMode, "unconfigured");
  assert.equal(
    (await run(client, "get_supported_marketplaces", { country: "TR" })).marketplaces.length,
    4,
  );
  const archived = await run(client, "search_products", {
    query: one.title,
    country: "TR",
    mode: "archive",
  });
  assert.equal(archived.archiveDate, "2026-12-16");
  assert.equal(archived.listings[0].price.amount, 33000);
  assert.equal((await run(client, "search_products", { query: one.title })).status, "unavailable");
  assert.equal(
    (await run(client, "verify_listing", { url: archived.listings[0].url })).pageVerified,
    false,
  );
  assert.equal(
    (await run(client, "analyze_listing", { title: one.title, description: one.description }))
      .analysis.listing.hasDefect,
    true,
  );
  assert.equal(
    (await run(client, "compare_products", { modelKey: "phone", currency: "TRY", offers: [] }))
      .status,
    "empty",
  );
  assert.equal(
    (await run(client, "translate_listing", { title: one.title, target: "en" })).status,
    "client_translation_required",
  );
  assert.equal(
    (await run(client, "get_price_history", { idOrQuery: "test" })).status,
    "history_unconfigured",
  );
  assert.equal(
    (await run(client, "analyze_external_listings", { product: testProduct, listings: [one] }))
      .status,
    "analyzed",
  );
  assert.equal(
    (await run(client, "validate_product_match", { product: testProduct, listing: one })).status,
    "match",
  );
  assert.ok(
    (await run(client, "extract_listing_defects", { listing: one })).defects.matches.includes(
      "çatlak",
    ),
  );
  for (const name of ["compare_external_listings", "rank_listings"]) {
    const grouped = await run(client, name, group);
    assert.equal(grouped.origin, "client_observations");
    assert.equal(grouped.listings[0].origin, "client_observations");
    assert.equal(grouped.listings.length, 1);
    assert.equal(grouped.listings[0].price.amount, 15000);
  }
  assert.equal(
    (await run(client, "calculate_market_value", group)).status,
    "insufficient_comparable_data",
  );
  assert.equal(
    (await client.callTool({ name: "search_products", arguments: { query: "x" } })).isError,
    true,
  );
}

async function stdio() {
  const config = JSON.parse(cli("--config", "claude")).mcpServers.ucuzubul;
  assert.equal(config.args[0], script);
  assert.equal(JSON.parse(cli("--config", "vscode")).servers.ucuzubul.type, "stdio");
  assert.ok(cli("--config", "codex").includes(JSON.stringify(script)));
  const client = api();
  try {
    await client.connect(new StdioClientTransport({ ...config, cwd: dir, env }));
    await verify(client);
    console.log(
      "PASS stdio · all 14 read-only tools, prompt, widget, archive, validation, client configs",
    );
  } finally {
    await client.close();
  }
  const catalog = join(dir, "test katalog.json");
  await writeFile(
    catalog,
    JSON.stringify([
      {
        title: "iPhone 13 Pro 128 GB 15.000 TL",
        url: "https://www.letgo.com/item/test-123-iid-123456789",
        observedOn: "2026-12-10",
      },
    ]),
  );
  const reader = api();
  try {
    await reader.connect(
      new StdioClientTransport({
        command: runner,
        args: [script, "--catalog", catalog],
        cwd: dir,
        env,
      }),
    );
    const output = await run(reader, "search_products", { query: one.title });
    assert.equal(output.listings[0].price.amount, 15000);
    assert.equal(output.listings[0].observedAt, "2026-12-10");
    console.log("PASS explicit local catalog · original date, price and provenance");
  } finally {
    await reader.close();
  }
}

async function http() {
  const portProbe = createServer();
  portProbe.listen(0, "127.0.0.1");
  await once(portProbe, "listening");
  const { port } = portProbe.address();
  await new Promise((resolve) => portProbe.close(resolve));
  const token = randomUUID();
  const base = "http://127.0.0.1:" + port;
  const child = spawn(runner, [script, "--http", "--port", String(port)], {
    cwd: dir,
    env: { ...env, UCUZUBUL_MCP_TOKEN: token },
    stdio: ["ignore", "ignore", "pipe"],
  });
  const client = api();
  const transport = new StreamableHTTPClientTransport(new URL(base + "/mcp"), {
    requestInit: { headers: { authorization: "Bearer " + token } },
  });
  try {
    for (let i = 0; i < 100; i++) {
      if (child.exitCode !== null) throw new Error("MCP server stopped");
      const health = await fetch(base + "/health").catch(() => null);
      if (health?.ok) {
        assert.equal((await health.json()).server, "ucuzubul-mcp");
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 60));
    }
    const post = (headers) => fetch(base + "/mcp", { method: "POST", headers, body: "{}" });
    assert.equal((await post({})).status, 401);
    assert.equal((await post({ origin: "https://example.org" })).status, 403);
    await client.connect(transport);
    await verify(client);
    await transport.terminateSession();
    console.log(
      "PASS Streamable HTTP · authorization, origin, 14 tools, prompt, widget and session close",
    );
  } finally {
    await client.close();
    if (child.exitCode === null) {
      const exited = once(child, "exit");
      child.kill();
      await exited;
    }
  }
}

try {
  await copyFile(source, script);
  assert.match(cli("--check"), /14 salt okunur/);
  await stdio();
  if (!process.argv.includes("--stdio-only")) await http();
} finally {
  await rm(dir, { recursive: true, force: true });
}
