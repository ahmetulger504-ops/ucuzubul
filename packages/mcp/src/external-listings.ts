import { z } from "zod";
import {
  detectDefects,
  evaluateProductMatch,
  matchesExactDeviceTitle,
  normalizeModelSpelling,
  sanitizeExternalUrl,
  sanitizeUntrustedText,
} from "@ucuzubul/core/external-analysis";
import { detectConditionEvidence } from "./external-condition.js";
import { detectAvailabilityEvidence } from "./external-availability.js";
import { ps5EditionEvidence } from "./external-console.js";

const text = (limit: number) => z.string().trim().min(1).max(limit);
const currency = z.enum(["TRY", "EUR", "USD", "GBP", "PLN", "CAD", "CHF", "JPY", "CNY", "AUD"]);
const condition = z.enum(["used", "new", "refurbished", "unknown"]);
const grade = z.enum(["like_new", "good", "fair", "damaged"]);
const country = z.string().regex(/^[A-Z]{2}$/);
const sellerText = z.string().trim().max(1200);
const capacity = z.number().int().positive().max(16384);
const product = z.strictObject({
  brand: text(60),
  model: text(100),
  capacityGb: capacity.optional(),
  variant: text(60).optional(),
});
const listing = z.strictObject({
  title: text(260),
  description: sellerText,
  price: z.strictObject({ amount: z.number().positive().max(1e9), currency }).nullable(),
  condition,
  grade: grade.optional(),
  country: country.optional(),
  url: text(512).url(),
  observedOn: z.iso.date(),
  listedOn: z.iso.date().optional(),
  reportedAvailability: z.enum(["available", "sold", "reserved", "removed", "unknown"]).optional(),
  evidence: z.enum(["opened_listing_page", "search_snippet"]).default("search_snippet"),
});
const list = { product, listings: z.array(listing).max(12) };
const comparison = {
  ...list,
  country,
  currency,
  condition: condition.exclude(["unknown"]),
  grade: grade.optional(),
};
const single = { listing };
const translate = { title: text(260), description: sellerText, target: z.enum(["tr", "en"]) };
export const externalSchemas = {
  analyze_external_listings: z.strictObject(list),
  compare_external_listings: z.strictObject(comparison),
  validate_product_match: z.strictObject({ product, ...single }),
  extract_listing_defects: z.strictObject(single),
  calculate_market_value: z.strictObject(comparison),
  rank_listings: z.strictObject(comparison),
  translate_listing: z.strictObject(translate),
};
export type ExternalTool = keyof typeof externalSchemas;
export const externalDescriptions: Record<ExternalTool, string> = {
  analyze_external_listings:
    "After web research by the AI client, pass only real seller-page observations for analysis. Do not fabricate missing data; use null price or unknown condition. No links fetched.",
  compare_external_listings:
    "Compare external listings in the same country, currency and condition without converting currencies. Only pass actually observed evidence.",
  validate_product_match:
    "Check observed title and description against the requested brand, model, storage and variant. Text match is not proof of authenticity.",
  extract_listing_defects:
    "Extract seller-stated damage and warning signals from supplied listing text. Silence is not proof of good condition.",
  calculate_market_value:
    "Estimate recent comparable asking prices only; needs at least five distinct opened pages with same market, currency, storage/variant and condition grade. Not transaction prices.",
  rank_listings:
    "Rank external observations by evidence, defects, grade and price. No claims of independently verified inventory.",
  translate_listing:
    "Prepare a foreign listing for Turkish or English display translation. Hosted mode reports when the client must translate; local MCP can use explicitly enabled Gemma. Never replace original evidence.",
};
type Listing = z.output<typeof listing>;
type Product = z.output<typeof product>;
type Compare = z.output<typeof externalSchemas.compare_external_listings>;

const fold = (s: string) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const phrase = (s: string, p: string) => Boolean(p) && (" " + s + " ").includes(" " + p + " ");
const safeText = (s: string, max: number) => {
  const out = sanitizeUntrustedText(s, max);
  return out.trust.injectionDetected ? "" : out.text;
};
const normalized = (s: string) =>
  fold(normalizeModelSpelling(s)).replace(/\b(?:play station|playstation|ps)\s*5\b/g, "ps5");
const compactRamStorage =
  /(?<![\p{L}\d.,/+])(4|6|8|12|16|24|32)\s*(?:gb\s*)?[/+]\s*(64|128|256|512|1024|2048)\s*(?:gb\b)?(?![\p{L}\d.,]|\s*[/+])/gu;
const labeledCompactRamStorage =
  /\b(?:ram\s*(?:[/+&]|and|und|ve|y|et)\s*(?:rom|storage|depolama|speicher)|(?:ram|memory)\s*[/+]\s*(?:interner speicher|stockage|almacenamiento))\s*[:=]\s*(4|6|8|12|16|24|32)\s*(?:gb\s*)?[/+]\s*(64|128|256|512|1024|2048)\s*(?:gb\b)?(?![\p{L}\d.,]|\s*[/+])/gu;

const discreteGpu = (model: string) =>
  /\b(?:(?:rtx|gtx|rx) \d{3,4}|(?:intel )?arc [ab] ?\d{3})\b/u.test(model);
