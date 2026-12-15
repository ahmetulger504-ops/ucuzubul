import { expect, it, vi } from "vitest";
import { OpenPricesProvider } from "../packages/core/src/providers/open-prices.js";
it("uses the attributed official dataset only after a timeout", async () => {
  const fetcher = vi
    .fn<typeof fetch>()
    .mockRejectedValueOnce(new DOMException("timeout", "TimeoutError"))
    .mockResolvedValueOnce(
      Response.json({
        rows: [
          {
            row: {
              id: 23,
              type: "PRODUCT",
              product_code: "3274080005003",
              product_name: "Fixture",
              price: "1.34",
              currency: "EUR",
              date: "2026-11-01",
              location_osm_address_country_code: "FR",
              owner: "not exposed",
              price_per: "UNIT",
            },
          },
        ],
      }),
    );
  const data = await new OpenPricesProvider(fetcher).lookup("3274080005003", "FR");
  expect(data).toMatchObject({
    source: "open-prices-dataset",
    kind: "community-observation",
    observations: [{ amount: 1.34, date: "2026-11-01", country: "FR" }],
  });
  expect(data.observations[0]).not.toHaveProperty("owner");
  expect(new URL(String(fetcher.mock.calls[1][0])).hostname).toBe("datasets-server.huggingface.co");
  expect(fetcher.mock.calls[1][1]?.headers).not.toHaveProperty("Authorization");
});
it("never looks up the dataset after a rate limit or access denial", async () => {
  for (const status of [403, 429]) {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(null, { status }));
    await expect(new OpenPricesProvider(fetcher).lookup("3274080005003")).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledOnce();
  }
});
