import test from "node:test";
import assert from "node:assert/strict";
import { livePlan, boundedSearch } from "../scripts/live-budget.mjs";
const regions = { TR: { currency: "TRY", sources: ["a", "b", "c", "d", "e"] } };
test("no grants, wrong marketplace or >8 credits fail closed", () => {
  assert.throws(() => livePlan("a", "", regions));
  assert.throws(() => livePlan("a,b,c,d,e", "a,b,c,d,e", regions));
  assert.throws(() => livePlan("ana", "ana", regions));
  assert.equal(livePlan("a,a,b", "a,b", regions).length, 2);
});
test("one in-scope search per source; no scraper", async () => {
  let count = 0;
  const wrap = boundedSearch(
    {
      name: "fixture",
      search: async () => {
        count++;
        return [];
      },
    },
    livePlan("a,b", "a,b", regions),
  );
  const a = wrap({ source: "a", country: "TR" }, "a.example");
  assert.equal(a.scrape, undefined);
  const good = { query: "site:a.example iPhone", country: "TR", limit: 10 };
  await a.search(good);
  await assert.rejects(a.search(good));
  await assert.rejects(
    wrap({ source: "b", country: "TR" }, "b.example").search({ ...good, limit: 11 }),
  );
  assert.equal(count, 1);
});
