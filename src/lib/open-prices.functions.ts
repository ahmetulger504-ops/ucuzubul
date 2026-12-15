import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const input = z.object({
  barcode: z
    .string()
    .trim()
    .regex(/^(?:\d{8}|\d{12,14})$/),
  country: z
    .string()
    .regex(/^[A-Za-z]{2}$/)
    .optional(),
});
export const lookupOpenPrices = createServerFn({ method: "POST" })
  .validator((data: unknown) => input.parse(data))
  .handler(async ({ data }) => {
    const { getOpenPricesProvider } = await import("./open-prices.server");
    try {
      return await getOpenPricesProvider().lookup(data.barcode, data.country);
    } catch {
      return null;
    }
  });
