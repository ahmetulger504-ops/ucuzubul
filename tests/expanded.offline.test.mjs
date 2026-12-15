import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  detectDefects,
  extractPriceTL,
  evaluateProductMatch,
} from "../.ucuzubul/offline-core/index.js";
const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
for (const c of fixture("defects")) {
  test(`${c.id} defect: ${c.text}`, () =>
    assert.equal(detectDefects(c.text).hasDefect, c.expected));
}
for (const c of fixture("prices")) {
  test(`${c.id} price: ${c.title} | ${c.description}`, () =>
    assert.equal(extractPriceTL(c.title, c.description), c.expected));
}
for (const c of fixture("matches")) {
  test(`${c.id} match: ${c.query} | ${c.title}`, () => {
    const r = evaluateProductMatch(c.query, c.title, c.description);
    assert.equal(r.matched && !r.variantMismatch, c.expected, JSON.stringify(r));
  });
}
// Separate edge cases guarding the fixes, including contrastive clauses and price ambiguity.
for (const [text, expected] of [
  ["Kırık yok ama ekran çatlak", true],
  ["Kırık, ekran çatlak değil", true],
  ["Çizik veya leke yok fakat arızalı", true],
  ["No box but broken", true],
  ["No scratches but cracked", true],
  ["Kesinlikle kırık", true],
  ["Kırık değil, kasa ezik", true],
  ["Çizik, leke, çatlak yok", false],
  ["Çizik önleyici kılıf ama ekran kırık", true],
  ["Not only scratched but broken", true],
])
  test(`D edge ${text}`, () => assert.equal(detectDefects(text).hasDefect, expected));
for (const [text, expected] of [
  ["Fiyat: 1200 sterlin", null],
  ["Fiyat: -1000 TL", null],
  ["₺-1000", null],
  ["Fiyat: 1.000,000 TL", null],
  ["1,000.000 TL", null],
  ["Fiyat: 1.250,50 TL", 1251],
  ["Fiyat - 15000 TL", 15000],
])
  test(`P edge ${text}`, () => assert.equal(extractPriceTL(text), expected));
for (const [q, t, e] of [
  ["XSX", "Xbox Series S", false],
  ["Xbox Series S", "Xbox Series X", false],
  ["iPhone 13", "iPhone 13 Pro kılıf hediyeli", false],
  ["iPhone 13", "iPhone 13 kılıf + ekran koruyucu", false],
  ["iPhone 13", "iPhone 13 kılıf hediyeli 128 GB", true],
])
  test(`M edge ${q} | ${t}`, () => {
    const r = evaluateProductMatch(q, t, "");
    assert.equal(r.matched && !r.variantMismatch, e);
  });
