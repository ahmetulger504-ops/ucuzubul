#!/usr/bin/env node
import { pathToFileURL } from "node:url";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { MarketplaceSearchEngine, JsonFileTrackerStore, PriceTracker } from "@ucuzubul/core";
import { createUcuzuBulMcpServer, type UcuzuBulMcpDependencies } from "./server.js";
import { createUcuzuBulChatGptMcpServer } from "./chatgpt-tools.js";
import { startMcpHttpTransport, type McpHttpOptions } from "./http.js";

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

export interface HttpMcpServerOptions extends McpHttpOptions {
  deps?: UcuzuBulMcpDependencies;
}

/** Keep the legacy tool set available separately from the read-only server. */
export async function startHttpMcpServer(options?: HttpMcpServerOptions) {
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
  return startMcpHttpTransport({
    ...options,
    serverFactory: options?.serverFactory ?? (() => createUcuzuBulMcpServer(sharedDeps)),
  });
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
