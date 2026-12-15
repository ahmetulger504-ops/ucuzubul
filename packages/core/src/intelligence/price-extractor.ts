import { foldTurkish } from "../text/turkish.js";
import type { PriceCandidate, PriceExtractionResult } from "../types.js";

const NEGATIVE_BEFORE_RE =
  /\b(taksit|aylik|ayda|pesinat|kargo|komisyon|kapora|goruntulenme|favori|begeni|kredi)\s*(?:(?:fiyat[ıi]?|ucret[ıi]?|bedel[ıi]?)\s*)?[:=-]?\s*$/i;

const NEGATIVE_AFTER_RE =
  /^\s*(taksit|aylik|ayda|pesinat|kargo|komisyon|kapora|indirim|goruntulenme|favori|begeni|kredi|fark)\b/i;

const SPEC_UNIT_RE = /^\s*(gb|tb|mb|mah|hz|rpm|devir|watt|w|km|mp|adet|gun|ay|yil|yas|%)\b/i;

const ACCESSORY_NEAR_RE = /\b(kilif|koruyucu|cam|kablo|adaptor|sarj|kutu|hediye)\b/i;

const PLACEHOLDER_PRICE_RE =
  /\b(temsili\s+fiyat|fiyat\s+temsili|sembolik\s+fiyat|sembolik|teklif\s+usulu|teklif\s+aliniz|pazarlik\s+icin\s+yazildi|symbolic\s+price|make\s+an\s+offer)\b/i;

const PRICE_LABEL_RE = /\b(fiyat[ıi]?|satilik|satis|bedel|ucret[ıi]?)\s*[:=-]?\s*$/i;

interface Segment {
  text: string;
  source: "title" | "description" | "markdown";
  baseWeight: number;
}

function parseLocalizedNumber(
  numStr: string,
  decStr: string | undefined,
  mult: string | undefined,
): number | null {
  let cleanInt = numStr;
  // Detect thousands separators vs decimals: "12.500", "1,250,000", "12 500"
  if (/[.,\s]/.test(cleanInt)) {
    // A grouped integer uses one grouping separator consistently.
    const separators = new Set(cleanInt.match(/[.,\s]/g)?.map((c) => (/\s/.test(c) ? " " : c)));
    if (separators.size > 1) return null;
    cleanInt = cleanInt.replace(/[.,\s]/g, "");
  }
  const intVal = parseInt(cleanInt, 10);
  if (!Number.isFinite(intVal)) return null;

  let floatVal = intVal;
  if (decStr) {
    floatVal = parseFloat(`${cleanInt}.${decStr}`);
  }

  const m = (mult ?? "").toLowerCase();
  if (m === "bin" || m === "k") floatVal *= 1_000;
  else if (m === "milyon" || m === "mn" || m === "m") floatVal *= 1_000_000;

  const rounded = Math.round(floatVal);
  if (!Number.isFinite(rounded) || rounded < 50 || rounded > 500_000_000) {
    return null;
  }
  return rounded;
}

