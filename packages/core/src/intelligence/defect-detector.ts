import { escapeRegExp, foldTurkish, hasTurkishPhrase, trLower } from "../text/turkish.js";
import type { ConditionGrade, DefectCheckResult, DefectSeverity } from "../types.js";
import { DEFECT_RULES, MINT_CONDITION_TERMS, WARNING_KEYWORDS } from "./defect-keywords.js";

const CLAUSE_BREAK_RE = /[.,;!?\n]/;

const NEGATION_AFTER_RE =
  /^\s*(?:da|de|veya|ya da)?\s*(?:kesinlikle\s+)?(?:yok|yoktur|bulunmamaktadır|bulunmuyor|bulunmaz|değil|degil|değildir|degildir|olmayan|olmaz|görmemiş|gormemis|görmedi|gormedi|değişmedi|degismedi|yapılmadı|yapilmadi|teşkil etmez|teskil etmez|free|none)\b/i;

const NEGATION_BEFORE_RE =
  /\b(?:hiçbir|hicbir|hiç|hic|kesinlikle|asla|herhangi bir|sıfır|sifir|no|without|never|zero|not|free of)\s+(?:\S+\s+){0,2}$/i;

const PRIVATIVE_SUFFIX_RE =
  /^(?:[ıiuü]?(?:s[ıiuü]z|s[ıiuü]zd[ıiuü]r|m[ae]m[ıiuü][şs]|m[ae]d[ıiuü])|-?free)/i;

const SEVERITY_RANK: Record<DefectSeverity | "none", number> = {
  none: 0,
  minor: 1,
  major: 2,
  critical: 3,
};

function sliceSameClauseBefore(text: string, index: number, maxChars = 48): string {
  const start = Math.max(0, index - maxChars);
  const raw = text.slice(start, index);
  const parts = raw.split(CLAUSE_BREAK_RE);
  return parts[parts.length - 1] ?? "";
}

function sliceSameClauseAfter(text: string, index: number, maxChars = 40): string {
  const end = Math.min(text.length, index + maxChars);
  const raw = text.slice(index, end);
  const breakIdx = raw.search(CLAUSE_BREAK_RE);
  return breakIdx >= 0 ? raw.slice(0, breakIdx) : raw;
}

function findDefectMatch(haystack: string, term: string): { matched: boolean; negated: boolean } {
  const foldedHay = foldTurkish(haystack);
  const foldedTerm = foldTurkish(term);
  if (!foldedTerm) return { matched: false, negated: false };

  // Match term at start boundary, allowing Turkish inflectional suffixes or English "-free"
  // (e.g. "kırığı", "arızası", "scratch-free"), while rejecting privative suffixes.
  const re = new RegExp(
    `(?<![\\p{L}\\p{N}])${escapeRegExp(foldedTerm)}(-free|[\\p{L}\\p{N}]{0,10})(?![\\p{L}\\p{N}])`,
    "gu",
  );

  let foundPositive = false;
  let foundNegated = false;

  for (const match of foldedHay.matchAll(re)) {
    const idx = match.index ?? 0;
    const suffix = match[1] ?? "";

    // "çiziksiz", "arızasız", "scratch-free", "defect-free" => positive/negated, NOT a defect!
    if (suffix && PRIVATIVE_SUFFIX_RE.test(suffix)) {
      foundNegated = true;
      continue;
    }

    // Avoid matching "-free" preceded by hyphen when regex captured without hyphen
    if (
      foldedHay[idx + match[0].length] === "-" &&
      /^free\b/i.test(foldedHay.slice(idx + match[0].length + 1))
    ) {
      foundNegated = true;
      continue;
    }

    const after = sliceSameClauseAfter(foldedHay, idx + match[0].length);
    const before = sliceSameClauseBefore(foldedHay, idx);

    if (NEGATION_AFTER_RE.test(after) || NEGATION_BEFORE_RE.test(before)) {
      foundNegated = true;
      continue;
    }

    foundPositive = true;
  }

  return { matched: foundPositive, negated: foundNegated && !foundPositive };
}

/**
 * Performs negation-aware Turkish defect, warning, and condition analysis on listing text.
 */
export function detectDefects(text: string | null | undefined): DefectCheckResult {
  if (!text || typeof text !== "string" || !text.trim()) {
    return {
      hasDefect: false,
      severity: "none",
      matchedTerms: [],
      negatedTerms: [],
      hasWarning: false,
      warningTerms: [],
      conditionGrade: "good",
      confidence: 0.2,
    };
  }

  const normalizedText = trLower(text);
  const matchedTerms: string[] = [];
  const negatedTerms: string[] = [];
  let maxSeverity: DefectSeverity | "none" = "none";

  for (const rule of DEFECT_RULES) {
    const res = findDefectMatch(normalizedText, rule.term);
    if (res.matched) {
      if (!matchedTerms.includes(rule.term)) {
        matchedTerms.push(rule.term);
      }
      if (SEVERITY_RANK[rule.severity] > SEVERITY_RANK[maxSeverity]) {
        maxSeverity = rule.severity;
      }
    } else if (res.negated) {
      if (!negatedTerms.includes(rule.term)) {
        negatedTerms.push(rule.term);
      }
    }
  }

  const warningTerms: string[] = [];
  for (const w of WARNING_KEYWORDS) {
    if (hasTurkishPhrase(normalizedText, w)) {
      warningTerms.push(w);
    }
  }

  const hasMintSignal =
    MINT_CONDITION_TERMS.some((m) => hasTurkishPhrase(normalizedText, m)) ||
    negatedTerms.length >= 2;

  let conditionGrade: ConditionGrade = "good";
  if (maxSeverity === "critical" || maxSeverity === "major") {
    conditionGrade = "defective";
  } else if (maxSeverity === "minor") {
    conditionGrade = "fair";
  } else if (hasMintSignal && warningTerms.length === 0) {
    conditionGrade = "mint";
  }

  const textLenFactor = Math.min(0.45, normalizedText.length / 260);
  const signalFactor =
    matchedTerms.length > 0 || negatedTerms.length > 0 || hasMintSignal ? 0.45 : 0.25;
  const confidence = Number(Math.min(0.98, 0.2 + textLenFactor + signalFactor).toFixed(2));

  return {
    hasDefect: matchedTerms.length > 0,
    severity: maxSeverity,
    matchedTerms,
    negatedTerms,
    hasWarning: warningTerms.length > 0,
    warningTerms,
    conditionGrade,
    confidence,
  };
}
