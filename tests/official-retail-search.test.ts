import { afterEach, describe, expect, it, vi } from "vitest";
import {
  BestBuyProductsSearchProvider,
  EbayBrowseSearchProvider,
} from "../packages/core/src/providers/official-retail-search.js";

const best = () => new BestBuyProductsSearchProvider({ apiKey: "fixture-bestbuy-key" });
const ebay = (marketplace: "EBAY_US" | "EBAY_GB" = "EBAY_GB") =>
  new EbayBrowseSearchProvider({
    clientId: "fixture-client",
    clientSecret: "fixture-secret",
    marketplace,
  });
const token = () =>
  Response.json({
    access_token: "fixture-app-token",
    token_type: "Application Access Token",
    expires_in: 7200,
  });
const bearerToken = () =>
  Response.json({
    access_token: "fixture-app-token",
    token_type: "Bearer",
    expires_in: 7200,
  });

afterEach(() => vi.unstubAllGlobals());

describe("explicitly configured, official retailer APIs", () => {
  it("sends a Best Buy US catalog query only to its fixed official origin", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(
      Response.json({
        products: [
          {
            name: "Fixture TV",
            url: "https://www.bestbuy.com/site/fixture-tv/1234567.p?ref=tracking",
            salePrice: 124.95,
            onlineAvailability: true,
          },
          {
            name: "Foreign origin",
            url: "https://bestbuy.example.org/site/other/2345678.p",
            salePrice: 1,
          },
          {
            name: "Out of stock",
            url: "https://www.bestbuy.com/product/test/ABCDEFG",
            salePrice: null,
            onlineAvailability: false,
          },
        ],
      }),
    );
    vi.stubGlobal("fetch", fetcher);
    expect(
      await best().searchOffers({
        query: 'site:bestbuy.com "Fixture TV"',
        country: "US",
        limit: 4,
      }),
    ).toEqual([
      {
        title: "Fixture TV",
        url: "https://www.bestbuy.com/site/fixture-tv/1234567.p",
        price: { amount: 124.95, currency: "USD" },
        onlineAvailability: true,
        source: "bestbuy_us",
      },
      {
        title: "Out of stock",
        url: "https://www.bestbuy.com/product/test/ABCDEFG",
        price: null,
        onlineAvailability: false,
        source: "bestbuy_us",
      },
    ]);
    const [url, options] = fetcher.mock.calls[0];
    expect((url as URL).origin).toBe("https://api.bestbuy.com");
    expect((url as URL).pathname).toBe("/v1/products(search=Fixture%20TV)");
    expect((url as URL).searchParams.get("apiKey")).toBe("fixture-bestbuy-key");
    expect(options?.redirect).toBe("error");
  });

  it("does not leak request credentials, response body, or upstream errors", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValueOnce(new Error("fixture-bestbuy-key"));
    vi.stubGlobal("fetch", fetcher);
    await expect(best().searchOffers({ query: "Fixture TV", limit: 4 })).rejects.toMatchObject({
      code: "UPSTREAM_UNAVAILABLE",
      message: "Official retailer request failed or returned invalid JSON.",
    });
  });

  it("does not treat retailer denial as a successful result or fall back", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("private echo", { status: 403 }));
    vi.stubGlobal("fetch", fetcher);
    await expect(best().searchOffers({ query: "Fixture TV", limit: 4 })).rejects.toMatchObject({
      code: "MISSING_CREDENTIALS",
    });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("refuses unsupported countries, embedded query operators, or absent credentials before network", async () => {
    const fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetcher);
    await expect(
      best().searchOffers({ query: "Fixture TV", country: "GB", limit: 4 }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    await expect(
      best().searchOffers({ query: "Fixture)&salePrice<1", limit: 4 }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect(() => new BestBuyProductsSearchProvider({ apiKey: "" })).toThrow(/credentials/i);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("uses official eBay app OAuth once and preserves only explicitly fixed native market prices", async () => {
    const result = () =>
      Response.json({
        total: 3,
        itemSummaries: [
          {
            itemWebUrl: "https://www.ebay.co.uk/itm/fixture/123456789012",
            title: "Fixed",
            condition: "Used",
            buyingOptions: ["FIXED_PRICE"],
            price: { value: "123.45", currency: "GBP" },
          },
          {
            itemWebUrl: "https://www.ebay.co.uk/itm/123456789013",
            title: "Auction",
            buyingOptions: ["AUCTION"],
            price: { value: "1.00", currency: "GBP" },
          },
          {
            itemWebUrl: "https://www.ebay.com/itm/123456789014",
            title: "Wrong marketplace",
            buyingOptions: ["FIXED_PRICE"],
            price: { value: "1.00", currency: "GBP" },
          },
        ],
      });
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(token())
      .mockResolvedValueOnce(result())
      .mockResolvedValueOnce(result());
    vi.stubGlobal("fetch", fetcher);
    const reserve = vi.fn(() => true);
    const provider = ebay();
    const params = {
      query: "site:ebay.co.uk Fixture TV",
      limit: 4,
      country: "GB",
      reserveAdditionalRequest: reserve,
    };
    expect(await provider.searchOffers(params)).toEqual([
      {
        url: "https://www.ebay.co.uk/itm/fixture/123456789012",
        title: "Fixed",
        source: "ebay_uk",
        price: { amount: 123.45, currency: "GBP" },
        condition: "Used",
      },
      {
        url: "https://www.ebay.co.uk/itm/123456789013",
        title: "Auction",
        source: "ebay_uk",
        price: null,
        condition: undefined,
      },
    ]);
    const raw = await provider.search(params);
    expect(raw[0]?.description).toBe("Price: £123.45");
    expect(raw[1]?.description).toBeUndefined();
    expect(reserve).toHaveBeenCalledOnce();
    const [oauth, mint] = fetcher.mock.calls[0];
    expect((oauth as URL).href).toBe("https://api.ebay.com/identity/v1/oauth2/token");
    expect(mint?.body).toEqual(
      new URLSearchParams({
        grant_type: "client_credentials",
        scope: "https://api.ebay.com/oauth/api_scope",
      }),
    );
    const [search, browse] = fetcher.mock.calls[1];
    expect((search as URL).href).toBe(
      "https://api.ebay.com/buy/browse/v1/item_summary/search?q=Fixture+TV&limit=4",
    );
    expect(browse?.headers).toMatchObject({
      Authorization: "Bearer fixture-app-token",
      "X-EBAY-C-MARKETPLACE-ID": "EBAY_GB",
    });
    expect(browse?.redirect).toBe("error");
    expect(fetcher).toHaveBeenCalledTimes(3);
  });

  it("fails cleanly if a configured engine budget cannot mint eBay OAuth", async () => {
    const fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetcher);
    await expect(
      ebay().searchOffers({ query: "Fixture TV", limit: 4, reserveAdditionalRequest: () => false }),
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("accepts an explicit empty response as empty, not an access failure", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(bearerToken())
      .mockResolvedValueOnce(Response.json({ total: 0 }));
    vi.stubGlobal("fetch", fetcher);
    await expect(ebay("EBAY_US").searchOffers({ query: "Fixture TV", limit: 4 })).resolves.toEqual(
      [],
    );
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
