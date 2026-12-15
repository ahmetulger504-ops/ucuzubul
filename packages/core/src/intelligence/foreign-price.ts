import type { Listing } from "../types.js";
import { REGIONS, type Region } from "../regions.js";
/** Conservative extraction: explicit currency, one unique value, no shipping/instalment cues. */
export function extractForeignPrice(
  title: string,
  description: string,
  region: Region,
): Listing["originalPrice"] {
  const currency = REGIONS[region].currency;
  if (currency === "TRY") return undefined;
  const marker =
    currency === "EUR"
      ? "(?:€|\\bEUR\\b)"
      : currency === "GBP"
        ? "(?:£|\\bGBP\\b)"
        : "(?:\\$|\\bUSD\\b)";
  const english = region === "US" || region === "GB";
  // Ordinary spaces in titles separate model numbers from prices. Only nonbreaking
  // spaces or an explicitly decimal-suffixed group are treated as thousands separators.
  const amount = english
    ? String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?`
    : String.raw`(?:\d{1,3}(?:\.\d{3})+|\d{1,3}(?:[\u00a0\u202f]\d{3})+|\d{1,3}(?: \d{3})+,\d{1,2}|\d+)(?:,\d{1,2})?`;
  const number = `(?<![\\d.,])${amount}(?![\\d.,]\\d|\\d)`;
  const re = new RegExp(`(?:${marker}\\s*(${number})|(${number})\\s*${marker}(?!\\s*\\d))`, "gi");
  const values = new Set<number>();
  for (const input of [title, description]) {
    // French plain-space grouping is ambiguous next to product model numbers.
    // Recognize it only after an explicit price cue, at the start of text, or
    // following a separate model number; a currency prefix is also unambiguous.
    const text =
      region === "FR"
        ? input.replace(
            /(^|(?:prix|price)\s*[:=]?\s*|(?:€|\bEUR\b)\s*|(?<=\d)\s+)(\d{1,3}(?: \d{3})+)(?=\s*(?:€|\bEUR\b)|\s*(?:$|[,;.!?]))/gi,
            (_match, prefix: string, grouped: string) => prefix + grouped.replace(/ /g, "\u202f"),
          )
        : input;
    if (/\b(?:CAD|AUD|NZD|HKD|SGD)\b|(?:CA|AU|NZ|HK|SG|C|A)\$/i.test(text)) continue;
    for (const m of text.matchAll(re)) {
      const start = m.index ?? 0;
      const before = text.slice(Math.max(0, start - 30), start);
      const after = text.slice(start + m[0].length, start + m[0].length + 22);
      if (
        /[-−]\s*$/.test(before) ||
        /(?:shipping|postage|deposit|down payment|monthly|versand|kaution|livraison|acompte|envío|spedizione|verzendkosten|mensualidad|rate mensili|monatliche rate|aanbetaling)\s*[:=-]?\s*$/i.test(
          before,
        ) ||
        /^\s*(?:\/\s*month|per month|monthly|par mois|monatlich|pro monat|al mes|por mes|al mese|per maand|shipping|postage|deposit|CAD|AUD|NZD|HKD)/i.test(
          after,
        )
      )
        continue;
      const raw = (m[1] ?? m[2]).replace(/[\u00a0\u202f]/g, " ");
      const valid = english
        ? /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d{1,2})?$/
        : /^(?:\d+|\d{1,3}(?:\.\d{3})+|\d{1,3}(?: \d{3})+)(?:,\d{1,2})?$/;
      if (!valid.test(raw)) continue;
      const value = Number(
        english ? raw.replace(/,/g, "") : raw.replace(/[. ]/g, "").replace(",", "."),
      );
      if (Number.isFinite(value) && value > 0 && value <= 500_000_000) values.add(value);
    }
  }
  if (values.size !== 1) return undefined;
  return { amount: [...values][0]!, currency };
}
