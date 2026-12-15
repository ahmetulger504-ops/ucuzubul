import { expect, it } from "vitest";
import { detectDefects } from "../packages/core/src/intelligence/defect-detector";
import type { Region } from "../packages/core/src/regions";

it.each<[Region, string]>([
  ["DE", "Das Display gesprungen."],
  ["FR", "iPhone : écran cassé"],
  ["ES", "iPhone, no enciende"],
  ["IT", "iPhone non si accende"],
  ["NL", "iPhone, scherm gebarsten"],
])("detects disclosed defects in %s descriptions", (country, text) => {
  const result = detectDefects(text, country);
  expect(result.hasDefect).toBe(true);
  expect(result.severity).toBe("major");
});
it("does not treat a French defect negation or accessory phrase as evidence of a defect", () => {
  expect(detectDefects("iPhone 13 sans écran cassé", "FR").hasDefect).toBe(false);
  expect(detectDefects("iPhone 13, housse et verre de protection", "FR").hasDefect).toBe(false);
});
