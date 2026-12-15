import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { FrenchFuelProvider } from "../packages/core/dist/providers/fr-fuel.js";

const outputPath = process.argv[2];
assert.ok(outputPath, "Specify a disposable snapshot path");
const source =
  "https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records";
let issued = false;
const provider = new FrenchFuelProvider((url, options) => {
  assert.equal(issued, false, "One source request per external runtime");
  assert.equal(new URL(url).origin + new URL(url).pathname, source);
  assert.equal(options?.method, "GET");
  assert.equal(options?.redirect, "error");
  issued = true;
  return fetch(url, options);
});
const lookup = await provider.lookup("75015", "gazole");
assert.equal(issued, true);
const observed = lookup.prices[0];
assert.ok(observed, "No dated government fuel observation; external test remains unverified");
assert.ok(Number.isFinite(observed.amount) && observed.amount > 0);
assert.ok(Date.now() - Date.parse(observed.updatedAt) <= 7 * 24 * 60 * 60_000);
const item = {
  url: "https://www.prix-carburants.gouv.fr/rubrique/opendata/",
  title: "French government published diesel price",
  content:
    "Paris 75015; " + observed.amount + " EUR/litre, source observation " + observed.updatedAt,
};
await writeFile(outputPath, JSON.stringify(item), { flag: "wx" });
console.log(
  "Read one authorized French government open-data observation; not marketplace inventory or seller stock.",
);
