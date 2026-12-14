#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createUcuzuBulMcpServer, type UcuzuBulMcpDependencies } from "./server.js";

/**
 * Starts the UcuzuBul MCP server over stdio (Claude Desktop, Codex, Cursor, Gemini CLI).
 */
export async function startStdioMcpServer(deps?: UcuzuBulMcpDependencies): Promise<void> {
  const server = createUcuzuBulMcpServer(deps);
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("[ucuzubul-mcp] Ready on stdio transport");
}

/**
 * Starts the UcuzuBul MCP server over Streamable HTTP (/mcp) + health check (/health).
 */
export async function startHttpMcpServer(options?: {
  port?: number;
  host?: string;
  deps?: UcuzuBulMcpDependencies;
}) {
  const port = options?.port ?? Number(process.env.UCUZUBUL_MCP_PORT ?? 3100);
  const host = options?.host ?? process.env.UCUZUBUL_MCP_HOST ?? "127.0.0.1";
  const sessions = new Map<
    string,
    { server: ReturnType<typeof createUcuzuBulMcpServer>; transport: StreamableHTTPServerTransport }
  >();

  const readJsonBody = async (req: IncomingMessage): Promise<unknown> => {
    const chunks: Buffer[] = [];
    let total = 0;
    for await (const chunk of req) {
      total += chunk.length;
      if (total > 1_048_576) {
        throw new Error("Payload too large");
      }
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    }
    const raw = Buffer.concat(chunks).toString("utf-8").trim();
    return raw ? JSON.parse(raw) : undefined;
  };

  const httpServer = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const reqUrl = new URL(req.url ?? "/", `http://${host}:${port}`);

    if (reqUrl.pathname === "/health" && req.method === "GET") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ status: "ok", server: "ucuzubul-mcp", transport: "streamable-http" }));
      return;
    }

    if (reqUrl.pathname !== "/mcp") {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "Not found" }));
      return;
    }

    try {
      const sessionIdHeader = req.headers["mcp-session-id"];
      const sessionId = Array.isArray(sessionIdHeader) ? sessionIdHeader[0] : sessionIdHeader;

      if (sessionId && sessions.has(sessionId)) {
        const entry = sessions.get(sessionId)!;
        const body = req.method === "POST" ? await readJsonBody(req) : undefined;
        await entry.transport.handleRequest(req, res, body);
        return;
      }

      if (req.method === "POST") {
        const body = await readJsonBody(req);
        const server = createUcuzuBulMcpServer(options?.deps);
        const transport = new StreamableHTTPServerTransport({
          sessionIdGenerator: () => randomUUID(),
          onsessioninitialized: (sid) => {
            sessions.set(sid, { server, transport });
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
      console.error("[ucuzubul-mcp] HTTP error:", err instanceof Error ? err.message : String(err));
      if (!res.headersSent) {
        res.writeHead(500, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "Internal server error" }));
      }
    }
  });

  await new Promise<void>((resolve) => httpServer.listen(port, host, resolve));
  console.error(`[ucuzubul-mcp] Listening on http://${host}:${port}/mcp`);
  return httpServer;
}

const isMain =
  typeof process !== "undefined" &&
  process.argv[1] &&
  import.meta.url.endsWith(process.argv[1].replace(/\\/g, "/"));

if (isMain) {
  const useHttp = process.argv.includes("--http");
  if (useHttp) {
    startHttpMcpServer().catch((err) => {
      console.error("[ucuzubul-mcp] Failed to start HTTP server:", err);
      process.exit(1);
    });
  } else {
    startStdioMcpServer().catch((err) => {
      console.error("[ucuzubul-mcp] Failed to start stdio server:", err);
      process.exit(1);
    });
  }
}
