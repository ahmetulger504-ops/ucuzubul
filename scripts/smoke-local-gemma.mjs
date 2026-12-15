import { translateListingLocally, analyzeListingLocally } from "../packages/core/dist/index.js";
import assert from "node:assert/strict";
const title = "Sony Funkkopfhörer";
const description = "Der Akku ist defekt. Das Ladekabel ist enthalten.";
const input = { title, description };
const device = await fetch("http://127.0.0.1:11434/api/tags", {
  signal: AbortSignal.timeout(2000),
}).then((r) => r.json());
assert.ok(
  device.models.some(
    (row) => row.name === "gemma4:12b" && row.details?.format === "gguf" && !row.remote_host,
  ),
);
const start = Date.now();
const translated = await translateListingLocally(input, "en", { model: "gemma4:12b" });
assert.ok(translated, "Real Gemma translation was not returned");
assert.match(translated.description.toLowerCase(), /batter/);
assert.match(translated.description.toLowerCase(), /defect|broken|fault/);
console.log(
  JSON.stringify({
    test: "synthetic translation",
    model: "gemma4:12b",
    durationMs: Date.now() - start,
    translated,
  }),
);
const next = Date.now();
const analysis = await analyzeListingLocally(
  { title: "Sony headphones", description: "Battery defective. Charging cable included." },
  "en",
  { enabled: true },
);
assert.ok(
  analysis?.signals?.some((row) => row.evidence.toLowerCase().includes("battery defective")),
  "Real Gemma analysis did not preserve literal evidence",
);
console.log(
  JSON.stringify({ test: "synthetic listing analysis", durationMs: Date.now() - next, analysis }),
);
