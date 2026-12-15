import { expect, it, vi } from "vitest";
import { evaluateProductMatch } from "../packages/core/src/intelligence/product-matcher.js";
import { translateListingLocally } from "../packages/core/src/intelligence/listing-translation.js";

it("matches Turkish and German headphones without dropping the model", () => {
  expect(
    evaluateProductMatch("Sony WH1000XM5 kulaklık", "Sony WH1000XM5 Kopfhörer", "").variantMismatch,
  ).toBe(false);
  expect(
    evaluateProductMatch("Sony WH1000XM5 kulaklık", "Sony WH1000XM5 Kopfhörer", "").matched,
  ).toBe(true);
  expect(
    evaluateProductMatch("Sony WH1000XM5 kulaklık", "Sony WH1000XM4 Kopfhörer", "").variantMismatch,
  ).toBe(true);
  expect(evaluateProductMatch("iPhone 13", "iPhone 13 Handyhülle", "").matched).toBe(false);
});

it("requests structured translation only from loopback and leaves raw listing intact", async () => {
  const row = { title: "Sony Kopfhörer", description: "Batterie defekt" };
  const fetcher = vi.fn(async (url: RequestInfo | URL, _init?: RequestInit) =>
    String(url).endsWith("/api/tags")
      ? Response.json({
          models: [{ name: "gemma3:4b", digest: "a".repeat(64), details: { format: "gguf" } }],
        })
      : Response.json({
          message: {
            content: JSON.stringify({ title: "Sony headphones", description: "Battery defective" }),
          },
        }),
  );
  expect(await translateListingLocally(row, "en", { model: "", fetcher })).toBeNull();
  expect(fetcher).not.toHaveBeenCalled();
  expect(await translateListingLocally(row, "en", { model: "gemma3:4b", fetcher })).toEqual({
    target: "en",
    title: "Sony headphones",
    description: "Battery defective",
  });
  expect(fetcher.mock.calls[1][0]).toBe("http://127.0.0.1:11434/api/chat");
  expect(fetcher.mock.calls[0][1]?.redirect).toBe("error");
  expect(row.title).toBe("Sony Kopfhörer");
});

it("does not accept invalid or oversized responses", async () => {
  const title = "Sony Kopfhörer";
  expect(
    await translateListingLocally({ title, description: "" }, "en", {
      model: "gemma3:4b",
      fetcher: async (url) =>
        String(url).endsWith("/api/tags")
          ? Response.json({
              models: [{ name: "gemma3:4b", digest: "a".repeat(64), details: { format: "gguf" } }],
            })
          : new Response("x".repeat(17_000)),
    }),
  ).toBeNull();
});

it("rejects remotely backed models before sending listing text", async () => {
  const fetcher = vi.fn(async () =>
    Response.json({
      models: [
        {
          name: "local:latest",
          remote_host: "https://example.com",
          digest: "a".repeat(64),
          details: { format: "gguf" },
        },
      ],
    }),
  );
  expect(
    await translateListingLocally({ title: "Sony", description: "" }, "en", {
      model: "local",
      fetcher,
    }),
  ).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("matches foreign uppercase aliases and preserves model discrimination", () => {
  expect(
    evaluateProductMatch("Bosch WGG244 çamaşır makinesi", "BOSCH WGG244 WASHING MACHINE", ""),
  ).toMatchObject({
    matched: true,
    variantMismatch: false,
  });
  expect(evaluateProductMatch("RTX 4070 ekran kartı", "RTX 4070 GRAFIKKARTE", "")).toMatchObject({
    matched: true,
    variantMismatch: false,
  });
  expect(
    evaluateProductMatch("RTX 4070 ekran kartı", "RTX 4060 GRAFIKKARTE", "").variantMismatch,
  ).toBe(true);
});

it("keeps model codes and exact numeric claims or returns no translation", async () => {
  const row = { title: "Sony WH1000XM5", description: "120,50 EUR; Ladegerät nicht enthalten" };
  const run = (title: string, description: string) =>
    translateListingLocally(row, "en", {
      model: "gemma4:12b",
      fetcher: async (url) =>
        String(url).endsWith("/api/tags")
          ? Response.json({
              models: [{ name: "gemma4:12b", digest: "a".repeat(64), details: { format: "gguf" } }],
            })
          : Response.json({ message: { content: JSON.stringify({ title, description }) } }),
    });
  expect(await run("Sony WH1000XM5", "120,50 EUR; charger not included")).not.toBeNull();
  expect(await run("Sony WH1000XM4", "120,50 EUR; charger not included")).toBeNull();
  expect(await run("Sony WH1000XM5", "120,50 EUR; 2 years warranty")).toBeNull();
  expect(await run("Sony WH1000XM5", "12,050 EUR; charger not included")).toBeNull();
});
