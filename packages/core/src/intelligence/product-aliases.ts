const CONCEPTS = [
  [
    "headphones",
    ["headphones", "kulaklık", "kopfhörer", "casque audio", "auriculares", "cuffie", "koptelefoon"],
  ],
  [
    "smartphone",
    [
      "smartphone",
      "akıllı telefon",
      "mobiltelefon",
      "téléphone portable",
      "teléfono móvil",
      "telefono cellulare",
      "mobiele telefoon",
    ],
  ],
  [
    "laptop",
    [
      "laptop",
      "dizüstü bilgisayar",
      "ordinateur portable",
      "ordenador portátil",
      "computer portatile",
    ],
  ],
  [
    "camera",
    [
      "camera",
      "fotoğraf makinesi",
      "fotokamera",
      "appareil photo",
      "cámara de fotos",
      "fotocamera",
      "fototoestel",
    ],
  ],
  [
    "washingmachine",
    [
      "washing machine",
      "çamaşır makinesi",
      "waschmaschine",
      "machine à laver",
      "lavadora",
      "lavatrice",
      "wasmachine",
    ],
  ],
] as const;

const escaped = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const replacements = CONCEPTS.flatMap(([key, names]) => names.map((name) => ({ name, key }))).sort(
  (a, b) => b.name.length - a.name.length,
);
const keys = new Map<string, string>(replacements.map(({ name, key }) => [name, key]));
const conceptPattern = new RegExp(
  "(?<![\\p{L}\\p{N}])(?:" +
    replacements.map(({ name }) => escaped(name)).join("|") +
    ")(?![\\p{L}\\p{N}])",
  "gu",
);

/** Controlled category aliases; product identifiers and numbers remain unchanged. */
export function canonicalProductTerms(text: string): string {
  return text
    .normalize("NFC")
    .toLocaleLowerCase("tr")
    .replace(conceptPattern, (match) => keys.get(match) ?? match);
}
