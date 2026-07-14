import Firecrawl from "@mendable/firecrawl-js";
import { detectDefects } from "../defect-detector";
import type { Listing, MarketplaceSource, SourceResult } from "./types";

const SITE_DOMAIN: Record<MarketplaceSource, string> = {
  sahibinden: "sahibinden.com",
  dolap: "dolap.com",
  letgo: "letgo.com",
  gardrops: "gardrops.com",
};

function getClient() {
  const apiKey = process.env.FIRECRAWL_API_KEY;
  if (!apiKey) {
    throw new Error("FIRECRAWL_API_KEY tanımlı değil");
  }
  return new Firecrawl({ apiKey });
}

// Açıklama / başlık içinden en olası TL fiyatını bulur.
// Kapsanan biçimler:
//   12.500 TL, 12,500 ₺, 1250TL, 1.250.000 TL, TL 12.500, ₺12500,
//   "12500 lira", "12.5 bin TL", "15bin", "1,2 milyon", "fiyat: 12500"
function extractPriceTL(...texts: (string | null | undefined)[]): number | null {
  const blob = texts.filter(Boolean).join(" \n ");
  if (!blob) return null;

  // Sayı biçimi: 1.234.567 / 1,234,567 / 1234567 (+ ops. ondalık 12,5 veya 12.5)
  const NUM = String.raw`(\d{1,3}(?:[.,\s]\d{3})+|\d{1,9})(?:[.,](\d{1,2}))?`;
  const CURRENCY_AFTER = String.raw`\s*(tl|try|₺|lira|liraya|liradan)\b`;
  const CURRENCY_BEFORE = String.raw`(?:tl|try|₺)\s*`;
  const MULT = String.raw`\s*(bin|k|milyon|mn|m)?\b`;

  const candidates: number[] = [];

  const pushCandidate = (numStr: string, decStr: string | undefined, mult: string | undefined) => {
    // Binlik ayraçlarını normalize et: 1.234.567 veya 1,234,567 → 1234567
    // Ondalık ile karışmasın diye ayraç grup uzunluğu 3 olduğunda binlik say.
    let intPart = numStr;
    if (/[.,\s]/.test(intPart)) {
      intPart = intPart.replace(/[.,\s]/g, "");
    }
    let value = parseInt(intPart, 10);
    if (!Number.isFinite(value)) return;

    // Ondalık: "12,5 bin" → 12.5
    let floatValue: number = value;
    if (decStr) {
      floatValue = parseFloat(`${intPart}.${decStr}`);
    }

    const m = (mult ?? "").toLowerCase();
    if (m === "bin" || m === "k") floatValue *= 1_000;
    else if (m === "milyon" || m === "mn" || m === "m") floatValue *= 1_000_000;

    value = Math.round(floatValue);
    if (!Number.isFinite(value) || value < 50) return; // "1 TL" gibi gürültüyü ele
    if (value > 500_000_000) return; // saçma büyük sayı
    candidates.push(value);
  };

  // 1) Para birimi sayıdan SONRA: "12.500 TL", "15bin TL", "1,2 milyon ₺"
  const reAfter = new RegExp(`${NUM}${MULT}${CURRENCY_AFTER}`, "gi");
  for (const m of blob.matchAll(reAfter)) {
    pushCandidate(m[1], m[2], m[3]);
  }

  // 2) Para birimi sayıdan ÖNCE: "TL 12.500", "₺12500"
  const reBefore = new RegExp(`${CURRENCY_BEFORE}${NUM}${MULT}`, "gi");
  for (const m of blob.matchAll(reBefore)) {
    pushCandidate(m[1], m[2], m[3]);
  }

  // 3) Çarpanla açık fiyat: "15 bin", "1,2 milyon" (TL yazmasa da)
  const reMult = new RegExp(`${NUM}\\s*(bin|milyon)\\b`, "gi");
  for (const m of blob.matchAll(reMult)) {
    pushCandidate(m[1], m[2], m[3]);
  }

  // 4) "fiyat: 12.500" / "fiyatı 12500" — para birimi yoksa bile
  const reLabeled = new RegExp(
    String.raw`\bfiyat[ıi]?\s*[:=]?\s*${NUM}${MULT}`,
    "gi",
  );
  for (const m of blob.matchAll(reLabeled)) {
    pushCandidate(m[1], m[2], m[3]);
  }

  if (candidates.length === 0) return null;
  // En düşük makul fiyatı seç — 2. el ilanlarda genelde asıl fiyat en küçük
  // ve "5.000.000 görüntülenme" gibi büyük çöp sayıları elenir.
  candidates.sort((a, b) => a - b);
  return candidates[0];
}

