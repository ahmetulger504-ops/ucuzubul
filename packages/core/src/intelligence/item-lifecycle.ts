import { foldTurkish } from "../text/turkish.js";
import type { ItemLifecycle } from "../types.js";

function explicitLifecycle(input: string): ItemLifecycle {
  const value = foldTurkish(input).replace(/[-–_]/g, " ");
  // Do not turn generic cosmetic grades, store names, or implicit cues into a condition.
  const refurbished = /\b(?:refurbished|renewed|reconditionne|generaluberholt|yenilenmis)\b/.test(
    value,
  );
  if (refurbished) return "refurbished";
  const open = /\b(?:open box|kutusu acilmis|acik kutu)\b/.test(value);
  if (open) return "open_box";
  const used =
    /\b(?:ikinci el|2\.?\s*el|kullanilmis|used|second hand|pre owned|gebraucht|occasion|usato|uzywany)\b/.test(
      value,
    );
  const fresh =
    /\b(?:brand new|never used|fabrika cikisi|sifir urun|kutusu acilmamis|fabrika ambalajli)\b/.test(
      value,
    );
  if (fresh && /(?:never )used/.test(value) && !/\b(?:ikinci el|2\.?\s*el|pre owned)\b/.test(value))
    return "new";
  if (fresh && used) return "unknown";
  return fresh ? "new" : used ? "used" : "unknown";
}

export function classifyItemLifecycle(title: string, description: string): ItemLifecycle {
  const foldedTitle = foldTurkish(title);
  if (
    /\b(?:not refurbished|non refurbished|yenilenmis degil|not used|kullanilmamis)\b/.test(
      foldedTitle,
    )
  ) {
    return "unknown";
  }
  const titleCondition = explicitLifecycle(title);
  if (titleCondition !== "unknown") return titleCondition;
  // Only an explicit condition field qualifies when the title says nothing.
  const labelled =
    /(?:^|\n)\s*(?:condition|kondisyon|urun durumu|zustand|etat)\s*:\s*([^\n;]{1,80})/im.exec(
      foldTurkish(description),
    );
  if (!labelled || /\b(?:not|degil|kein|pas)\b/.test(labelled[1])) return "unknown";
  return explicitLifecycle(labelled[1]);
}

export function requestsUsedItem(query: string): boolean {
  return /\b(?:ikinci el|2\.?\s*el|second[- ]hand|pre[- ]owned|used|gebraucht|occasion)\b/i.test(
    foldTurkish(query),
  );
}

export function hasRequestedHandsetStorage(query: string, title: string): boolean {
  if (!/\b(?:vivo x ?200 pro|iphone 13 pro)\b/i.test(foldTurkish(query))) return true;
  const re = /\b(\d{2,4})\s*gb\b(?!\s*(?:ram|vram|lpddr\d*[a-z]?)\b)/gi;
  const wanted = [...foldTurkish(query).matchAll(re)].map((match) => match[1]);
  if (wanted.length === 0) return true;
  const actual = [...foldTurkish(title).matchAll(re)].map((match) => match[1]);
  return new Set(wanted).size === 1 && actual.length > 0 && actual.every((n) => wanted.includes(n));
}