const portableDevice =
  /\b(?:laptop(?: gpu)?|notebook|dizustu|ordinateur portable|portatil|mobile gpu)\b/u;
const vramBefore =
  /\b(?:vram|gddr[567]x?|video memory|graphics memory|videospeicher|memoria de video|bellek vram)\s*[:=]?\s*$/u;
const vramAfter =
  /^\s*(?:vram|gddr[567]x?|video memory|graphics memory|videospeicher|memoria de video)\b/u;
const notGraphicsMemoryBefore =
  /\b(?:ram|ddr[345]x?|ssd|hdd|nvme|storage|depolama|speicher|stockage)\s*[:=]?\s*$/u;
const notGraphicsMemoryAfter = /^\s*(?:ram|ddr[345]x?|ssd|hdd|nvme|storage|depolama|stockage)\b/u;

function storageSignals(row: Listing, p: Product) {
  const capacitySignals = new Set<number>();
  const graphics = discreteGpu(normalized(p.model));
  const mobile =
    /^(?:vivo|oppo|xiaomi|redmi|oneplus|realme|iqoo|honor|huawei|poco|nothing)$/.test(
      fold(p.brand),
    ) ||
    (/^(?:samsung|google)$/.test(fold(p.brand)) &&
      /\b(?:galaxy (?:s\d+|a\d+|z)|pixel \d+)\b/.test(normalized(p.model)));
  // Keep title evidence separate from description. Infer the RAM/storage role
  // only from bounded phone-title shorthand or a directly labeled pair.
  for (const [index, field] of [row.title, row.description].entries()) {
    const evidence = localized(field);
    const pairs = !mobile
      ? []
      : [...evidence.matchAll(index === 0 ? compactRamStorage : labeledCompactRamStorage)];
    for (const pair of pairs) capacitySignals.add(Number(pair[2]));
    for (const hit of evidence.matchAll(
      /(?<![\p{L}\d.,])(\d{1,5}(?:[.,]\d{1,3})?)\s*(gb|tb)\b/gu,
    )) {
      if (pairs.some((pair) => hit.index >= pair.index && hit.index < pair.index + pair[0].length))
        continue;
      const before = evidence.slice(Math.max(0, hit.index - 45), hit.index);
      const after = evidence.slice(hit.index + hit[0].length);
      const value = Number(hit[1].replace(",", "."));
      if (graphics) {
        const explicitGraphicsMemory = vramBefore.test(before) || vramAfter.test(after);
        const titleCapacity =
          index === 0 &&
          !notGraphicsMemoryBefore.test(before) &&
          !notGraphicsMemoryAfter.test(after);
        if (
          hit[2] === "gb" &&
          Number.isInteger(value) &&
          value >= 1 &&
          value <= 128 &&
          (explicitGraphicsMemory || titleCapacity)
        )
          capacitySignals.add(value);
        continue;
      }
      // Do not infer the meaning of arbitrary unlabeled capacities. Only exclude
      // memory and external media when explicitly labeled next to the value.
      if (
        /\b(?:ram|vram|arbeitsspeicher|memoire vive|memoria ram|ddr[345]x?)\s*[:=]?\s*$/u.test(
          before,
        ) ||
        /^\s*(?:ram|vram|arbeitsspeicher|memoire vive|memoria ram|ddr[345]x?)\b/u.test(after) ||
        /\b(?:micro\s*sd|sd\s*karte|sd card|hafiza karti|carte sd|tarjeta sd|external ssd|externe ssd|harici ssd)\s*[:=]\s*$/u.test(
          before,
        ) ||
        /^\s*(?:micro\s*sd|sd\s*karte|sd card|hafiza karti|carte sd|tarjeta sd|external ssd|externe ssd|harici ssd)\b/u.test(
          after,
        )
      )
        continue;
      // Whole-TB values preserve the existing query convention; decimal sizes
      // in listing text are scaled as advertised (0.5 TB is 500 GB).
      const gb = value * (hit[2] === "tb" ? (Number.isInteger(value) ? 1024 : 1000) : 1);
      if (Number.isInteger(gb) && gb > 0) capacitySignals.add(gb);
    }
  }
  return capacitySignals;
}