// Basit şehir çıkarımı — Türkiye'nin büyük şehirleri açıklamada geçiyorsa.
const CITIES = [
  "İstanbul","Istanbul","Ankara","İzmir","Izmir","Bursa","Antalya","Adana","Konya",
  "Gaziantep","Kayseri","Mersin","Eskişehir","Eskisehir","Diyarbakır","Diyarbakir",
  "Samsun","Denizli","Sakarya","Şanlıurfa","Sanliurfa","Trabzon","Malatya","Erzurum",
  "Van","Balıkesir","Balikesir","Manisa","Kocaeli","Aydın","Aydin","Muğla","Mugla",
  "Tekirdağ","Tekirdag","Hatay","Ordu","Afyon","Elazığ","Elazig",
];
function extractCity(...texts: (string | null | undefined)[]): string | null {
  const blob = texts.filter(Boolean).join(" ");
  for (const c of CITIES) {
    const re = new RegExp(`\\b${c}\\b`, "i");
    if (re.test(blob)) return c;
  }
  return null;
}

// Aksesuar terimleri — kullanıcı bunlardan birini aramadıysa başlığında
// bunlar geçen ilanlar filtrelenir (örn. "iPhone 13" araması → "kılıf" çıkmasın).
const ACCESSORY_TERMS: string[] = [
  "kılıf", "kilif", "kapak",
  "ekran koruyucu", "cam koruyucu", "temperli cam",
  "şarj kablosu", "sarj kablosu", "şarj aleti", "sarj aleti", "adaptör", "adaptor",
  "kulaklık", "kulaklik", "airpods kılıf",
  "stand", "tutucu", "araç tutucu", "arac tutucu",
  "powerbank", "power bank",
  "sticker", "çıkartma", "cikartma",
  "askı", "aski", "askılık",
];

// Sorguyu anlamlı token'lara böl (2+ karakter, aksan/noktalama sadeleştirilmiş).
function tokenize(q: string): string[] {
  const STOP = new Set(["ve", "ile", "icin", "için", "the", "a", "of"]);
  return q
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 2 && !STOP.has(t));
}

type FirecrawlWebResult = {
  url?: string;
  title?: string;
  description?: string;
  markdown?: string;
  metadata?: {
    ogImage?: string;
    "og:image"?: string;
    sourceURL?: string;
  };
  image?: string;
};

function normalizeResults(
  source: MarketplaceSource,
  raw: FirecrawlWebResult[],
  query: string,
): Listing[] {
  const domain = SITE_DOMAIN[source];
  const qTokens = tokenize(query);
  const queryHasAccessory = ACCESSORY_TERMS.some((t) =>
    query.toLowerCase().includes(t),
  );
  return raw
    .map((r, i) => {
      const url = r.url ?? r.metadata?.sourceURL ?? "";
      if (!url || !url.includes(domain)) return null;
      const title = (r.title ?? "").trim();
      const description =
        (r.description ?? r.markdown ?? "").toString().slice(0, 800).trim();
      if (!title && !description) return null;
      const haystack = `${title} ${description}`.toLowerCase();
      // Relevance: en az bir anlamlı token başlık+açıklamada geçmeli;
      // birden fazla token varsa çoğunluğu tutmalı.
      if (qTokens.length > 0) {
        const hits = qTokens.filter((t) => haystack.includes(t)).length;
        const needed = qTokens.length <= 2 ? qTokens.length : Math.ceil(qTokens.length * 0.6);
        if (hits < needed) return null;
      }
      // Aksesuar filtresi: kullanıcı "kılıf" gibi aksesuar aramıyorsa
      // başlıkta aksesuar geçen ilanları ele.
      if (!queryHasAccessory) {
        const titleLower = title.toLowerCase();
        if (ACCESSORY_TERMS.some((t) => titleLower.includes(t))) return null;
      }
      const priceTL = extractPriceTL(title, description, r.markdown);
      const city = extractCity(title, description);
      const image =
        r.image ??
        r.metadata?.ogImage ??
        r.metadata?.["og:image"] ??
        null;
      const defect = detectDefects(`${title}\n${description}`);
      const listing: Listing = {
        id: `${source}-${i}-${url}`,
        source,
        title: title || "(başlık yok)",
        priceTL,
        city,
        imageUrl: image,
        url,
        description,
        hasDefect: defect.hasDefect,
        matchedDefectTerms: defect.matchedTerms,
        hasWarning: defect.hasWarning,
        matchedWarningTerms: defect.warningTerms,
      };
      return listing;
    })
    .filter((x): x is Listing => x !== null);
}

