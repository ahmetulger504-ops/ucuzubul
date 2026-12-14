import { foldTurkish, hasTurkishPhrase, tokenizeTurkish } from "../text/turkish.js";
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
  const qTokens = tokenizeTurkish(query);
  const foldedQuery = expandHaystackSynonyms(foldTurkish(query));

  // Filter accessories unless the user explicitly searched for an accessory
  const queryWantsAccessory = ACCESSORY_TERMS.some((t) => hasTurkishPhrase(query, t));
  if (!queryWantsAccessory) {
    for (const acc of ACCESSORY_TERMS) {
      if (hasTurkishPhrase(title, acc)) {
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
      matched: true,
      matchScore: 0.5,
      matchedTokens: [],
      variantMismatch: false,
      rejectedReason: null,
    };
  }

  const haystack = `${title} ${description}`;
  const foldedTitle = expandHaystackSynonyms(foldTurkish(title));
  const foldedHay = expandHaystackSynonyms(foldTurkish(haystack));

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

  // Detect extra high-impact model variant modifiers in title that were NOT in query
  for (const mod of VARIANT_MODIFIERS) {
    if (hasTurkishPhrase(foldedTitle, mod) && !hasTurkishPhrase(foldedQuery, mod)) {
      mismatchReasons.push(`variant:${mod}`);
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
