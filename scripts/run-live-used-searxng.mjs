import assert from "node:assert/strict";
import { createServer } from "node:http";
import { createConnection, createServer as createTcpServer, isIPv4 } from "node:net";
import { SearXngSearchProvider } from "../packages/core/dist/providers/self-hosted-search.js";
import { observe } from "./audit-pricelists-electronics.mjs";

const country = process.env.AUDIT_COUNTRY ?? "TR";
const locale = {
  TR: { language: "tr", used: "ikinci el" },
  GB: { language: "en", used: "second hand" },
  DE: { language: "de", used: "gebraucht" },
}[country];
assert.ok(locale);
const cases = [
  [`Vivo X200 Pro 512 GB ${locale.used}`, "Vivo X200 Pro", 512],
  [`iPhone 13 Pro A2638 128 GB ${locale.used}`, "iPhone 13 Pro", 128],
  [`PlayStation 5 CFI-1000 ${locale.used}`, "PlayStation 5", null],
];
const clean = (s) => s.replace(/^site:pricelists\.org +/i, "").trim();
const searx = new URL(process.env.SEARXNG_URL ?? "http://127.0.0.1:8180");
assert.equal(searx.origin, "http://127.0.0.1:8180");
const bridge = process.env.AUDIT_BRIDGE_IP ?? "";
const engine = process.env.AUDIT_ENGINE_IP ?? "";
const privateBridgeIp = (ip) =>
  isIPv4(ip) && /^(?:172\.(?:1[6-9]|2\d|3[01])\.|10\.|192\.168\.)/.test(ip);
assert.ok(privateBridgeIp(bridge) && privateBridgeIp(engine) && bridge !== engine);
const proxy = createTcpServer((client) => {
  const upstream = createConnection({ host: engine, port: 8080 });
  client.on("error", () => upstream.destroy());
  upstream.on("error", () => client.destroy());
  client.on("close", () => upstream.destroy());
  upstream.on("close", () => client.destroy());
  client.pipe(upstream).pipe(client);
});
const log = (record) => console.log(JSON.stringify(record));

const observations = new Map();
let blocked = false;
const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  const query = clean(url.searchParams.get("q") ?? "");
  const target = cases.find(([label]) => query === label);
  if (req.method !== "GET" || url.pathname !== "/search" || !target) {
    return res.writeHead(404).end();
  }
  if (blocked) return res.writeHead(403).end();
  if (observations.has(query)) return res.writeHead(409).end();
  observations.set(query, null);
  const observation = await observe(query, {
    matchQuery: target[1],
    country,
    locale: locale.language,
  });
  observations.set(query, observation);
  if ([401, 403, 407, 429].includes(observation.httpStatus)) blocked = true;
  if (!["matched", "empty", "no_exact_matches"].includes(observation.status)) {
    return res.writeHead(502).end();
  }
  const seen = new Set();
  const results = observation.results.filter((item) => {
    const capacity = target[2];
    const explicit = [
      ...item.title.matchAll(/\b(\d{2,4})\s*GB\b(?!\s*(?:LPDDR\d*[a-z]?|RAM|VRAM)\b)/gi),
    ].map((match) => Number(match[1]));
    if (
      item.condition !== "used" ||
      (capacity !== null && (explicit.length === 0 || explicit.some((n) => n !== capacity))) ||
      item.linkType !== "provider_offer_page" ||
      !item.price ||
      !["in_stock", "available", "limited", "limited_stock"].includes(item.availability) ||
      seen.has(item.url)
    )
      return false;
    seen.add(item.url);
    return true;
  });
  res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ results }));
});

try {
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(8181, bridge, resolve),
  );
  await new Promise((resolve, reject) =>
    proxy.once("error", reject).listen(8180, "127.0.0.1", resolve),
  );
  let ready = false;
  for (let attempt = 0; attempt < 25 && !ready; attempt++) {
    try {
      const r = await fetch(new URL("/config", searx), { signal: AbortSignal.timeout(1200) });
      if (r.ok) {
        const json = await r.json();
        assert.deepEqual(
          json.engines.map((item) => item.name),
          ["permittedpricelists"],
        );
        ready = true;
      }
    } catch (error) {
      if (error instanceof assert.AssertionError) throw error;
    }
    if (!ready) await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  assert.ok(ready, "Isolated SearXNG not ready");
  const provider = new SearXngSearchProvider({
    endpoint: searx.origin,
    allowedDomains: ["pricelists.org"],
    timeoutMs: 11000,
  });
  let pending = 0;
  for (const [query] of cases) {
    if (blocked) {
      log({ query, country, status: "not_run_access_limit" });
      continue;
    }
    let docs = [];
    let error = null;
    try {
      docs = await provider.search({ query, limit: 3, country });
    } catch (e) {
      error = typeof e.code === "string" ? e.code : "SEARCH_ERROR";
    }
    const observed = observations.get(query);
    const leads =
      observed?.results.filter((item) => docs.some((doc) => doc.url === item.url)) ?? [];
    pending += leads.length;
    log({
      query,
      country,
      source: "pricelists.org",
      checkedAt: observed?.retrievedAt ?? null,
      searxng: error ?? (leads.length ? "leads_require_page_verification" : "empty"),
      upstream: observed?.status ?? "not_reached",
      upstreamDurationMs:
        observed?.retrievedAt && observed?.requestedAt
          ? Date.parse(observed.retrievedAt) - Date.parse(observed.requestedAt)
          : null,
      http: observed?.httpStatus ?? null,
      raw: observed?.rawCount ?? null,
      leads: leads.map(
        ({ title, variant, condition, price, currency, url, availabilityCheckedAt }) => ({
          title,
          variant,
          condition,
          price,
          currency,
          url,
          availabilityCheckedAt,
        }),
      ),
      verifiedListings: 0,
    });
  }
  log({
    verdict: pending ? "manual_verification_required" : "no_verified_listings",
    leads: pending,
  });
  process.exitCode = 1;
} finally {
  server.closeAllConnections();
  server.close();
  proxy.close();
}
