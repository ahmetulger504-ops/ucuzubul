import type { DefectSeverity } from "../types.js";

export interface DefectRule {
  term: string;
  severity: DefectSeverity;
  /** Optional suffix disallow pattern (e.g. privative -sız/-siz/-suz/-süz). */
  allowPrivativeSuffix?: boolean;
}

export const DEFECT_RULES: readonly DefectRule[] = [
  // Critical defects (non-functional, parts-only, counterfeit, lock/IMEI)
  { term: "çalışmıyor", severity: "critical" },
  { term: "arızalı", severity: "critical" },
  { term: "arıza", severity: "critical" },
  { term: "kırık", severity: "critical" },
  { term: "parça için", severity: "critical" },
  { term: "parça niyetine", severity: "critical" },
  { term: "hurda", severity: "critical" },
  { term: "anakart arızalı", severity: "critical" },
  { term: "sıvı temas", severity: "critical" },
  { term: "su kaçmış", severity: "critical" },
  { term: "imei kapandı", severity: "critical" },
  { term: "imei kayıtlı değil", severity: "critical" },
  { term: "kayıtsız", severity: "critical" },
  { term: "icloud kilitli", severity: "critical" },
  { term: "bypass", severity: "critical" },
  { term: "orijinal değil", severity: "critical" },
  { term: "orjinal değil", severity: "critical" },
  { term: "replika", severity: "critical" },
  { term: "çakma", severity: "critical" },

  // Major defects (repairs, screen/battery failures, structural damage)
  { term: "çatlak", severity: "major" },
  { term: "sorunlu", severity: "major" },
  { term: "sorun var", severity: "major" },
  { term: "hasarlı", severity: "major" },
  { term: "hasar var", severity: "major" },
  { term: "hasar", severity: "major" },
  { term: "ekran değişen", severity: "major" },
  { term: "ekran değişti", severity: "major" },
  { term: "ekran yanığı", severity: "major" },
  { term: "ghost screen", severity: "major" },
  { term: "ölü piksel", severity: "major" },
  { term: "batarya değişen", severity: "major" },
  { term: "batarya değişti", severity: "major" },
  { term: "batarya şişmiş", severity: "major" },
  { term: "pil şişmiş", severity: "major" },
  { term: "tamir görmüş", severity: "major" },
  { term: "tamir edilmiş", severity: "major" },
  { term: "işlem görmüş", severity: "major" },
  { term: "touch id çalışmıyor", severity: "major" },
  { term: "face id çalışmıyor", severity: "major" },
  { term: "defolu", severity: "major" },
  { term: "defo", severity: "major" },
  { term: "yırtık", severity: "major" },
  { term: "sökük", severity: "major" },
  { term: "söküklü", severity: "major" },
  { term: "dikişi açık", severity: "major" },
  { term: "yamuk", severity: "major" },
  { term: "eğri", severity: "major" },
  { term: "eksik", severity: "major" },
  { term: "eksiği var", severity: "major" },

  // Minor cosmetic defects
  { term: "çizik", severity: "minor" },
  { term: "çizikli", severity: "minor" },
  { term: "lekeli", severity: "minor" },
  { term: "leke var", severity: "minor" },
  { term: "leke", severity: "minor" },
  { term: "solmuş", severity: "minor" },
  { term: "boya atmış", severity: "minor" },
  { term: "ezik", severity: "minor" },
  { term: "göçük", severity: "minor" },
  { term: "kullanılmış hali belli", severity: "minor" },
  { term: "yıpranmış", severity: "minor" },
] as const;

export const WARNING_KEYWORDS: readonly string[] = [
  "kutusuz",
  "aksesuarsız",
  "faturasız",
  "garantisiz",
  "kutusu yok",
  "faturası yok",
  "aksesuarları yok",
  "şarj aleti yok",
  "garantisi bitti",
] as const;

export const MINT_CONDITION_TERMS: readonly string[] = [
  "sıfır ayarında",
  "sıfır gibi",
  "kusursuz",
  "tertemiz",
  "çiziksiz",
  "hatasız",
  "arızasız",
  "sorunsuz",
  "lekesiz",
  "hasarsız",
  "eksiksiz",
  "tamirsiz",
  "değişensiz",
  "jelatinli",
  "açılmamış",
] as const;
