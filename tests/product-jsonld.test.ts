import { expect, test, vi } from "vitest";
import { parseProductJsonLd } from "../packages/core/src/providers/product-jsonld.js";

const script = (n: unknown) =>
  '<script type="application/ld+json">' + JSON.stringify(n) + "</script>";
const simple = {
  "@type": "Product",
  name: "Portable camera",
  sku: "ABC",
  offers: {
    "@type": "Offer",
    price: "99.950",
    priceCurrency: "EUR",
    availability: "https://schema.org/InStock",
  },
};
test("extracts explicit offers, preserves decimal precision, ignores remote contexts", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  try {
    expect(
      parseProductJsonLd(
        script({ "@context": "https://example.invalid/context", "@graph": [simple] }),
      ),
    ).toEqual([
      {
        name: "Portable camera",
        sku: "ABC",
        offers: [{ price: "99.950", currency: "EUR", availability: "InStock" }],
      },
    ]);
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllGlobals();
  }
});
test("does not infer availability, currency or individual aggregate prices", () => {
  expect(
    parseProductJsonLd(
      script({
        ...simple,
        offers: [
          { "@type": "AggregateOffer", lowPrice: "12", priceCurrency: "EUR" },
          { "@type": "Offer", price: "12", availability: "https://example.invalid/InStock" },
          { "@type": "Offer", priceSpecification: { price: "12" }, priceCurrency: "EUR" },
        ],
      }),
    )[0].offers,
  ).toEqual([
    { price: null, currency: null, availability: null },
    { price: null, currency: "EUR", availability: null },
  ]);
});
test("ignores inert text, linked scripts, unrelated tag attributes and invalid JSON", () => {
  expect(
    parseProductJsonLd(
      "<!--" +
        script(simple) +
        "--><textarea>" +
        script(simple) +
        "</textarea>" +
        '<script src="https://example.invalid" type="application/ld+json">' +
        JSON.stringify(simple) +
        "</script>" +
        '<script data-x="type=application/ld+json">' +
        JSON.stringify(simple) +
        "</script>" +
        '<script type="application/ld+json">{broken</script>',
    ),
  ).toEqual([]);
});
test("bounds page, script and product counts", () => {
  expect(parseProductJsonLd(" ".repeat(1_000_001) + script(simple))).toEqual([]);
  expect(parseProductJsonLd(script({ ...simple, description: "X".repeat(96_001) }))).toEqual([]);
  expect(parseProductJsonLd(script(Array.from({ length: 50 }, () => simple)))).toHaveLength(32);
});
