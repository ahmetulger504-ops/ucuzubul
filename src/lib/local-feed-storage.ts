import {
  parseProductFeed,
  PRODUCT_FEED_FORMATS,
  PRODUCT_FEED_MAX_LENGTH,
  type ProductFeedFormat,
} from "@ucuzubul/core/product-feed";

export const LOCAL_PRODUCT_FEED_KEY = "ucuzubul.local-product-feed.v1";
const STORED_LIMIT = PRODUCT_FEED_MAX_LENGTH * 6 + 256;
type LocalStore = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export function ingestLocalProductFeed(format: ProductFeedFormat, text: string, now: string) {
  const result = parseProductFeed(format, text, "local_import", now);
  return { result, snapshot: JSON.stringify({ format, text, ingestedAt: now }) };
}

export function restoreLocalProductFeed(storage: LocalStore) {
  try {
    const raw = storage.getItem(LOCAL_PRODUCT_FEED_KEY);
    if (!raw || raw.length > STORED_LIMIT) return null;
    const stored = JSON.parse(raw) as {
      format?: ProductFeedFormat;
      text?: unknown;
      ingestedAt?: unknown;
    } | null;
    if (
      !stored?.format ||
      !PRODUCT_FEED_FORMATS.includes(stored.format) ||
      typeof stored.text !== "string" ||
      typeof stored.ingestedAt !== "string" ||
      !Number.isFinite(Date.parse(stored.ingestedAt)) ||
      Date.parse(stored.ingestedAt) > Date.now()
    )
      return null;
    const result = parseProductFeed(stored.format, stored.text, "local_import", stored.ingestedAt);
    return result.records.length ? result : null;
  } catch {
    return null;
  }
}

export function rememberLocalProductFeed(storage: LocalStore, snapshot: string): boolean {
  if (!snapshot || snapshot.length > STORED_LIMIT) return false;
  try {
    storage.setItem(LOCAL_PRODUCT_FEED_KEY, snapshot);
    return true;
  } catch {
    return false;
  }
}

export function forgetLocalProductFeed(storage: LocalStore): boolean {
  try {
    storage.removeItem(LOCAL_PRODUCT_FEED_KEY);
    return true;
  } catch {
    return false;
  }
}
