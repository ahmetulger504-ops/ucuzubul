export const DISPLAY_CURRENCIES = ["TRY", "EUR", "USD", "GBP"] as const;
export type DisplayCurrency = (typeof DISPLAY_CURRENCIES)[number];
export type RateSnapshot = { date: string; rates: Record<DisplayCurrency, number> };

export function isDisplayCurrency(value: string): value is DisplayCurrency {
  return (DISPLAY_CURRENCIES as readonly string[]).includes(value);
}

export function parseReferenceRates(input: unknown, now = Date.now()): RateSnapshot | null {
  if (!Array.isArray(input) || input.length !== 3) return null;
  const rates: RateSnapshot["rates"] = { EUR: 1, TRY: 0, USD: 0, GBP: 0 };
  let date: string | undefined;
  for (const item of input) {
    if (item === null || typeof item !== "object") return null;
    const row = item as Record<string, unknown>;
    const { quote, rate } = row;
    if (
      row.base !== "EUR" ||
      typeof quote !== "string" ||
      !isDisplayCurrency(quote) ||
      quote === "EUR" ||
      rates[quote] !== 0 ||
      typeof rate !== "number" ||
      !Number.isFinite(rate) ||
      rate <= 0 ||
      typeof row.date !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(row.date)
    )
      return null;
    const parsed = Date.parse(row.date + "T00:00:00Z");
    if (
      !Number.isFinite(parsed) ||
      new Date(parsed).toISOString().slice(0, 10) !== row.date ||
      parsed > now ||
      now - parsed > 7 * 86400_000 ||
      (date && date !== row.date)
    )
      return null;
    date = row.date;
    rates[quote] = rate;
  }
  return date ? { date, rates } : null;
}

export function convertReferencePrice(
  amount: number,
  from: DisplayCurrency,
  to: DisplayCurrency,
  snapshot: RateSnapshot | null | undefined,
): number | null {
  if (!snapshot || !Number.isFinite(amount) || amount <= 0) return null;
  const value = (amount / snapshot.rates[from]) * snapshot.rates[to];
  return Number.isFinite(value) && value > 0 ? value : null;
}
