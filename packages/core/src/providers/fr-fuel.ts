const dataset = "prix-des-carburants-en-france-flux-instantane-v2";
const endpoint =
  "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/" + dataset + "/records";
const rowLimit = 20;
const timeout = 8_000;
const maxAgeMs = 7 * 24 * 60 * 60_000;

export const FRENCH_FUEL_TYPES = ["gazole", "sp95", "sp98", "e10", "e85", "gplc"] as const;
export type FrenchFuelType = (typeof FRENCH_FUEL_TYPES)[number];
export type FrenchFuelPrice = {
  id: number;
  address: string;
  city: string;
  amount: number;
  updatedAt: string;
};
export type FrenchFuelLookup = {
  source: "fr-government-fuel";
  attribution: string;
  kind: "published-station-price";
  postcode: string;
  fuel: FrenchFuelType;
  currency: "EUR";
  unit: "litre";
  retrievedAt: string;
  prices: FrenchFuelPrice[];
};

type CacheEntry = { until: number; result: FrenchFuelLookup };
const cache = new Map<string, CacheEntry>();
const pending = new Map<string, Promise<FrenchFuelLookup>>();
let nextRequest = 0;

function record(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
}

function clean(value: unknown, max: number): string {
  return typeof value === "string"
    ? value
        .replace(/[\p{Cc}\p{Cf}]+/gu, " ")
        .trim()
        .slice(0, max)
    : "";
}

async function readBounded(response: Response): Promise<unknown> {
  if (!response.body) throw new Error("Invalid French fuel feed response.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = "";
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > 120_000) {
        await reader.cancel();
        throw new Error("French fuel feed response exceeded size limit.");
      }
      body += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(body + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

export class FrenchFuelProvider {
  constructor(
    private readonly request?: typeof fetch,
    private readonly now = Date.now,
  ) {}

  async lookup(postcode: string, fuel: FrenchFuelType): Promise<FrenchFuelLookup> {
    if (typeof postcode !== "string" || !/^\d{5}$/.test(postcode))
      throw new RangeError("Invalid French postcode.");
    if (!FRENCH_FUEL_TYPES.includes(fuel)) throw new RangeError("Invalid French fuel type.");
    if (this.request) return this.query(postcode, fuel);
    const key = postcode + ":" + fuel;
    const now = this.now();
    const prior = cache.get(key);
    if (prior && prior.until > now) return structuredClone(prior.result);
    let work = pending.get(key);
    if (!work) {
      if (now < nextRequest || pending.size >= 2)
        throw new Error("French fuel local rate limit reached.");
      nextRequest = now + 1_500;
      work = this.query(postcode, fuel)
        .then((result) => {
          cache.delete(key);
          if (cache.size >= 128) {
            const first = cache.keys().next().value;
            if (first !== undefined) cache.delete(first);
          }
          cache.set(key, { until: this.now() + 60_000, result });
          return result;
        })
        .finally(() => pending.delete(key));
      pending.set(key, work);
    }
    return structuredClone(await work);
  }

  private async query(postcode: string, fuel: FrenchFuelType): Promise<FrenchFuelLookup> {
    const priceKey = fuel + "_prix";
    const dateKey = fuel + "_maj";
    const ruptureKey = fuel + "_rupture_type";
    const url = new URL(endpoint);
    url.searchParams.set(
      "select",
      ["id", "cp", "adresse", "ville", priceKey, dateKey, ruptureKey].join(","),
    );
    url.searchParams.set("where", "cp = '" + postcode + "' AND " + priceKey + " IS NOT NULL");
    url.searchParams.set("order_by", dateKey + " DESC");
    url.searchParams.set("limit", String(rowLimit));
    const res = await (this.request ?? fetch)(url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(timeout),
      redirect: "error",
    });
    if (!res.ok) {
      await res.body?.cancel();
      throw new Error("French fuel feed unavailable (HTTP " + res.status + ").");
    }
    const payload = record(await readBounded(res));
    if (!Array.isArray(payload?.results)) throw new Error("Invalid French fuel feed response.");
    const now = this.now();
    const prices: FrenchFuelPrice[] = [];
    const ids = new Set<number>();
    for (const candidate of payload.results.slice(0, rowLimit)) {
      const row = record(candidate);
      if (!row || row.cp !== postcode || row[ruptureKey] != null) continue;
      const amount = row[priceKey];
      const date = row[dateKey];
      const id = row.id;
      const address = clean(row.adresse, 160);
      const city = clean(row.ville, 100);
      if (
        typeof id !== "number" ||
        !Number.isSafeInteger(id) ||
        id <= 0 ||
        ids.has(id) ||
        typeof amount !== "number" ||
        !Number.isFinite(amount) ||
        amount <= 0 ||
        amount > 25 ||
        typeof date !== "string" ||
        !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(date) ||
        (!address && !city)
      )
        continue;
      const calendar = Date.parse(date.slice(0, 10));
      if (
        !Number.isFinite(calendar) ||
        new Date(calendar).toISOString().slice(0, 10) !== date.slice(0, 10)
      )
        continue;
      const parsed = Date.parse(date);
      if (!Number.isFinite(parsed) || parsed > now || now - parsed > maxAgeMs) continue;
      ids.add(id);
      prices.push({ id, address, city, amount, updatedAt: new Date(parsed).toISOString() });
    }
    prices.sort(
      (left, right) => left.amount - right.amount || right.updatedAt.localeCompare(left.updatedAt),
    );
    return {
      source: "fr-government-fuel",
      attribution: "France Ministry of Economy, Licence Ouverte v2.0 (Etalab)",
      kind: "published-station-price",
      postcode,
      fuel,
      currency: "EUR",
      unit: "litre",
      retrievedAt: new Date(now).toISOString(),
      prices,
    };
  }
}
