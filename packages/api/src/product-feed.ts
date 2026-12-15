import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import {
  PRODUCT_FEED_FORMATS,
  PRODUCT_FEED_MAX_LENGTH,
  parseProductFeed,
  type ProductFeedRecord,
  UcuzuBulError,
  foldTurkish,
} from "@ucuzubul/core";

export const ProductFeedImportSchema = z
  .object({
    format: z.enum(PRODUCT_FEED_FORMATS),
    text: z.string().min(1).max(PRODUCT_FEED_MAX_LENGTH),
    source: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/),
  })
  .strict();
type Upload = z.infer<typeof ProductFeedImportSchema>;
const MAX_STORED = 2_000;
const Search = z.object({
  q: z.string().trim().min(1).max(120),
  source: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export function createProductFeedStore() {
  const rows = new Map<string, ProductFeedRecord>();
  return {
    import(upload: Upload) {
      let result;
      try {
        result = parseProductFeed(upload.format, upload.text, upload.source);
      } catch {
        throw new UcuzuBulError("INVALID_INPUT", "Invalid or unsupported product feed.");
      }
      if (!result.records.length)
        throw new UcuzuBulError("INVALID_INPUT", "Feed contains no valid records.");
      const entries = result.records.map((row) => [row.source + ":" + row.id, row] as const);
      const additions = entries.filter(([key]) => !rows.has(key)).length;
      if (rows.size + additions > MAX_STORED)
        throw new UcuzuBulError("INVALID_INPUT", "Product feed storage limit reached.", {
          statusCode: 413,
        });
      for (const [key, row] of entries) rows.set(key, row);
      return {
        accepted: entries.length,
        rejected: result.rejected,
        stored: rows.size,
        persistence: "process_memory",
      };
    },
    search(params: URLSearchParams) {
      const parsed = Search.safeParse({
        q: params.get("q") ?? undefined,
        source: params.get("source") ?? undefined,
        limit: params.get("limit") ?? undefined,
      });
      if (!parsed.success)
        throw new UcuzuBulError("INVALID_INPUT", "Invalid product feed search query.");
      const { q, source, limit } = parsed.data;
      const search = foldTurkish(q);
      const result: ProductFeedRecord[] = [];
      if (!search)
        return { results: result, persistence: "process_memory", inventoryVerified: false };
      for (const row of rows.values()) {
        if ((!source || row.source === source) && foldTurkish(row.title).includes(search))
          result.push(row);
        if (result.length === limit) break;
      }
      return { results: result, persistence: "process_memory", inventoryVerified: false };
    },
  };
}

export function validFeedImportToken(candidate: string | null, configured: string): boolean {
  if (!candidate || candidate.length > 512 || !configured) return false;
  const a = Buffer.from(candidate),
    b = Buffer.from(configured);
  return a.length === b.length && timingSafeEqual(a, b);
}
