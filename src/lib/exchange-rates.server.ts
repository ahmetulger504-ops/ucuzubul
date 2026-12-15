import { parseReferenceRates, type RateSnapshot } from "./exchange-rates";

const ENDPOINT = "https://api.frankfurter.dev/v2/rates?base=EUR&quotes=TRY,USD,GBP";
let cached: { snapshot: RateSnapshot | null; expires: number } | undefined;
let pending: Promise<RateSnapshot | null> | undefined;

async function fetchReferenceRates(): Promise<RateSnapshot | null> {
  try {
    const response = await fetch(ENDPOINT, {
      signal: AbortSignal.timeout(4000),
      redirect: "error",
      headers: { Accept: "application/json" },
    });
    if (!response.ok || !response.body) return null;
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let bytes = 0;
    let body = "";
    try {
      for (;;) {
        const chunk = await reader.read();
        if (chunk.done) break;
        bytes += chunk.value.byteLength;
        if (bytes > 8192) {
          await reader.cancel();
          return null;
        }
        body += decoder.decode(chunk.value, { stream: true });
      }
      return parseReferenceRates(JSON.parse(body + decoder.decode()));
    } finally {
      reader.releaseLock();
    }
  } catch {
    return null;
  }
}

export async function loadReferenceRates(): Promise<RateSnapshot | null> {
  if (cached && cached.expires > Date.now()) return cached.snapshot;
  pending ??= fetchReferenceRates()
    .then((snapshot) => {
      cached = { snapshot, expires: Date.now() + (snapshot ? 3_600_000 : 60_000) };
      return snapshot;
    })
    .finally(() => {
      pending = undefined;
    });
  return pending;
}
