import { sanitizeExternalUrl } from "../security/url-guard.js";

export const PRODUCT_FEED_FORMATS = ["json", "csv", "xml", "rss"] as const;
export type ProductFeedFormat = (typeof PRODUCT_FEED_FORMATS)[number];
export const PRODUCT_FEED_MAX_LENGTH = 180_000;
const MAX_ROWS = 400;
const FIELDS = ["id", "title", "currency", "price", "condition", "reportedAt", "url"] as const;
type Row = Record<string, unknown>;
export type ProductFeedRecord = {
  id: string;
  source: string;
  title: string;
  price: string;
  currency: string;
  condition: "new" | "used" | "refurbished" | "unknown";
  reportedAt: string | null;
  ingestedAt: string;
  url?: string;
};
type FeedResult = { records: ProductFeedRecord[]; rejected: number };
const SOURCE = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,59}$/;
const ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,119}$/;
const PRICE = /^(?:0|[1-9]\d{0,11})(?:\.\d{1,4})?$/;
function dateValue(v: string): string | null {
  const shape = /^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?Z)?$/;
  if (!shape.test(v)) return null;
  const d = new Date(v);
  if (!Number.isFinite(+d) || d.toISOString().slice(0, 10) !== v.slice(0, 10)) return null;
  return v;
}
function plainString(v: unknown): string {
  return typeof v === "string" ? v.trim() : "";
}
function bounded(row: Row, source: string, ingestedAt: string): ProductFeedRecord | null {
  const id = plainString(row.id),
    title = plainString(row.title);
  const taggedPrice =
    typeof row.price === "number" && Number.isFinite(row.price) && row.price < 100_000_000
      ? String(row.price)
      : plainString(row.price);
  const encoded = /^([0-9.]+) ([A-Z]{3})$/.exec(taggedPrice);
  const suppliedCurrency = plainString(row.currency);
  if (encoded && suppliedCurrency && suppliedCurrency !== encoded[2]) return null;
  const currency = suppliedCurrency || encoded?.[2] || "";
  const price = encoded?.[1] ?? taggedPrice;
  const rawCondition = plainString(row.condition).toLowerCase();
  const condition =
    rawCondition === "new" || rawCondition === "used" || rawCondition === "refurbished"
      ? rawCondition
      : "unknown";
  const rawDate = plainString(row.reportedAt);
  const reportedAt = rawDate ? dateValue(rawDate) : null;
  if (
    !ID.test(id) ||
    !title ||
    title.length > 300 ||
    Array.from(title).some((char) => {
      const code = char.charCodeAt(0);
      return (
        code <= 31 ||
        code === 127 ||
        (code >= 0x202a && code <= 0x202e) ||
        (code >= 0x2066 && code <= 0x2069)
      );
    }) ||
    !/^[A-Z]{3}$/.test(currency) ||
    !PRICE.test(price) ||
    !/[1-9]/.test(price) ||
    (rawDate && (!reportedAt || Date.parse(reportedAt) > Date.parse(ingestedAt)))
  )
    return null;
  const address = plainString(row.url || row.link);
  const safe = address.startsWith("https://") ? sanitizeExternalUrl(address) : null;
  const url = safe ? new URL(safe) : null;
  if (url) {
    for (const parameter of [...url.searchParams.keys()]) {
      if (!["id", "sku", "item", "product", "productId"].includes(parameter))
        url.searchParams.delete(parameter);
    }
  }
  return {
    id,
    source,
    title,
    price,
    currency,
    condition,
    reportedAt,
    ingestedAt,
    ...(url ? { url: url.href } : {}),
  };
}

function csv(text: string): Row[] {
  const rows: string[][] = [];
  let row: string[] = [],
    field = "",
    quoted = false,
    closed = false;
  function pushField() {
    if (row.length >= 32) throw new Error("Too many CSV columns");
    row.push(field);
    field = "";
    closed = false;
  }
  function pushRow() {
    pushField();
    if (row.some(Boolean)) rows.push(row);
    if (rows.length > MAX_ROWS + 1) throw new Error("Too many feed rows");
    row = [];
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
          closed = true;
        }
      } else field += c;
    } else if (c === ",") pushField();
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      pushRow();
    } else if (closed || (c === '"' && field.length > 0)) throw new Error("Malformed CSV field");
    else if (c === '"') quoted = true;
    else field += c;
    if (field.length > 8_192) throw new Error("CSV value too long");
  }
  if (quoted) throw new Error("Unclosed CSV field");
  if (field || row.length || closed) pushRow();
  const header = rows.shift()?.map((s) => s.trim()) ?? [];
  if (
    !header.includes("id") ||
    !header.includes("title") ||
    !header.includes("price") ||
    !header.includes("currency") ||
    new Set(header).size !== header.length
  )
    throw new Error("Invalid CSV header");
  return rows.map((cells) => {
    if (cells.length !== header.length) throw new Error("Inconsistent CSV width");
    return Object.fromEntries(FIELDS.map((k) => [k, cells[header.indexOf(k)]]));
  });
}

