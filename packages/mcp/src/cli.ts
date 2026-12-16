#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { randomUUID, timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  MarketplaceSearchEngine,
  JsonFileTrackerStore,
  PriceTracker,
  TokenBucketRateLimiter,
} from "@ucuzubul/core";
import { createUcuzuBulMcpServer, type UcuzuBulMcpDependencies } from "./server.js";
import { createUcuzuBulChatGptMcpServer } from "./chatgpt-tools.js";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";

/**
 * Starts the UcuzuBul MCP server over stdio (Claude Desktop, Codex, Cursor, Gemini CLI).
 */
export async function startStdioMcpServer(deps?: UcuzuBulMcpDependencies): Promise<void> {
  const server = createUcuzuBulMcpServer({
    ...deps,
    tracker:
      deps?.tracker ??
      new PriceTracker(
        new JsonFileTrackerStore(process.env.UCUZUBUL_TRACKER_FILE || ".ucuzubul/mcp-tracker.json"),
      ),
  });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[ucuzubul-mcp] Ready on stdio transport");
}

/** Starts only the operator's read-only UcuzuBul ChatGPT tools. */
export async function startChatGptStdioServer(
  options?: Parameters<typeof createUcuzuBulChatGptMcpServer>[0],
): Promise<void> {
  const server = createUcuzuBulChatGptMcpServer(options);
  await server.connect(new StdioServerTransport());
  console.error("[ucuzubul-chatgpt] Ready on read-only stdio transport");
}

export interface HttpMcpServerOptions {
  port?: number;
  host?: string;
  /** Dedicated surface; do not expose legacy tracker writes on a ChatGPT connection. */
  serverFactory?: () => McpServer;
  deps?: UcuzuBulMcpDependencies;
  authToken?: string;
  allowedOrigin?: string;
  rateLimitCapacity?: number;
  rateLimitRefillPerSecond?: number;
}

class HttpInputError extends Error {
  constructor(
    readonly statusCode: number,
    message: string,
  ) {
    super(message);
  }
}

/**
 * Starts the UcuzuBul MCP server over Streamable HTTP (/mcp) + health check (/health).
 */
