import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApprovedCatalogRefresher } from "../packages/core/src/providers/approved-catalog-refresh.js";
import { createProductFeedStore } from "../packages/api/src/product-feed.js";

const mocks = vi.hoisted(() => ({ dns: vi.fn(), request: vi.fn(), cancel: vi.fn() }));
vi.mock("node:dns/promises", () => ({
  Resolver: class {
    resolve4(host: string) {
      return mocks.dns(host);
    }
    cancel() {
      mocks.cancel();
    }
  },
}));
vi.mock("node:https", () => ({ request: mocks.request }));

const url = "https://feed.example.com/products.json";
const payload = (id: string, title: string, link?: string) =>
  JSON.stringify([{ id, title, price: "199.00", currency: "USD", ...(link ? { url: link } : {}) }]);

function setupTransport(
  contents: string,
  statusCode = 200,
  headers: Record<string, string> = { "content-type": "application/json" },
) {
  mocks.request.mockImplementation((endpoint, options, respond) => {
    const req = new EventEmitter();
    return Object.assign(req, {
      end() {
        expect((endpoint as URL).href).toBe(url);
        expect(options.servername).toBe("feed.example.com");
        expect(options.rejectUnauthorized).toBe(true);
        expect(options.agent).toBe(false);
        expect(options.family).toBe(4);
        options.lookup(
          "feed.example.com",
          {},
          (err: Error | null, address: string, family: number) => {
            expect(err).toBeNull();
            expect(address).toBe("93.184.215.14");
            expect(family).toBe(4);
          },
        );
        options.lookup(
          "feed.example.com",
          { all: true },
          (err: Error | null, addresses: unknown) => {
            expect(err).toBeNull();
            expect(addresses).toEqual([{ address: "93.184.215.14", family: 4 }]);
          },
        );
        const res = Object.assign(new EventEmitter(), { statusCode, headers, destroy: vi.fn() });
        respond(res);
        res.emit("data", Buffer.from(contents));
        res.emit("end");
      },
    });
  });
}

