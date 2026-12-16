import { expect, it } from "vitest";
import {
  classifyItemLifecycle,
  hasRequestedHandsetStorage,
} from "../packages/core/src/intelligence/item-lifecycle.js";
import { normalizeSearchDocument } from "../packages/core/src/engine/normalize.js";

it.each([
  ["iPhone 13 Pro 128 GB second-hand", "used"],
  ["iPhone 13 Pro 128 GB yenilenmi\u015f ikinci el", "refurbished"],
  ["iPhone 13 Pro M\u00fckemmel", "unknown"],
  ["PS5 open-box", "open_box"],
  ["PS5 never used", "new"],
  ["PS5 not used", "unknown"],
] as const)("keeps lifecycle distinct: %s", (title, expected) => {
  expect(classifyItemLifecycle(title, "")).toBe(expected);
});

it.each([
  ["Vivo X200 Pro 16 GB RAM 512 GB", true],
  ["Vivo X200 Pro 256 GB", false],
  ["Vivo X200 Pro 512 GB / 256 GB", false],
  ["Vivo X200 Pro", false],
] as const)("requires explicit handset storage: %s", (title, expected) => {
  expect(hasRequestedHandsetStorage("Vivo X200 Pro 512 GB second hand", title)).toBe(expected);
});

it("preserves publication versus observation and never lists refurbishment as used", () => {
  const options = {
    source: "sahibinden" as const,
    domain: "sahibinden.com",
    query: "iPhone 13 Pro 128 GB ikinci el",
    fetchedAt: "2026-08-04T12:00:00.000Z",
  };
  const doc = {
    url: "https://www.sahibinden.com/ilan/telefon-iphone-13-pro-1234/detay",
    title: "iPhone 13 Pro 128 GB ikinci el 25.000 TL",
    publishedTime: "2024-08-01T10:00:00Z",
  };
  expect(normalizeSearchDocument(doc, options)).toMatchObject({
    itemLifecycle: "used",
    publishedAt: "2024-08-01T10:00:00.000Z",
    fetchedAt: options.fetchedAt,
  });
  expect(
    normalizeSearchDocument(
      { ...doc, title: "iPhone 13 Pro 128 GB yenilenmi\u015f ikinci el" },
      options,
    ),
  ).toBeNull();
});
