import test from "node:test";
import assert from "node:assert/strict";
import {
  REGIONS,
  SOURCE_DOMAIN,
  regionSources,
  MarketplaceSearchEngine,
  regionalPrice,
  extractForeignPrice,
  FirecrawlSearchProvider,
  normalizeSearchDocument,
} from "../.ucuzubul/offline-core/index.js";
const paths = {
  sahibinden: "/ilan/iphone-13-123456789/detay",
  dolap: "/urun/iphone-13-123456789",
  letgo: "/item/iphone-13-123456789",
  gardrops: "/urun/iphone-13-123456789",
  kleinanzeigen: "/s-anzeige/iphone-13/123456789-173-1234",
  leboncoin: "/ad/telephones/123456789",
  wallapop: "/item/iphone-13-123456789",
  subito: "/telefonia/iphone-13-123456789.htm",
  marktplaats: "/v/telecommunicatie/m123456789-iphone-13",
  ebay_uk: "/itm/123456789012",
  gumtree: "/p/iphone/iphone-13/123456789",
  ebay_us: "/itm/iphone-13/123456789012",
  mercari_us: "/us/item/m123456789/",
};
const prices = { TRY: "15000 TL", EUR: "300 €", GBP: "£300", USD: "$300" };
for (const [country, region] of Object.entries(REGIONS)) {
  const docs = regionSources(country).map((source) => ({
    url: `https://${SOURCE_DOMAIN[source]}${paths[source]}`,
    title: `iPhone 13 ${prices[region.currency]}`,
    description: "iPhone 13",
  }));
  test(`${country}: all local sources route, normalize, and cache`, async () => {
    const calls = [];
    const provider = {
      name: "verification_fixture",
      async search(p) {
        calls.push(p);
        const domain = /site:([^ ]+)/.exec(p.query)[1];
        return docs.filter((doc) => new URL(doc.url).hostname === domain);
      },
    };
    const engine = new MarketplaceSearchEngine({ provider, maxRetries: 0 });
    const opts = { query: "iPhone 13", country, maxApiCalls: region.sources.length };
    const res = await engine.search(opts);
    assert.equal(res.status, "ok");
    assert.equal(res.country, country);
    assert.deepEqual(
      res.results.map((r) => r.source),
      region.sources,
    );
    for (const r of res.results) {
      assert.equal(r.listings.length, 1, `${r.source}: expected one result`);
      const l = r.listings[0];
      assert.equal(regionalPrice(l, country), country === "TR" ? 15000 : 300);
      assert.equal(l.evidence.inventoryVerified, false);
      assert.equal(new URL(l.url).hostname, SOURCE_DOMAIN[r.source]);
    }
    assert.equal(calls.length, region.sources.length);
    assert.ok(calls.every((c) => c.country === country));
    await engine.search(opts);
    assert.equal(calls.length, region.sources.length);
  });
}
for (const [region, title, desc, expected] of [
  ["US", "iPhone 13 $300", "shipping $30", 300],
  ["GB", "iPhone 13 £300", "postage £20", 300],
  ["FR", "iPhone 13 300 €", "livraison 20 €", 300],
  ["ES", "iPhone 13 300 €", "envío 20 €", 300],
  ["IT", "iPhone 13 300 €", "spedizione 20 €", 300],
  ["NL", "iPhone 13 300 €", "verzendkosten 20 €", 300],
  ["DE", "iPhone 13 300 €", "Versand 20 €", 300],
  ["US", "iPhone 13", "Down payment $300", undefined],
  ["GB", "iPhone 13", "£30 per month", undefined],
  ["FR", "iPhone 13", "30 € par mois", undefined],
  ["DE", "iPhone 13", "30 € monatlich", undefined],
  ["ES", "iPhone 13", "30 € al mes", undefined],
  ["IT", "iPhone 13", "30 € al mese", undefined],
  ["NL", "iPhone 13", "30 € per maand", undefined],
  ["FR", "iPhone 13 1 234 €", "", 1234],
  ["FR", "iPhone 13 300 €", "", 300],
  ["FR", "iPhone 13", "Prix : 1 234 €", 1234],
  ["FR", "iPhone 13", "€ 1 234", 1234],
  ["FR", "iPhone 13", "Prix : 1 234 € par mois", undefined],
  ["US", "iPhone 13 $0", "", undefined],
  ["US", "iPhone 13 $1,23", "", undefined],
  ["US", "iPhone 13 CAD $400", "", undefined],
  ["GB", "iPhone 13 300 €", "", undefined],
  ["DE", "iPhone 13 300 €", "400 €", undefined],
])
  test(`price ${region} ${title} ${desc}`, () =>
    assert.equal(extractForeignPrice(title, desc, region)?.amount, expected));
for (const [source, path] of Object.entries(paths))
  test(`domain isolation ${source}`, () => {
    const domain = SOURCE_DOMAIN[source];
    assert.equal(
      normalizeSearchDocument(
        { url: `https://${domain}.evil.example${path}`, title: "iPhone 13" },
        { source, domain, query: "iPhone 13" },
      ),
      null,
    );
  });
test("missing Firecrawl credentials are not mistaken for empty search results", async () => {
  const provider = new FirecrawlSearchProvider({ apiKey: "" });
  const engine = new MarketplaceSearchEngine({ provider, maxRetries: 0 });
  const res = await engine.search({ query: "iPhone 13", country: "DE", maxApiCalls: 1 });
  assert.equal(res.status, "unavailable");
  assert.equal(res.results[0].errorCode, "MISSING_CREDENTIALS");
});