function extractSegmentCandidates(seg: Segment): PriceCandidate[] {
  const candidates: PriceCandidate[] = [];
  const raw = seg.text;
  if (!raw) return candidates;

  const NUM = String.raw`(?<![\d.,])(\d{1,3}(?:[.,\s]\d{3})+|\d{1,9})(?:[.,](\d{1,2}))?(?![\d.,]\d|\d)`;
  const CURRENCY_AFTER = String.raw`\s*(?:₺|(?:tl|try|liradan|liraya|lira)\b)`;
  const CURRENCY_BEFORE = String.raw`(?:tl|try|₺)\s*`;
  const MULT = String.raw`(?:\s*(bin|k|milyon|mn|m)\b)?`;

  const patterns: Array<{
    regex: RegExp;
    kind: "currency_after" | "currency_before" | "mult" | "labeled";
    bonus: number;
  }> = [
    {
      regex: new RegExp(`${NUM}${MULT}${CURRENCY_AFTER}`, "gi"),
      kind: "currency_after",
      bonus: 32,
    },
    {
      regex: new RegExp(`${CURRENCY_BEFORE}${NUM}${MULT}`, "gi"),
      kind: "currency_before",
      bonus: 30,
    },
    { regex: new RegExp(`${NUM}\\s*(bin|milyon)\\b`, "gi"), kind: "mult", bonus: 18 },
    {
      regex: new RegExp(String.raw`\bfiyat[ıi]?\s*[:=-]?\s*${NUM}${MULT}`, "gi"),
      kind: "labeled",
      bonus: 36,
    },
  ];

  for (const pat of patterns) {
    for (const match of raw.matchAll(pat.regex)) {
      const idx = match.index ?? 0;
      const numStr = match[1];
      const decStr = match[2];
      const mult = match[3];
      // A negative amount or a different currency is not a full TRY price.
      if (/[-−]$/.test(raw.slice(0, idx))) continue;
      if (
        pat.kind === "labeled" &&
        /^\s*(?:USD|EUR|GBP|dolar|euro|sterlin|\$|€|£)/i.test(raw.slice(idx + match[0].length))
      )
        continue;
      const valueTL = parseLocalizedNumber(numStr, decStr, mult);
      if (valueTL === null) continue;

      const beforeRaw = raw.slice(Math.max(0, idx - 24), idx);
      const afterRaw = raw.slice(
        idx + match[0].length,
        Math.min(raw.length, idx + match[0].length + 24),
      );
      const beforeClause = beforeRaw.split(/[\d.,;\n]/).pop() ?? "";
      const before = foldTurkish(beforeClause);
      const after = foldTurkish(afterRaw);

      if (
        SPEC_UNIT_RE.test(after) &&
        pat.kind !== "currency_after" &&
        pat.kind !== "currency_before"
      ) {
        continue;
      }

      let score = seg.baseWeight + pat.bonus;
      const reasons: string[] = [seg.source, pat.kind];

      if (PRICE_LABEL_RE.test(beforeRaw)) {
        score += 20;
        reasons.push("labeled");
      }
      if (NEGATIVE_BEFORE_RE.test(before) || NEGATIVE_AFTER_RE.test(after)) {
        // Shipping, installments and deposits are never a product's full price.
        continue;
      }
      if (ACCESSORY_NEAR_RE.test(before) || ACCESSORY_NEAR_RE.test(after)) {
        score -= 40;
        reasons.push("accessory_context");
      }
      if (valueTL >= 250) {
        score += 8;
      }

      candidates.push({
        valueTL,
        score,
        source: pat.kind === "labeled" ? "labeled" : seg.source,
        reason: reasons.join("+"),
      });
    }
  }

  return candidates;
}

/**
 * Extracts and context-scores Turkish Lira (TRY) prices from title, description, and markdown.
 * Avoids false-low shipping/installment/accessory amounts that broke naive min-selection.
 */
export function extractPriceTLDetailed(input: {
  title?: string | null;
  description?: string | null;
  markdown?: string | null;
}): PriceExtractionResult {
  const segments: Segment[] = [
    { text: input.title ?? "", source: "title", baseWeight: 45 },
    { text: input.description ?? "", source: "description", baseWeight: 20 },
    { text: input.markdown ?? "", source: "markdown", baseWeight: 10 },
  ];

  const rawCandidates = segments.flatMap(extractSegmentCandidates);
  if (rawCandidates.length === 0) {
    return { priceTL: null, currency: "TRY", confidence: 0, source: "none", candidates: [] };
  }

  // Merge duplicates by valueTL, keeping highest score and boosting repeated consensus
  const merged = new Map<number, PriceCandidate>();
  const corroborated = new Map<number, Set<string>>();
  for (const c of rawCandidates) {
    const prev = merged.get(c.valueTL);
    const sources = corroborated.get(c.valueTL) ?? new Set<string>();
    sources.add(c.reason.split("+")[0]);
    corroborated.set(c.valueTL, sources);
    if (!prev || c.score > prev.score) merged.set(c.valueTL, { ...c });
  }

  const list = Array.from(merged.values())
    .map((c) => ({
      ...c,
      score: c.score + Math.min(12, ((corroborated.get(c.valueTL)?.size ?? 1) - 1) * 6),
    }))
    .filter((c) => c.score > 0);
  if (list.length === 0) {
    return { priceTL: null, currency: "TRY", confidence: 0, source: "none", candidates: [] };
  }

  list.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.valueTL - a.valueTL;
  });

  const best = list[0];
  const combinedFolded = foldTurkish(
    `${input.title ?? ""} ${input.description ?? ""} ${input.markdown ?? ""}`,
  );
  const isPlaceholder = PLACEHOLDER_PRICE_RE.test(combinedFolded);
  const rawConfidence = Math.min(0.98, Math.max(0.35, best.score / 100));
  const confidence = Number(
    (isPlaceholder ? Math.min(rawConfidence, 0.35) : rawConfidence).toFixed(2),
  );
  return {
    priceTL: best.valueTL,
    currency: "TRY",
    confidence,
    source: best.source,
    candidates: list.slice(0, 5),
  };
}

/**
 * Convenience helper returning only the extracted TRY integer price or null.
 */
export function extractPriceTL(...texts: (string | null | undefined)[]): number | null {
  const [title, description, markdown] = texts;
  return extractPriceTLDetailed({ title, description, markdown }).priceTL;
}
