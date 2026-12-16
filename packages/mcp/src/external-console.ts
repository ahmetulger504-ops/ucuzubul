type ConsoleFamily = "original" | "slim" | "pro";
type DiscFormat = "disc" | "digital";

const chassis = /\bcfi[\s-]*(1[012]\d{2}|2[01]\d{2}|7[01]\d{2})\s*([ab])?\b/gu;
function tidy(s: string) {
  return s.normalize("NFKD").toLowerCase().replace(/ı/g, "i").replace(/\p{M}/gu, "");
}

export function ps5EditionEvidence(title: string, description: string) {
  const titleText = tidy(title);
  const family = new Set<ConsoleFamily>();
  const format = new Set<DiscFormat>();
  const codes = new Set<string>();
  const listedTitles = titleText
    .replace(/\bplay\s*station\s*5\b/g, "ps5")
    .replace(/[^\p{L}\d]+/gu, " ");
  if (/\bps\s*5\s*(?:slim|ince kasa)\b/u.test(listedTitles)) family.add("slim");
  if (/\bps\s*5\s*pro\b/u.test(listedTitles)) family.add("pro");
  if (/\bps\s*5\s*(?:original|fat|kalin kasa)\b/u.test(listedTitles)) family.add("original");
  for (const field of [titleText, tidy(description)]) {
    for (const hit of field.matchAll(chassis)) {
      const prefix = field.slice(Math.max(0, hit.index - 16), hit.index);
      if (/\b(?:not|kein|nicht|uyumlu|for|fur)\s+$/u.test(prefix)) continue;
      const number = hit[1];
      const suffix = hit[2];
      codes.add(`CFI-${number}${suffix?.toUpperCase() ?? ""}`);
      family.add(number.startsWith("1") ? "original" : number.startsWith("2") ? "slim" : "pro");
      if (number.startsWith("1") || number.startsWith("2")) {
        if (suffix === "a") format.add("disc");
        if (suffix === "b") format.add("digital");
      }
    }
  }
  for (const clause of [titleText, tidy(description)].flatMap((field) =>
    field.split(/[.;!?\n]+/u),
  )) {
    // Limit prose to explicit formats; a reference to discs/games alone is not evidence.
    for (const [value, pattern] of [
      [
        "digital",
        /\b(?:digital edition|dijital(?: surum)?|disksiz|ohne (?:disc[- ]?)?laufwerk|sans lecteur|sin lector)\b/gu,
      ],
      [
        "disc",
        /\b(?:disc edition|disk edition|diskli|cdli|mit (?:disc[- ]?)?laufwerk|avec lecteur|con lector)\b/gu,
      ],
    ] as const) {
      for (const hit of clause.matchAll(pattern)) {
        const before = clause.slice(Math.max(0, hit.index - 20), hit.index);
        const after = clause.slice(hit.index + hit[0].length);
        if (
          !/\b(?:no|not|kein|nicht|non)\s+(?:a |the )?$/u.test(before) &&
          !/^\s+(?:degil|olmayan|ausgeschlossen)\b/u.test(after)
        )
          format.add(value);
      }
    }
  }
  const distinctModels = new Set([...codes].map((code) => code.replace(/[AB]$/, "")));
  const knownFamily = family.size === 1 ? [...family][0] : null;
  const knownDrive = format.size === 1 ? [...format][0] : null;
  return {
    codes: [...codes].sort(),
    family: knownFamily,
    drive: knownDrive,
    variant: knownFamily && knownDrive ? `${knownFamily}_${knownDrive}` : null,
    conflicting: family.size > 1 || format.size > 1 || distinctModels.size > 1,
  };
}
