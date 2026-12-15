import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";

import { SelfHostedFirecrawlSearchProvider } from "/ucuzubul-adapter/providers/self-hosted-search.js";

const base = "http://127.0.0.1:3002";
let ready = false;
for (let i = 0; i < 60; i++) {
  try {
    const result = await fetch(base + "/e2e-test", {
      redirect: "error",
      signal: AbortSignal.timeout(1500),
    });
    if (result.status === 200 && (await result.text()) === "OK") {
      ready = true;
      break;
    }
  } catch {
    // The API harness may still be starting.
  }
  await setTimeout(2000);
}
assert.equal(ready, true, "Pinned upstream Firecrawl did not become ready");
const feed = process.env.UCUZUBUL_RUNTIME_FEED;
const item = feed ? JSON.parse(readFileSync(feed, "utf8")) : null;
const domain = feed ? "www.prix-carburants.gouv.fr" : "example.com";
const provider = new SelfHostedFirecrawlSearchProvider({
  endpoint: base,
  allowedDomains: [domain],
  timeoutMs: 15_000,
});
const rows = await provider.search({
  query: "site:" + domain + " " + (item?.title ?? "UcuzuBul Runtime Fixture"),
  limit: 1,
});
assert.deepEqual(rows, [
  {
    url: item?.url ?? "https://example.com/ucuzubul-runtime-fixture",
    title: item?.title ?? "UcuzuBul Runtime Fixture",
    description: item?.content ?? "Synthetic listing snippet. No marketplace was contacted.",
  },
]);
console.log(
  feed
    ? "PASS: pinned Firecrawl and UcuzuBul adapter with a dated government fuel snapshot through the isolated SearXNG-compatible gateway."
    : "UcuzuBul passed the pinned Firecrawl v2.11.162 runtime check against the isolated SearXNG fixture. No marketplace was contacted.",
);
