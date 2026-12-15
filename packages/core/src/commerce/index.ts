import { isRegion, REGIONS, regionSources } from "../regions.js";

export type Currency = "TRY" | "EUR" | "USD" | "GBP";
export type Evidence = { source: string; observedOn: string };
export type QuotedMoney = Evidence & { minor: number; currency: Currency };

function evidenced({ source, observedOn }: Evidence): boolean {
  if (!source.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(observedOn)) return false;
  const date = new Date(observedOn);
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === observedOn;
}
function validQuote(q: QuotedMoney, currency: Currency): boolean {
  return (
    (["TRY", "EUR", "USD", "GBP"] as const).includes(currency) &&
    q.currency === currency &&
    Number.isSafeInteger(q.minor) &&
    q.minor >= 0 &&
    evidenced(q)
  );
}

export const COST_PARTS = ["item", "shipping", "duties", "tax", "brokerage", "insurance"] as const;
type CostPart = (typeof COST_PARTS)[number];
type Component =
  | { kind: "quoted"; quote: QuotedMoney }
  | { kind: "included"; in: "item" | "shipping"; evidence: Evidence }
  | { kind: "not_applicable"; evidence: Evidence };

export type LandedCostInput = {
  currency: Currency;
  dispatchCountry: string;
  destinationCountry: string;
  originCountry: string | null;
  regime: "personal" | "commercial" | "unknown";
  restriction: "restricted" | "no_known_restriction" | "unknown";
  components: Partial<Record<CostPart, Component>>;
};

export function estimateLandedCost(input: LandedCostInput) {
  const { currency, components } = input;
  let subtotal = 0;
  const missing: CostPart[] = [];
  for (const part of COST_PARTS) {
    const c = components[part];
    if (
      c?.kind === "quoted" &&
      validQuote(c.quote, currency) &&
      (part !== "item" || c.quote.minor > 0) &&
      Number.isSafeInteger(subtotal + c.quote.minor)
    ) {
      subtotal += c.quote.minor;
    } else if (part !== "item" && c?.kind === "not_applicable" && evidenced(c.evidence)) {
      continue;
    } else if (
      part !== "item" &&
      c?.kind === "included" &&
      c.in !== part &&
      evidenced(c.evidence)
    ) {
      const container = components[c.in];
      if (
        container?.kind === "quoted" &&
        validQuote(container.quote, currency) &&
        container.quote.minor > 0 &&
        !missing.includes(c.in)
      )
        continue;
      missing.push(part);
    } else {
      missing.push(part);
    }
  }
  const routeKnown = [input.dispatchCountry, input.destinationCountry, input.originCountry].every(
    (value) => typeof value === "string" && /^[A-Z]{2}$/.test(value),
  );
  const complete =
    !missing.length &&
    routeKnown &&
    (input.regime === "personal" || input.regime === "commercial") &&
    input.restriction === "no_known_restriction";
  return {
    currency,
    missing,
    knownSubtotalMinor: input.restriction === "restricted" ? null : subtotal,
    totalMinor: complete ? subtotal : null,
    status:
      input.restriction === "restricted"
        ? ("restricted" as const)
        : complete
          ? ("estimated" as const)
          : ("incomplete" as const),
  };
}

export function discoverMarketplaces(country: string) {
  const code = country.trim().toUpperCase();
  if (!isRegion(code)) return [];
  return regionSources(code).map((source) => ({
    source,
    country: code,
    currency: REGIONS[code].currency,
    evidence: "configured_registry" as const,
    automatedAccess: "not_verified" as const,
    liveVerified: false as const,
  }));
}

export type ComparisonOffer = {
  id: string;
  modelKey: string;
  exactModelEvidence: Evidence;
  condition: "new" | "used" | "refurbished" | "unknown";
  conditionEvidence: Evidence;
  provenance: "authorized_catalog" | "verified_manual" | "unverified";
  price: QuotedMoney;
};
export function compareNewAndUsed(modelKey: string, currency: Currency, offers: ComparisonOffer[]) {
  const key = modelKey.trim();
  const eligible = offers.filter(
    (o) =>
      key &&
      o.id.trim().length > 0 &&
      o.modelKey === key &&
      (o.provenance === "authorized_catalog" || o.provenance === "verified_manual") &&
      evidenced(o.exactModelEvidence) &&
      evidenced(o.conditionEvidence) &&
      validQuote(o.price, currency) &&
      o.price.minor > 0,
  );
  const cheapest = (condition: "new" | "used") =>
    eligible.reduce<ComparisonOffer | null>(
      (best, offer) =>
        offer.condition === condition && (!best || offer.price.minor < best.price.minor)
          ? offer
          : best,
      null,
    );
  const newOffer = cheapest("new");
  const usedOffer = cheapest("used");
  return {
    currency,
    newOffer,
    usedOffer,
    differenceMinor:
      newOffer && usedOffer && newOffer.id !== usedOffer.id
        ? newOffer.price.minor - usedOffer.price.minor
        : null,
  };
}
