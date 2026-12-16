import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
const local = (file) => new URL(file, import.meta.url);
const preview = process.argv.includes("--preview");
const dir = preview ? ".preview" : "dist";
let manifest;
if (!preview) {
  manifest = JSON.parse(await readFile(local(".openai/hosting.json"), "utf8"));
  if (
    typeof manifest.project_id !== "string" ||
    !manifest.project_id.trim() ||
    manifest.project_id.includes("<") ||
    manifest.static ||
    !Array.isArray(manifest.capabilities) ||
    !manifest.capabilities.includes("mcp")
  )
    throw Error("Set the actual native Sites project ID and MCP capability");
}
await mkdir(local(dir + "/server/"), { recursive: true });
await build({
  entryPoints: [fileURLToPath(local("worker.mjs"))],
  outfile: fileURLToPath(local(dir + "/server/index.js")),
  bundle: true,
  alias: {
    "@ucuzubul/core/external-analysis": fileURLToPath(
      local("../../packages/core/src/external-analysis.ts"),
    ),
  },
  platform: "browser",
  format: "esm",
  target: "es2022",
});
if (manifest) {
  await mkdir(local("dist/.openai/"), { recursive: true });
  await writeFile(local("dist/.openai/hosting.json"), JSON.stringify(manifest, null, 2) + "\n");
}
