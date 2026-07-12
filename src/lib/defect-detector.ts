import { DEFECT_KEYWORDS } from "./defect-keywords";

export type DefectCheck = {
  hasDefect: boolean;
  matchedTerms: string[];
};

export function detectDefects(
  text: string | null | undefined,
): DefectCheck {
  if (!text) return { hasDefect: false, matchedTerms: [] };
  const lower = text.toLowerCase();
  const matched: string[] = [];
  for (const term of DEFECT_KEYWORDS) {
    if (lower.includes(term)) matched.push(term);
  }
  return { hasDefect: matched.length > 0, matchedTerms: matched };
}
