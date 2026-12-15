import test from "node:test";
import assert from "node:assert/strict";
import {
  REGIONS,
  regionSources,
  suggestRegion,
  regionalPrice,
  extractForeignPrice,
  MarketplaceSearchEngine,
  AdapterRegistry,
  normalizeSearchDocument,
  SOURCE_DOMAIN,
  isListingDetailUrl,
} from "../.ucuzubul/offline-core/index.js";
for (const [locale, zone, expected] of [
  ["en-US", "Europe/Istanbul", "TR"],
  ["tr-TR", "Europe/Berlin", "DE"],
  ["fr-FR", "UTC", "FR"],
  ["en", "Europe/London", "GB"],
  ["ja-JP", "Asia/Tokyo", undefined],
  ["bad_locale", "UTC", undefined],
  ["en-US", "America/Los_Angeles", "US"],
])
  test(`region ${locale} ${zone}`, () => assert.equal(suggestRegion(locale, zone), expected));
for (const [country, sources] of Object.entries(REGIONS))
  test(`sources ${country}`, () => {
    assert.deepEqual(regionSources(country), sources.sources);
    for (const src of sources.sources) assert.ok(new AdapterRegistry().get(src));
  });
for (const [region, title, desc, expected] of [
  ["DE", "iPhone 13 1.234,56 €", "", 1234.56],
  ["FR", "iPhone 13 1 234,50 €", "", 1234.5],
  ["GB", "iPhone 13 £1,234.56", "", 1234.56],
  ["US", "iPhone 13 $399.99", "", 399.99],
  ["US", "iPhone 13 CAD $400", "", undefined],
  ["US", "iPhone 13 $400", "shipping $20", 400],
  ["DE", "iPhone 13 300 €", "400 €", undefined],
  ["DE", "iPhone 13 1,234 €", "", undefined],
  ["US", "iPhone 13 900 TL", "", undefined],
  ["US", "iPhone 13 -$900", "", undefined],
  ["US", "iPhone 13", "shipping $20", undefined],
  ["DE", "iPhone 13 €399", "", 399],
])
  test(`foreign price ${region} ${title} ${desc}`, () =>
    assert.equal(extractForeignPrice(title, desc, region)?.amount, expected));
const examples = {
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
for (const [source, path] of Object.entries(examples))
  test(`URL policy ${source}`, () => {
    const domain = SOURCE_DOMAIN[source];
    const url = `https://${domain}${path}`;
    assert.equal(isListingDetailUrl(source, url), true);
    assert.equal(isListingDetailUrl(source, `https://${domain}/search`), false);
    assert.equal(
      normalizeSearchDocument(
        { url: `https://evil.example${path}`, title: "iPhone 13" },
        { source, domain, query: "iPhone 13" },
      ),
      null,
    );
  });
test("foreign normalization does not produce TRY or infer Turkish cities", () => {
  const l = normalizeSearchDocument(
    {
      url: "https://kleinanzeigen.de" + examples.kleinanzeigen,
      title: "iPhone 13 300 €",
      description: "Ankara, Fiyat: 25000 TL",
    },
    { source: "kleinanzeigen", domain: "kleinanzeigen.de", query: "iPhone 13" },
  );
  assert.equal(l.priceTL, null);
  assert.equal(l.city, null);
  assert.deepEqual(l.originalPrice, { amount: 300, currency: "EUR" });
  assert.equal(regionalPrice(l, "DE"), 300);
  assert.equal(regionalPrice(l, "US"), null);
});
test("country-specific engine search routes and caches independently", async () => {
  const calls = [];
  const provider = {
    name: "region_fixture",
    async search(p) {
      calls.push(p);
      const domain = /site:([^ ]+)/.exec(p.query)[1];
      const source = Object.keys(examples).find((s) => SOURCE_DOMAIN[s] === domain);
      return source
        ? [
            {
              url: `https://${domain}${examples[source]}`,
              title: `iPhone 13 ${p.country === "GB" ? "£100" : p.country === "US" ? "$100" : "100 €"}`,
            },
          ]
        : [];
    },
  };
  const engine = new MarketplaceSearchEngine({ provider, maxRetries: 0 });
  const de = await engine.search({ query: "iPhone 13", country: "DE", maxApiCalls: 1 });
  assert.equal(de.country, "DE");
  assert.equal(de.results[0].source, "kleinanzeigen");
  assert.equal(de.results[0].listings[0].originalPrice.amount, 100);
  const uk = await engine.search({ query: "iPhone 13", country: "GB", maxApiCalls: 2 });
  assert.deepEqual(
    uk.results.map((r) => r.source),
    ["ebay_uk", "gumtree"],
  );
  assert.deepEqual(
    calls.map((p) => p.country),
    ["DE", "GB", "GB"],
  );
  await assert.rejects(
    () => engine.search({ query: "iPhone 13", country: "XX" }),
    /Unsupported country/,
  );
  await assert.rejects(
    () => engine.search({ query: "iPhone 13", country: "DE", sources: ["dolap"] }),
    /Unknown marketplace/,
  );
});
