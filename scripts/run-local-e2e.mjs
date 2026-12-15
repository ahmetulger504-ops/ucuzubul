import { once } from "node:events";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { startUcuzuBulApiServer } from "../packages/api/dist/cli.js";
import { startHttpMcpServer } from "../packages/mcp/dist/cli.js";

const sandbox = await mkdtemp(join(tmpdir(), "ucuzubul-local-e2e-"));
const apiToken = randomUUID();
const mcpToken = randomUUID();
const productFeedImportToken = randomUUID();
delete process.env.FIRECRAWL_API_KEY;
delete process.env.UCUZUBUL_SEARCH_MODE;
process.env.UCUZUBUL_CATALOG_FILE = resolve("examples/catalog/sample-catalog.json");
let api, mcp;
const run = async (script, vars, args = []) => {
  const child = spawn(process.execPath, [script, ...args], {
    stdio: "inherit",
    timeout: 45000,
    windowsHide: true,
    env: { ...process.env, ...vars },
  });
  const [code, signal] = await once(child, "exit");
  if (code !== 0) throw new Error(script + " failed: " + (signal ?? code));
};
const close = (server) =>
  !server?.listening
    ? Promise.resolve()
    : new Promise((res, rej) => {
        server.close((error) => (error ? rej(error) : res()));
        server.closeAllConnections();
      });
try {
  process.env.UCUZUBUL_TRACKER_FILE = join(sandbox, "api.json");
  const options = { host: "127.0.0.1", port: 0, apiToken, productFeedImportToken };
  const env = () => ({
    UCUZUBUL_API_TOKEN: apiToken,
    UCUZUBUL_API_PORT: String(api.address().port),
  });
  api = await startUcuzuBulApiServer(options);
  await run("scripts/api-smoke.mjs", env());
  const base = "http://127.0.0.1:" + api.address().port;
  const headers = { authorization: "Bearer " + apiToken, "content-type": "application/json" };
  const body = JSON.stringify({
    format: "csv",
    source: "local-test-fixture",
    text: "id,title,price,currency,condition,url\nsynthetic-phone,Offline Test Phone,90.00,USD,used,https://example.com/test-phone",
  });
  const importWithoutWriteToken = await fetch(base + "/v1/product-feeds/import", {
    method: "POST",
    headers,
    body,
  });
  if (importWithoutWriteToken.status !== 403)
    throw new Error("Product feed write was not protected");
  const imported = await fetch(base + "/v1/product-feeds/import", {
    method: "POST",
    headers: { ...headers, "x-product-feed-import-token": productFeedImportToken },
    body,
  });
  if (imported.status !== 201) throw new Error("Local product feed import did not succeed");
  const searched = await fetch(base + "/v1/product-feeds/search?q=Phone", { headers });
  const data = await searched.json();
  const offer = data.results?.[0];
  if (
    searched.status !== 200 ||
    offer?.id !== "synthetic-phone" ||
    offer.url !== "https://example.com/test-phone" ||
    offer.price !== "90.00" ||
    offer.reportedAt !== null ||
    data.inventoryVerified !== false
  )
    throw new Error("Product feed search did not preserve expected evidence");
  console.log("PASS: protected product-feed import and read over actual HTTP");
  await close(api);
  api = await startUcuzuBulApiServer(options);
  await run("scripts/api-smoke.mjs", env(), ["--verify-persistence"]);
  process.env.UCUZUBUL_TRACKER_FILE = join(sandbox, "mcp.json");
  mcp = await startHttpMcpServer({ host: "127.0.0.1", port: 0, authToken: mcpToken });
  await run("scripts/mcp-smoke.mjs", {
    UCUZUBUL_MCP_TOKEN: mcpToken,
    UCUZUBUL_MCP_PORT: String(mcp.address().port),
  });
} finally {
  await Promise.all([close(api), close(mcp)]);
  await rm(sandbox, { recursive: true, force: true });
}
