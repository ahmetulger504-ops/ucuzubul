import { canonicalProductTerms } from "./product-aliases.js";
import { escapeRegExp, foldTurkish, hasTurkishPhrase, tokenizeTurkish } from "../text/turkish.js";
import type { ProductMatchResult } from "../types.js";

export const ACCESSORY_TERMS: readonly string[] = [
  "kılıf",
  "kapak",
  "ekran koruyucu",
  "cam koruyucu",
  "temperli cam",
  "şarj kablosu",
  "şarj aleti",
  "adaptör",
  "kulaklık kılıfı",
  "airpods kılıf",
  "kordon",
  "kayış",
  "stand",
  "tutucu",
  "araç tutucu",
  "powerbank",
  "power bank",
  "sticker",
  "çıkartma",
  "askı",
  "askılık",
  "phone case",
  "screen protector",
  "handyhülle",
  "schutzfolie",
  "coque smartphone",
  "funda para móvil",
  "custodia per telefono",
  "telefoonhoesje",
] as const;

export const NON_PRODUCT_JUNK_TERMS: readonly string[] = [
  "boş kutu",
  "sadece kutu",
  "kutusu satılık",
  "alınır",
  "aranıyor",
  "arıyorum",
  "kiralık",
  "kiraya",
  "yedek parça",
  "çıkma parça",
  "parça niyetine",
  "anakart",
  "empty box",
  "box only",
  "wanted",
  "for rent",
];

const SYNONYM_EXPANSIONS: ReadonlyArray<readonly [string, string]> = [
  ["ps5", "playstation 5"],
  ["ps4", "playstation 4"],
  ["ps3", "playstation 3"],
  ["airpods", "air pods"],
  ["macbook", "mac book"],
  ["switch", "nintendo switch"],
  ["xsx", "xbox series x"],
  ["xss", "xbox series s"],
];

function expandHaystackSynonyms(foldedHay: string): string {
  let expanded = foldedHay;
  for (const [shortForm, longForm] of SYNONYM_EXPANSIONS) {
    if (hasTurkishPhrase(expanded, longForm) && !hasTurkishPhrase(expanded, shortForm)) {
      expanded += ` ${shortForm}`;
    } else if (hasTurkishPhrase(expanded, shortForm) && !hasTurkishPhrase(expanded, longForm)) {
      expanded += ` ${longForm}`;
    }
  }
  return expanded;
}

const VARIANT_MODIFIERS: readonly string[] = [
  "pro max",
  "pro",
  "ultra",
  "plus",
  "mini",
  "lite",
  "fe",
  "max",
  "slim",
  "digital",
  "oled",
  "amoled",
  "ti",
  "super",
  "se",
  "air",
  "studio",
  "cellular",
  "5g",
];

// Normalize bounded model suffixes without turning e.g. ProMax into Pro.
export function normalizeModelSpelling(value: string): string {
  return value
    .normalize("NFKC")
    .replace(/\bi[\s-]*phone[\s-]*(?=\d)/giu, "iphone ")
    .replace(/\bi[\s-]+phone\b/giu, "iphone")
    .replace(/\bx[\s-]+(?=\d{3}(?:\b|pro|ultra|mini))/giu, "x")
    .replace(/\b(rtx|gtx|rx|wh|wf|mx|eos|dji)[\s-]*(?=\d)/giu, "$1 ")
    .replace(
      /(\d)[\s-]*(pro[\s-]*max|pro[\s-]*mini|pro|ultra|plus|mini|slim|lite|super|ti|fe|oled|max)\b/giu,
      (_, digit: string, suffix: string) =>
        `${digit} ${suffix.replace(/pro[\s-]*(max|mini)/iu, "pro $1")}`,
    )
    .replace(/\bpro[\s-]*(max|mini)\b/giu, "pro $1");
}

/**
 * For ambiguous popular device queries, verify identity from the title rather
 * than counting compatibility text or description keywords as an exact hit.
 * Unscoped queries retain the generic matcher.
 */
