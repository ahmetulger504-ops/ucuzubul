import { DEFECT_KEYWORDS, WARNING_KEYWORDS } from "./defect-keywords";

export type DefectCheck = {
  hasDefect: boolean;
  matchedTerms: string[];
  hasWarning: boolean;
  warningTerms: string[];
};

export function detectDefects(
  text: string | null | undefined,
): DefectCheck {
  if (!text)
    return { hasDefect: false, matchedTerms: [], hasWarning: false, warningTerms: [] };
  const lower = text.toLowerCase();
  const matched: string[] = [];
  for (const term of DEFECT_KEYWORDS) {
    if (lower.includes(term)) matched.push(term);
  }
  const warns: string[] = [];
  for (const term of WARNING_KEYWORDS) {
    if (lower.includes(term)) warns.push(term);
  }
  return {
    hasDefect: matched.length > 0,
    matchedTerms: matched,
    hasWarning: warns.length > 0,
    warningTerms: warns,
  };
}
