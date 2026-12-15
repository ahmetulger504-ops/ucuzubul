import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { open, rename, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { z } from "zod";
import {
  PRODUCT_FEED_FORMATS,
  PRODUCT_FEED_MAX_LENGTH,
  parseProductFeed,
  type ProductFeedRecord,
  UcuzuBulError,
  foldTurkish,
  sanitizeExternalUrl,
  isPrivateOrReservedHost,
} from "@ucuzubul/core";

export const ProductFeedImportSchema = z
  .object({
    format: z.enum(PRODUCT_FEED_FORMATS),
    text: z.string().min(1).max(PRODUCT_FEED_MAX_LENGTH),
    source: z
      .string()
      .regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/)
      .refine((source) => !/^remote-/i.test(source)),
  })
  .strict();
type Upload = z.infer<typeof ProductFeedImportSchema>;
const Source = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/);
export const ProductFeedForgetSchema = z
  .object({ source: Source.refine((source) => !/^remote-/i.test(source)) })
  .strict();
const RemoteSource = z.string().regex(/^remote-[a-z0-9][a-z0-9_-]{0,52}$/);
const StoredRecord = z
  .object({
    id: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/),
    source: Source,
    title: z
      .string()
      .min(1)
      .max(300)
      .refine(
        (value) =>
          !Array.from(value).some((char) => {
            const n = char.charCodeAt(0);
            return (
              n < 32 || n === 127 || (n >= 0x202a && n <= 0x202e) || (n >= 0x2066 && n <= 0x2069)
            );
          }),
      ),
    price: z
      .string()
      .regex(/^(?:0|[1-9]\d{0,11})(?:\.\d{1,4})?$/)
      .refine((v) => /[1-9]/.test(v)),
    currency: z.string().regex(/^[A-Z]{3}$/),
    condition: z.enum(["new", "used", "refurbished", "unknown"]),
    reportedAt: z.union([z.iso.date(), z.iso.datetime()]).nullable(),
    ingestedAt: z.iso.datetime(),
    url: z
      .string()
      .max(2048)
      .refine((url) => url.startsWith("https://") && Boolean(sanitizeExternalUrl(url)))
      .optional(),
  })
  .strict()
  .refine((row) => !row.reportedAt || Date.parse(row.reportedAt) <= Date.parse(row.ingestedAt));
