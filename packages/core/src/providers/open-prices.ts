const endpoint = "https://prices.openfoodfacts.org/api/v1/prices";
const intervalMs = 2_000;
const ttlMs = 5 * 60_000;
let nextPublicRequest = 0;
const publicCache = new Map<string, Entry>();
const pending = new Map<string, Promise<OpenPriceLookup>>();

type Entry = { expires: number; result: OpenPriceLookup };

export type OpenPriceObservation = {
  id: number;
  barcode: string;
  productName: string | null;
  amount: number;
  currency: string;
  date: string;
  pricePer: "UNIT" | "KILOGRAM" | null;
  discounted: boolean | null;
  country: string | null;
};

export type OpenPriceLookup = {
  source: "open-prices" | "open-prices-dataset";
  sourceUrl: string;
  attribution: "Open Prices (Open Food Facts), ODbL 1.0";
  kind: "community-observation";
  observations: OpenPriceObservation[];
};

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
}

function observation(
  value: unknown,
  barcode: string,
  country?: string,
): OpenPriceObservation | undefined {
  const row = record(value);
  if (!row || row.product_code !== barcode || row.type !== "PRODUCT") return;
  const { id, price, currency, date } = row;
  const amount =
    typeof price === "string" && /^\d{1,10}(?:\.\d{1,8})?$/.test(price) ? Number(price) : price;
  if (
    typeof id !== "number" ||
    !Number.isSafeInteger(id) ||
    id <= 0 ||
    typeof currency !== "string" ||
    !/^[A-Z]{3}$/.test(currency) ||
    typeof date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    typeof amount !== "number" ||
    !Number.isFinite(amount) ||
    amount < 0 ||
    amount > 1e9
  )
    return;
  const timestamp = Date.parse(date);
  if (!Number.isFinite(timestamp) || new Date(timestamp).toISOString().slice(0, 10) !== date)
    return;
  const location = record(row.location)?.osm_address_country_code;
  const cc =
    typeof location === "string" && /^[A-Za-z]{2}$/.test(location) ? location.toUpperCase() : null;
  if (country && cc !== country) return;
  const title = record(row.product)?.product_name ?? row.product_name;
  return {
    id,
    barcode,
    productName:
      typeof title === "string"
        ? title
            .replace(/[\p{Cc}\p{Cf}]+/gu, " ")
            .trim()
            .slice(0, 160) || null
        : null,
    amount,
    currency,
    date,
    pricePer: row.price_per === "UNIT" || row.price_per === "KILOGRAM" ? row.price_per : null,
    discounted: typeof row.price_is_discounted === "boolean" ? row.price_is_discounted : null,
    country: cc,
  };
}

