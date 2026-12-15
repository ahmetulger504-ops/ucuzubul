import { createServerFn } from "@tanstack/react-start";

export const getReferenceRates = createServerFn({ method: "GET" }).handler(async () => {
  const { loadReferenceRates } = await import("./exchange-rates.server");
  return loadReferenceRates();
});