export async function startHttpMcpServer(options?: HttpMcpServerOptions) {
  const port = options?.port ?? Number(process.env.UCUZUBUL_MCP_PORT ?? 3100);
  const host = options?.host ?? process.env.UCUZUBUL_MCP_HOST ?? "127.0.0.1";
  const token = (options?.authToken ?? process.env.UCUZUBUL_MCP_TOKEN)?.trim();
  if (!["127.0.0.1", "::1", "localhost"].includes(host) && !token) {
    throw new Error("UCUZUBUL_MCP_TOKEN is required for non-loopback HTTP binding.");
  }
  const sharedDeps = options?.serverFactory
    ? undefined
    : {
        ...options?.deps,
        engine:
          options?.deps?.engine ??
          new MarketplaceSearchEngine({ provider: options?.deps?.provider }),
        tracker:
          options?.deps?.tracker ??
          new PriceTracker(
            new JsonFileTrackerStore(
              process.env.UCUZUBUL_TRACKER_FILE || ".ucuzubul/mcp-http-tracker.json",
            ),
          ),
      };
  const limiter = new TokenBucketRateLimiter({
    capacity: options?.rateLimitCapacity ?? 20,
    refillPerSecond: options?.rateLimitRefillPerSecond ?? 5,
  });
  const allowedOrigin = options?.allowedOrigin ?? process.env.UCUZUBUL_MCP_ORIGIN;
  const sessions = new Map<
    string,
    {
      server: ReturnType<typeof createUcuzuBulMcpServer>;
      transport: StreamableHTTPServerTransport;
      lastSeen: number;
    }
  >();

  const readJsonBody = async (req: IncomingMessage): Promise<unknown> => {
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of req) {
      total += chunk.length;
      if (total > 1_048_576) {
        throw new HttpInputError(413, "Payload too large");
      }
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks).toString("utf-8").trim();
    if (!raw) return undefined;
    try {
      return JSON.parse(raw);
    } catch {
      throw new HttpInputError(400, "Malformed JSON request body");
    }
  };

  const httpServer = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const reject = (status: number, message: string) => {
      res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
      res.end(JSON.stringify({ error: message }));
    };
    let reqUrl: URL;
    try {
      reqUrl = new URL(req.url ?? "/", "http://localhost");
    } catch {
      reject(400, "Malformed request URL");
      return;
    }
    const origin = req.headers.origin;
    if (origin && origin !== allowedOrigin) {
      reject(403, "Origin not allowed");
      return;
    }
    // Prevent browser DNS rebinding on an unauthenticated loopback server.
    if (!token && !/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/i.test(req.headers.host ?? "")) {
      reject(403, "Host not allowed");
      return;
    }

    if (reqUrl.pathname === "/health" && req.method === "GET") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(
        JSON.stringify({ status: "ok", server: "ucuzubul-mcp", transport: "streamable-http" }),
      );
      return;
    }

    if (reqUrl.pathname !== "/mcp") {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
      return;
    }

    try {
      if (token) {
        const supplied = Buffer.from(req.headers.authorization ?? "");
        const expected = Buffer.from(`Bearer ${token}`);
        if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) {
          res.setHeader("www-authenticate", "Bearer");
          reject(401, "Bearer token required");
          return;
        }
      }
      try {
        await limiter.acquire("mcp-global", 250);
      } catch {
        reject(429, "Request rate exceeded");
        return;
      }
      for (const [sid, entry] of sessions) {
        if (Date.now() - entry.lastSeen > 30 * 60_000) {
          sessions.delete(sid);
          await entry.server.close();
        }
      }
      const sessionIdHeader = req.headers["mcp-session-id"];
      const sessionId = Array.isArray(sessionIdHeader) ? sessionIdHeader[0] : sessionIdHeader;

      if (sessionId && sessions.has(sessionId)) {
        const entry = sessions.get(sessionId)!;
        entry.lastSeen = Date.now();
        const body = req.method === "POST" ? await readJsonBody(req) : undefined;
        await entry.transport.handleRequest(req, res, body);
        return;
      }

      if (sessionId) {
        reject(404, "Unknown or expired MCP session");
        return;
      }
      if (req.method === "POST") {
        if (sessions.size >= 32) {
          reject(429, "Session capacity reached");
          return;
        }
        const body = await readJsonBody(req);
        if (
          !body ||
          typeof body !== "object" ||
          !("method" in body) ||
          body.method !== "initialize"
        ) {
          reject(400, "Initialize an MCP session first");
          return;
        }
        const server = options?.serverFactory?.() ?? createUcuzuBulMcpServer(sharedDeps);
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (sid) => {
            sessions.set(sid, { server, transport, lastSeen: Date.now() });
          },
        });
        transport.onclose = () => {
          if (transport.sessionId) sessions.delete(transport.sessionId);
        };
        await server.connect(transport);
        await transport.handleRequest(req, res, body);
        return;
      }

      res.writeHead(400, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Invalid or missing MCP session" }));
    } catch (err) {
      if (err instanceof HttpInputError) {
        reject(err.statusCode, err.message);
        return;
      }
      console.error("[ucuzubul-mcp] HTTP error:", err instanceof Error ? err.message : String(err));
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "Internal server error" }));
      }
    }
  });

  httpServer.on("close", () => {
    for (const entry of sessions.values()) {
      void entry.server.close().catch(() => {});
    }
    sessions.clear();
  });

  httpServer.requestTimeout = 30_000;
  httpServer.headersTimeout = 10_000;
  await new Promise<void>((resolve, reject) => {
    httpServer.once("error", reject);
    httpServer.listen(port, host, resolve);
  });
  const addr = httpServer.address();
  const actualPort = typeof addr === "object" && addr ? addr.port : port;
  console.error(`[ucuzubul-mcp] Listening on http://${host}:${actualPort}/mcp`);
  return httpServer;
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const useHttp = process.argv.includes("--http");
  const forChatGpt = process.argv.includes("--chatgpt");
  if (useHttp) {
    startHttpMcpServer(
      forChatGpt ? { serverFactory: () => createUcuzuBulChatGptMcpServer() } : undefined,
    ).catch((err) => {
      console.error("[ucuzubul-mcp] Failed to start HTTP server:", err);
      process.exit(1);
    });
  } else {
    (forChatGpt ? startChatGptStdioServer() : startStdioMcpServer()).catch((err) => {
      console.error("[ucuzubul-mcp] Failed to start stdio server:", err);
      process.exit(1);
    });
  }
}