export function matchesExactDeviceTitle(query: string, title: string): boolean {
  const normalize = (value: string) =>
    foldTurkish(normalizeModelSpelling(value))
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  const wanted = normalize(query);
  const listed = normalize(title);
  const iPhone = /\biphone 13 pro\b/.test(wanted) && !/\bpro max\b/.test(wanted);
  const vivo = /\bvivo x ?200 pro\b/.test(wanted) && !/\bpro mini\b/.test(wanted);
  const ps5 = /^(?:sony )?(?:ps ?5|play ?station ?5)(?: (?:konsol|console))?$/.test(wanted);
  if (!iPhone && !vivo && !ps5) return true;

  // Explicit accessory searches keep their existing behavior.
  const accessories =
    /\b(?:case|cover|protector|kilifi?|cam koruyucu|ekran koruyucu|holder|stand|dock|disc drive|cable|kablo|controller|dualsense|oyunu|game code|game disc|shaving|tiras)\b/;
  if (accessories.test(wanted)) return true;
  if (accessories.test(listed)) return false;
  if (iPhone) {
    return /\biphone 13 pro\b/.test(listed) && !/\b(?:pro max|iphone 13 mini)\b/.test(listed);
  }
  if (vivo) {
    return /\bvivo x ?200 pro\b/.test(listed) && !/\bx ?200 (?:ultra|mini|pro mini)\b/.test(listed);
  }
  return (
    /\b(?:ps ?5|play ?station ?5)\b/.test(listed) &&
    !/\b(?:slim|pro)\b/.test(listed) &&
    (/^(?:sony )?(?:ps ?5|play ?station ?5)$/.test(listed) ||
      /\b(?:console|konsol|konsole|konsola|digital edition|disc edition|diskli|disksiz|cfi ?\d{4}[ab]?)\b/.test(
        listed,
      ))
  );
}

const CHIP_GENERATION_MODIFIERS: readonly string[] = ["m1", "m2", "m3", "m4"];

function extractStorageCapacities(foldedText: string): string[] {
  const matches = new Set<string>();
  const re = /\b(32|64|128|256|512)\s*gb\b|\b([124])\s*tb\b/gi;
  for (const m of foldedText.matchAll(re)) {
    if (m[1]) matches.add(`${m[1]}gb`);
    else if (m[2]) matches.add(`${m[2]}tb`);
  }
  return Array.from(matches);
}

/**
 * Evaluates whether a candidate listing genuinely matches the user's product query,
 * filtering out accessories, empty boxes, WTB posts, and tracking variant/storage mismatches.
 */
