import assert from "node:assert/strict";
import test from "node:test";
import worker from "./.preview/server/index.js";
const req = (method, params) =>
  worker.fetch(
    new Request("https://test.invalid/mcp", {
      method: "POST",
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    }),
  );
const send = async (method, params) => (await req(method, params)).json();
const call = (name, args) => send("tools/call", { name, arguments: args });
const content = (value) => JSON.parse(value.result.content[0].text);
test("native MCP discovery and list", async () => {
  assert.deepEqual((await send("server/discover")).result.supportedVersions, ["2026-07-28"]);
  assert.equal((await send("tools/list")).result.tools.length, 3);
});
test("core registry never claims live evidence", async () => {
  const rows = content(await call("get_supported_marketplaces", { country: "TR" })).marketplaces;
  assert.ok(rows.some((r) => r.source === "dolap"));
  assert.ok(rows.every((r) => r.liveVerified === false && r.automatedAccess === "not_verified"));
});
test("bounded provider request, no proxy, evidence not promoted", async (t) => {
  const mock = t.mock.method(globalThis, "fetch", async (url, init) => {
    assert.equal(url, "https://www.pricelists.org/api/agent/v1/search");
    assert.equal(init.redirect, "error");
    assert.equal(init.method, "POST");
    assert.deepEqual(JSON.parse(init.body).shipTo, { country: "TR" });
    return Response.json({ rankings: { cheapest: { offers: [{ title: "unverified" }] } } });
  });
  assert.equal(
    (await call("search_products", { model: "arbitrary text", country: "TR" })).error.code,
    -32602,
  );
  assert.equal(
    (
      await call("search_products", {
        model: "iPhone 13 Pro 128 GB",
        country: "TR",
        url: "http://127.0.0.1",
      })
    ).error.code,
    -32602,
  );
  assert.equal(mock.mock.callCount(), 0);
  const output = content(
    await call("search_products", { model: "iPhone 13 Pro 128 GB", country: "TR" }),
  );
  assert.equal(output.status, "unverified_candidates");
  assert.equal(output.verifiedOffers, null);
  assert.equal(mock.mock.callCount(), 1);
});
test("oversized and non-POST inputs", async () => {
  assert.equal(
    (
      await worker.fetch(
        new Request("https://test.invalid/mcp", { method: "POST", body: "x".repeat(8193) }),
      )
    ).status,
    413,
  );
  assert.equal((await worker.fetch(new Request("https://test.invalid/mcp"))).status, 405);
});
