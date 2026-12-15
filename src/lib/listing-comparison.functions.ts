import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const input = z
  .object({
    target: z.enum(["tr", "en"]),
    listings: z
      .array(
        z
          .object({
            title: z.string().trim().max(300),
            description: z.string().trim().max(1200),
          })
          .strict(),
      )
      .min(2)
      .max(4),
  })
  .strict();
const localNames = new Set(["localhost", "127.0.0.1", "[::1]"]);
const localPeers = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
let inFlight = false;
let nextAttemptAt = 0;

export const compareListingClaims = createServerFn({ method: "POST" })
  .validator((data: unknown) => input.parse(data))
  .handler(async ({ data }) => {
    if (
      process.env.UCUZUBUL_LOCAL_LISTING_AI !== "1" ||
      process.env.UCUZUBUL_DEMO_MODE === "1" ||
      /(?:^|[\\/])(?:sample-catalog|demo[\\/]catalog)\.json$/i.test(
        process.env.UCUZUBUL_CATALOG_FILE ?? "",
      )
    )
      return null;
    const { getRequest, getRequestIP } = await import("@tanstack/react-start/server");
    const req = getRequest();
    const address = new URL(req.url);
    const peer = getRequestIP({ xForwardedFor: false });
    if (
      req.method !== "POST" ||
      !localNames.has(address.hostname) ||
      req.headers.get("origin") !== address.origin ||
      req.headers.get("sec-fetch-site") !== "same-origin" ||
      (peer && !localPeers.has(peer)) ||
      req.headers.has("forwarded") ||
      req.headers.has("x-forwarded-for")
    )
      return null;
    const now = Date.now();
    if (inFlight || now < nextAttemptAt) return null;
    nextAttemptAt = now + 2000;
    inFlight = true;
    try {
      const { compareListingsLocally } = await import("@ucuzubul/core");
      return await compareListingsLocally(data.listings, data.target);
    } finally {
      inFlight = false;
    }
  });
