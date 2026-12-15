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
  [
    "gameconsole",
    [
      "game console",
      "oyun konsolu",
      "spielkonsole",
      "console de jeux",
      "consola de videojuegos",
      "videogameconsole",
    ],
  ],
  [
    "graphicscard",
    [
      "graphics card",
      "ekran kartı",
      "grafikkarte",
      "carte graphique",
      "tarjeta gráfica",
      "scheda video",
      "videokaart",
    ],
  ],
  [
    "robotvacuum",
    [
      "robot vacuum",
      "robot süpürge",
      "saugroboter",
      "aspirateur robot",
      "robot aspirador",
      "robot aspirapolvere",
      "robotstofzuiger",
    ],
  ],
] as const;

const escaped = (str: string) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const replacements = CONCEPTS.flatMap(([key, names]) => names.map((name) => ({ name, key }))).sort(
  (a, b) => b.name.length - a.name.length,
);
const aliasKey = (text: string) =>
  text
    .toLowerCase()
    .replace(/[iİı]/gu, "i")
    .replace(/\u0307/gu, "")
    .replace(/[^\S\r\n]+/gu, " ");
const keys = new Map<string, string>(replacements.map(({ name, key }) => [aliasKey(name), key]));
const conceptPattern = new RegExp(
  "(?<![\\p{L}\\p{N}])(?:" +
    replacements
      .map(({ name }) => escaped(name).replace(/[iı]/gu, "[iIİı]").replace(/ /g, "[^\\S\\r\\n]+"))
      .join("|") +
    ")(?![\\p{L}\\p{N}])",
  "giu",
);

/** Controlled category aliases; product identifiers and numbers remain unchanged. */
export function canonicalProductTerms(text: string): string {
  return text
    .normalize("NFC")
    .replace(conceptPattern, (match) => keys.get(aliasKey(match)) ?? match)
    .toLocaleLowerCase("tr");
}
