import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";

import { SelfHostedFirecrawlSearchProvider } from "/ucuzubul-adapter/providers/self-hosted-search.js";

const base = "http://127.0.0.1:3002";
let ready = false;
for (let i = 0; i < 60; i++) {
  try {
    const result = await fetch(base + "/health/readiness", {
      redirect: "error",
      signal: AbortSignal.timeout(1500),
    });
    if (result.ok && (await result.json()).status === "ok") {
      ready = true;
      break;
    }
  } catch {
    // The API harness may still be starting.
  }
  await setTimeout(2000);
}
assert.equal(ready, true, "Pinned upstream Firecrawl did not become ready");
const provider = new SelfHostedFirecrawlSearchProvider({
  endpoint: base,
  allowedDomains: ["example.com"],
  timeoutMs: 15_000,
});
const rows = await provider.search({
  query: "site:example.com UcuzuBul Runtime Fixture",
  limit: 1,
});
assert.deepEqual(rows, [
  {
    url: "https://example.com/ucuzubul-runtime-fixture",
    title: "UcuzuBul Runtime Fixture",
    description: "Synthetic listing snippet. No marketplace was contacted.",
  },
]);
console.log(
  "UcuzuBul passed the pinned Firecrawl v2.11.162 runtime check against the isolated SearXNG fixture. No marketplace was contacted.",
);
