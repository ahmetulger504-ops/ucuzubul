import { z } from "zod";
import {
  detectDefects,
  evaluateProductMatch,
  matchesExactDeviceTitle,
  normalizeModelSpelling,
  sanitizeUntrustedText,
} from "@ucuzubul/core/external-analysis";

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
    "After using ChatGPT web research, pass only real seller-page observations for analysis. Do not fabricate missing data; use null price or unknown condition. No links fetched.",
  compare_external_listings:
    "Compare external listings in the same country, currency and condition without converting currencies. Only pass actually observed evidence.",
  validate_product_match:
    "Check observed title and description against the requested brand, model, storage and variant. Text match is not proof of authenticity.",
  extract_listing_defects:
    "Extract seller-stated damage and warning signals from supplied listing text. Silence is not proof of good condition.",
  calculate_market_value:
    "Estimate recent comparable asking prices only; needs at least five distinct opened pages with same market, currency, variant and condition grade. Not transaction prices.",
  rank_listings:
    "Rank external observations by evidence, defects, grade and price. No claims of independently verified inventory.",
  translate_listing:
    "Prepare a foreign listing for Turkish or English display translation. Hosted mode reports when ChatGPT must translate; local MCP can use explicitly enabled Gemma. Never replace original evidence.",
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
function identity(p: Product, row: Listing) {
  const title = normalized(row.title);
  const psDeviceTitle = normalized(
    row.title.replace(
      /[+]\s*(?:[12]\s*)?(?:controller|dualsense|kol)\s*(?:[+]\s*(?:ovp|box|kutu))?\s*$/iu,
      "",
    ),
  );
  const editionText = title + " " + normalized(row.description);
  const model = normalized(p.model);
  const brand = fold(p.brand);
  const inferredBrand =
    (brand === "apple" && /\b(?:iphone|ipad|macbook)\b/.test(model)) ||
    (brand === "sony" && /\bps5\b/.test(model));
  const capacitySignals = new Set<number>();
  // Parse each field in isolation so a suffix at the start of the description
  // cannot change the interpretation of a capacity in the title.
  for (const field of [row.title, row.description]) {
    const evidence = localized(field);
    for (const hit of evidence.matchAll(
      /(?<![\p{L}\d.,])(\d{1,5}(?:[.,]\d{1,3})?)\s*(gb|tb)\b/gu,
    )) {
      const before = evidence.slice(Math.max(0, hit.index - 45), hit.index);
      const after = evidence.slice(hit.index + hit[0].length);
      // Do not infer the meaning of two unlabeled capacities. Only exclude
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
      const value = Number(hit[1].replace(",", "."));
      // Preserve whole-TB query compatibility; fractional TB in listing text
      // follows the decimal storage convention (0.5 TB is 500 GB, not 512 GB).
      const gb = value * (hit[2] === "tb" ? (Number.isInteger(value) ? 1024 : 1000) : 1);
      if (Number.isInteger(gb) && gb > 0) capacitySignals.add(gb);
    }
  }
  const core = evaluateProductMatch(model, title, "");
  const incompatible =
    /\b(?:only|ersatzteile|defekt als teile|nur verpackung|nur controller|sadece kol|sadece oyun)\b/.test(
      title,
    ) ||
    (model === "ps5" && /\bps5 pro\b/.test(title)) ||
    (model.includes("iphone 13 pro") && !model.includes("pro max") && /\bpro max\b/.test(title)) ||
    (model.includes("x200 pro") && !model.includes("pro mini") && /\bpro mini\b/.test(title));
  const { variant, rom } = editions(row.title, row.description, brand);
  const psVariant = /\bslim\b/.test(title)
    ? "slim"
    : /\bcfi 1\d{3}[ab]?\b/.test(editionText)
      ? "original"
      : null;
  const psDrive = /\b(?:digital|disksiz|dijital)\b|\bcfi \d{4}b\b/.test(title)
    ? "digital"
    : /\b(?:disc|diskli|cdli|disk edition)\b|\bcfi \d{4}a\b/.test(title)
      ? "disc"
      : null;
  const observedVariant = /\bps5\b/.test(model)
    ? psVariant && psDrive
      ? psVariant + "_" + psDrive
      : null
    : variant;
  const modelStructure =
    model === "ps5"
      ? /\bps5\b/.test(title) &&
        !/\b(?:controller|dualsense|oyun|game|kutu|stand|dock)\b/.test(
          psDeviceTitle.replace(
            /\b(?:oyun konsolu|game console|ve dualsense|with dualsense)\b/g,
            "",
          ),
        )
      : matchesExactDeviceTitle(model, title) &&
        core.matched &&
        !core.rejectedReason &&
        !(core.mismatchReasons ?? []).some(
          (reason) => !reason.startsWith("variant:") || !p.variant,
        );
  const checks = {
    brand: phrase(title, brand) || (inferredBrand && phrase(title, model)),
    model: phrase(title, model) && modelStructure && !incompatible,
    capacity: !p.capacityGb
      ? "not_requested"
      : capacitySignals.size === 0
        ? "missing"
        : capacitySignals.size === 1 && capacitySignals.has(p.capacityGb)
          ? "match"
          : "mismatch_or_ambiguous",
    variant: !p.variant
      ? "not_requested"
      : matchesVariant(p.variant, title, observedVariant, rom)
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
    capacitySignals: [...capacitySignals],
    observedVariant,
    rom,
  };
}

