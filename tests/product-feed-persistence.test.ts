import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import { expect, test } from "vitest";
import { startUcuzuBulApiServer } from "../packages/api/src/cli.js";

test("authenticated feed survives HTTP restart and forget is durable", async () => {
  const dir = await mkdtemp(join(tmpdir(), "ucuzubul-feed-"));
  const path = join(dir, "snapshot.json");
  let server: Awaited<ReturnType<typeof startUcuzuBulApiServer>> | undefined;
  let base = "";
  async function start() {
    server = await startUcuzuBulApiServer({
      port: 0,
      apiToken: "feed-reader-testing",
      productFeedImportToken: "feed-writer-testing",
      productFeedFile: path,
    });
    base = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  }
  async function stop() {
    if (!server) return;
    const instance = server;
    server = undefined;
    await new Promise<void>((resolve, reject) =>
      instance.close((e) => (e ? reject(e) : resolve())),
    );
  }
  async function post(route: string, body: unknown, writer = true) {
    return fetch(base + "/v1/product-feeds/" + route, {
      method: "POST",
      headers: {
        authorization: "Bearer feed-reader-testing",
        "content-type": "application/json",
        ...(writer ? { "x-product-feed-import-token": "feed-writer-testing" } : {}),
      },
      body: JSON.stringify(body),
    });
  }
  const search = () =>
    fetch(base + "/v1/product-feeds/search?q=camera", {
      headers: { authorization: "Bearer feed-reader-testing" },
    });
  const upload = (source: string, price: string) =>
    post("import", {
      source,
      format: "json",
      text: JSON.stringify([
        { id: "abc", title: "Camera", currency: "USD", price, condition: "new" },
      ]),
    });
  try {
    await start();
    const inserted = await Promise.all([upload("alpha", "70.0100"), upload("beta", "75.00")]);
    expect(inserted.map((r) => r.status)).toEqual([201, 201]);
    const disk = await readFile(path, "utf8");
    expect(disk).not.toContain("feed-writer-testing");
    expect(disk).not.toContain("feed-reader-testing");
    await stop();
    await start();
    expect(await (await search()).json()).toMatchObject({
      persistence: "local_file",
      inventoryVerified: false,
      results: expect.arrayContaining([
        {
          id: "abc",
          title: "Camera",
          source: "alpha",
          price: "70.0100",
          currency: "USD",
          condition: "new",
          reportedAt: null,
          ingestedAt: expect.any(String),
        },
      ]),
    });
    expect((await post("forget", { source: "alpha" }, false)).status).toBe(403);
    expect(await (await post("forget", { source: "alpha" })).json()).toMatchObject({
      deleted: 1,
      stored: 1,
    });
    expect((await upload("beta", "88.1234")).status).toBe(201);
    await stop();
    await start();
    expect(await (await search()).json()).toMatchObject({
      results: [{ source: "beta", price: "88.1234" }],
    });
    await stop();
    await writeFile(path, "invalid snapshot", "utf8");
    await start();
    expect((await upload("alpha", "65.00")).status).toBe(503);
    expect(await readFile(path, "utf8")).toBe("invalid snapshot");
  } finally {
    await stop();
    await rm(dir, { recursive: true, force: true });
  }
});
