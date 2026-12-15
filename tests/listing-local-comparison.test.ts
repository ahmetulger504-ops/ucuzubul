import { expect, it, vi } from "vitest";
import { compareListingsLocally } from "../packages/core/src/intelligence/listing-local-comparison.js";
import { LOCAL_LISTING_MODEL } from "../packages/core/src/intelligence/listing-local-ai.js";

const rows = [
  { title: "Sony headphones", description: "Battery defective." },
  { title: "Sony headphones", description: "Charging cable included." },
];
const tags = () =>
  Response.json({
    models: [{ name: LOCAL_LISTING_MODEL, digest: "a".repeat(64), details: { format: "gguf" } }],
  });
const reply = (signals: unknown[]) =>
  Response.json({ message: { content: JSON.stringify({ signals }) } });
it("needs 2 to 4 listings and explicit local opt-in", async () => {
  const fetcher = vi.fn();
  expect(await compareListingsLocally(rows, "en", { enabled: false, fetcher })).toBeNull();
  expect(
    await compareListingsLocally(rows.slice(0, 1), "en", { enabled: true, fetcher }),
  ).toBeNull();
  expect(
    await compareListingsLocally([...rows, ...rows, rows[0]], "en", { enabled: true, fetcher }),
  ).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
});
it("preserves per-listing grounding and no claims across item boundaries", async () => {
  const replies = vi
    .fn()
    .mockImplementationOnce(() =>
      reply([
        { category: "fault_claim", evidence: "Battery defective" },
        { category: "included_item", evidence: "Charging cable included" },
      ]),
    )
    .mockImplementationOnce(() =>
      reply([{ category: "included_item", evidence: "Charging cable included" }]),
    );
  const fetcher = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    expect(init?.signal).toBeDefined();
    return String(url).endsWith("/tags") ? tags() : replies();
  });
  expect(await compareListingsLocally(rows, "en", { enabled: true, fetcher })).toEqual({
    provenance: "ai_interpretation",
    model: LOCAL_LISTING_MODEL,
    target: "en",
    listings: [
      { listingIndex: 0, status: "interpreted" },
      { listingIndex: 1, status: "interpreted" },
    ],
    findings: [
      { listingIndex: 0, category: "fault_claim", evidence: "Battery defective" },
      { listingIndex: 1, category: "included_item", evidence: "Charging cable included" },
    ],
  });
});
it("distinguishes an analyzed item with no grounded findings from unavailable", async () => {
  const replies = vi
    .fn()
    .mockImplementationOnce(() => reply([]))
    .mockRejectedValueOnce(new Error("unavailable"));
  const fetcher = vi.fn(async (url: RequestInfo | URL) =>
    String(url).endsWith("/tags") ? tags() : replies(),
  );
  expect(await compareListingsLocally(rows, "tr", { enabled: true, fetcher })).toMatchObject({
    listings: [
      { listingIndex: 0, status: "interpreted" },
      { listingIndex: 1, status: "unavailable" },
    ],
    findings: [],
  });
});
