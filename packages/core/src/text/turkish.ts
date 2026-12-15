/**
 * Lowercases text using Turkish locale rules and removes combining dot artifacts
 * produced when upper/lowercasing dotted/dotless I.
 */
export function trLower(text: string): string {
  return text.toLocaleLowerCase("tr-TR").replace(/\u0307/g, "");
}

/**
 * Folds Turkish characters (ç, ğ, ı, ö, ş, ü) to ASCII equivalents after Turkish lowercasing.
 */
export function foldTurkish(text: string): string {
  return trLower(text)
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ş/g, "s")
    .replace(/ü/g, "u")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Checks whether a phrase appears as a standalone token/phrase using Unicode letter/digit boundaries.
 * Matches both Turkish-exact and ASCII-folded variants.
 */
export function hasTurkishPhrase(haystack: string, phrase: string): boolean {
  const trHay = trLower(haystack);
  const trPhrase = trLower(phrase).trim();
  if (!trPhrase) return false;

  const exactRe = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegExp(trPhrase)}(?![\\p{L}\\p{N}])`, "u");
  if (exactRe.test(trHay)) return true;

  const foldedHay = foldTurkish(haystack);
  const foldedPhrase = foldTurkish(phrase).trim();
  const foldedRe = new RegExp(
    `(?<![\\p{L}\\p{N}])${escapeRegExp(foldedPhrase)}(?![\\p{L}\\p{N}])`,
    "u",
  );
  return foldedRe.test(foldedHay);
}

const STOP_WORDS = new Set([
  "ve",
  "ile",
  "icin",
  "için",
  "da",
  "de",
  "the",
  "a",
  "an",
  "of",
  "for",
]);

/**
 * Tokenizes a product query into normalized Turkish-lowercased tokens.
 */
export function tokenizeTurkish(query: string): string[] {
  return trLower(query)
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => (t.length >= 2 || /^\d$/.test(t)) && !STOP_WORDS.has(t));
}

const TURKISH_PROVINCES: readonly string[] = [
  "Adana",
  "Adıyaman",
  "Afyonkarahisar",
  "Afyon",
  "Ağrı",
  "Aksaray",
  "Amasya",
  "Ankara",
  "Antalya",
  "Ardahan",
  "Artvin",
  "Aydın",
  "Balıkesir",
  "Bartın",
  "Batman",
  "Bayburt",
  "Bilecik",
  "Bingöl",
  "Bitlis",
  "Bolu",
  "Burdur",
  "Bursa",
  "Çanakkale",
  "Çankırı",
  "Çorum",
  "Denizli",
  "Diyarbakır",
  "Düzce",
  "Edirne",
  "Elazığ",
  "Erzincan",
  "Erzurum",
  "Eskişehir",
  "Gaziantep",
  "Giresun",
  "Gümüşhane",
  "Hakkari",
  "Hatay",
  "Iğdır",
  "Isparta",
  "İstanbul",
  "İzmir",
  "Kahramanmaraş",
  "Karabük",
  "Karaman",
  "Kars",
  "Kastamonu",
  "Kayseri",
  "Kırıkkale",
  "Kırklareli",
  "Kırşehir",
  "Kilis",
  "Kocaeli",
  "Konya",
  "Kütahya",
  "Malatya",
  "Manisa",
  "Mardin",
  "Mersin",
  "Muğla",
  "Muş",
  "Nevşehir",
  "Niğde",
  "Ordu",
  "Osmaniye",
  "Rize",
  "Sakarya",
  "Samsun",
  "Şanlıurfa",
  "Siirt",
  "Sinop",
  "Sivas",
  "Şırnak",
  "Tekirdağ",
  "Tokat",
  "Trabzon",
  "Tunceli",
  "Uşak",
  "Van",
  "Yalova",
  "Yozgat",
  "Zonguldak",
];

const PROVINCE_INDEX = TURKISH_PROVINCES.map((canonical) => ({
  canonical: canonical === "Afyon" ? "Afyonkarahisar" : canonical,
  folded: foldTurkish(canonical),
  regex: new RegExp(
    `(?<![\\p{L}\\p{N}])${escapeRegExp(foldTurkish(canonical))}(?![\\p{L}\\p{N}])`,
    "u",
  ),
}));

/**
 * Extracts a canonical Turkish province name from text snippets, supporting both
 * Turkish diacritics and ASCII-folded spellings (fixing JS `\b` non-ASCII failures).
 */
export function extractCity(...texts: (string | null | undefined)[]): string | null {
  const blob = texts.filter(Boolean).join(" ");
  if (!blob) return null;
  const foldedBlob = foldTurkish(blob);
  for (const entry of PROVINCE_INDEX) {
    if (entry.regex.test(foldedBlob)) {
      return entry.canonical;
    }
  }
  return null;
}
