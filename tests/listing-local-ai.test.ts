import { describe, expect, it, vi } from "vitest";
import {
  analyzeListingLocally,
  LOCAL_LISTING_MODEL,
} from "../packages/core/src/intelligence/listing-local-ai.js";

const listing = { title: "Headphones", description: "Battery defective, seller@example.com" };
const model = { name: LOCAL_LISTING_MODEL, digest: "a".repeat(64), details: { format: "gguf" } };
const result = (signals: unknown[]) =>
  Response.json({ message: { content: JSON.stringify({ signals }) } });

describe("local Gemma listing analysis", () => {
  it("does not call Ollama without explicit opt-in", async () => {
    const fetcher = vi.fn();
    expect(await analyzeListingLocally(listing, "en", { enabled: false, fetcher })).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("sends no personal contact info and returns only grounded claims", async () => {
    const fetcher = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
      expect(init?.redirect).toBe("error");
      if (url === "http://127.0.0.1:11434/api/tags") return Response.json({ models: [model] });
      expect(url).toBe("http://127.0.0.1:11434/api/chat");
      expect(String(init?.body)).not.toContain("seller@example.com");
      expect(JSON.parse(String(init?.body)).model).toBe("gemma4:12b");
      return result([
        { category: "fault_claim", evidence: "Battery defective" },
        { category: "included_item", evidence: "Original charger" },
      ]);
    });
    expect(await analyzeListingLocally(listing, "en", { enabled: true, fetcher })).toEqual({
      provenance: "ai_interpretation",
      model: "gemma4:12b",
      target: "en",
      signals: [{ category: "fault_claim", evidence: "Battery defective" }],
    });
  });

  it.each([
    { ...model, name: "gemma4:latest" },
    { ...model, remote_host: "https://example.com" },
  ])(
    "does not send listing to a substitute model or remotely backed daemon entry",
    async (wrong) => {
      const fetcher = vi.fn(async () => Response.json({ models: [wrong] }));
      expect(await analyzeListingLocally(listing, "en", { enabled: true, fetcher })).toBeNull();
      expect(fetcher).toHaveBeenCalledTimes(1);
    },
  );

  it("rejects an oversized model response", async () => {
    const fetcher = vi.fn(async (url: RequestInfo | URL) =>
      String(url).endsWith("tags")
        ? Response.json({ models: [model] })
        : new Response("e".repeat(17000)),
    );
    expect(await analyzeListingLocally(listing, "en", { enabled: true, fetcher })).toBeNull();
  });
});

it("rejects evidence that drops a negation qualifier", async () => {
  const fetcher = vi.fn(async (url: RequestInfo | URL) =>
    String(url).endsWith("tags")
      ? Response.json({ models: [model] })
      : result([
          { category: "fault_claim", evidence: "battery failure" },
          { category: "condition_claim", evidence: "No battery failure" },
        ]),
  );
  const found = await analyzeListingLocally(
    { title: "Sony", description: "No battery failure." },
    "en",
    {
      enabled: true,
      fetcher,
    },
  );
  expect(found?.signals).toEqual([{ category: "condition_claim", evidence: "No battery failure" }]);
});
