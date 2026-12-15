import { describe, expect, it, vi } from "vitest";
import { OpenPricesProvider } from "../packages/core/src/providers/open-prices";

const barcode = "3274080005003";
const row = {
  id: 12,
  product_code: barcode,
  type: "PRODUCT",
  price: "2.85",
  currency: "EUR",
  date: "2026-12-12",
  price_per: "UNIT",
  price_is_discounted: false,
  product: { product_name: "Example" },
  location: { osm_address_country_code: "fr", osm_lat: 48 },
  proof: { image: "private" },
  owner: "private",
};

describe("Open Prices observations", () => {
  it("uses documented filters and only exposes whitelisted observation data", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(
      Response.json({
        items: [
          row,
          row,
          { ...row, id: 13, date: "2026-02-31" },
          { ...row, id: 14, location: { osm_address_country_code: "de" } },
        ],
      }),
    );
    const result = await new OpenPricesProvider(request).lookup(barcode, "FR");
    expect(result.kind).toBe("community-observation");
    expect(result.observations).toEqual([
      {
        id: 12,
        barcode,
        productName: "Example",
        amount: 2.85,
        currency: "EUR",
        date: "2026-12-12",
        pricePer: "UNIT",
        discounted: false,
        country: "FR",
      },
    ]);
    const [input, options] = request.mock.calls[0];
    const url = new URL(String(input));
    expect(url.origin + url.pathname).toBe("https://prices.openfoodfacts.org/api/v1/prices");
    expect(url.searchParams.get("product_code")).toBe(barcode);
    expect(url.searchParams.get("location__osm_address_country_code")).toBe("fr");
    expect(url.searchParams.get("size")).toBe("10");
    expect(options?.redirect).toBe("error");
  });

  it("isolates caller mutations, coalesces requests, and rate limits different products", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ items: [row] }));
    const provider = new OpenPricesProvider(request);
    const [first, second] = await Promise.all([provider.lookup(barcode), provider.lookup(barcode)]);
    first.observations.length = 0;
    expect(second.observations).toHaveLength(1);
    expect((await provider.lookup(barcode)).observations).toHaveLength(1);
    await expect(provider.lookup("12345678")).rejects.toThrow(/rate limit/);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("distinguishes invalid inputs and upstream failures from no data", async () => {
    const request = vi.fn<typeof fetch>().mockResolvedValue(new Response("", { status: 429 }));
    const provider = new OpenPricesProvider(request);
    await expect(provider.lookup("http://example.com")).rejects.toThrow(/Invalid/);
    await expect(provider.lookup(barcode, "France")).rejects.toThrow(/Invalid/);
    expect(request).not.toHaveBeenCalled();
    await expect(provider.lookup(barcode)).rejects.toThrow(/HTTP 429/);
    await expect(
      new OpenPricesProvider(
        vi.fn<typeof fetch>().mockResolvedValue(Response.json({ items: [] })),
      ).lookup(barcode),
    ).resolves.toMatchObject({ observations: [] });
  });
});