export function evaluateProductMatch(
  query: string,
  title: string,
  description: string,
): ProductMatchResult {
  // Match compact and spaced storage notation equally (128GB / 128 GB).
  const normalizeUnits = (text: string) =>
    normalizeModelSpelling(text).replace(/(\d)\s+(gb|tb)\b/gi, "$1$2");
  query = normalizeUnits(query);
  title = normalizeUnits(title);
  description = normalizeUnits(description);
  const qTokens = Array.from(new Set(tokenizeTurkish(canonicalProductTerms(query))));
  const foldedQuery = expandHaystackSynonyms(foldTurkish(query));

  // Filter accessories unless the user explicitly searched for an accessory
  const queryWantsAccessory = ACCESSORY_TERMS.some((t) => hasTurkishPhrase(query, t));
  if (!queryWantsAccessory) {
    for (const acc of ACCESSORY_TERMS) {
      if (hasTurkishPhrase(title, acc)) {
        const folded = foldTurkish(title);
        const accessory = escapeRegExp(foldTurkish(acc));
        const bundle = new RegExp(
          `(?:\\+\\s*${accessory}(?![\\p{L}\\p{N}])|${accessory}\\s+(?:hediye(?:li)?|dahil|included)\\b)`,
          "u",
        ).exec(folded);
        // The primary product must be named before an explicitly included accessory.
        if (bundle && hasTurkishPhrase(folded.slice(0, bundle.index), foldTurkish(query))) {
          continue;
        }
        return {
          matched: false,
          matchScore: 0,
          matchedTokens: [],
          variantMismatch: false,
          rejectedReason: `accessory:${acc}`,
        };
      }
    }
  }

  // Filter non-product listings (empty box, WTB, rental, spare parts) unless requested
  const queryWantsJunk = NON_PRODUCT_JUNK_TERMS.some((t) => hasTurkishPhrase(query, t));
  if (!queryWantsJunk) {
    for (const junk of NON_PRODUCT_JUNK_TERMS) {
      if (hasTurkishPhrase(title, junk)) {
        return {
          matched: false,
          matchScore: 0,
          matchedTokens: [],
          variantMismatch: false,
          rejectedReason: `non_product:${junk}`,
        };
      }
    }
  }

  if (qTokens.length === 0) {
    return {
      matched: false,
      matchScore: 0,
      matchedTokens: [],
      variantMismatch: false,
      rejectedReason: "empty_product_query",
    };
  }

  const haystack = `${title} ${description}`;
  const foldedTitle = expandHaystackSynonyms(foldTurkish(canonicalProductTerms(title)));
  const foldedHay = expandHaystackSynonyms(foldTurkish(canonicalProductTerms(haystack)));

  const matchedTokens: string[] = [];
  let weightedHits = 0;
  let totalWeight = 0;

  for (const token of qTokens) {
    const foldedTok = foldTurkish(token);
    const isNumericOrModel = /\d/.test(foldedTok);
    const weight = isNumericOrModel ? 1.5 : 1.0;
    totalWeight += weight;

    const inTitle = hasTurkishPhrase(foldedTitle, foldedTok);
    const inHay = inTitle || hasTurkishPhrase(foldedHay, foldedTok);

    if (inHay) {
      matchedTokens.push(token);
      weightedHits += inTitle ? weight : weight * 0.8;
    }
  }

  const neededCount = qTokens.length <= 2 ? qTokens.length : Math.ceil(qTokens.length * 0.6);
  if (matchedTokens.length < neededCount) {
    return {
      matched: false,
      matchScore: Number((weightedHits / Math.max(1, totalWeight)).toFixed(2)),
      matchedTokens,
      variantMismatch: false,
      rejectedReason: "insufficient_token_overlap",
    };
  }

  const mismatchReasons: string[] = [];
  const xboxModel = (value: string) => {
    const model = /\bxbox series ([xs])\b/.exec(value)?.[1];
    return model ?? null;
  };
  const requestedXbox = xboxModel(foldedQuery);
  const listedXbox = xboxModel(foldedTitle);
  if (requestedXbox && requestedXbox !== listedXbox) {
    mismatchReasons.push(`xbox_model:${listedXbox ?? "unknown"}!=${requestedXbox}`);
  }

  // Detect extra high-impact model variant modifiers in title that were NOT in query
  for (const mod of VARIANT_MODIFIERS) {
    if (hasTurkishPhrase(foldedTitle, mod) && !hasTurkishPhrase(foldedQuery, mod)) {
      mismatchReasons.push(`variant:${mod}`);
      break;
    }
  }

  // Missing requested edition is also a mismatch (e.g. Slim vs base PS5).
  for (const mod of VARIANT_MODIFIERS) {
    if (hasTurkishPhrase(foldedQuery, mod) && !hasTurkishPhrase(foldedTitle, mod)) {
      mismatchReasons.push(`missing_variant:${mod}`);
      break;
    }
  }

  // Detect chip generation conflicts (e.g. querying M2, listing says M1 or M3)
  const queryChip = CHIP_GENERATION_MODIFIERS.find((c) => hasTurkishPhrase(foldedQuery, c));
  const titleChip = CHIP_GENERATION_MODIFIERS.find((c) => hasTurkishPhrase(foldedTitle, c));
  if (queryChip && titleChip && queryChip !== titleChip) {
    mismatchReasons.push(`chip:${titleChip}!=${queryChip}`);
  }

  // Detect storage capacity conflicts when query explicitly specifies capacity
  const queryStorage = extractStorageCapacities(foldedQuery);
  const titleStorage = extractStorageCapacities(foldedTitle);
  if (
    queryStorage.length > 0 &&
    titleStorage.length > 0 &&
    !queryStorage.some((qs) => titleStorage.includes(qs))
  ) {
    mismatchReasons.push(`storage:${titleStorage[0]}!=${queryStorage[0]}`);
  }

  // A requested model number absent from the title must not qualify for pricing.
  // Keep the listing as a possible alternative, but mark it as a mismatch.
  for (const token of qTokens) {
    const foldedToken = foldTurkish(token);
    if (/\d/.test(foldedToken) && !hasTurkishPhrase(foldedTitle, foldedToken)) {
      mismatchReasons.push(`missing_model_token:${foldedToken}`);
    }
  }
  const variantMismatch = mismatchReasons.length > 0;
  let matchScore = Math.min(1, weightedHits / Math.max(1, totalWeight));
  if (variantMismatch) {
    matchScore = Math.max(
      0.35,
      matchScore - Math.min(0.32, 0.22 + (mismatchReasons.length - 1) * 0.08),
    );
  }

  return {
    matched: true,
    matchScore: Number(matchScore.toFixed(2)),
    matchedTokens,
    variantMismatch,
    ...(mismatchReasons.length > 0 ? { mismatchReasons } : {}),
    rejectedReason: null,
  };
}
