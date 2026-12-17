import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 16)) {
  console.error("UcuzuBul için Node.js 22.16 veya daha yeni bir sürüm gerekli.");
  process.exit(1);
}
const { values } = parseArgs({
  options: { host: { type: "string" }, port: { type: "string" } },
});
if (existsSync(".env")) process.loadEnvFile(".env");
const host = values.host ?? (process.env.NITRO_HOST || "127.0.0.1");
const port = values.port ?? (process.env.NITRO_PORT || process.env.PORT || "3000");
if (!/^\d{1,5}$/.test(port) || Number(port) < 1 || Number(port) > 65535) {
  throw new Error("Geçerli bir bağlantı noktası seçin (1–65535).");
}
const entry = "./dist/node/server/index.mjs";
if (!existsSync(entry)) {
  if (!existsSync("node_modules/vite/package.json")) {
    console.error("Önce proje klasöründe npm ci komutunu çalıştırın.");
    process.exit(1);
  }
  await import("./scripts/build-local.mjs");
}
process.env.NITRO_HOST = host;
process.env.NITRO_PORT = port;
await import(entry);
