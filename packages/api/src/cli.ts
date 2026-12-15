#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { ApprovedCatalogRefresher, JsonFileTrackerStore, PriceTracker } from "@ucuzubul/core";
import { z } from "zod";
import { createProductFeedStore } from "./product-feed.js";
import { createUcuzuBulApiHandler, type ApiHandlerOptions } from "./router.js";

export interface StartApiServerOptions extends ApiHandlerOptions {
  port?: number;
  host?: string;
}

const RemoteRefreshConfig = z
  .object({
    allowedUrls: z.array(z.string().max(1024)).min(1).max(12),
    feeds: z
      .array(
        z
          .object({
            id: z.string().regex(/^remote-[a-z0-9][a-z0-9_-]{0,52}$/),
            url: z.string().max(1024),
            format: z.enum(["csv", "xml", "rss", "json"]),
            listingHosts: z.array(z.string().max(253)).min(1).max(20).optional(),
          })
          .strict(),
      )
      .min(1)
      .max(12),
    intervalMs: z
      .number()
      .int()
      .min(15 * 60_000)
      .max(7 * 24 * 60 * 60_000),
    runOnStart: z.boolean().optional(),
  })
  .strict();

function readRemoteRefreshConfig() {
  if (process.env.UCUZUBUL_PRODUCT_FEED_REFRESH_ENABLED !== "1") return;
  const raw = process.env.UCUZUBUL_PRODUCT_FEED_REFRESH_CONFIG ?? "";
  try {
    if (raw.length > 24_576) throw new Error();
    return RemoteRefreshConfig.parse(JSON.parse(raw));
  } catch {
    throw new Error("Invalid operator product feed refresh configuration.");
  }
}

/**
 * Starts the Node.js HTTP REST API server wrapping the Web-Standard API router.
 */
export async function startUcuzuBulApiServer(options?: StartApiServerOptions) {
  const port = options?.port ?? Number(process.env.UCUZUBUL_API_PORT ?? process.env.PORT ?? 3001);
  const host = options?.host ?? process.env.UCUZUBUL_API_HOST ?? "127.0.0.1";
  const token = options?.apiToken ?? process.env.UCUZUBUL_API_TOKEN;
  if (!["127.0.0.1", "::1", "localhost"].includes(host) && !token?.trim()) {
    throw new Error("UCUZUBUL_API_TOKEN is required for non-loopback binding.");
  }
  const remote = readRemoteRefreshConfig();
  if (remote && !token?.trim()) {
    throw new Error("UCUZUBUL_API_TOKEN is required for scheduled product feed refresh.");
  }
  if (remote && options?.productFeedStore) {
    throw new Error("Scheduled refresh requires the operator-configured product feed store.");
  }
  const productFeedStore =
    options?.productFeedStore ??
    createProductFeedStore(
      options?.productFeedFile ?? process.env.UCUZUBUL_PRODUCT_FEED_FILE,
      remote
        ? new Map(
            remote.feeds.map((feed) => [
              feed.id,
              { url: feed.url, listingHosts: feed.listingHosts },
            ]),
          )
        : undefined,
    );
  const refresher = remote
    ? new ApprovedCatalogRefresher({
        allowedUrls: remote.allowedUrls,
        feeds: remote.feeds,
        schedule: { intervalMs: remote.intervalMs, runOnStart: remote.runOnStart },
        writeSnapshot: (snapshot, signal) => productFeedStore.replaceRemote(snapshot, signal),
      })
    : undefined;
  const handler = createUcuzuBulApiHandler({
    ...options,
    productFeedStore,
    tracker:
      options?.tracker ??
      new PriceTracker(
        new JsonFileTrackerStore(process.env.UCUZUBUL_TRACKER_FILE || ".ucuzubul/api-tracker.json"),
      ),
  });

  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    try {
      if (
        !token?.trim() &&
        !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host ?? "")
      ) {
        res.writeHead(403);
        res.end("Host not allowed");
        return;
      }
      const reqUrl = new URL(req.url ?? "/", `http://${req.headers.host ?? `${host}:${port}`}`);
      const headers = new Headers();
      for (const [key, val] of Object.entries(req.headers)) {
        if (typeof val === "string") headers.set(key, val);
        else if (Array.isArray(val)) headers.set(key, val.join(", "));
      }

      const chunks: Buffer[] = [];
      let total = 0;
      if (req.method !== "GET" && req.method !== "HEAD") {
        for await (const chunk of req) {
          total += chunk.length;
          if (total > 1_048_576) {
            res.writeHead(413, { "content-type": "application/json" });
            res.end(
              JSON.stringify({ error: true, code: "INVALID_INPUT", message: "Payload too large" }),
            );
            return;
          }
          chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        }
      }

      const webReq = new Request(reqUrl.toString(), {
        method: req.method ?? "GET",
        headers,
        body: chunks.length > 0 ? Buffer.concat(chunks) : undefined,
      });

      const webRes = await handler(webReq);
      const resHeaders: Record<string, string> = {};
      webRes.headers.forEach((value, key) => {
        resHeaders[key] = value;
      });
      res.writeHead(webRes.status, resHeaders);
      const buf = Buffer.from(await webRes.arrayBuffer());
      res.end(buf);
    } catch (err) {
      console.error(
        "[ucuzubul-api] Unexpected request error:",
        err instanceof Error ? err.message : String(err),
      );
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(
          JSON.stringify({ error: true, code: "INTERNAL_ERROR", message: "Internal server error" }),
        );
      }
    }
  });

  server.requestTimeout = 30_000;
  server.headersTimeout = 10_000;
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, resolve);
  });
  if (refresher) {
    server.once("close", () => refresher.stop());
    refresher.start();
  }
  const addr = server.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;
  console.error(`[ucuzubul-api] Listening on http://${host}:${actualPort}`);
  return server;
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  startUcuzuBulApiServer().catch((err) => {
    console.error("[ucuzubul-api] Failed to start server:", err);
    process.exit(1);
  });
}