function safeLink(raw: string) {
  const url = new URL(raw);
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
  for (const key of [...url.searchParams.keys()]) {
    if (/^(?:utm_.*|fbclid|gclid|ref|tracking|_trk.*)$/i.test(key)) url.searchParams.delete(key);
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
  s.normalize("NFKD").toLowerCase().replace(/ı/g, "i").replace(/\p{M}/gu, "");
const explicitBattery =
  /\b(?:pil\s+sagligi|battery\s+(?:health|condition)|akku[\s-]*(?:zustand|gesundheit|kapazitat)|batteriezustand|maximum\s+capacity|etat\s+de\s+la\s+batterie|salud\s+de\s+(?:la\s+)?bateria)\b[\s:=~-]*(?:liegt\s+bei\s+|ist\s+|is\s+|bei\s+)?(?:([0-9]{1,3})\s*%|%\s*([0-9]{1,3}))(?![\d.,]\d)/gu;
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
function editions(title: string, body: string, brand: string) {
  const t = fold(title);
  const d = fold(body);
  const vendorUsesEditions =
    /^(?:vivo|oppo|xiaomi|redmi|oneplus|realme|iqoo|honor|huawei|poco)$/.test(brand);
  const china =
    /\b(?:cn|china|cin|chinese) (?:version|versiyon(?:u)?|edition|variant|variante|modell|model(?:i)?|gerat)\b|\b(?:chinesische[rs]?|chinesisch) (?:version|modell|gerat)\b/u;
  const global =
    /\b(?:global|international(?:e[rs]?)?|weltweit) (?:version|versiyon(?:u)?|edition|variant|variante|modell|model(?:i)?|gerat)\b/u;
  const all = t + " " + d;
  const cn = china.test(all) || (vendorUsesEditions && /\bcn\b(?! rom)/.test(t));
  const gl =
    global.test(all) || (vendorUsesEditions && /\bglobal\b(?! rom| firmware| flash)/.test(t));
  const chinaRom =
    /\b(?:cn|china|cin|chinese|chinesisches|originos) (?:stock )?(?:rom|firmware)\b|\b(?:rom|firmware) (?:cn|china|cin|chinese)\b/.test(
      all,
    ) || /\boriginos\b/.test(all);
  const globalRom =
    /\b(?:global|international|funtouch(?: os)?) (?:stock )?(?:rom|firmware)\b|\b(?:rom|firmware) (?:global|international)\b|\bfuntouch(?: os)?\b/.test(
      all,
    );
  const flashed = /\b(?:geflasht|flashed|custom rom|rom yuklu|rom yuklenmis)\b/.test(all);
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
    /\b(?:kein(?:e[rsn]?)?\s+versand|versand\s+(?:nicht\s+moglich|ausgeschlossen)|no shipping|does not ship|kargo\s+(?:yok|yapilmaz)|kargolamiyorum|pas d['’]envoi|no se envia|sin envio)\b/u.test(
      s,
    );
  const pickupOnly =
    /\b(?:nur (?:selbst)?abholung|pickup only|collection only|sadece elden(?: teslim)?|yalnizca elden(?: teslim)?|solo recogida|remise en main propre uniquement)\b/u.test(
      s,
    );
  const shipping =
    /\b(?:versand (?:moglich|gegen|per|inklusive)|shipping (?:available|included)|can ship|kargo(?:yla| ile)|kargo (?:var|olur|yapilir|dahil)|envoi possible|envio disponible|se envia)\b/u.test(
      s,
    );
  const pickupDenied =
    /\b(?:keine? abholung|no pickup|no collection|elden teslim (?:yok|olmaz)|pas de remise en main propre|no (?:hay )?recogida)\b/u.test(
      s,
    );
  const pickup =
    /\b(?:abholung|pick[ -]?up|collection in person|elden teslim|remise en main propre|recogida)\b/u.test(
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
      /\b(?:nur (?:per )?(?:vorkasse|uberweisung)|uberweisung (?:im voraus|ausschliesslich)|vorkasse|upfront (?:bank )?transfer|bank transfer only|(?:sadece|yalnizca) (?:havale|eft|iban)|(?:havale|eft) (?:sart|zorunlu)|virement uniquement|solo transferencia)\b/u.test(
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
      /\b(?:pay outside (?:the )?platform|zahlung ausserhalb|plattform umgehen|platform disindan odeme|uygulama disi odeme|paiement hors plateforme|pago fuera de la plataforma)\b/u.test(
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
  const link = safeLink(row.url);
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
  const conditionConflict =
    row.condition === "new" &&
    /\b(?:ikinci el|kullan[ıi]ld[ıi]|used for|used condition|second.hand|gebraucht)\b/i.test(
      description,
    );
  return {
    title,
    ...link,
    price: row.price,
    country: row.country ?? null,
    condition: row.condition,
    grade: row.grade ?? null,
    observedOn: row.observedOn,
    listedOn: row.listedOn ?? null,
    origin: "chatgpt_web_research" as const,
    evidence: row.evidence,
    pageIndependentlyVerified: false,
    inventoryVerified: false,
    conditionConflict,
    match: p ? identity(p, clean) : null,
    defects: checked,
    fulfillment: transactionSignals(description),
  };
}
function batch(p: Product, listings: Listing[]) {
  const valid = listings.map((row) => inspect(p, row));
  const grouped = new Map<string, NonNullable<(typeof valid)[number]>[]>();
  for (const row of valid)
    if (row) {
      const classifiedId = /(?:-|\/)(\d{8,16})(?=\/|\?|$)|\/(\d{8,16})-\d+-\d+(?:\?|$)/.exec(
        row.url,
      );
      const key =
        classifiedId &&
        /^(?:letgo\.com|kleinanzeigen\.de|sahibinden\.com|ebay\.[a-z.]+)$/i.test(row.host)
          ? row.host + ":" + (classifiedId[1] || classifiedId[2])
          : row.host + new URL(row.url).pathname.replace(/\/$/, "") + new URL(row.url).search;
      grouped.set(key, [...(grouped.get(key) ?? []), row]);
    }
  const rows = [];
  let conflictingDuplicates = 0;
  for (const versions of grouped.values()) {
    versions.sort(
      (a, b) =>
        b.observedOn.localeCompare(a.observedOn) ||
        Number(b.evidence === "opened_listing_page") - Number(a.evidence === "opened_listing_page"),
    );
    const best = versions[0];
    if (
      versions.some(
        (v) =>
          v.observedOn === best.observedOn &&
          JSON.stringify([v.price, v.condition, v.grade, v.match]) !==
            JSON.stringify([best.price, best.condition, best.grade, best.match]),
      )
    )
      conflictingDuplicates++;
    else rows.push(best);
  }
  return { rows, rejected: valid.filter((x) => !x).length, conflictingDuplicates };
}
function comparable(args: Compare) {
  const data = batch(args.product, args.listings);
  const rows = data.rows.filter(
    (r) =>
      r.match?.status === "match" &&
      !r.conditionConflict &&
      r.price?.currency === args.currency &&
      r.country === args.country &&
      r.condition === args.condition &&
      (!args.grade || r.grade === args.grade),
  );
  return { ...data, rows, excluded: data.rows.length - rows.length };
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
export function runExternal(name: ExternalTool, args: unknown): Record<string, unknown> {
  const base = {
    origin: "chatgpt_web_research",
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
          "Translate in ChatGPT for display only; preserve amounts, units, and negative claims. Do not use translation as new evidence.",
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
      const { rows, rejected, conflictingDuplicates } = batch(r.product, r.listings);
      return {
        ...base,
        status: rows.length ? "analyzed" : "no_usable_listings",
        listings: rows,
        rejected,
        conflictingDuplicates,
      };
    }
    case "compare_external_listings":
    case "rank_listings": {
      const { rows, rejected, conflictingDuplicates, excluded } = comparable(
        externalSchemas[name].parse(args),
      );
      const ranked = sorted(rows);
      return {
        ...base,
        status: ranked.length ? "observations" : "no_comparable_listings",
        listings: ranked,
        excluded,
        rejected,
        conflictingDuplicates,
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
      const { rows } = comparable(r);
      const model = normalized(r.product.model);
      const requiresVariant = /\b(?:ps5|x200)\b/.test(model);
      const comparableRows = rows.filter(
        (row) =>
          row.evidence === "opened_listing_page" &&
          ageDays(row.observedOn) <= 30 &&
          row.grade &&
          row.defects.severity === "none" &&
          !row.defects.remarks.length &&
          !row.fulfillment.paymentRisks.length &&
          !row.match?.rom.modifiedOrCrossRegion &&
          !row.match?.rom.hardwareConflict &&
          (!requiresVariant || row.match?.observedVariant),
      );
      const groups = new Map<string, typeof comparableRows>();
      for (const row of comparableRows) {
        const key = JSON.stringify([row.grade, row.match?.observedVariant ?? null]);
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
        sample: group.map(({ url, observedOn, price }) => ({ url, observedOn, price })),
        basis: "median_of_asking_prices_not_sales",
      };
    }
  }
}
