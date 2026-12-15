import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const input = z.object({
  postcode: z
    .string()
    .trim()
    .regex(/^\d{5}$/),
  fuel: z.enum(["gazole", "sp95", "sp98", "e10", "e85", "gplc"]),
});

export const lookupFranceFuel = createServerFn({ method: "POST" })
  .validator((data: unknown) => input.parse(data))
  .handler(async ({ data }) => {
    const { getFranceFuelProvider } = await import("./fr-fuel.server");
    try {
      return await getFranceFuelProvider().lookup(data.postcode, data.fuel);
    } catch {
      return null;
    }
  });
