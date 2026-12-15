import { describe, expect, it } from "vitest";
import { convertReferencePrice, parseReferenceRates } from "../src/lib/exchange-rates";
import { suggestRegion } from "../packages/core/src/regions";

const date = "2026-12-14";
const now = Date.parse("2026-12-15T12:00:00Z");
const data = [
  { date, base: "EUR", quote: "TRY", rate: 50 },
  { date, base: "EUR", quote: "GBP", rate: 0.8 },
  { date, base: "EUR", quote: "USD", rate: 1.2 },
];
describe("reference currencies", () => {
  it("cross-converts from the original currency without changing the original amount", () => {
    const snapshot = parseReferenceRates(data, now);
    expect(snapshot?.date).toBe(date);
    expect(convertReferencePrice(100, "GBP", "TRY", snapshot)).toBeCloseTo(6250);
    expect(convertReferencePrice(100, "TRY", "USD", snapshot)).toBeCloseTo(2.4);
  });
  it.each([
    data.slice(1),
    [data[0], data[1], data[1]],
    [{ ...data[0], date: "2026-12-13" }, ...data.slice(1)],
    [{ ...data[0], rate: 0 }, ...data.slice(1)],
    [{ ...data[0], base: "USD" }, ...data.slice(1)],
    data.map((row) => ({ ...row, date: "2026-12-05" })),
    data.map((row) => ({ ...row, date: "2027-01-01" })),
  ])("does not fabricate a quote for an invalid snapshot", (...rows) => {
    expect(parseReferenceRates(rows, now)).toBeNull();
  });
  it("does not price a delisted or unpriced result", () => {
    expect(convertReferencePrice(0, "GBP", "TRY", parseReferenceRates(data, now))).toBeNull();
    expect(convertReferencePrice(250, "GBP", "TRY", null)).toBeNull();
  });
  it("does not infer the US from an English locale when the device is in Canada", () => {
    expect(suggestRegion("en-US", "America/Toronto")).toBeUndefined();
    expect(suggestRegion("en-US", "America/New_York")).toBe("US");
  });
});