function identity(p: Product, row: Listing) {
  const title = normalized(row.title);
  const psDeviceTitle = normalized(
    row.title.replace(
      /[+]\s*(?:[12]\s*)?(?:controller|dualsense|kol)\s*(?:[+]\s*(?:ovp|box|kutu))?\s*$/iu,
      "",
    ),
  );
  const model = normalized(p.model);
  const brand = fold(p.brand);
  const inferredBrand =
    (brand === "apple" && /\b(?:iphone|ipad|macbook)\b/.test(model)) ||
    (brand === "sony" && /\bps5\b/.test(model));
  const capacitySignals = storageSignals(row, p);
  const graphics = discreteGpu(model);
  const core = evaluateProductMatch(model, title, "");
  const incompatible =
    /\b(?:only|ersatzteile|defekt als teile|nur verpackung|nur controller|sadece kol|sadece oyun)\b/.test(
      title,
    ) ||
    (graphics && !portableDevice.test(model) && portableDevice.test(title)) ||
    (model.includes("iphone 13 pro") && !model.includes("pro max") && /\bpro max\b/.test(title)) ||
    (model.includes("x200 pro") && !model.includes("pro mini") && /\bpro mini\b/.test(title));
  const { variant, rom } = editions(row.title, row.description, brand);
  const requestedConsole = /^ps5(?: (original|slim|pro))?$/u.exec(model);
  const console = requestedConsole ? ps5EditionEvidence(row.title, row.description) : null;
  const observedVariant = console ? console.variant : variant;
  const consoleModelMatches =
    !!requestedConsole &&
    !!console &&
    /\bps5\b/.test(title) &&
    !console.conflicting &&
    (requestedConsole[1] ? console.family === requestedConsole[1] : console.family !== "pro");
  const consoleDeviceTitle = psDeviceTitle
    .replace(/\b(?:oyun konsolu|game console|ve dualsense|with dualsense|mit dualsense)\b/g, "")
    .replace(/\b(?:with|mit|avec|con) (?:disc drive|laufwerk|lecteur|lector)\b/g, "");
  const modelStructure = requestedConsole
    ? consoleModelMatches &&
      !/\b(?:controller|dualsense|oyun|game|kutu|stand|dock|disc drive|laufwerk|lecteur|lector|disk surucusu|cover|faceplate)\b/u.test(
        consoleDeviceTitle,
      )
    : matchesExactDeviceTitle(model, title) &&
      core.matched &&
      !core.rejectedReason &&
      !(core.mismatchReasons ?? []).some((reason) => !reason.startsWith("variant:") || !p.variant);
  const checks = {
    brand: phrase(title, brand) || (inferredBrand && (consoleModelMatches || phrase(title, model))),
    model:
      (requestedConsole ? consoleModelMatches : phrase(title, model)) &&
      modelStructure &&
      !incompatible,
    capacity: !p.capacityGb
      ? "not_requested"
      : capacitySignals.size === 0
        ? "missing"
        : capacitySignals.size === 1 && capacitySignals.has(p.capacityGb)
          ? "match"
          : "mismatch_or_ambiguous",
    variant: !p.variant
      ? "not_requested"
      : ((console && matchesConsoleVariant(p.variant, console)) ??
          matchesVariant(p.variant, title, observedVariant, rom))
        ? "match"
        : "not_confirmed",
  };
  return {
    status:
      checks.brand &&
      checks.model &&
      ["not_requested", "match"].includes(checks.capacity) &&
      ["not_requested", "match"].includes(checks.variant)
        ? "match"
        : "not_confirmed",
    checks,
    capacitySignals: [...capacitySignals].sort((a, b) => a - b),
    capacityKind: graphics ? "graphics_memory" : "storage",
    observedVariant,
    console,
    rom,
  };
}

function matchesConsoleVariant(request: string, console: ReturnType<typeof ps5EditionEvidence>) {
  const value = fold(request);
  if (console.conflicting) return false;
  if (/^(?:disc|diskli|disc edition|cdli)$/.test(value)) return console.drive === "disc";
  if (/^(?:digital|digital edition|dijital|disksiz)$/.test(value))
    return console.drive === "digital";
  if (/^(?:original|slim|pro)$/.test(value)) return console.family === value;
  return (
    fold(console.variant ?? "") === value || console.codes.some((code) => fold(code) === value)
  );
}

export function sanitizeListingLink(raw: string) {
  const canonical = sanitizeExternalUrl(raw);
  if (!canonical) return null;
  const url = new URL(canonical);
  if (
    !/^https?:$/.test(url.protocol) ||
    url.username ||
    url.password ||
    url.port ||
    !/^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(url.hostname) ||
    /\.(?:local|internal|localhost|test|invalid|example|onion)$/i.test(url.hostname) ||
    url.pathname === "/"
  )
    return null;
  url.hash = "";
  // Do not echo an authenticated or signed URL supplied as listing evidence.
  const possibleSecrets =
    /^(?:access[_-]?token|auth(?:[_-]?token)?|token|key|api[_-]?key|session(?:[_-]?id)?|signature|sig|x-amz-.+|x-goog-.+|password|passwd|secret|jwt)$/i;
  if ([...url.searchParams.keys()].some((key) => possibleSecrets.test(key))) return null;
  for (const key of [...url.searchParams.keys()]) {
    if (
      /^(?:utm_.*|fbclid|gclid|ref|tracking|_trk.*|seller_email|seller_phone|email|phone)$/i.test(
        key,
      )
    )
      url.searchParams.delete(key);
  }
  url.searchParams.sort();
  return { url: url.href, host: url.hostname.replace(/^www\./, "") };
}
// Only complete, known statements are translated here. Unmatched text is never
// represented as a translation and remains available to the ChatGPT client.
const phrases = [
  [/^nur abholung$/iu, "Sadece elden teslim.", "Pickup only."],
  [/^(?:keine|ohne) beschädigungen$/iu, "Hasar yok.", "No damage."],
  [
    /^originalrechnung ist vorhanden(?: und wird mitgegeben)?$/iu,
    "Orijinal fatura mevcut.",
    "Original invoice available.",
  ],
  [/^keine kratzer$/iu, "Çizik yok.", "No scratches."],
  [/^ohne garantie$/iu, "Garanti yok.", "No warranty."],
  [/^no scratches$/iu, "Çizik yok.", "No scratches."],
  [/^pickup only$/iu, "Sadece elden teslim.", "Pickup only."],
  [/^box (?:is )?missing$/iu, "Kutu eksik.", "Box missing."],
  [/^solo recogida$/iu, "Sadece elden teslim.", "Pickup only."],
  [/^remise en main propre uniquement$/iu, "Sadece elden teslim.", "Pickup only."],
  [/^garanti yok$/iu, "Garanti yok.", "No warranty."],
  [/^çizik yok$/iu, "Çizik yok.", "No scratches."],
  [/^kutu yok$/iu, "Kutu eksik.", "Box missing."],
] as const;
function translateObservedPhrases(description: string, target: "tr" | "en") {
  return description
    .split(/[.!?;\n]+/u)
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap((part) => {
      const hit = phrases.find(([pattern]) => pattern.test(part));
      return hit ? [{ original: part, translation: hit[target === "tr" ? 1 : 2] }] : [];
    });
}
const localized = (s: string) =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/ł/g, "l")
    .replace(/ß/g, "ss")
    .replace(/\p{M}/gu, "");
