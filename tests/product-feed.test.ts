import { expect, test } from "vitest";
import { parseProductFeed } from "../packages/core/src/providers/product-feed.js";
import { createUcuzuBulApiHandler } from "../packages/api/src/router.js";
const now = "2026-12-15T20:00:00.000Z";
const item = {
  id: "a",
  title: "Test, product",
  price: "19.9500",
  currency: "USD",
  condition: "used",
};
test("JSON preserves precision and separates clocks", () => {
  const parsed = parseProductFeed(
    "json",
    JSON.stringify([item, { ...item, id: "b", price: 19.95 }]),
    "approved",
    now,
  );
  expect(parsed).toMatchObject({
    rejected: 0,
    records: [
      { price: "19.9500", condition: "used", reportedAt: null, ingestedAt: now },
      { price: "19.95" },
    ],
  });
});
test("CSV, XML and RSS support explicit decimal prices, conditions and dates", () => {
  expect(
    parseProductFeed(
      "csv",
      'id,title,price,currency,condition\r\na,"Test, product",19.9500,USD,used\r\n',
      "approved",
      now,
    ).records[0]?.title,
  ).toBe("Test, product");
  expect(
    parseProductFeed(
      "xml",
      "<products><product><id>a</id><title>Test &amp; product</title><price>19.95</price><currency>USD</currency></product></products>",
      "approved",
      now,
    ).records[0]?.title,
  ).toBe("Test & product");
  expect(
    parseProductFeed(
      "rss",
      '<rss xmlns:g="http://base.google.com/ns/1.0"><channel><item><g:id>a</g:id><title>Test</title><g:price>19.95</g:price><currency>USD</currency><pubDate>Tue, 15 Dec 2026 18:00:00 GMT</pubDate></item></channel></rss>',
      "approved",
      now,
    ).records[0]?.reportedAt,
  ).toBe("2026-12-15T18:00:00.000Z");
});
test("XML declarations and malformed inputs are refused; future dates are not current", () => {
  expect(() =>
    parseProductFeed("xml", "<!DOCTYPE products><products/>", "approved", now),
  ).toThrow();
  expect(() =>
    parseProductFeed("xml", "<products><product></products>", "approved", now),
  ).toThrow();
  expect(
    parseProductFeed(
      "json",
      JSON.stringify([{ ...item, reportedAt: "2026-12-16" }]),
      "approved",
      now,
    ).rejected,
  ).toBe(1);
});
test("REST feed needs bearer plus separate write token; search stays read-only", async () => {
  const api = createUcuzuBulApiHandler({ apiToken: "reader", productFeedImportToken: "writer" });
  const write = (token: string, writer?: string) =>
    api(
      new Request("http://localhost/v1/product-feeds/import", {
        method: "POST",
        headers: {
          authorization: "Bearer " + token,
          ...(writer ? { "x-product-feed-import-token": writer } : {}),
        },
        body: JSON.stringify({ format: "json", text: JSON.stringify([item]), source: "approved" }),
      }),
    );
  expect((await write("bad", "writer")).status).toBe(401);
  expect((await write("reader")).status).toBe(403);
  expect((await write("reader", "writer")).status).toBe(201);
  const read = await api(
    new Request("http://localhost/v1/product-feeds/search?q=product", {
      headers: { authorization: "Bearer reader" },
    }),
  );
  expect(read.status).toBe(200);
  expect(await read.json()).toMatchObject({
    inventoryVerified: false,
    results: [{ source: "approved", price: "19.9500", reportedAt: null }],
  });
});
test("product links are optional, HTTPS only, and omit private addresses or tracking", () => {
  const { records } = parseProductFeed(
    "json",
    JSON.stringify([
      { ...item, url: "https://example.com/products/phone?sku=123&utm_source=feed&token=nope" },
      { ...item, id: "b", link: "http://127.0.0.1:3001/private" },
      { ...item, id: "c", link: "javascript:alert(1)" },
    ]),
    "approved",
    now,
  );
  expect(records.map((record) => record.url)).toEqual([
    "https://example.com/products/phone?sku=123",
    undefined,
    undefined,
  ]);
});