function extractWeb(res: unknown): FirecrawlWebResult[] {
  const anyRes = res as {
    web?: FirecrawlWebResult[];
    data?: FirecrawlWebResult[] | { web?: FirecrawlWebResult[] };
  };
  return (
    anyRes.web ??
    (Array.isArray(anyRes.data) ? anyRes.data : anyRes.data?.web ?? [])
  );
}

async function searchOneSource(
  source: MarketplaceSource,
  query: string,
  limit: number,
): Promise<SourceResult> {
  const domain = SITE_DOMAIN[source];
  const firecrawl = getClient();

  // Kaynak başına birden çok sorgu varyantı çalıştır, URL bazında dedup et.
  // Varyantlar farklı SERP sonuçları döner → dedup sonrası net ilan sayısı büyür.
  const variants = [
    `site:${domain} "${query}"`,
    `site:${domain} ${query} ikinci el`,
    `site:${domain} ${query} satılık`,
    `site:${domain} ${query} fiyat`,
    `site:${domain} ${query} TL`,
    `site:${domain} ${query} temiz`,
  ];
  const perVariant = Math.max(10, Math.ceil(limit * 0.6));

  const errors: string[] = [];
  const settled = await Promise.allSettled(
    variants.map((q) =>
      firecrawl.search(q, { limit: perVariant, sources: ["web"] } as never),
    ),
  );

  const raw: FirecrawlWebResult[] = [];
  for (const s of settled) {
    if (s.status === "fulfilled") {
      raw.push(...extractWeb(s.value));
    } else {
      const msg = s.reason instanceof Error ? s.reason.message : String(s.reason);
      errors.push(msg);
    }
  }

  // URL bazında dedup
  const seen = new Set<string>();
  const deduped: FirecrawlWebResult[] = [];
  for (const r of raw) {
    const url = r.url ?? r.metadata?.sourceURL ?? "";
    if (!url || seen.has(url)) continue;
    seen.add(url);
    deduped.push(r);
  }

  // Fiyatlı ilanları öne al ki limit dolarken fiyatsızlar fiyatlıları dışarı atmasın.
  const normalized = normalizeResults(source, deduped, query);
  normalized.sort((a, b) => {
    const ap = a.priceTL !== null ? 0 : 1;
    const bp = b.priceTL !== null ? 0 : 1;
    return ap - bp;
  });
  const listings = normalized.slice(0, limit);

  if (listings.length === 0 && errors.length > 0) {
    console.error(`[marketplace:${source}] tüm varyantlar başarısız:`, errors[0]);
    return { source, listings: [], error: errors[0] };
  }
  return { source, listings };
}

export async function searchAllMarketplaces(
  query: string,
  sources: MarketplaceSource[],
  limitPerSource: number,
): Promise<SourceResult[]> {
  const jobs = sources.map((s) => searchOneSource(s, query, limitPerSource));
  const settled = await Promise.allSettled(jobs);
  return settled.map((s, i) => {
    if (s.status === "fulfilled") return s.value;
    return {
      source: sources[i],
      listings: [],
      error: s.reason instanceof Error ? s.reason.message : String(s.reason),
    };
  });
}
