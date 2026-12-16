// Title-only matcher for the live audit. Passing does not verify inventory,
// condition, product identity at checkout, or the merchant page.
export const auditTargets = [
  "Vivo X200 Pro",
  "iPhone 13 Pro",
  "PlayStation 5",
  "Radeon RX 7700 XT",
  "Samsung Galaxy S24 Ultra",
];

function normalize(title) {
  return title
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll("ı", "i")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

const accessory =
  /\b(?:case|cover|protector|shell|housing|bracket|stand|holder|mount|replacement|dummy|box only|empty box|parts only|shaving|goleni[ae]|etui|hulle|coque|custodia|funda|kilifi?|ekran koruyucu|cam koruyucu|szklo hartowane|obal|sleeve|grip|silicone|skins?|adapter|cable|kablo|charging dock|spare parts|spare part|armband|gift card|stojak)\b/;
const playstationNonConsole =
  /\b(?:controllers?|dualsense|dual sense|joystick|game disc|disc drive|jeu|juego|gra|gr[aey]|spiel|oyun cd|oyun disk|oyunu|steelbook|digital code|download code|download|fifa|fortnite|call of duty|spider man|spiderman|grand theft auto|hogwarts|elden ring)\b/;

export function matchAuditTitle(query, title) {
  if (typeof title !== "string" || !title || title.length > 800) return null;
  const line = normalize(title);
  if (
    !line ||
    accessory.test(line) ||
    /\b(?:for|fur|pour|para|dla|uyumlu|icin)\s+(?:sony\s+)?(?:ps ?5|play ?station ?5|vivo|iphone|galaxy|radeon)\b/.test(
      line,
    )
  )
    return null;
  switch (query) {
    case "Vivo X200 Pro":
      return /\bvivo x ?200 pro\b/.test(line) &&
        !/\bx ?200 (?:ultra|mini|pro (?:max|mini|ultra|plus|s))\b|\bx ?200s\b/.test(line)
        ? "x200_pro"
        : null;
    case "iPhone 13 Pro":
      return /\biphone 13 pro\b/.test(line) &&
        !/\biphone 13 (?:pro max|mini|plus)\b|\b13 pro max\b/.test(line)
        ? "13_pro"
        : null;
    case "Radeon RX 7700 XT":
      return /\b(?:radeon )?rx ?7700 ?xt\b/.test(line) &&
        !/\b(?:desktop pc|gaming pc|pc build|whole pc|cooler only|thermal pad|fan only)\b/.test(
          line,
        )
        ? "rx7700_xt"
        : null;
    case "Samsung Galaxy S24 Ultra":
      return /\b(?:galaxy|samsung(?: galaxy)?) s ?24 ultra\b/.test(line) &&
        !/\bs ?24 (?:plus|fe|ultra (?:mini|plus|pro))\b/.test(line)
        ? "s24_ultra"
        : null;
    case "PlayStation 5": {
      const model = /\b(?:play ?station ?5|ps ?5)\b/;
      if (!model.test(line) || playstationNonConsole.test(line)) return null;
      // A bare console model is valid. Qualifying listings otherwise need a
      // console-specific cue, not merely a game title trailing "PS5".
      if (
        !/^(?:sony )?(?:play ?station ?5|ps ?5)$/.test(line) &&
        !/\b(?:console|konsola|konsol|konsole|cons[oó]la|digital(?: edition)?|disc edition|disk surumu|slim|pro|cfi ?\d{4}[ab]?|825 ?gb|1 ?tb|2 ?tb)\b/.test(
          line,
        )
      )
        return null;
      const slim = /\bslim\b/.test(line);
      const pro = /\bpro\b/.test(line);
      const digital = /\b(?:digital|disc free|discsiz|disksiz)\b/.test(line);
      const disc =
        /\b(?:disc edition|disk edition|disc version|disk surumu|disc drive included)\b/.test(line);
      if ((slim && pro) || (digital && disc)) return null;
      if (pro) return "ps5_pro";
      const edition = digital ? "digital" : disc ? "disc" : "unspecified";
      return `ps5_${slim ? "slim" : "standard"}_${edition}`;
    }
    default:
      return null;
  }
}
