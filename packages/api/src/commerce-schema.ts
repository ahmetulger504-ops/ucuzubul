import { z } from "zod";
import { COST_PARTS } from "@ucuzubul/core";

const country = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z]{2}$/);
const currency = z.enum(["TRY", "EUR", "USD", "GBP"]);
const evidence = z.object({ source: z.string().trim().min(1).max(250), observedOn: z.iso.date() });
const money = evidence.extend({
  currency,
  minor: z.number().int().nonnegative().max(1_000_000_000_000),
});
const component = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("quoted"), quote: money }),
  z.object({ kind: z.literal("included"), in: z.enum(["item", "shipping"]), evidence }),
  z.object({ kind: z.literal("not_applicable"), evidence }),
]);
export const DiscoverySchema = z.object({ country });
export const LandedCostSchema = z.object({
  currency,
  dispatchCountry: country,
  destinationCountry: country,
  originCountry: country.nullable(),
  regime: z.enum(["personal", "commercial", "unknown"]),
  restriction: z.enum(["restricted", "no_known_restriction", "unknown"]),
  components: z.partialRecord(z.enum(COST_PARTS), component),
});
export const ConditionCompareSchema = z.object({
  modelKey: z.string().trim().min(1).max(150),
  currency,
  offers: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(150),
        modelKey: z.string().trim().min(1).max(150),
        exactModelEvidence: evidence,
        conditionEvidence: evidence,
        price: money,
        condition: z.enum(["new", "used", "refurbished", "unknown"]),
        provenance: z.enum(["authorized_catalog", "verified_manual", "unverified"]),
      }),
    )
    .max(100),
});
export const commerceDocuments = {
  "/v1/commerce/marketplaces": [
    "discoverRegionalMarketplaces",
    "Configured marketplace candidates; no live lookup",
    DiscoverySchema,
  ],
  "/v1/commerce/landed-cost": [
    "estimateLandedCost",
    "Sum user-provided evidenced costs; no tariff inference",
    LandedCostSchema,
  ],
  "/v1/commerce/compare-conditions": [
    "compareNewAndUsed",
    "Compare comparable provided new and used price quotes",
    ConditionCompareSchema,
  ],
} as const;

export const commercePaths = Object.fromEntries(
  Object.entries(commerceDocuments).map(([path, [operationId, summary, schema]]) => [
    path,
    {
      post: {
        operationId,
        summary,
        requestBody: {
          required: true,
          content: { "application/json": { schema: z.toJSONSchema(schema, { io: "input" }) } },
        },
        responses: {
          "200": { description: "Calculated result" },
          "400": { description: "Invalid input" },
        },
      },
    },
  ]),
);
