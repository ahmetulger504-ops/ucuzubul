import { expect, it, vi } from "vitest";
import { FrenchFuelProvider } from "../packages/core/src/providers/fr-fuel";

const now = () => Date.parse("2026-12-15T20:00:00Z");
const row = {
  id: 1234,
  cp: "75015",
  ville: "Paris",
  adresse: "1 rue Exemple",
  gazole_prix: 1.929,
  gazole_maj: "2026-12-15T04:52:04+00:00",
  gazole_rupture_type: null,
  unrelated: "ignored",
};

it("bounds feed query to exact postcode and selected fuel and exposes reported EUR/L", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ results: [row] }));
  const result = await new FrenchFuelProvider(request, now).lookup("75015", "gazole");
  expect(result).toMatchObject({
    source: "fr-government-fuel",
    kind: "published-station-price",
    currency: "EUR",
    unit: "litre",
    prices: [
      {
        id: 1234,
        address: "1 rue Exemple",
        city: "Paris",
        amount: 1.929,
        updatedAt: "2026-12-15T04:52:04.000Z",
      },
    ],
  });
  expect(result.prices[0]).not.toHaveProperty("unrelated");
  const [input, options] = request.mock.calls[0];
  const url = new URL(String(input));
  expect(url.origin).toBe("https://data.economie.gouv.fr");
  expect(url.searchParams.get("where")).toBe("cp = '75015' AND gazole_prix IS NOT NULL");
  expect(url.searchParams.get("limit")).toBe("20");
  expect(options?.redirect).toBe("error");
});

it("excludes wrong locations, outages, duplicates, stale/future/malformed dates and invalid prices", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(
    Response.json({
      results: [
        row,
        row,
        { ...row, id: 7, cp: "75018" },
        { ...row, id: 8, gazole_rupture_type: "temporaire" },
        { ...row, id: 9, gazole_maj: "2026-11-11T04:52:04Z" },
        { ...row, id: 10, gazole_maj: "2026-12-16T04:52:04Z" },
        { ...row, id: 11, gazole_prix: -2 },
        { ...row, id: 12, gazole_maj: "2026-12-15" },
        { ...row, id: 13, gazole_prix: 1.75 },
      ],
    }),
  );
  const result = await new FrenchFuelProvider(request, now).lookup("75015", "gazole");
  expect(result.prices.map(({ id }) => id)).toEqual([13, 1234]);
});

it("does not conflate invalid input or failed fetch with no recently updated station", async () => {
  const request = vi.fn<typeof fetch>().mockResolvedValue(new Response("", { status: 503 }));
  const provider = new FrenchFuelProvider(request, now);
  await expect(provider.lookup("75015' OR 1=1", "gazole")).rejects.toThrow(RangeError);
  expect(request).not.toHaveBeenCalled();
  await expect(provider.lookup("75015", "gazole")).rejects.toThrow(/503/);
  const empty = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ results: [] }));
  await expect(new FrenchFuelProvider(empty, now).lookup("75015", "gazole")).resolves.toMatchObject(
    { prices: [] },
  );
});
