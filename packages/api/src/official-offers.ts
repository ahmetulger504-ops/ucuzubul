import { z } from "zod";
import { BestBuyProductsSearchProvider, EbayBrowseSearchProvider } from "@ucuzubul/core";

export const OfficialOfferSearchSchema = z.strictObject({
  source: z.enum(["bestbuy_us", "ebay_us", "ebay_uk"]),
  query: z.string().trim().min(2).max(96),
  limit: z.number().int().min(1).max(20).default(10),
});

type OfferSearch = z.infer<typeof OfficialOfferSearchSchema>;

type OfficialResult = { status: number; body: unknown };

export function createOfficialOffersService({
  apiToken,
  env = process.env,
}: {
  apiToken?: string;
  env?: NodeJS.ProcessEnv;
}): (input: OfferSearch) => Promise<OfficialResult> {
  let bestBuy: BestBuyProductsSearchProvider | undefined;
  let ebayUs: EbayBrowseSearchProvider | undefined;
  let ebayUk: EbayBrowseSearchProvider | undefined;
  let inFlight = 0;
  let nextCallAt = 0;

  function provider(source: OfferSearch["source"]) {
    if (!apiToken?.trim() || env.UCUZUBUL_SEARCH_MODE?.trim().toLowerCase() === "keyless")
      return undefined;
    if (source === "bestbuy_us") {
      const apiKey = env.UCUZUBUL_BESTBUY_API_KEY?.trim();
      if (env.UCUZUBUL_BESTBUY_TERMS_CONFIRMED !== "1" || !apiKey) return undefined;
      return (bestBuy ??= new BestBuyProductsSearchProvider({ apiKey }));
    }
    const clientId = env.UCUZUBUL_EBAY_CLIENT_ID?.trim();
    const clientSecret = env.UCUZUBUL_EBAY_CLIENT_SECRET?.trim();
    if (env.UCUZUBUL_EBAY_PRODUCTION_APPROVED !== "1" || !clientId || !clientSecret)
      return undefined;
    return source === "ebay_us"
      ? (ebayUs ??= new EbayBrowseSearchProvider({
          clientId,
          clientSecret,
          marketplace: "EBAY_US",
        }))
      : (ebayUk ??= new EbayBrowseSearchProvider({
          clientId,
          clientSecret,
          marketplace: "EBAY_GB",
        }));
  }

  return async ({ source, query, limit }: OfferSearch) => {
    if (inFlight >= 2) return { status: 429, body: { status: "busy" } };
    inFlight++;
    try {
      const selected = provider(source);
      if (!selected)
        return { status: 503, body: { status: "not_configured_or_not_authorized", source } };
      const now = Date.now();
      if (now < nextCallAt) return { status: 429, body: { status: "busy" } };
      nextCallAt = now + 2000;
      const offers = await selected.searchOffers({ query, limit });
      return {
        status: 200,
        body: {
          status: "source_response",
          source,
          fetchedAt: new Date().toISOString(),
          inventoryVerified: false,
          offers,
        },
      };
    } catch {
      // Never echo request URLs, upstream bodies or provider credentials.
      return { status: 503, body: { status: "source_unavailable", source } };
    } finally {
      inFlight--;
    }
  };
}
