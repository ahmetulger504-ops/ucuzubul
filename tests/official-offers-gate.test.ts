import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createOfficialOffersService,
  OfficialOfferSearchSchema,
} from "../packages/api/src/official-offers.js";

const query = OfficialOfferSearchSchema.parse({ source: "bestbuy_us", query: "Galaxy S25" });
const confirmed = {
  UCUZUBUL_BESTBUY_API_KEY: "fixture_not_a_credential",
  UCUZUBUL_BESTBUY_TERMS_CONFIRMED: "1",
};

afterEach(() => vi.unstubAllGlobals());

describe("official offers operator gate", () => {
  it.each([
    { apiToken: undefined, env: confirmed },
    { apiToken: "private-test", env: { ...confirmed, UCUZUBUL_SEARCH_MODE: "keyless" } },
    { apiToken: "private-test", env: { UCUZUBUL_BESTBUY_API_KEY: "fixture_not_a_credential" } },
    {
      apiToken: "private-test",
      env: { UCUZUBUL_BESTBUY_TERMS_CONFIRMED: "1" },
    },
  ])("fails closed without operator token, source approval, or enabled mode", async (context) => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(await createOfficialOffersService(context)(query)).toEqual({
      status: 503,
      body: { status: "not_configured_or_not_authorized", source: "bestbuy_us" },
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("rejects unknown fields, unsupported sources and unbounded results", () => {
    expect(OfficialOfferSearchSchema.safeParse({ ...query, limit: 21 }).success).toBe(false);
    expect(OfficialOfferSearchSchema.safeParse({ ...query, source: "sahibinden" }).success).toBe(
      false,
    );
    expect(OfficialOfferSearchSchema.safeParse({ ...query, apiKey: "not-allowed" }).success).toBe(
      false,
    );
  });
});
