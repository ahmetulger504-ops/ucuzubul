import { expect, test } from "vitest";
import {
  compareNewAndUsed,
  discoverMarketplaces,
  estimateLandedCost,
  type ComparisonOffer,
  type LandedCostInput,
} from "../packages/core/src/commerce/index.js";

const ev = { source: "Operator-authorized synthetic quote", observedOn: "2026-12-15" };
const quote = (minor: number) => ({ ...ev, minor, currency: "TRY" as const });
const input: LandedCostInput = {
  currency: "TRY",
  dispatchCountry: "DE",
  destinationCountry: "TR",
  originCountry: "JP",
  regime: "personal",
  restriction: "no_known_restriction",
  components: {
    item: { kind: "quoted", quote: quote(10000) },
    shipping: { kind: "quoted", quote: quote(500) },
    duties: { kind: "included", in: "shipping", evidence: ev },
    tax: { kind: "quoted", quote: quote(1000) },
    brokerage: { kind: "not_applicable", evidence: ev },
    insurance: { kind: "not_applicable", evidence: ev },
  },
};
test("quoted landed cost avoids double-counting", () => {
  expect(estimateLandedCost(input)).toMatchObject({ status: "estimated", totalMinor: 11500 });
});
test("unknown route, restricted goods and missing/mixed-currency quotes never get totals", () => {
  expect(estimateLandedCost({ ...input, originCountry: null }).totalMinor).toBeNull();
  expect(estimateLandedCost({ ...input, restriction: "restricted" }).knownSubtotalMinor).toBeNull();
  const result = estimateLandedCost({
    ...input,
    components: {
      ...input.components,
      shipping: { kind: "quoted", quote: { ...quote(100), currency: "EUR" } },
    },
  });
  expect(result).toMatchObject({
    status: "incomplete",
    totalMinor: null,
    missing: ["shipping", "duties"],
  });
});
test("country discovery does not imply live access", () => {
  expect(discoverMarketplaces(" de ")).toEqual([
    {
      source: "kleinanzeigen",
      country: "DE",
      currency: "EUR",
      evidence: "configured_registry",
      automatedAccess: "not_verified",
      liveVerified: false,
    },
  ]);
  expect(discoverMarketplaces("CA")).toEqual([]);
});
test("model and condition compare only explicit, evidenced, same-currency offers", () => {
  const base: ComparisonOffer = {
    id: "new",
    modelKey: "exact:model:red:128",
    condition: "new",
    exactModelEvidence: ev,
    conditionEvidence: ev,
    provenance: "authorized_catalog",
    price: quote(10000),
  };
  const used = { ...base, id: "used", condition: "used" as const, price: quote(6000) };
  const result = compareNewAndUsed(base.modelKey, "TRY", [
    base,
    used,
    { ...used, id: "other", modelKey: "exact:model:red:64", price: quote(1000) },
    { ...used, id: "unknown", condition: "unknown", price: quote(1000) },
    { ...used, id: "unverified", provenance: "unverified", price: quote(1000) },
  ]);
  expect(result.usedOffer?.id).toBe("used");
  expect(result.differenceMinor).toBe(4000);
});
