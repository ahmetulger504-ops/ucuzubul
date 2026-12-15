export const WORKSPACE_KEY = "ucuzubul.shopping-workspace.v1";
export const WORKSPACE_CURRENCIES = [
  "TRY",
  "EUR",
  "USD",
  "GBP",
  "CAD",
  "AUD",
  "CHF",
  "JPY",
] as const;
export type WorkspaceCurrency = (typeof WORKSPACE_CURRENCIES)[number];
export type WorkspaceObservation = { amount: number; at: string };
export type WorkspaceEntry = {
  id: string;
  title: string;
  url: string;
  description: string;
  currency: WorkspaceCurrency;
  favorite: boolean;
  compare: boolean;
  history: WorkspaceObservation[];
};
export const WORKSPACE_LIMIT = 100;
export const HISTORY_LIMIT = 50;

export function workspaceUrl(value: string): string | null {
  if (value.length > 2000) return null;
  try {
    const url = new URL(value.trim());
    return (url.protocol === "https:" || url.protocol === "http:") &&
      !url.username &&
      !url.password &&
      url.hostname
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function workspaceAmount(value: string): number | null {
  if (!/^\d{1,9}(?:[.,]\d{1,4})?$/.test(value.trim())) return null;
  const amount = Number(value.trim().replace(",", "."));
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

export function readWorkspace(raw: string | null): WorkspaceEntry[] {
  if (!raw || raw.length > 500_000) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const rows: WorkspaceEntry[] = [];
    const ids = new Set<string>();
    for (const entry of parsed.slice(0, WORKSPACE_LIMIT)) {
      if (
        !entry ||
        typeof entry !== "object" ||
        typeof entry.id !== "string" ||
        !/^[a-zA-Z0-9-]{1,80}$/.test(entry.id) ||
        ids.has(entry.id) ||
        typeof entry.title !== "string" ||
        !entry.title.trim() ||
        entry.title.length > 120 ||
        typeof entry.url !== "string" ||
        typeof entry.description !== "string" ||
        entry.description.length > 600 ||
        !WORKSPACE_CURRENCIES.includes(entry.currency) ||
        !Array.isArray(entry.history)
      )
        continue;
      const url = workspaceUrl(entry.url);
      if (!url) continue;
      const history = entry.history
        .slice(-HISTORY_LIMIT)
        .filter((point: unknown): point is WorkspaceObservation => {
          if (!point || typeof point !== "object" || !("amount" in point) || !("at" in point))
            return false;
          return (
            typeof point.amount === "number" &&
            Number.isFinite(point.amount) &&
            point.amount > 0 &&
            point.amount < 1_000_000_000 &&
            typeof point.at === "string" &&
            Number.isFinite(Date.parse(point.at))
          );
        });
      if (!history.length) continue;
      ids.add(entry.id);
      rows.push({
        id: entry.id,
        title: entry.title,
        url,
        description: entry.description,
        currency: entry.currency,
        favorite: entry.favorite === true,
        compare: entry.compare === true,
        history,
      });
    }
    return rows;
  } catch {
    return [];
  }
}
