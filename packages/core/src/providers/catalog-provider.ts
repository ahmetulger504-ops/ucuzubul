import { sanitizeExternalUrl } from "../security/url-guard.js";
import { catalogObservation, isObservationDate } from "../catalog-observation.js";
import { evaluateProductMatch } from "../intelligence/product-matcher.js";
import { SOURCE_DOMAIN, UcuzuBulError } from "../types.js";
import type {
  ProviderScrapeParams,
  ProviderSearchParams,
  RawSearchDocument,
  SearchProvider,
} from "./search-provider.js";

/** Reads an operator-supplied, authorized JSON catalog. No remote requests or invented listings. */
export class CatalogSearchProvider implements SearchProvider {
  readonly name = "authorized_local_catalog";
  constructor(private readonly filePath: string) {}

  private async read(signal?: AbortSignal): Promise<RawSearchDocument[]> {
    signal?.throwIfAborted();
    try {
      const fs = await import("node:fs/promises");
      const stat = await fs.stat(this.filePath);
      if (!stat.isFile() || stat.size > 10 * 1024 * 1024)
        throw new Error("Catalog too large or not a file");
      const raw: unknown = JSON.parse(
        await fs.readFile(this.filePath, { encoding: "utf8", signal }),
      );
      if (!Array.isArray(raw) || raw.length > 20_000) throw new Error("Invalid catalog array");
      const result: RawSearchDocument[] = [];
      const domains = Object.values(SOURCE_DOMAIN);
      for (const row of raw) {
        if (
          !row ||
          typeof row !== "object" ||
          typeof row.url !== "string" ||
          typeof row.title !== "string" ||
          row.title.trim().length === 0
        )
          throw new Error("Invalid catalog entry");
        const url = sanitizeExternalUrl(row.url, domains);
        if (!url) throw new Error("Invalid catalog URL");
        const text = (value: unknown, max: number): string | undefined =>
          typeof value === "string" ? value.slice(0, max) : undefined;
        const date = row.observedOn;
        if (date !== undefined && !isObservationDate(date))
          throw new Error("Invalid catalog observation date");
        const observation =
          row.observedPrice === undefined
            ? null
            : catalogObservation({
                title: row.title,
                url,
                observedOn: date,
                amount: row.observedPrice?.amount,
                currency: row.observedPrice?.currency,
              });
        if (row.observedPrice !== undefined && !observation)
          throw new Error("Invalid observed price");
        result.push({
          url,
          title: row.title.slice(0, 300),
          description: text(row.description, 4000),
          markdown: text(row.markdown, 4000),
          publishedTime: text(row.publishedTime, 64),
          observedOn: date,
          ...(observation ? { observedPrice: observation.observedPrice } : {}),
          image: text(row.image, 2048),
        });
      }
      return result;
    } catch {
      throw new UcuzuBulError(
        "UPSTREAM_UNAVAILABLE",
        "Authorized catalog is missing, invalid, or unreadable. No listings were substituted.",
      );
    }
  }

  async validate() {
    return (await this.read()).length;
  }

  async search(params: ProviderSearchParams): Promise<RawSearchDocument[]> {
    const domain = /^site:([^\s]+)/i.exec(params.query)?.[1];
    const query =
      params.query.match(/"([^"]+)"/)?.[1] ??
      params.query.replace(/^site:\S+\s*/, "").split(/\s+(?:temiz OR|kutulu OR|orijinal OR)/i)[0];
    return (await this.read(params.signal))
      .filter((row) => {
        if (domain && !sanitizeExternalUrl(row.url, [domain])) return false;
        return evaluateProductMatch(query, row.title ?? "", row.description ?? "").matched;
      })
      .slice(0, params.limit);
  }

  async scrape(params: ProviderScrapeParams): Promise<RawSearchDocument | null> {
    const canonical = sanitizeExternalUrl(params.url, Object.values(SOURCE_DOMAIN));
    if (!canonical) return null;
    return (await this.read(params.signal)).find((row) => row.url === canonical) ?? null;
  }
}