function fixture(writer = vi.fn(async () => {})) {
  return new ApprovedCatalogRefresher({
    feeds: [{ id: "remote-fixture", url, format: "json" }],
    allowedUrls: [url],
    writeSnapshot: writer,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.dns.mockResolvedValue(["93.184.215.14"]);
});
afterEach(() => vi.useRealTimers());

describe("approved catalog refresh", () => {
  it("does not start network activity without explicitly opted-in scheduling", () => {
    const instance = fixture();
    instance.start();
    expect(mocks.dns).not.toHaveBeenCalled();
    expect(mocks.request).not.toHaveBeenCalled();
  });
  it("pins the approved IPv4 address for TLS and coalesces overlapping invocations", async () => {
    const contents = payload("one", "Authorized fixture");
    setupTransport(contents);
    const writer = vi.fn(async () => {});
    const instance = fixture(writer);
    const running = instance.runOnce();
    expect(instance.runOnce()).toBe(running);
    expect(await running).toEqual([{ source: "remote-fixture", status: "refreshed" }]);
    expect(writer).toHaveBeenCalledOnce();
    expect(writer).toHaveBeenCalledWith(
      {
        source: "remote-fixture",
        format: "json",
        text: contents,
        fetchedAt: expect.any(String),
      },
      expect.any(AbortSignal),
    );
    expect(mocks.dns).toHaveBeenCalledExactlyOnceWith("feed.example.com");
  });
  it("refuses any DNS result mixed with a nonpublic address", async () => {
    mocks.dns.mockResolvedValueOnce(["93.184.215.14", "127.0.0.1"]);
    const writer = vi.fn(async () => {});
    await expect(fixture(writer).runOnce()).resolves.toEqual([
      { source: "remote-fixture", status: "unavailable" },
    ]);
    expect(mocks.request).not.toHaveBeenCalled();
    expect(writer).not.toHaveBeenCalled();
  });
  it("refuses unapproved endpoints at configuration", () => {
    expect(
      () =>
        new ApprovedCatalogRefresher({
          feeds: [
            { id: "remote-fixture", url: "https://feed.example.com/another.json", format: "json" },
          ],
          allowedUrls: [url],
          writeSnapshot: async () => {},
        }),
    ).toThrow(/not approved/);
  });
  it("does not resolve or follow a redirect", async () => {
    setupTransport("", 302, { location: "https://feed.example.com/other.json" });
    const writer = vi.fn(async () => {});
    await expect(fixture(writer).runOnce()).resolves.toEqual([
      { source: "remote-fixture", status: "unavailable" },
    ]);
    expect(mocks.dns).toHaveBeenCalledOnce();
    expect(mocks.request).toHaveBeenCalledOnce();
    expect(writer).not.toHaveBeenCalled();
  });
  it("rejects an oversized streaming body before calling storage", async () => {
    setupTransport(" ".repeat(550 * 1024));
    const writer = vi.fn(async () => {});
    await expect(fixture(writer).runOnce()).resolves.toEqual([
      { source: "remote-fixture", status: "unavailable" },
    ]);
    expect(writer).not.toHaveBeenCalled();
  });
  it("fetches on schedule only when opted in and cancels future ticks on stop", async () => {
    vi.useFakeTimers();
    setupTransport(payload("one", "Scheduled fixture"));
    const writer = vi.fn(async () => {});
    const instance = new ApprovedCatalogRefresher({
      feeds: [{ id: "remote-fixture", url, format: "json" }],
      allowedUrls: [url],
      writeSnapshot: writer,
      schedule: { intervalMs: 15 * 60_000 },
    });
    instance.start();
    expect(mocks.request).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(15 * 60_000);
    expect(writer).toHaveBeenCalledOnce();
    instance.stop();
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(writer).toHaveBeenCalledOnce();
  });
  it("atomically replaces only the approved remote source, keeps invalid snapshots out and hides revoked data", async () => {
    const dir = await mkdtemp(join(tmpdir(), "ucuzubul-catalog-refresh-fixture-"));
    try {
      const file = join(dir, "product-feed.json");
      const policy = new Map([["remote-fixture", { url, listingHosts: ["catalog.example.com"] }]]);
      const store = createProductFeedStore(file, policy);
      const search = (name: string) => new URLSearchParams({ q: name });
      await store.import({
        format: "json",
        text: payload("manual", "Manual fixture"),
        source: "local",
      });
      await expect(
        store.import({
          format: "json",
          text: payload("bad", "Blocked fixture"),
          source: "REMOTE-fixture",
        }),
      ).rejects.toThrow(/reserved/i);
      await expect(
        store.replaceRemote({
          format: "json",
          text: payload("bad", "Blocked fixture"),
          source: "remote-other",
        }),
      ).rejects.toThrow(/not approved/i);
      await store.replaceRemote({
        format: "json",
        text: payload("first", "First fixture", "https://catalog.example.com/first"),
        source: "remote-fixture",
      });
      await expect(
        store.replaceRemote({ format: "json", text: "[]", source: "remote-fixture" }),
      ).rejects.toThrow(/incomplete/i);
      expect((await store.search(search("First"))).results[0]?.url).toBe(
        "https://catalog.example.com/first",
      );
      await store.replaceRemote({
        format: "json",
        text: payload("second", "Second fixture", "https://another.example.com/second"),
        source: "remote-fixture",
      });
      expect((await store.search(search("First"))).results).toEqual([]);
      expect((await store.search(search("Second"))).results[0]?.url).toBeUndefined();
      expect((await store.search(search("Manual"))).results).toHaveLength(1);
      expect(
        (await createProductFeedStore(file, policy).search(search("Second"))).results,
      ).toHaveLength(1);
      expect((await createProductFeedStore(file).search(search("Second"))).results).toEqual([]);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
