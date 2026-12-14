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
];

const SYNONYM_EXPANSIONS: ReadonlyArray<readonly [string, string]> = [
  ["ps5", "playstation 5"],
  ["ps4", "playstation 4"],
  ["ps3", "playstation 3"],
  ["airpods", "air pods"],
  ["macbook", "mac book"],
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
];

/**
 * Evaluates whether a candidate listing genuinely matches the user's product query,
 * filtering out accessories, empty boxes, WTB posts, and tracking variant mismatches.
 */
export function evaluateProductMatch(
  query: string,
  title: string,
  description: string,
): ProductMatchResult {
  const qTokens = tokenizeTurkish(query);
  const foldedQuery = foldTurkish(query);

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

  // Detect extra high-impact model variant modifiers in title that were NOT in query
  let variantMismatch = false;
  for (const mod of VARIANT_MODIFIERS) {
    if (hasTurkishPhrase(foldedTitle, mod) && !hasTurkishPhrase(foldedQuery, mod)) {
      variantMismatch = true;
      break;
    }
  }

  let matchScore = Math.min(1, weightedHits / Math.max(1, totalWeight));
  if (variantMismatch) {
    matchScore = Math.max(0.35, matchScore - 0.22);
  }

  return {
    matched: true,
    matchScore: Number(matchScore.toFixed(2)),
    matchedTokens,
    variantMismatch,
    rejectedReason: null,
  };
}
