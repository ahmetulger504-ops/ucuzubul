/** Classify explicit sales-condition claims, not grade (e.g. "like new") or inferred stock. */
export type ObservedCondition = "new" | "used" | "refurbished";

const cues: readonly [ObservedCondition, RegExp][] = [
  [
    "refurbished",
    /\b(?:refurbished|renewed|reconditionne[e]?|reacondicionado|reacondicionada|generaluberholt|wiederaufbereitet|yenilenmis|odnowion[aye]|ricondizionat[oa])\b/gu,
  ],
  [
    "used",
    /\b(?:ikinci[ -]el|kullanilmis|kullanildi|benutzt|gebraucht|second[ -]hand|previously used|used (?:for|condition)|pre[ -]owned|de segunda mano|seconde main|occasion|usado|usada|uzywan[aye]|usat[oa])\b/gu,
  ],
  [
    "new",
    /\b(?:brand new|factory sealed|sealed in (?:its |the )?box|fabrikneu|originalversiegelt|neuf sous scelle|nunca utilizado|precintado de fabrica|sifir urun|kapali kutu|acilmamis kutu|fabrycznie (?:now[aye]|zapakowan[aye])|sigillat[oa] di fabbrica)\b/gu,
  ],
];

const normalize = (text: string) =>
  text
    .normalize("NFKD")
    .toLowerCase()
    .replace(/ı/g, "i")
    .replace(/ł/g, "l")
    .replace(/ß/g, "ss")
    .replace(/\p{M}/gu, "");
const contextBefore =
  /\b(?:(?:not|no|never|nicht|nie|kein(?:e[rsn]?)?|non|pas|sin)\s+(?:(?:a|as|als|un|une|de|du)\s+)?|(?:like|looks|almost|nearly|wie|fast|quasi|como|presque)\s+)$/u;
const contextAfter =
  /^\s+(?:(?:battery|screen|charger|cable|controller|box|accessory|akku|display|ladegerat|kabel|pil|ekran|sarj|cargador|bateria|ecran|chargeur)\b|(?:degil(?:dir)?|olmayan|ausgeschlossen)\b)/u;

export function detectConditionEvidence(
  title: string,
  description: string,
  declared: ObservedCondition | "unknown",
) {
  const titleClaims = new Set<ObservedCondition>();
  const descriptionClaims = new Set<ObservedCondition>();
  for (const [field, claims] of [
    [title, titleClaims],
    [description, descriptionClaims],
  ] as const) {
    for (const clause of normalize(field).split(/[.!?;\n]+/u)) {
      for (const [kind, pattern] of cues) {
        for (const hit of clause.matchAll(pattern)) {
          if (
            !contextBefore.test(clause.slice(Math.max(0, hit.index - 25), hit.index)) &&
            !contextAfter.test(clause.slice(hit.index + hit[0].length))
          )
            claims.add(kind);
        }
      }
      // A standalone marketplace condition label is stronger than an incidental
      // "new/neu/yeni" mention, which often describes an accessory or replaced part.
      const label = clause
        .trim()
        .replace(/^(?:condition|zustand|durum|etat|estado)\s*[:=-]\s*/u, "");
      if (/^(?:new|neu|sifir|neuf|nuevo|nueva|nowy|nowa|nuovo|nuova)$/.test(label))
        claims.add("new");
      if (/^(?:used|gebraucht|ikinci el|occasion|usado|usada|uzywan[aye]|usat[oa])$/.test(label))
        claims.add("used");
    }
  }
  const combined = [...new Set([...titleClaims, ...descriptionClaims])].sort();
  // Refurbishment and prior use can coexist. Refurbished is the sales category
  // if it is explicit; a sealed refurb box does not establish a factory-new item.
  const observed = combined.includes("refurbished")
    ? "refurbished"
    : combined.length === 1
      ? combined[0]
      : null;
  const contradictory = combined.includes("used") && combined.includes("new");
  return {
    observed,
    titleClaims: [...titleClaims].sort(),
    descriptionClaims: [...descriptionClaims].sort(),
    conflict:
      contradictory || (declared !== "unknown" && observed !== null && declared !== observed),
    independentlyVerified: false,
  };
}
