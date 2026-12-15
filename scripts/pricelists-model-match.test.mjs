import assert from "node:assert/strict";
import { test } from "node:test";
import { auditTargets, matchAuditTitle } from "./pricelists-model-match.mjs";

test("exact requested model aliases and distinction", () => {
  const cases = [
    ["Vivo X200 Pro", "VIVO X200 PRO 16GB / 512GB", "x200_pro"],
    ["iPhone 13 Pro", "Apple iPhone 13 Pro 256GB Silver", "13_pro"],
    ["Radeon RX 7700 XT", "Sapphire AMD Radeon RX7700XT 12GB", "rx7700_xt"],
    ["Samsung Galaxy S24 Ultra", "Samsung S24 Ultra 512GB", "s24_ultra"],
    ["PlayStation 5", "Konsola Sony PlayStation 5 Digital Edition 825GB", "ps5_standard_digital"],
    ["PlayStation 5", "Sony PS5 Slim Digital Edition 1 TB", "ps5_slim_digital"],
    ["PlayStation 5", "Sony PlayStation 5 Pro 2TB Console", "ps5_pro"],
    ["PlayStation 5", "Sony PlayStation 5 Disc Edition", "ps5_standard_disc"],
    ["PlayStation 5", "PlayStation 5", "ps5_standard_unspecified"],
  ];
  assert.equal(auditTargets.length, 5);
  for (const [query, title, variant] of cases)
    assert.equal(matchAuditTitle(query, title), variant, title);
});

test("rejects conflicting variants, accessories and game-only results", () => {
  const cases = [
    ["Vivo X200 Pro", "Muhle RHM22P RYTMO/VIVO stojak na pędzel do golenia"],
    ["Vivo X200 Pro", "Vivo X200 Ultra 16GB"],
    ["Vivo X200 Pro", "Vivo X200 Pro mini 512GB"],
    ["Vivo X200 Pro", "Vivo X200 Pro / Vivo X200 Ultra"],
    ["Vivo X200 Pro", "Vivo X200 Pro Telefon Kılıfı"],
    ["iPhone 13 Pro", "iPhone 13 Pro Max Silver"],
    ["iPhone 13 Pro", "Etui Apple iPhone 13 Pro"],
    ["Radeon RX 7700 XT", "Radeon RX 7700 XT replacement fan"],
    ["Radeon RX 7700 XT", "Radeon RX 7800 XT"],
    ["Samsung Galaxy S24 Ultra", "Samsung Galaxy S24 Ultra screen protector"],
    ["PlayStation 5", "Astro Bot PS5"],
    ["PlayStation 5", "Sony PlayStation 5 DualSense controller"],
    ["PlayStation 5", "Spiderman PlayStation 5 Digital Code"],
    ["PlayStation 5", "Sony PlayStation 5 Slim Pro 2TB"],
  ];
  for (const [query, title] of cases) assert.equal(matchAuditTitle(query, title), null, title);
});