const XML_FIELDS: Record<string, (typeof FIELDS)[number]> = {
  id: "id",
  guid: "id",
  title: "title",
  currency: "currency",
  price: "price",
  condition: "condition",
  reportedAt: "reportedAt",
  pubDate: "reportedAt",
  url: "url",
  link: "url",
};
function xml(text: string, rss: boolean): Row[] {
  if (/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(text)) throw new Error("XML declarations forbidden");
  // Deliberately supported subset: data elements only; restricted built-in entities, no processing instructions.
  const tokens =
    /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\/?[\w:.-]+(?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*\s*\/?>|[^<]+/gy;
  const stack: string[] = [];
  const output: Row[] = [];
  let offset = 0,
    roots = 0,
    entry: Row | null = null,
    active: string | null = null,
    value = "";
  const decode = (s: string) => {
    if (/&(?!amp;|lt;|gt;|quot;|apos;)/.test(s)) throw new Error("Unsupported XML entity");
    const entities: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
    return s.replace(/&(amp|lt|gt|quot|apos);/g, (_, k: string) => entities[k]);
  };
  let match: RegExpExecArray | null;
  while ((match = tokens.exec(text))) {
    offset = tokens.lastIndex;
    const token = match[0];
    if (token.startsWith("<!--")) continue;
    if (token.startsWith("<![CDATA[")) {
      if (active) value += token.slice(9, -3);
      continue;
    }
    if (token[0] !== "<") {
      if (!stack.length && token.trim()) throw new Error("XML text outside root");
      if (active) value += decode(token);
      continue;
    }
    const name = /^<\/?([\w:.-]+)/.exec(token)?.[1] ?? "";
    const close = token.startsWith("</"),
      empty = token.endsWith("/>");
    if (close) {
      if (stack.pop() !== name) throw new Error("XML mismatched tags");
      if (active === name && entry) {
        const field = XML_FIELDS[name.replace(/^g:/, "")];
        if (Object.hasOwn(entry, field)) throw new Error("Duplicate XML field");
        entry[field] = field === "reportedAt" && name === "pubDate" ? rssDate(value.trim()) : value;
        active = null;
        value = "";
      } else if (entry && stack.length === (rss ? 2 : 1) && name === (rss ? "item" : "product")) {
        output.push(entry);
        entry = null;
        if (output.length > MAX_ROWS) throw new Error("Too many feed rows");
      }
      continue;
    }
    if (active) throw new Error("Nested XML field");
    if (!stack.length) {
      roots++;
      if (roots !== 1 || (rss ? name !== "rss" : name !== "products"))
        throw new Error("Unexpected XML root");
    }
    if (empty) continue;
    stack.push(name);
    if (stack.length > 16) throw new Error("XML nesting too deep");
    const entryDepth = rss ? 3 : 2;
    if (
      stack.length === entryDepth &&
      name === (rss ? "item" : "product") &&
      (!rss || stack[1] === "channel")
    ) {
      entry = {};
    } else if (
      entry &&
      stack.length === entryDepth + 1 &&
      Object.hasOwn(XML_FIELDS, name.replace(/^g:/, ""))
    ) {
      active = name;
      value = "";
    }
  }
  if (offset !== text.length || stack.length || roots !== 1) throw new Error("Malformed XML");
  return output;
}
function rssDate(v: string): string | null {
  if (
    !/^(?:[A-Z][a-z]{2}, )?\d{1,2} [A-Z][a-z]{2} \d{4} \d{2}:\d{2}:\d{2} (?:GMT|[+-]\d{4})$/.test(v)
  )
    return v || null;
  const d = new Date(v);
  return Number.isFinite(+d) ? d.toISOString() : v;
}

export function parseProductFeed(
  format: ProductFeedFormat,
  text: string,
  source: string,
  ingestedAt = new Date().toISOString(),
): FeedResult {
  if (
    !SOURCE.test(source) ||
    !dateValue(ingestedAt) ||
    !text.trim() ||
    text.length > PRODUCT_FEED_MAX_LENGTH
  )
    throw new Error("Invalid feed metadata or size");
  const clean = text.replace(/^\uFEFF/, "");
  let rows: unknown[];
  if (format === "json") {
    const data: unknown = JSON.parse(clean);
    if (!Array.isArray(data)) throw new Error("Expected JSON product array");
    rows = data;
  } else if (format === "csv") rows = csv(clean);
  else if (format === "xml" || format === "rss")
    rows = xml(
      clean.replace(/^\s*<\?xml version=["']1\.[01]["'](?:\s+encoding=["']UTF-8["'])?\s*\?>/i, ""),
      format === "rss",
    );
  else throw new Error("Unsupported feed format");
  if (!rows.length || rows.length > MAX_ROWS) throw new Error("Invalid feed row count");
  const records: ProductFeedRecord[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (!row || typeof row !== "object" || Array.isArray(row)) continue;
    const out = bounded(row as Row, source, ingestedAt);
    if (!out || seen.has(out.id)) continue;
    seen.add(out.id);
    records.push(out);
  }
  return { records, rejected: rows.length - records.length };
}
