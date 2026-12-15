import { describe, expect, it, vi } from "vitest";
import { createUcuzuBulApiHandler } from "../packages/api/src/router.js";
import { analyzeListing } from "../packages/core/src/intelligence/analyze-listing.js";
import { KeylessSearchProvider } from "../packages/core/src/providers/keyless-search.js";

const post = (url: string, data: unknown, withToken = true) =>
  new Request("http://127.0.0.1" + url, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(withToken ? { authorization: "Bearer test-only" } : {}),
    },
    body: JSON.stringify(data),
  });

describe("keyless product API boundaries", () => {
  it("labels community observations and does not turn upstream failure into zero results", async () => {
    const lookup = vi
      .fn()
      .mockResolvedValueOnce({
        source: "open-prices",
        kind: "community-observation",
        attribution: "Open Prices (Open Food Facts), ODbL 1.0",
        observations: [
          {
            id: 1,
            barcode: "3274080005003",
            productName: "Synthetic fixture",
            amount: 1.1,
            currency: "EUR",
            date: "2026-12-01",
            pricePer: "UNIT",
            discounted: false,
            country: "FR",
          },
        ],
      })
      .mockRejectedValueOnce(new Error("offline"));
    const handle = createUcuzuBulApiHandler({ apiToken: "test-only", openPrices: { lookup } });
    const url = "/v1/products/observed-prices";
    const body = { barcode: "3274080005003", country: "FR" };
    expect((await handle(post(url, body, false))).status).toBe(401);
    expect((await handle(post(url, { barcode: "123456789" }))).status).toBe(400);
    expect(lookup).not.toHaveBeenCalled();
    const ok = await handle(post(url, body));
    expect(ok.status).toBe(200);
    expect(await ok.json()).toMatchObject({
      inventoryVerified: false,
      kind: "community-observation",
      observations: [{ date: "2026-12-01" }],
    });
    const failed = await handle(post(url, body));
    expect(failed.status).toBe(503);
    expect(await failed.json()).toMatchObject({ status: "unavailable" });
    expect(lookup).toHaveBeenCalledTimes(2);
  });
  it("extracts submitted JSON-LD without visiting the described page", async () => {
    const handle = createUcuzuBulApiHandler({ apiToken: "test-only" });
    const html =
      '<script type="application/ld+json">{"@context":"https://schema.org","@type":"Product","name":"Fixture","url":"https://example.com/product","offers":{"@type":"Offer","price":"3.30","priceCurrency":"EUR"}}</script>';
    const r = await handle(post("/v1/products/json-ld", { html }));
    expect(await r.json()).toMatchObject({
      inputType: "provided_html",
      inventoryVerified: false,
      products: [{ offers: [{ price: "3.30", currency: "EUR" }] }],
    });
    expect((await handle(post("/v1/products/json-ld", { html: "x".repeat(240001) }))).status).toBe(
      400,
    );
  });
  it("does not verify URL availability through a provider in keyless mode", async () => {
    const result = await analyzeListing(
      {
        title: "iPhone 13",
        description: "Example title only",
        source: "sahibinden",
        url: "https://sahibinden.com/ilan/test-phone-123456789/detay",
        verifyAvailability: true,
      },
      new KeylessSearchProvider([]),
    );
    expect(result.liveAvailability).toBeUndefined();
  });
});
