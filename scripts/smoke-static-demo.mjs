import assert from "node:assert/strict";
import { lstat, readdir, readFile } from "node:fs/promises";
import { resolve, sep } from "node:path";

const root = resolve("dist/demo");
const page = await readFile(resolve(root, "index.html"), "utf8");
assert.ok(page.includes("connect-src 'none'"), "Demo must block programmatic external requests");
assert.ok(page.includes("form-action 'none'"), "Demo must not submit data to servers");
assert.ok(!/src=["']https?:\/\//i.test(page), "Remote scripts are not allowed");
const assets = [...page.matchAll(/(?:src|href)="(\.\/assets\/[\w.-]+\.(?:js|css))"/g)];
assert.equal(assets.length, 2);
for (const [, asset] of assets) {
  const file = resolve(root, asset);
  assert.ok(file.startsWith(root + sep));
  assert.ok((await lstat(file)).isFile());
}
const js = await readFile(
  resolve(root, assets.find(([, asset]) => asset.endsWith(".js"))[1]),
  "utf8",
);
assert.ok(!/api\.firecrawl\.dev|api\.ebay\.com|api\.bestbuy\.com|api\.pricelists\.org/i.test(js));
assert.ok(!js.includes("Synthetic listing snippet"));
assert.equal((await readdir(root)).sort().join(","), "assets,index.html");
console.log(
  "PASS: static demo includes only local assets and blocks network connections and form submission",
);