async function readJson(response: Response): Promise<unknown> {
  if (!response.body) throw new Error("Invalid Open Prices response.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let data = "";
  let length = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      length += part.value.byteLength;
      if (length > 150_000) {
        await reader.cancel();
        throw new Error("Open Prices response exceeded the size limit.");
      }
      data += decoder.decode(part.value, { stream: true });
    }
    return JSON.parse(data + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

export class OpenPricesProvider {
  private readonly cache: Map<string, Entry>;
  private readonly inFlight: Map<string, Promise<OpenPriceLookup>>;
  private nextRequest = 0;

  constructor(private readonly request?: typeof fetch) {
    this.cache = request ? new Map() : publicCache;
    this.inFlight = request ? new Map() : pending;
  }

  async lookup(barcode: string, country?: string): Promise<OpenPriceLookup> {
    if (!/^(?:\d{8}|\d{12,14})$/.test(barcode)) throw new RangeError("Invalid product barcode.");
    if (country !== undefined && !/^[A-Za-z]{2}$/.test(country)) {
      throw new RangeError("Invalid country code.");
    }
    const cc = country?.toUpperCase();
    const key = barcode + ":" + (cc ?? "");
    const now = Date.now();
    const existing = this.cache.get(key);
    if (existing && existing.expires > now) return structuredClone(existing.result);
    let work = this.inFlight.get(key);
    if (!work) {
      const limit = this.request ? this.nextRequest : nextPublicRequest;
      if (now < limit || this.inFlight.size >= 2) {
        throw new Error("Open Prices local rate limit reached. Try again shortly.");
      }
      if (this.request) this.nextRequest = now + intervalMs;
      else nextPublicRequest = now + intervalMs;
      work = this.query(barcode, cc)
        .catch((error: unknown) => {
          // Do not route around authorization, HTTP denials, rate limits or redirects.
          if (!(error instanceof Error) || error.name !== "TimeoutError") throw error;
          return this.queryDataset(barcode, cc);
        })
        .then((result) => {
          this.cache.delete(key);
          if (this.cache.size >= 128) {
            const first = this.cache.keys().next().value;
            if (first !== undefined) this.cache.delete(first);
          }
          this.cache.set(key, { expires: Date.now() + ttlMs, result });
          return result;
        })
        .finally(() => this.inFlight.delete(key));
      this.inFlight.set(key, work);
    }
    return structuredClone(await work);
  }

  private async query(barcode: string, country?: string): Promise<OpenPriceLookup> {
    const url = new URL(endpoint);
    url.searchParams.set("product_code", barcode);
    url.searchParams.set("size", "10");
    url.searchParams.set("order_by", "-date");
    url.searchParams.set("kind", "COMMUNITY");
    url.searchParams.set("duplicate_of__isnull", "true");
    if (country) url.searchParams.set("location__osm_address_country_code", country.toLowerCase());
    const response = await (this.request ?? fetch)(url, {
      method: "GET",
      headers: { Accept: "application/json", "User-Agent": "UcuzuBul/0.3 (Open Prices reader)" },
      redirect: "error",
      signal: AbortSignal.timeout(5_000),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("Open Prices unavailable (HTTP " + response.status + ").");
    }
    const payload = record(await readJson(response));
    if (!Array.isArray(payload?.items)) throw new Error("Invalid Open Prices response.");
    const observations: OpenPriceObservation[] = [];
    const seen = new Set<number>();
    for (const item of payload.items.slice(0, 10)) {
      const match = observation(item, barcode, country);
      if (match && !seen.has(match.id)) {
        seen.add(match.id);
        observations.push(match);
      }
    }
    observations.sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
    return {
      source: "open-prices",
      sourceUrl: "https://prices.openfoodfacts.org/",
      attribution: "Open Prices (Open Food Facts), ODbL 1.0",
      kind: "community-observation",
      observations,
    };
  }

  private async queryDataset(barcode: string, country?: string): Promise<OpenPriceLookup> {
    const url = new URL("https://datasets-server.huggingface.co/filter");
    url.searchParams.set("dataset", "openfoodfacts/open-prices");
    url.searchParams.set("config", "default");
    url.searchParams.set("split", "prices");
    // Barcode and country have already passed exact alphabet constraints.
    const when = '"product_code" = \'' + barcode + "'";
    const place = country
      ? ' AND ("location_osm_address_country_code" = \'' +
        country +
        "' OR \"location_osm_address_country_code\" = '" +
        country.toLowerCase() +
        "')"
      : "";
    url.searchParams.set("where", when + place);
    url.searchParams.set("length", "8");
    const response = await (this.request ?? fetch)(url, {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "UcuzuBul/0.3 (Open Prices ODbL reader)",
      },
      redirect: "error",
      signal: AbortSignal.timeout(6500),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("Published Open Prices dataset unavailable (HTTP " + response.status + ").");
    }
    const body = record(await readJson(response));
    if (!body || !Array.isArray(body.rows)) throw new Error("Invalid published dataset response.");
    const rows = body.rows.slice(0, 8).flatMap((item) => {
      const row = record(record(item)?.row);
      if (!row) return [];
      const parsed = observation(
        {
          id: row.id,
          type: row.type,
          product_code: row.product_code,
          product_name: row.product_name,
          price: row.price,
          currency: row.currency,
          date: row.date,
          price_per: row.price_per,
          price_is_discounted: row.price_is_discounted,
          location: { osm_address_country_code: row.location_osm_address_country_code },
        },
        barcode,
        country,
      );
      return parsed ? [parsed] : [];
    });
    return {
      source: "open-prices-dataset",
      sourceUrl: "https://huggingface.co/datasets/openfoodfacts/open-prices",
      attribution: "Open Prices (Open Food Facts), ODbL 1.0",
      kind: "community-observation",
      observations: rows.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 8),
    };
  }
}
