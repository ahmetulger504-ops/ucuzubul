#!/usr/bin/env node
// This entry point cannot start the legacy (writable) MCP profile.
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  CatalogSearchProvider,
  JsonFileTrackerStore,
  PriceTracker,
  redactSecrets,
} from "@ucuzubul/core";
import { createUcuzuBulChatGptMcpServer } from "./chatgpt-tools.js";
import { startMcpHttpTransport } from "./http.js";

const usage = `UcuzuBul MCP · 14 salt okunur araç
  node ucuzubul.mjs                    MCP istemcisiyle stdio
  node ucuzubul.mjs --check            Bağlantı ve araç kontrolü
  node ucuzubul.mjs --config codex     Codex config.toml
  node ucuzubul.mjs --config claude    Claude, Cursor ve Gemini CLI için JSON
  node ucuzubul.mjs --config all       Tüm istemci ayarları
  node ucuzubul.mjs --config vscode    VS Code mcp.json
  node ucuzubul.mjs --http             http://127.0.0.1:3100/mcp
  --host 127.0.0.1 --port 3100         İsteğe bağlı HTTP ayarları
  --catalog DOSYA                      İzinli yerel katalog (JSON)
  --history DOSYA                      İzinli UcuzuBul fiyat geçmişi (JSON)
Anahtar gerekmez. Canlı stok ve fiyat doğrulaması yapmaz.`;

async function check(catalogFile?: string, history?: string) {
  if (catalogFile) {
    const count = await new CatalogSearchProvider(catalogFile).validate();
    console.log(`Katalog okundu. ${count} kayıt.`);
  }
  if (history) {
    const { stat } = await import("node:fs/promises");
    const info = await stat(history).catch(() => null);
    if (!info?.isFile()) throw new Error("Geçmiş dosyası bulunamadı.");
    const saved = await new JsonFileTrackerStore(history).loadAll();
    if (!saved.every((row) => typeof row?.query === "string" && Array.isArray(row.snapshots)))
      throw new Error("Geçersiz takip dosyası.");
    console.log(`Fiyat geçmişi okundu. ${saved.length} kayıt.`);
  }
  const server = createUcuzuBulChatGptMcpServer({ catalogFile: "", enableLocalGemma: false });
  const client = new Client({ name: "ucuzubul-check", version: "1.0.0" });
  const [a, b] = InMemoryTransport.createLinkedPair();
  try {
    await server.connect(b);
    await client.connect(a);
    const { tools } = await client.listTools();
    const { resources } = await client.listResources();
    const { prompts } = await client.listPrompts();
    const diagnostic = await client.callTool({ name: "get_search_diagnostics", arguments: {} });
    const archived = await client.callTool({
      name: "search_products",
      arguments: { query: "iPhone 13 Pro 128 GB", country: "TR", mode: "archive" },
    });
    const data = archived.structuredContent as Record<string, unknown> | undefined;
    if (
      tools.length !== 14 ||
      !tools.every(
        (tool) =>
          tool.annotations?.readOnlyHint === true && tool.annotations.destructiveHint === false,
      ) ||
      !resources.length ||
      !prompts.length ||
      diagnostic.isError ||
      archived.isError ||
      data?.totalCount !== 1 ||
      data.historicalOnly !== true
    )
      throw new Error("MCP araç denetimi başarısız.");
    console.log(
      `MCP hazır. ${tools.length} salt okunur araç, ${prompts.length} istem şablonu ve ${resources.length} kaynak. Çevrimdışı arşiv testi geçti.`,
    );
  } finally {
    await client.close();
    await server.close();
  }
}

function config(target: string, catalog?: string, history?: string) {
  const command = process.execPath;
  const args = process.argv[1].endsWith(".ts")
    ? ["--import", import.meta.resolve("tsx"), resolve(process.argv[1])]
    : [resolve(process.argv[1])];
  if (catalog) args.push("--catalog", resolve(catalog));
  if (history) args.push("--history", resolve(history));
  const stdio = { command, args };
  const toml = `[mcp_servers.ucuzubul]\ncommand = ${JSON.stringify(command)}\nargs = ${JSON.stringify(args)}`;
  const shared = JSON.stringify({ mcpServers: { ucuzubul: stdio } }, null, 2);
  const vscode = JSON.stringify({ servers: { ucuzubul: { type: "stdio", ...stdio } } }, null, 2);
  switch (target.toLowerCase()) {
    case "claude":
    case "cursor":
    case "gemini":
    case "json":
      return shared;
    case "vscode":
      return vscode;
    case "codex":
      return toml;
    case "all":
      return [
        "Claude Desktop / Cursor / Gemini CLI",
        shared,
        "Codex",
        toml,
        "VS Code",
        vscode,
      ].join("\n\n");
    default:
      throw new Error("İstemci seçin (claude, cursor, gemini, vscode, codex, all).");
  }
}

async function main() {
  const { values: opt } = parseArgs({
    options: {
      help: { type: "boolean", short: "h" },
      check: { type: "boolean" },
      config: { type: "string" },
      catalog: { type: "string" },
      history: { type: "string" },
      http: { type: "boolean" },
      stdio: { type: "boolean" },
      host: { type: "string" },
      port: { type: "string" },
    },
  });
  if (opt.help) return console.log(usage);
  if (opt.check)
    return check(
      opt.catalog ?? process.env.UCUZUBUL_CATALOG_FILE,
      opt.history ?? process.env.UCUZUBUL_READONLY_TRACKER_FILE,
    );
  if (opt.config !== undefined) return console.log(config(opt.config, opt.catalog, opt.history));
  if ((opt.http && opt.stdio) || (!opt.http && (opt.host || opt.port))) {
    throw new Error(
      "HTTP için yalnızca --http kullanın. --host ve --port sadece HTTP modunda geçerlidir.",
    );
  }
  const history = opt.history ?? process.env.UCUZUBUL_READONLY_TRACKER_FILE;
  const createServer = () =>
    createUcuzuBulChatGptMcpServer({
      catalogFile: opt.catalog,
      tracker: history ? new PriceTracker(new JsonFileTrackerStore(history)) : undefined,
    });
  if (opt.http) {
    const port = opt.port ?? process.env.UCUZUBUL_MCP_PORT ?? "3100";
    if (!/^\d{1,5}$/.test(port) || +port < 1 || +port > 65535)
      throw new Error("Geçersiz MCP portu.");
    await startMcpHttpTransport({
      serverFactory: createServer,
      host: opt.host,
      port: Number(port),
    });
    return;
  }
  // stdout is reserved for the JSON-RPC transport.
  await createServer().connect(new StdioServerTransport());
}

main().catch((error: unknown) => {
  console.error(
    "[UcuzuBul MCP]",
    redactSecrets(error instanceof Error ? error.message : "Başlatılamadı."),
  );
  process.exitCode = 1;
});
