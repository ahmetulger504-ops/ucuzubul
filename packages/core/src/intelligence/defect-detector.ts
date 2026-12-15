import type { Region } from "../regions.js";
import { escapeRegExp, foldTurkish, hasTurkishPhrase, trLower } from "../text/turkish.js";
import type { ConditionGrade, DefectCheckResult, DefectSeverity } from "../types.js";
import { DEFECT_RULES, MINT_CONDITION_TERMS, WARNING_KEYWORDS } from "./defect-keywords.js";

const CLAUSE_BREAK_RE = /[.,;!?\n]|\b(?:ama|ancak|fakat|lakin|but|however|yet)\b/;

const NEGATION_AFTER_RE =
  /^\s*(?:da|de|veya|ya da)?\s*(?:kesinlikle\s+)?(?:yok|yoktur|bulunmamaktadır|bulunmamaktadir|bulunmuyor|bulunmaz|değil|degil|değildir|degildir|olmayan|olmaz|görmemiş|gormemis|görmedi|gormedi|değişmedi|degismedi|yapılmadı|yapilmadi|teşkil etmez|teskil etmez|free|none)\b/i;

const NEGATION_BEFORE_RE =
  /\b(?:hiçbir|hicbir|hiç|hic|asla|herhangi bir|sıfır|sifir|no|without|never|zero|not|free of)\s+(?:\S+\s+){0,2}$/i;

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

const DEFECT_MATCHERS = DEFECT_RULES.map((rule) => {
  const foldedTerm = foldTurkish(rule.term);
  // Match term at start boundary, allowing Turkish inflectional suffixes or English "-free"
  // (e.g. "kırığı", "arızası", "scratch-free"), while rejecting privative suffixes.
  const pattern = new RegExp(
    `(?<![\\p{L}\\p{N}])${escapeRegExp(foldedTerm)}(-free|[\\p{L}\\p{N}]{0,10})(?![\\p{L}\\p{N}])`,
    "gu",
  );

  return { ...rule, foldedTerm, pattern };
});

const REGIONAL_DEFECT_PHRASES: Partial<Record<Region, readonly string[]>> = {
  DE: [
    "display gesprungen",
    "startet nicht",
    "displaybruch",
    "wird nicht geladen",
    "funktioniert nicht",
    "nur für ersatzteile",
  ],
  FR: [
    "écran cassé",
    "ne s’allume pas",
    "ne s'allume pas",
    "ne fonctionne pas",
    "ne charge pas",
    "pour pièces",
  ],
  ES: ["pantalla rota", "no enciende", "no funciona", "no carga", "para piezas"],
  IT: ["schermo rotto", "non si accende", "non funziona", "non si carica", "per ricambi"],
  NL: ["scherm gebarsten", "gaat niet aan", "werkt niet", "laadt niet op", "voor onderdelen"],
};

function findDefectMatch(
  foldedHay: string,
  foldedTerm: string,
  re: RegExp,
): { matched: boolean; negated: boolean } {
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

    const end = idx + match[0].length;
    const after = sliceSameClauseAfter(foldedHay, end);
    // A coordinated list of defect nouns can share a single explicit negation.
    // Do not cross adversatives or clauses describing a different part of the product.
    const coordinated = foldedHay
      .slice(end, end + 80)
      .match(
        /^(?:(?:\s*,\s*|\s+(?:ve|veya|ya da|or|and)\s+)(?:cizik|leke|kirik|catlak|hasar|ariza|defo|scratch(?:es)?|cracks?|damage|defects?|dents?)){1,4}(?=\s|$)/,
      );
    const sharedNegation = coordinated
      ? NEGATION_AFTER_RE.test(foldedHay.slice(end + coordinated[0].length))
      : false;
    const prevention =
      /^(?:leke|cizik)$/.test(foldedTerm) &&
      /^\s+(?:tutmaz|onleyici|onleyen|koruyucu)\b/.test(after);
    const before = sliceSameClauseBefore(foldedHay, idx);

    if (
      NEGATION_AFTER_RE.test(after) ||
      NEGATION_BEFORE_RE.test(before) ||
      sharedNegation ||
      prevention
    ) {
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
export function detectDefects(text: string | null | undefined, region?: Region): DefectCheckResult {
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

  const foldedHay = foldTurkish(normalizedText);
  for (const rule of DEFECT_MATCHERS) {
    const res = findDefectMatch(foldedHay, rule.foldedTerm, rule.pattern);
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

  if (region) {
    const lower = text.normalize("NFC").toLowerCase().replaceAll("\u2019", "\u0027");
    const clauses = lower.split(/[.,;!?\n]/u);
    for (const term of REGIONAL_DEFECT_PHRASES[region] ?? []) {
      const pattern = new RegExp(
        "(?<![\\p{L}\\p{N}])" + escapeRegExp(term) + "(?![\\p{L}\\p{N}])",
        "u",
      );
      if (
        !clauses.some((clause) => {
          const match = pattern.exec(clause);
          return (
            match &&
            !/\b(?:kein(?:e[nmrs]?)?|sans|sin|nessun[oa]?|geen|non)\s*$/u.test(
              clause.slice(0, match.index),
            )
          );
        })
      )
        continue;
      matchedTerms.push(term);
      if (SEVERITY_RANK[maxSeverity] < SEVERITY_RANK.major) maxSeverity = "major";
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
