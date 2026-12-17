import { build } from "esbuild";
import { isBuiltin } from "node:module";
import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";

const dir = "dist/mcp";
await mkdir(dir, { recursive: true });
const { metafile } = await build({
  entryPoints: ["packages/mcp/src/assistant.ts"],
  outfile: dir + "/ucuzubul.mjs",
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  banner: {
    js: 'import { createRequire as createNodeRequire } from "node:module"; const require = createNodeRequire(import.meta.url);',
  },
  legalComments: "eof",
  charset: "utf8",
  minifyWhitespace: true,
  metafile: true,
  // This profile uses the local catalog engine only. Never include the optional
  // cloud client or fall back to a user's globally installed module.
  alias: {
    "@mendable/firecrawl-js": resolve("integrations/mcp/cloud-disabled.mjs"),
    "@ucuzubul/core/external-analysis": resolve("packages/core/src/external-analysis.ts"),
    "@ucuzubul/core": resolve("packages/core/src/index.ts"),
  },
});

const bundle = Object.values(metafile.outputs)[0];
if (bundle.imports.some(({ path }) => !isBuiltin(path))) {
  throw new Error("The portable MCP server must use only bundled or Node built-in modules.");
}
const notices = new Map();
const dirs = Object.keys(bundle.inputs)
  .filter((file) => file.startsWith("node_modules/"))
  .map((file) => file.match(/^.*node_modules\/(?:@[^/]+\/)?[^/]+/)[0]);
for (const folder of [...new Set(dirs)].sort()) {
  const { name, version } = JSON.parse(await readFile(folder + "/package.json", "utf8"));
  const license = (await readdir(folder)).find((file) => /^licen[cs]e(\.md|\.txt)?$/i.test(file));
  if (!license) throw new Error("License missing for " + name);
  const key = name + " " + version;
  notices.set(key, key + "\n\n" + (await readFile(folder + "/" + license, "utf8")).trim());
}
await writeFile(dir + "/THIRD-PARTY-NOTICES.txt", [...notices.values()].join("\n\n---\n\n") + "\n");
await copyFile("integrations/mcp/manifest.json", dir + "/manifest.json");
await copyFile("LICENSE", dir + "/LICENSE");
await copyFile("integrations/mcp/KURULUM.md", dir + "/KURULUM.md");
// Optional launchers belong only in the ZIP. The MCPB manifest deliberately packages
// the Node entry point, licenses and guide, without any shell executables.
for (const name of [".dockerignore", "Dockerfile", "Kontrol-ve-ayarlar.cmd", "ornek.py"]) {
  await copyFile("integrations/mcp/" + name, dir + "/" + name);
}
await copyFile("integrations/mcp/.mcpbignore", dir + "/.mcpbignore");
