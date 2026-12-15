import { expect, it } from "vitest";
import { english, parseUiLanguage, uiText } from "../src/lib/i18n-context";

it("defaults to Turkish and reads only an explicit English preference", () => {
  expect(parseUiLanguage(null)).toBe("tr");
  expect(parseUiLanguage("de")).toBe("tr");
  expect(parseUiLanguage("en")).toBe("en");
});
it("localizes every registered UI phrase and retains Turkish defaults", () => {
  for (const key of Object.keys(english) as (keyof typeof english)[]) {
    expect(uiText("en", key)).toBeTruthy();
    expect(uiText("en", key)).not.toBe(key);
  }
  expect(uiText("tr", "Ara")).toBe("Ara");
  expect(uiText("en", "Ara")).toBe("Search");
});
