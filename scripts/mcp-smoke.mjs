// Run via stdin from /app inside the demo MCP container (uses its installed SDK).
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
const base = `http://127.0.0.1:${process.env.UCUZUBUL_MCP_PORT || 3100}`;
const token = process.env.UCUZUBUL_MCP_TOKEN;
assert.ok(token, "Set UCUZUBUL_MCP_TOKEN first");
assert.equal((await fetch(`${base}/health`, { signal: AbortSignal.timeout(5000) })).status, 200);
const unauthorized = await fetch(`${base}/mcp`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: "{}",
  signal: AbortSignal.timeout(5000),
});
assert.equal(unauthorized.status, 401);
const client = new Client({ name: "container-smoke-test", version: "1.0.0" });
const transport = new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
  requestInit: { headers: { authorization: `Bearer ${token}` } },
});
try {
  await client.connect(transport);
  const { tools } = await client.listTools();
  assert.equal(tools.length, 9);
  const result = await client.callTool({
    name: "search_products",
    arguments: {
      query: "iPhone 13 128 GB",
      mode: "safe",
      sources: ["sahibinden", "dolap", "letgo", "gardrops"],
      verifyFreshness: false,
    },
  });
  assert.equal(result.isError ?? false, false);
  const data = result.structuredContent;
  assert.equal(data.status, "ok");
  assert.equal(data.telemetry.provider, "authorized_local_catalog");
  assert.equal(data.totalCount, 3);
  assert.deepEqual(
    data.listings.map((item) => item.priceTL),
    [23500, 24000, 24800],
  );
  console.log("PASS: MCP health, auth, real client transport, nine tools and demo search");
} finally {
  await client.close();
}
