import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const input = z.object({
  title: z.string().max(300),
  description: z.string().max(1200),
  target: z.enum(["tr", "en"]),
});
let nextAttemptAt = 0;
export const translateListing = createServerFn({ method: "POST" })
  .validator((data: unknown) => input.parse(data))
  .handler(async ({ data }) => {
    if (!process.env.UCUZUBUL_OLLAMA_TRANSLATION_MODEL) return null;
    const now = Date.now();
    if (now < nextAttemptAt) return null;
    nextAttemptAt = now + 500;
    const { translateListingLocally } = await import("@ucuzubul/core");
    return translateListingLocally(
      { title: data.title, description: data.description },
      data.target,
    );
  });
