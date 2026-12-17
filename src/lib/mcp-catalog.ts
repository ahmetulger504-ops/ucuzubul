import { catalogObservation } from "@ucuzubul/core/external-analysis";
import type { WorkspaceEntry } from "./shopping-workspace";

// An explicit snapshot, with no workspace IDs, history, favorites or private notes.
export function selectedCatalog(entries: WorkspaceEntry[]) {
  const selected = new Map<
    string,
    { time: number; row: NonNullable<ReturnType<typeof catalogObservation>> }
  >();
  for (const entry of entries) {
    if (!entry.compare) continue;
    const latest = entry.history.at(-1);
    if (!latest) continue;
    const time = Date.parse(latest.at);
    if (!Number.isFinite(time) || time > Date.now()) continue;
    const row = catalogObservation({
      title: entry.title,
      url: entry.url,
      currency: entry.currency,
      amount: latest.amount,
      observedOn: new Date(time).toISOString().slice(0, 10),
    });
    if (row && (selected.get(row.url)?.time ?? -Infinity) < time)
      selected.set(row.url, { time, row });
  }
  return Array.from(selected.values(), (item) => item.row);
}