const MAX_FILE_BYTES = 3_000_000;
const MAX_STORED = 2_000;
const Search = z.object({
  q: z.string().trim().min(1).max(120),
  source: z
    .string()
    .regex(/^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/)
    .optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

type RemotePolicy = { url: string; listingHosts?: readonly string[] };
export function createProductFeedStore(
  file?: string,
  remoteUrls?: ReadonlyMap<string, RemotePolicy>,
) {
  // Keep old snapshots readable, but admit/show remote records only while the
  // current operator config still approves the exact origin URL associated with the snapshot.
  const approvedRemote = new Map(
    [...(remoteUrls ?? [])].map(([source, policy]) => {
      const listingHosts = [
        ...new Set(policy.listingHosts ?? [new URL(policy.url).hostname]),
      ].sort();
      if (
        !listingHosts.length ||
        listingHosts.length > 20 ||
        listingHosts.some(
          (host) =>
            !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(host) ||
            !/[a-z]/.test(host.split(".").at(-1) ?? "") ||
            isPrivateOrReservedHost(host),
        )
      )
        throw new Error("Invalid approved listing hostname.");
      return [
        RemoteSource.parse(source),
        {
          digest: createHash("sha256")
            .update(JSON.stringify([policy.url, listingHosts]))
            .digest("hex"),
          listingHosts,
        },
      ] as const;
    }),
  );
  let provenance = new Map<string, string>();
  type Rows = Map<string, ProductFeedRecord>;
  const path = file?.trim() ? resolve(file.trim()) : undefined;
  const persistence = path ? "local_file" : "process_memory";
  let rows: Rows = new Map();
  let loaded = false;
  let tail = Promise.resolve();
  const keyOf = (row: ProductFeedRecord) => row.source + ":" + row.id;
  function failStorage() {
    return new UcuzuBulError("UPSTREAM_UNAVAILABLE", "Product feed storage unavailable.", {
      statusCode: 503,
    });
  }
  async function load() {
    if (!path || loaded) return;
    try {
      const file = await open(path, "r");
      try {
        const stats = await file.stat();
        if (!stats.isFile() || stats.size > MAX_FILE_BYTES) throw failStorage();
        const bytes = Buffer.alloc(MAX_FILE_BYTES + 1);
        let length = 0;
        while (length < bytes.length) {
          const result = await file.read(bytes, length, bytes.length - length, null);
          if (!result.bytesRead) break;
          length += result.bytesRead;
        }
        if (length > MAX_FILE_BYTES) throw failStorage();
        const snap = z
          .object({
            version: z.literal(1),
            records: z.array(StoredRecord).max(MAX_STORED),
            remote: z
              .array(z.tuple([RemoteSource, z.string().regex(/^[a-f0-9]{64}$/)]))
              .max(MAX_STORED)
              .optional(),
          })
          .strict()
          .parse(JSON.parse(bytes.subarray(0, length).toString("utf8")));
        const next = new Map(snap.records.map((r) => [keyOf(r), r]));
        if (next.size !== snap.records.length) throw failStorage();
        const tracked = new Map(snap.remote);
        if (tracked.size !== (snap.remote?.length ?? 0)) throw failStorage();
        rows = next;
        provenance = tracked;
      } finally {
        await file.close();
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") throw failStorage();
    }
    loaded = true;
  }
  async function replace(next: Rows, remote = provenance, signal?: AbortSignal) {
    signal?.throwIfAborted();
    if (path) {
      const payload = JSON.stringify({
        version: 1,
        records: [...next.values()],
        remote: [...remote],
      });
      if (Buffer.byteLength(payload) > MAX_FILE_BYTES) throw failStorage();
      const temporary = path + "." + randomUUID() + ".tmp";
      let created = false;
      try {
        const output = await open(temporary, "wx", 0o600);
        created = true;
        try {
          await output.writeFile(payload, "utf8");
          await output.sync();
        } finally {
          await output.close();
        }
        signal?.throwIfAborted();
        await rename(temporary, path);
      } catch {
        if (created) await unlink(temporary).catch(() => undefined);
        throw failStorage();
      }
    }
    rows = next;
    provenance = remote;
  }
  function serial<T>(operation: () => Promise<T>): Promise<T> {
    const result = tail.then(async () => {
      await load();
      return operation();
    });
    tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }
  return {
    async import(upload: Upload) {
      if (/^remote-/i.test(upload.source))
        throw new UcuzuBulError("INVALID_INPUT", "Reserved feed source namespace.");
      let result;
      try {
        result = parseProductFeed(upload.format, upload.text, upload.source);
      } catch {
        throw new UcuzuBulError("INVALID_INPUT", "Invalid or unsupported product feed.");
      }
      if (!result.records.length)
        throw new UcuzuBulError("INVALID_INPUT", "Feed contains no valid records.");
      const entries = result.records.map((row) => [keyOf(row), row] as const);
      return serial(async () => {
        const additions = entries.filter(([key]) => !rows.has(key)).length;
        if (rows.size + additions > MAX_STORED)
          throw new UcuzuBulError("INVALID_INPUT", "Product feed storage limit reached.", {
            statusCode: 413,
          });
        const next = new Map(rows);
        for (const [key, row] of entries) next.set(key, row);
        await replace(next);
        return {
          accepted: entries.length,
          rejected: result.rejected,
          stored: rows.size,
          persistence,
        };
      });
    },
    async replaceRemote(upload: Upload, signal?: AbortSignal) {
      signal?.throwIfAborted();
      const expected = approvedRemote.get(upload.source);
      if (!expected)
        throw new UcuzuBulError("INVALID_INPUT", "Remote feed source is not approved.");
      let parsed: ReturnType<typeof parseProductFeed>;
      try {
        parsed = parseProductFeed(upload.format, upload.text, upload.source);
      } catch {
        throw new UcuzuBulError("INVALID_INPUT", "Remote feed snapshot is incomplete or invalid.");
      }
      // A malformed, empty, or partial snapshot must not delete existing records.
      if (!parsed.records.length || parsed.rejected) {
        throw new UcuzuBulError("INVALID_INPUT", "Remote feed snapshot is incomplete or invalid.");
      }
      return serial(async () => {
        signal?.throwIfAborted();
        if (
          !provenance.has(upload.source) &&
          [...rows.values()].some((item) => item.source.toLowerCase() === upload.source)
        ) {
          throw new UcuzuBulError(
            "INVALID_INPUT",
            "Remote feed source conflicts with an existing manual source.",
          );
        }
        const next = new Map([...rows].filter(([, row]) => row.source !== upload.source));
        for (const row of parsed.records) {
          const listingUrl = row.url && new URL(row.url);
          if (listingUrl && !expected.listingHosts.includes(listingUrl.hostname)) {
            const { url: _unapprovedUrl, ...withoutLink } = row;
            next.set(keyOf(row), withoutLink);
          } else next.set(keyOf(row), row);
        }
        if (next.size > MAX_STORED)
          throw new UcuzuBulError("INVALID_INPUT", "Product feed storage limit reached.");
        const remote = new Map(provenance).set(upload.source, expected.digest);
        await replace(next, remote, signal);
      });
    },
    async forget(source: string) {
      if (/^remote-/i.test(source))
        throw new UcuzuBulError("INVALID_INPUT", "Reserved feed source namespace.");
      return serial(async () => {
        const next = new Map([...rows].filter(([, row]) => row.source !== source));
        const deleted = rows.size - next.size;
        if (deleted) await replace(next);
        return { deleted, stored: rows.size, persistence };
      });
    },
    async search(params: URLSearchParams) {
      const parsed = Search.safeParse({
        q: params.get("q") ?? undefined,
        source: params.get("source") ?? undefined,
        limit: params.get("limit") ?? undefined,
      });
      if (!parsed.success)
        throw new UcuzuBulError("INVALID_INPUT", "Invalid product feed search query.");
      const { q, source, limit } = parsed.data;
      const search = foldTurkish(q);
      return serial(async () => {
        const result: ProductFeedRecord[] = [];
        if (!search) return { results: result, persistence, inventoryVerified: false };
        for (const row of rows.values()) {
          const prior = provenance.get(row.source);
          if (prior && prior !== approvedRemote.get(row.source)?.digest) continue;
          if ((!source || row.source === source) && foldTurkish(row.title).includes(search))
            result.push(row);
          if (result.length === limit) break;
        }
        return { results: result, persistence, inventoryVerified: false };
      });
    },
  };
}

export function validFeedImportToken(candidate: string | null, configured: string): boolean {
  if (!candidate || candidate.length > 512 || !configured) return false;
  const a = Buffer.from(candidate),
    b = Buffer.from(configured);
  return a.length === b.length && timingSafeEqual(a, b);
}
