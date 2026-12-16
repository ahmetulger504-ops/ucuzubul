import { expect, it } from "vitest";
import { matchesExactDeviceTitle } from "../packages/core/src/intelligence/product-matcher.js";

it.each([
  ["Vivo X200 Pro", "Vivo X200 Pro 512 GB Titanyum Gri", true],
  ["Vivo X200 Pro", "Vivo X200 Ultra 16 GB 512 GB", false],
  ["Vivo X200 Pro", "Vivo X200 Pro Mini", false],
  ["Vivo X200 Pro", "Muhle Vivo RYTMO shaving brush stand", false],
  ["iPhone 13 Pro", "Apple iPhone 13 Pro Grafit 128 GB", true],
  ["iPhone 13 Pro", "iPhone 13 Pro Max", false],
  ["iPhone 13 Pro", "Apple iPhone 13 128 GB yenilenmis", false],
  ["iPhone 13 Pro", "iPhone 13 Pro cover", false],
  ["iPhone 13 Pro case", "iPhone 13 Pro case", true],
  ["PS5", "SONY DS/PS5 Standart PS5 Konsol", true],
  ["PlayStation 5", "Sony PlayStation 5 Digital Edition", true],
  ["PS5", "PlayStation 5 Pro Konsol", false],
  ["PS5", "PS5 Slim konsol", false],
  ["PS5", "Elden Ring PlayStation 5", false],
  ["PS5", "PS5 DualSense Controller", false],
  ["PS5 Slim", "PS5 Slim konsol", true],
] as const)("filters wrong identities for %s: %s", (query, title, expected) => {
  expect(matchesExactDeviceTitle(query, title)).toBe(expected);
});
