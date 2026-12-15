import { describe, expect, it } from "vitest";
import {
  forgetLocalProductFeed,
  ingestLocalProductFeed,
  rememberLocalProductFeed,
  restoreLocalProductFeed,
} from "../src/lib/local-feed-storage";

const item = "id,title,price,currency\na,Test keyboard,1200.00,TRY";
const now = "2026-01-01T00:00:00.000Z";
function storage() {
  let raw: string | null = null;
  return {
    getItem: () => raw,
    setItem: (_key: string, value: string) => {
      raw = value;
    },
    removeItem: () => {
      raw = null;
    },
  };
}

describe("browser catalog persistence", () => {
  it("restores the original local import date without treating it as source freshness", () => {
    const local = storage();
    const { snapshot } = ingestLocalProductFeed("csv", item, now);
    expect(rememberLocalProductFeed(local, snapshot)).toBe(true);
    expect(restoreLocalProductFeed(local)?.records[0]).toMatchObject({
      price: "1200.00",
      ingestedAt: now,
      reportedAt: null,
    });
    expect(forgetLocalProductFeed(local)).toBe(true);
    expect(restoreLocalProductFeed(local)).toBeNull();
  });
  it("rejects corrupted storage and reports unavailable browser storage", () => {
    const local = storage();
    local.setItem("unused", '{"format":"json","text":"malformed","ingestedAt":"2026-01-01"}');
    expect(restoreLocalProductFeed(local)).toBeNull();
    const blocked = {
      ...local,
      setItem() {
        throw new Error("denied");
      },
    };
    expect(rememberLocalProductFeed(blocked, "test")).toBe(false);
  });
});
