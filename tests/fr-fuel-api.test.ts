import { expect, it, vi } from "vitest";
import { createUcuzuBulApiHandler } from "../packages/api/src/router.js";

it("serves only a validated fuel lookup and makes upstream failure explicit", async () => {
  const lookup = vi
    .fn()
    .mockResolvedValueOnce({
      source: "fr-government-fuel",
      attribution: "French official feed",
      kind: "published-station-price",
      postcode: "75015",
      fuel: "gazole",
      currency: "EUR",
      unit: "litre",
      retrievedAt: "2026-12-15T19:00:00Z",
      prices: [
        {
          id: 7,
          address: "Synthetic fixture",
          city: "Paris",
          amount: 1.25,
          updatedAt: "2026-12-15T15:00:00Z",
        },
      ],
    })
    .mockRejectedValueOnce(new Error("network"));
  const request = (body: unknown, token?: string) =>
    new Request("http://127.0.0.1/v1/products/fuel-prices", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify(body),
    });
  const handle = createUcuzuBulApiHandler({ apiToken: "test-only", frFuel: { lookup } });
  expect((await handle(request({ postcode: "75015", fuel: "gazole" }))).status).toBe(401);
  expect(
    (await handle(request({ postcode: "75015 France", fuel: "gazole" }, "test-only"))).status,
  ).toBe(400);
  expect((await handle(request({ postcode: "75015", fuel: "other" }, "test-only"))).status).toBe(
    400,
  );
  expect(lookup).not.toHaveBeenCalled();
  const yes = await handle(request({ postcode: "75015", fuel: "gazole" }, "test-only"));
  expect(yes.status).toBe(200);
  expect(await yes.json()).toMatchObject({
    source: "fr-government-fuel",
    kind: "published-station-price",
    inventoryVerified: false,
  });
  const no = await handle(request({ postcode: "75015", fuel: "gazole" }, "test-only"));
  expect(no.status).toBe(503);
  expect(await no.json()).toMatchObject({ provider: "fr-government-fuel", status: "unavailable" });
  expect(lookup).toHaveBeenCalledTimes(2);
});