const explicitBattery =
  /\b(?:pil\s+sagligi|battery\s+(?:health|condition)|akku[\s-]*(?:zustand|gesundheit|kapazitat)|batteriezustand|maximum\s+capacity|etat\s+de\s+la\s+batterie|salud\s+de\s+(?:la\s+)?bateria|(?:kondycja|stan)\s+baterii|(?:salute|stato)\s+(?:della\s+)?batteria)\b[\s:=~-]*(?:liegt\s+bei\s+|ist\s+|is\s+|bei\s+)?(?:([0-9]{1,3})\s*%|%\s*([0-9]{1,3}))(?![\d.,]\d)/gu;
function batteryHealth(description: string) {
  const body = localized(description);
  const values = new Set<number>();
  for (const match of body.matchAll(explicitBattery)) {
    const value = Number(match[1] ?? match[2]);
    const prefix = body.slice(Math.max(0, match.index - 18), match.index);
    if (value <= 100 && !/\b(?:nicht|not|kein)\s+$/.test(prefix)) values.add(value);
  }
  // Bare “Akku: 86 %” is common shorthand, but not when clearly describing charge.
  if (!values.size)
    for (const clause of body.split(/[;\n!?]|\.(?!\d)/u)) {
      if (/\b(?:geladen|ladung|ladestand|auflad|charge|aufgeladen|restakku)\b/.test(clause))
        continue;
      const match = /(?:^|[\s,(])akku\s*[:=]?\s*([0-9]{1,3})\s*%(?![\d.,]\d)/u.exec(clause);
      if (match && Number(match[1]) <= 100) values.add(Number(match[1]));
    }
  return { value: values.size === 1 ? [...values][0] : null, conflicting: values.size > 1 };
}
const editionNegatedBefore =
  /\b(?:no|not|non|kein(?:e[rsn]?)?|nicht|pas|sans|sin) (?:a |an |the |la |le |de |una? )?$/u;
const editionNegatedAfter =
  /^ (?:degil(?:dir)?|yok|olmayan|ausgeschlossen|nicht (?:installiert|vorhanden)|not (?:installed|included)|no instalado)\b/u;
const editionClauses = (value: string) =>
  value
    .split(/[.!?;\n]+/u)
    .map(fold)
    .filter(Boolean);
function hasEditionClaim(clauses: readonly string[], needle: RegExp) {
  const pattern = new RegExp(needle.source, needle.flags + "g");
  for (const field of clauses) {
    for (const hit of field.matchAll(pattern)) {
      if (
        !editionNegatedBefore.test(field.slice(Math.max(0, hit.index - 28), hit.index)) &&
        !editionNegatedAfter.test(field.slice(hit.index + hit[0].length))
      )
        return true;
    }
  }
  return false;
}
function editions(title: string, body: string, brand: string) {
  const titleClauses = editionClauses(title);
  const sources = [...titleClauses, ...editionClauses(body)];
  const vendorUsesEditions =
    /^(?:vivo|oppo|xiaomi|redmi|oneplus|realme|iqoo|honor|huawei|poco)$/.test(brand);
  const china =
    /\b(?:cn|china|cin|chinese) (?:version|versiyon(?:u)?|edition|variant|variante|modell|model(?:i)?|gerat)\b|\b(?:chinesische[rs]?|chinesisch) (?:version|modell|gerat)\b|\bversion chinoise\b/u;
  const global =
    /\b(?:global|international(?:e[rs]?)?|weltweit) (?:version|versiyon(?:u)?|edition|variant|variante|modell|model(?:i)?|gerat)\b|\b(?:version|versao) (?:globale?|internacionale?|internationale)\b/u;
  const cn =
    hasEditionClaim(sources, china) ||
    (vendorUsesEditions && hasEditionClaim(titleClauses, /\bcn\b(?! rom| firmware)/u));
  const gl =
    hasEditionClaim(sources, global) ||
    (vendorUsesEditions &&
      hasEditionClaim(titleClauses, /\bglobal\b(?! rom| firmware| flash| version| versiyon)/u));
  const chinaRom = hasEditionClaim(
    sources,
    /\b(?:cn|china|cin|chinese|chinesisches|originos) (?:stock )?(?:rom|firmware)\b|\b(?:rom|firmware) (?:cn|china|cin|chinese)\b|\boriginos\b/u,
  );
  const globalRom = hasEditionClaim(
    sources,
    /\b(?:global|international|funtouch(?: os)?) (?:stock )?(?:rom|firmware)\b|\b(?:rom|firmware) (?:global|international)\b|\bfuntouch(?: os)?\b/u,
  );
  const flashed = hasEditionClaim(
    sources,
    /\b(?:geflasht|flashed|custom rom|rom yuklu|rom yuklenmis)\b/u,
  );
  return {
    variant: cn && gl ? null : cn ? "china" : gl ? "global" : null,
    rom: {
      reported:
        chinaRom && globalRom
          ? "conflicting"
          : chinaRom
            ? "china"
            : globalRom
              ? "global"
              : "unknown",
      hardwareConflict: cn && gl,
      modifiedOrCrossRegion: flashed || (cn && globalRom) || (gl && chinaRom),
    },
  };
}
function matchesVariant(
  request: string,
  title: string,
  observed: string | null,
  rom: ReturnType<typeof editions>["rom"],
) {
  const value = fold(request);
  if (/^(?:cn|china|cin|chinese)(?: version| versiyon)?$/.test(value)) return observed === "china";
  if (/^(?:global|international)(?: version| versiyon)?$/.test(value)) return observed === "global";
  if (/^(?:cn|china|cin|chinese) (?:rom|firmware)$/.test(value)) return rom.reported === "china";
  if (/^(?:global|international) (?:rom|firmware)$/.test(value)) return rom.reported === "global";
  return fold(observed ?? "") === value || phrase(title, value);
}
function transactionSignals(description: string) {
  const s = localized(description);
  const shippingDenied =
    /\b(?:kein(?:e[rsn]?)?\s+versand|versand\s+(?:nicht\s+moglich|ausgeschlossen)|no shipping|does not ship|kargo\s+(?:yok|yapilmaz)|kargolamiyorum|pas d['’]envoi|no se envia|sin envio|brak wysylki|bez wysylki|nessuna spedizione|non spedisco)\b/u.test(
      s,
    );
  const pickupOnly =
    /\b(?:nur (?:selbst)?abholung|pickup only|collection only|sadece elden(?: teslim)?|yalnizca elden(?: teslim)?|solo recogida|remise en main propre uniquement|tylko odbior osobisty|solo ritiro (?:a mano|di persona))\b/u.test(
      s,
    );
  const shipping =
    /\b(?:versand (?:moglich|gegen|per|inklusive)|shipping (?:available|included)|can ship|kargo(?:yla| ile)|kargo (?:var|olur|yapilir|dahil)|envoi possible|envio disponible|se envia|wysylka (?:mozliwa|dostepna)|spedizione (?:disponibile|possibile))\b/u.test(
      s,
    );
  const pickupDenied =
    /\b(?:keine? abholung|no pickup|no collection|elden teslim (?:yok|olmaz)|pas de remise en main propre|no (?:hay )?recogida|brak odbioru osobistego|nessun ritiro)\b/u.test(
      s,
    );
  const pickup =
    /\b(?:abholung|pick[ -]?up|collection in person|elden teslim|remise en main propre|recogida|odbior osobisty|ritiro (?:a mano|di persona))\b/u.test(
      s,
    );
  const paymentRisks = new Set<string>();
  for (const clause of s.split(/[;\n.!?]+/u)) {
    if (
      /\b(?:kein(?:e[rsn]?)?|no|not|pas de|sin)\s+(?:(?:paypal|payment by)\s+)?(?:friends|freunde|vorkasse|prepayment|bank transfer|gift cards?|crypto|krypto|uberweisung)\b|\b(?:friends|freunde|havale|eft|vorkasse|uberweisung)\b[^,]{0,20}\b(?:yok|kabul edilmez|ausgeschlossen|nicht akzeptiert)\b/u.test(
        clause,
      )
    )
      continue;
    if (
      /\b(?:paypal.{0,24}(?:friends(?: and family)?|freunde|familie)|(?:friends and family|freunde und familie))\b/u.test(
        clause,
      )
    )
      paymentRisks.add("paypal_friends_and_family");
    if (
      /\b(?:nur (?:per )?(?:vorkasse|uberweisung)|uberweisung (?:im voraus|ausschliesslich)|vorkasse|upfront (?:bank )?transfer|bank transfer only|(?:sadece|yalnizca) (?:havale|eft|iban)|(?:havale|eft) (?:sart|zorunlu)|virement uniquement|solo transferencia|tylko przelew z gory|solo bonifico anticipato)\b/u.test(
        clause,
      )
    )
      paymentRisks.add("unprotected_or_upfront_transfer");
    if (
      /\b(?:nur|only|sadece|uniquement|solo)(?: per| via| by| mit| en)? (?:krypto|crypto|bitcoin|gift cards?|hediye karti|gutscheine?|cartes? cadeaux|tarjetas? regalo)\b/u.test(
        clause,
      )
    )
      paymentRisks.add("irreversible_payment_requested");
    if (
      /\b(?:pay outside (?:the )?platform|zahlung ausserhalb|plattform umgehen|platform disindan odeme|uygulama disi odeme|paiement hors plateforme|pago fuera de la plataforma|platnosc poza platforma|pagamento fuori piattaforma)\b/u.test(
        clause,
      )
    )
      paymentRisks.add("off_platform_payment");
  }
  return {
    shipping:
      shipping && (shippingDenied || pickupOnly)
        ? "conflicting"
        : shippingDenied || pickupOnly
          ? "unavailable"
          : shipping
            ? "available"
            : "unknown",
    pickup: pickupDenied ? "unavailable" : pickup ? "available" : "unknown",
    paymentRisks: [...paymentRisks],
    sellerReported: true,
  };
}

function defects(row: Listing) {
  const analysis = detectDefects(
    row.description,
    row.country as Parameters<typeof detectDefects>[1],
  );
  const remarks = [];
  if (
    /\brückseite\b[^.!?]{0,30}\b(?:gesprungen|gebrochen)\b/iu.test(row.description) &&
    !/\brückseite\b[^.!?]{0,30}\b(?:nicht|nie)\s+(?:gesprungen|gebrochen)\b/iu.test(row.description)
  )
    remarks.push("rear_damage_mentioned");
  if (
    /\b(?:ecran (?:est )?(?:fissure|casse)|pantalla (?:esta )?(?:rota|agrietada))\b/u.test(
      localized(row.description),
    )
  )
    remarks.push("screen_damage_mentioned");
  const battery = batteryHealth(row.description);
  if (
    /\b(?:stick[ -]?drift|analog kaymas[ıi]|kol kaymas[ıi])\b/i.test(row.description) &&
    !/\b(?:no|kein|ohne)\s+stick[ -]?drift\b|(?:stick[ -]?drift|analog kaymas[ıi])\s+(?:yok|yoktur)\b/i.test(
      row.description,
    )
  )
    remarks.push("controller_drift_mentioned");
  if (
    /(?:kutu|fatura|şarj aleti|aksesuar)\s+(?:yok|eksik|bulunmuyor)\b|\b(?:box|receipt|charger)\s+(?:is )?(?:missing|not included)\b|\bohne (?:ovp|rechnung)\b/i.test(
      row.description,
    )
  )
    remarks.push("missing_accessory_or_document");
  if (battery.value !== null && battery.value < 80) remarks.push("low_reported_battery_health");
  if (battery.conflicting) remarks.push("conflicting_battery_health_claims");
  return {
    status: analysis.hasDefect || remarks.length ? "seller_text_signals" : "no_clear_signal",
    matches: analysis.matchedTerms,
    negated: analysis.negatedTerms,
    warningTerms: analysis.warningTerms,
    severity: analysis.severity,
    remarks,
    reportedBatteryHealth: battery.value,
    verifiedByInspection: false,
  };
}
const ageDays = (day: string) => Math.floor((Date.now() - Date.parse(day)) / 86400000);
function inspect(p: Product | null, row: Listing) {
  const link = sanitizeListingLink(row.url);
  const title = safeText(row.title, 260);
  const description = safeText(row.description, 1200);
  if (
    !link ||
    !title ||
    (row.description && !description) ||
    ageDays(row.observedOn) < 0 ||
    (row.listedOn && row.listedOn > row.observedOn)
  )
    return null;
  const clean = { ...row, title, description };
  const checked = defects(clean);
  const conditionEvidence = detectConditionEvidence(title, description, row.condition);
  return {
    title,
    ...link,
    price: row.price,
    country: row.country ?? null,
    condition: row.condition,
    grade: row.grade ?? null,
    observedOn: row.observedOn,
    listedOn: row.listedOn ?? null,
    evidence: row.evidence,
    pageIndependentlyVerified: false,
    inventoryVerified: false,
    conditionConflict: conditionEvidence.conflict,
    conditionEvidence,
    availabilityEvidence: detectAvailabilityEvidence(
      title,
      description,
      row.reportedAvailability ?? "unknown",
    ),
    match: p ? identity(p, clean) : null,
    defects: checked,
    fulfillment: transactionSignals(description),
  };
}
type InspectedListing = NonNullable<ReturnType<typeof inspect>>;
function listingKey(row: InspectedListing) {
  const url = new URL(row.url);
  const path = url.pathname.replace(/\/$/, "");
  const host = row.host;
  let id: string | undefined;
  if (host === "letgo.com") id = /^\/(?:[a-z]{2}\/)?item\/[^/]+-iid-(\d{8,16})$/i.exec(path)?.[1];
  if (host === "sahibinden.com") id = /^\/ilan\/[^/]+-(\d{8,16})\/detay$/i.exec(path)?.[1];
  if (host === "kleinanzeigen.de") id = /^\/s-anzeige\/[^/]+\/(\d{8,16})-\d+-\d+$/i.exec(path)?.[1];
  if (/^ebay\.(?:com|de|fr|es|it|at|ca|com\.au|co\.uk)$/.test(host)) {
    id = /^\/itm\/(?:[^/]+\/)?(\d{8,16})$/i.exec(path)?.[1];
    const variation = url.searchParams.get("var");
    if (id && variation) return host + ":listing:" + id + ":variation:" + variation;
  }
  return id ? host + ":listing:" + id : host + path + url.search;
}

function duplicateFingerprint(row: InspectedListing) {
  return JSON.stringify([
    row.price,
    row.country,
    row.condition,
    row.grade,
    row.conditionConflict,
    row.conditionEvidence.observed,
    row.availabilityEvidence,
    row.match,
    row.defects.severity,
    [...row.defects.matches].sort(),
    [...row.defects.remarks].sort(),
    row.defects.reportedBatteryHealth,
    row.fulfillment.shipping,
    row.fulfillment.pickup,
    [...row.fulfillment.paymentRisks].sort(),
  ]);
}

function batch(p: Product, listings: Listing[]) {
  const valid = listings.map((row) => inspect(p, row));
  const grouped = new Map<string, InspectedListing[]>();
  for (const row of valid)
    if (row) {
      const key = listingKey(row);
      grouped.set(key, [...(grouped.get(key) ?? []), row]);
    }
  const rows: InspectedListing[] = [];
  let conflictingDuplicates = 0;
  let duplicateObservations = 0;
  for (const versions of grouped.values()) {
    if (versions.length === 1) {
      rows.push(versions[0]);
      continue;
    }
    duplicateObservations += versions.length - 1;
    versions.sort(
      (a, b) =>
        b.observedOn.localeCompare(a.observedOn) ||
        Number(b.evidence === "opened_listing_page") - Number(a.evidence === "opened_listing_page"),
    );
    const best = versions[0];
    const fingerprint = duplicateFingerprint(best);
    // Compare equally strong evidence only: an index snippet cannot override
    // the same day's opened page. A conflict between opened pages stays out.
    if (
      versions.some(
        (v) =>
          v.observedOn === best.observedOn &&
          v.evidence === best.evidence &&
          duplicateFingerprint(v) !== fingerprint,
      )
    )
      conflictingDuplicates++;
    else rows.push(best);
  }
  return {
    rows,
    rejected: valid.filter((x) => !x).length,
    conflictingDuplicates,
    duplicateObservations,
  };
}

function comparisonExclusion(row: InspectedListing, args: Compare) {
  if (row.match?.status !== "match") return "product_match_not_confirmed";
  if (row.conditionConflict) return "conflicting_condition";
  if (row.availabilityEvidence.inactiveNotices.length) return "inactive_listing_notice";
  if (row.condition === "unknown") return "condition_not_reported";
  if (row.condition !== args.condition) return "different_condition";
  if (!row.price) return "price_not_reported";
  if (row.price.currency !== args.currency) return "different_currency";
  if (!row.country) return "country_not_reported";
  if (row.country !== args.country) return "different_country";
  if (args.grade && row.grade !== args.grade) return "different_or_missing_grade";
  return null;
}

function select<T extends string>(
  input: readonly InspectedListing[],
  reason: (row: InspectedListing) => T | null,
) {
  const rows: InspectedListing[] = [];
  const excludedByReason: Partial<Record<T, number>> = {};
  for (const row of input) {
    const why = reason(row);
    if (why) excludedByReason[why] = (excludedByReason[why] ?? 0) + 1;
    else rows.push(row);
  }
  return { rows, excluded: input.length - rows.length, excludedByReason };
}

function comparable(args: Compare) {
  const data = batch(args.product, args.listings);
  return { ...data, ...select(data.rows, (row) => comparisonExclusion(row, args)) };
}
function valuationExclusion(
  row: InspectedListing,
  requiresVariant: boolean,
  requiresStorage: boolean,
) {
  if (row.evidence !== "opened_listing_page") return "snippet_only";
  if (ageDays(row.observedOn) > 30) return "older_than_30_days";
  if (!row.grade) return "grade_not_reported";
  if (row.defects.severity !== "none" || row.defects.remarks.length) return "seller_disclosed_risk";
  if (row.fulfillment.paymentRisks.length) return "risky_payment_signal";
  if (row.match?.rom.modifiedOrCrossRegion || row.match?.rom.hardwareConflict)
    return "ambiguous_or_modified_edition";
  if (requiresVariant && !row.match?.observedVariant) return "edition_not_reported";
  if (requiresStorage && row.match?.capacitySignals.length !== 1)
    return "capacity_not_reported_or_ambiguous";
  return null;
}
const defectWeight = (row: NonNullable<ReturnType<typeof inspect>>) =>
  ["none", "minor", "major", "critical"].indexOf(row.defects.severity) +
  row.defects.remarks.length +
  row.fulfillment.paymentRisks.length;
const gradeWeight = (value: string | null) =>
  ["like_new", "good", "fair", "damaged"].indexOf(value ?? "") < 0
    ? 4
    : ["like_new", "good", "fair", "damaged"].indexOf(value ?? "");
function sorted(rows: ReturnType<typeof comparable>["rows"]) {
  return [...rows].sort(
    (a, b) =>
      Number(b.evidence === "opened_listing_page" && ageDays(b.observedOn) <= 30) -
        Number(a.evidence === "opened_listing_page" && ageDays(a.observedOn) <= 30) ||
      defectWeight(a) - defectWeight(b) ||
      gradeWeight(a.grade) - gradeWeight(b.grade) ||
      (a.price?.amount ?? Infinity) - (b.price?.amount ?? Infinity) ||
      b.observedOn.localeCompare(a.observedOn),
  );
}
export function runExternal(
  name: ExternalTool,
  args: unknown,
  origin: "client_observations" | "chatgpt_web_research" = "client_observations",
): Record<string, unknown> {
  const base = {
    origin,
    evidenceBasis: "caller_supplied_not_independently_verified",
    networkRequests: 0,
  };
  switch (name) {
    case "translate_listing": {
      const r = externalSchemas[name].parse(args);
      const title = safeText(r.title, 260),
        description = safeText(r.description, 1200);
      if (!title || (r.description && !description)) return { ...base, status: "rejected_input" };
      return {
        ...base,
        status: "client_translation_required",
        target: r.target,
        original: { title, description },
        phraseTranslations: translateObservedPhrases(description, r.target),
        guidance:
          "Translate in the AI client for display only; preserve amounts, units, and negative claims. Do not use translation as new evidence.",
      };
    }
    case "extract_listing_defects": {
      const r = inspect(null, externalSchemas[name].parse(args).listing);
      return r
        ? { ...base, status: r.defects.status, defects: r.defects }
        : { ...base, status: "rejected_input" };
    }
    case "validate_product_match": {
      const r = externalSchemas[name].parse(args);
      return { ...base, ...(inspect(r.product, r.listing)?.match ?? { status: "rejected_input" }) };
    }
    case "analyze_external_listings": {
      const r = externalSchemas[name].parse(args);
      const { rows, rejected, conflictingDuplicates, duplicateObservations } = batch(
        r.product,
        r.listings,
      );
      return {
        ...base,
        status: rows.length ? "analyzed" : "no_usable_listings",
        listings: rows.map((row) => ({ ...row, origin })),
        rejected,
        conflictingDuplicates,
        duplicateObservations,
      };
    }
    case "compare_external_listings":
    case "rank_listings": {
      const {
        rows,
        rejected,
        conflictingDuplicates,
        duplicateObservations,
        excluded,
        excludedByReason,
      } = comparable(externalSchemas[name].parse(args));
      const ranked = sorted(rows);
      return {
        ...base,
        status: ranked.length ? "observations" : "no_comparable_listings",
        listings: ranked.map((row) => ({ ...row, origin })),
        excluded,
        excludedByReason,
        rejected,
        conflictingDuplicates,
        duplicateObservations,
        ranking: [
          "recent_opened_page",
          "fewer_reported_defects",
          "reported_grade",
          "lower_asking_price",
          "newer_observation",
        ],
      };
    }
    case "calculate_market_value": {
      const r = externalSchemas[name].parse(args);
      const comparison = comparable(r);
      const model = normalized(r.product.model);
      const requiresVariant = /\b(?:ps5|x200)\b/.test(model);
      const requiresStorage =
        discreteGpu(model) ||
        /\b(?:iphone|ipad|macbook|ps5|xbox series|steam deck|rog ally|pixel \d+|galaxy (?:s\d+|a\d+|z)|x\d{3}|oneplus \d+)\b/.test(
          model,
        ) ||
        comparison.rows.some((row) => Boolean(row.match?.capacitySignals.length));
      const valuation = select(comparison.rows, (row) =>
        valuationExclusion(row, requiresVariant, requiresStorage),
      );
      const comparableRows = valuation.rows;
      const selection = {
        excludedByReason: comparison.excludedByReason,
        valuationExcludedByReason: valuation.excludedByReason,
        rejected: comparison.rejected,
        duplicateObservations: comparison.duplicateObservations,
        conflictingDuplicates: comparison.conflictingDuplicates,
      };
      const groups = new Map<string, typeof comparableRows>();
      for (const row of comparableRows) {
        const key = JSON.stringify([
          row.grade,
          row.match?.observedVariant ?? null,
          row.match?.capacitySignals[0] ?? null,
        ]);
        groups.set(key, [...(groups.get(key) ?? []), row]);
      }
      const eligible = [...groups.values()].filter((g) => g.length >= 5);
      if (eligible.length !== 1)
        return {
          ...base,
          status: eligible.length ? "ambiguous_comparable_groups" : "insufficient_comparable_data",
          comparableCounts: [...groups.values()].map((g) => g.length),
          minimum: 5,
          estimate: null,
          selection,
        };
      const group = eligible[0];
      const prices = group.map((row) => row.price!.amount).sort((a, b) => a - b);
      const i = Math.floor(prices.length / 2);
      return {
        ...base,
        status: "asking_price_estimate",
        estimate: Number(
          (prices.length % 2 ? prices[i] : (prices[i - 1] + prices[i]) / 2).toFixed(2),
        ),
        range: [prices[0], prices[prices.length - 1]],
        sampleSize: prices.length,
        currency: r.currency,
        country: r.country,
        condition: r.condition,
        grade: group[0].grade,
        variant: group[0].match?.observedVariant,
        capacityGb: group[0].match?.capacitySignals[0] ?? null,
        capacityKind: group[0].match?.capacityKind ?? null,
        sample: group.map(({ url, observedOn, price }) => ({ url, observedOn, price })),
        basis: "median_of_asking_prices_not_sales",
        selection,
      };
    }
  }
}
