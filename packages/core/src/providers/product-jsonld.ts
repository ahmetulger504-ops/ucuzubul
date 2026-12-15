export type JsonLdAvailability =
  | "InStock"
  | "OutOfStock"
  | "PreOrder"
  | "PreSale"
  | "BackOrder"
  | "SoldOut"
  | "InStoreOnly"
  | "OnlineOnly"
  | "LimitedAvailability"
  | "Discontinued";

export type JsonLdOffer = {
  price: string | null;
  currency: string | null;
  availability: JsonLdAvailability | null;
};

export type JsonLdProduct = {
  name: string | null;
  sku: string | null;
  offers: JsonLdOffer[];
};

const AVAILABILITY = new Set<string>([
  "InStock",
  "OutOfStock",
  "PreOrder",
  "PreSale",
  "BackOrder",
  "SoldOut",
  "InStoreOnly",
  "OnlineOnly",
  "LimitedAvailability",
  "Discontinued",
]);
const MAX_HTML = 1_000_000;
const MAX_SCRIPT = 96_000;
const MAX_SCRIPTS = 24;
const MAX_NODES = 512;
const MAX_PRODUCTS = 32;
const MAX_OFFERS = 32;
type Obj = Record<string, unknown>;
function object(v: unknown): v is Obj {
  return v !== null && typeof v === "object" && !Array.isArray(v);
}
function own(o: Obj, k: string): unknown {
  return Object.hasOwn(o, k) ? o[k] : undefined;
}
function schemaTerm(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 100) return null;
  const m = /^(?:https?:\/\/schema\.org\/)?([A-Za-z]+)$/.exec(v);
  return m?.[1] ?? null;
}
function hasType(o: Obj, term: string): boolean {
  const v = own(o, "@type");
  return (Array.isArray(v) ? v.slice(0, 16) : [v]).some((t) => schemaTerm(t) === term);
}
function label(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 500) return null;
  return v.replace(/[\p{Cc}\p{Cf}]+/gu, " ").trim() || null;
}
/** Extracts only explicit scalar Offer fields; AggregateOffer is not an individual price. */
function offer(v: unknown): JsonLdOffer | null {
  if (!object(v) || !hasType(v, "Offer") || hasType(v, "AggregateOffer")) return null;
  const raw = own(v, "price");
  const currency = own(v, "priceCurrency");
  const av = schemaTerm(own(v, "availability"));
  // Preserve source decimal strings. Numeric JSON prices must fit an exact cent-scale domain.
  const decimal =
    typeof raw === "number" &&
    Number.isSafeInteger(Math.round(raw * 100)) &&
    raw === Math.round(raw * 100) / 100
      ? String(raw)
      : raw;
  const code = typeof currency === "string" && /^[A-Z]{3}$/.test(currency) ? currency : null;
  return {
    price:
      code && typeof decimal === "string" && /^(?:0|[1-9]\d{0,11})(?:\.\d{1,4})?$/.test(decimal)
        ? decimal
        : null,
    currency: code,
    availability: av && AVAILABILITY.has(av) ? (av as JsonLdAvailability) : null,
  };
}

/** Limited HTML tokenizer for real script start tags, skipping comments and raw-text elements. */
function* scripts(html: string): Generator<string> {
  const token =
    /<!--|<![^>]*>|<\/?([a-z][a-z0-9:-]*)(?=[\t\n\f\r />])(?:[^"'<>]|"[^"]*"|'[^']*')*>/gi;
  let match: RegExpExecArray | null;
  let count = 0;
  while ((match = token.exec(html))) {
    if (match[0] === "<!--") {
      const end = html.indexOf("-->", token.lastIndex);
      if (end < 0) return;
      token.lastIndex = end + 3;
      continue;
    }
    const tag = match[1]?.toLowerCase();
    if (!tag || match[0].startsWith("</")) continue;
    if (tag === "plaintext") return;
    if (
      ![
        "script",
        "style",
        "textarea",
        "title",
        "xmp",
        "iframe",
        "noembed",
        "noframes",
        "noscript",
        "template",
      ].includes(tag)
    )
      continue;
    const endTag = new RegExp("</" + tag + "(?:[\\t\\n\\f\\r /][^>]*|)>", "gi");
    endTag.lastIndex = token.lastIndex;
    const end = endTag.exec(html);
    if (!end) return;
    const start = token.lastIndex;
    token.lastIndex = endTag.lastIndex;
    if (tag !== "script") continue;
    const attrs = /([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>]+)))?/g;
    attrs.lastIndex = 7;
    let attr: RegExpExecArray | null;
    let type: string | null = null;
    let src = false;
    while ((attr = attrs.exec(match[0]))) {
      const key = attr[1].toLowerCase();
      if (key === "type" && type === null) type = attr[2] ?? attr[3] ?? attr[4] ?? "";
      if (key === "src") src = true;
    }
    if (src || type?.trim().toLowerCase() !== "application/ld+json") continue;
    if (++count > MAX_SCRIPTS) return;
    if (end.index - start <= MAX_SCRIPT) yield html.slice(start, end.index);
  }
}

/** Reads supplied markup only. No fetch, DOM execution, context resolution or inferred offers. */
export function parseProductJsonLd(html: string): JsonLdProduct[] {
  if (typeof html !== "string" || !html || html.length > MAX_HTML) return [];
  const products: JsonLdProduct[] = [];
  let remaining = MAX_NODES;
  for (const body of scripts(html)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(body);
    } catch {
      continue;
    }
    const queue: unknown[] = [parsed];
    for (let i = 0; i < queue.length && remaining-- > 0; i++) {
      const node = queue[i];
      if (Array.isArray(node)) {
        for (const child of node.slice(0, MAX_NODES - queue.length)) queue.push(child);
      } else if (object(node)) {
        if (hasType(node, "Product")) {
          const raw = own(node, "offers");
          const offers = (Array.isArray(raw) ? raw.slice(0, MAX_OFFERS) : [raw])
            .map(offer)
            .filter((value): value is JsonLdOffer => value !== null);
          products.push({ name: label(own(node, "name")), sku: label(own(node, "sku")), offers });
          if (products.length >= MAX_PRODUCTS) return products;
        }
        const graph = own(node, "@graph");
        if (Array.isArray(graph) || object(graph)) {
          if (queue.length < MAX_NODES) queue.push(graph);
        }
      }
    }
    if (remaining <= 0) break;
  }
  return products;
}
