import test from "node:test";
import assert from "node:assert/strict";
import { UcuzuBulClient } from "../.ucuzubul/offline-sdk/client.js";

test("TypeScript SDK refuses redirects and never forwards bearer token", async () => {
  let calls = 0;
  const client = new UcuzuBulClient({
    apiToken: "test-secret",
    fetchFn: async (_url, init) => {
      calls++;
      assert.equal(init.redirect, "manual");
      return new Response(null, { status: 302, headers: { location: "https://example.com/" } });
    },
  });
  await assert.rejects(client.health(), (err) => err.status === 302);
  assert.equal(calls, 1);
});
test("TypeScript SDK rejects non-object and malformed JSON success response", async () => {
  for (const body of ["null", "[]", "<html>Error</html>"]) {
    const client = new UcuzuBulClient({ fetchFn: async () => new Response(body) });
    await assert.rejects(client.health(), (err) => err.code === "INVALID_RESPONSE");
  }
});
test("TypeScript SDK does not replay tracker mutations", async () => {
  let calls = 0;
  const client = new UcuzuBulClient({
    maxRetries: 2,
    fetchFn: async () => {
      calls++;
      return new Response('{"code":"RATE_LIMITED"}', { status: 429 });
    },
  });
  await assert.rejects(
    client.trackPrice({ action: "check", idOrQuery: "watch-id" }),
    (err) => err.status === 429,
  );
  assert.equal(calls, 1);
});
