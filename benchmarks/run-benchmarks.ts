import { performance } from "node:perf_hooks";
import {
  MarketplaceSearchEngine,
  detectDefects,
  extractPriceTL,
  normalizeSearchDocument,
  type RawSearchDocument,
  type SearchProvider,
} from "@ucuzubul/core";

interface PriceCase {
  title: string;
  description: string;
  expectedTL: number | null;
}

interface DefectCase {
  text: string;
  expectedHasDefect: boolean;
}

const PRICE_CORPUS: PriceCase[] = [
  {
    title: "iPhone 13 128 GB 24.500 TL",
    description: "75 TL kargo, 200 TL kılıf hediye",
    expectedTL: 24500,
  },
  { title: "PS5 Slim 1 TB 4K", description: "Fiyatı: 19.500", expectedTL: 19500 },
  { title: "MacBook Air M2 256 GB", description: "Temiz 32,5 bin TL", expectedTL: 32500 },
  { title: "RTX 4060 8 GB", description: "500 TL indirim yaptım 11.000 TL", expectedTL: 11000 },
  {
    title: "Dyson V15",
    description: "Aylık 1.400 TL taksit veya peşin 21.000 TL",
    expectedTL: 21000,
  },
  { title: "AirPods Pro 2", description: "₺6.750 elden teslim", expectedTL: 6750 },
  { title: "Nikon D5600", description: "Sadece kargo 90 TL alıcı öder", expectedTL: null },
  { title: "iPad Air 5", description: "15.250 lira sıfır ayarında", expectedTL: 15250 },
];

const DEFECT_CORPUS: DefectCase[] = [
  { text: "Kutulu faturalı eksiksiz çiziksiz arızasız tertemiz", expectedHasDefect: false },
  { text: "Tamir görmemiş, ekran değişmedi, hiçbir kusuru yok", expectedHasDefect: false },
  { text: "Çizik yok, leke yok, kasa tertemiz", expectedHasDefect: false },
  { text: "Ekran değişen, Face ID çalışmıyor", expectedHasDefect: true },
  { text: "Çizik yok ama arka cam çatlak", expectedHasDefect: true },
  { text: "Batarya şişmiş, arada kapanıyor arızalı", expectedHasDefect: true },
  { text: "Sadece parça için satılık anakart arızalı", expectedHasDefect: true },
  { text: "Köşesinde ufak çizik mevcut, sorunsuz çalışıyor", expectedHasDefect: true },
];

async function runBenchmarks() {
  // 1. Price Extraction Accuracy
  let priceCorrect = 0;
  for (const tc of PRICE_CORPUS) {
    const actual = extractPriceTL(tc.title, tc.description);
    if (actual === tc.expectedTL) priceCorrect += 1;
  }

  // 2. Defect Detection F1 on Evaluation Corpus
  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  for (const dc of DEFECT_CORPUS) {
    const predicted = detectDefects(dc.text).hasDefect;
    if (predicted && dc.expectedHasDefect) tp += 1;
    else if (predicted && !dc.expectedHasDefect) fp += 1;
    else if (!predicted && dc.expectedHasDefect) fn += 1;
    else tn += 1;
  }
  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;

  // 3. Normalization Pipeline Throughput
  const sampleDoc: RawSearchDocument = {
    url: "https://www.sahibinden.com/ilan/iphone-13-128gb-bench/detay?utm_source=test",
    title: "iPhone 13 128 GB Çiziksiz 23.500 TL",
    description: "İstanbul Kadıköy kutulu faturalı arızasız.",
  };
  const iterations = 2000;
  const t0 = performance.now();
  for (let i = 0; i < iterations; i += 1) {
    normalizeSearchDocument(sampleDoc, {
      source: "sahibinden",
      domain: "sahibinden.com",
      query: "iPhone 13",
    });
  }
  const normMs = performance.now() - t0;
  const docsPerSec = Math.round((iterations / Math.max(1, normMs)) * 1000);

  // 4. Deterministic Search Call Reduction Simulation
  let providerCalls = 0;
  const simProvider: SearchProvider = {
    name: "benchmark-sim",
    async search({ query }) {
      providerCalls += 1;
      const domain = /site:([^\s]+)/.exec(query)?.[1] ?? "sahibinden.com";
      const makeUrl = (i: number) => {
        if (domain.includes("sahibinden")) return `https://www.sahibinden.com/ilan/ps5-${i}/detay`;
        if (domain.includes("dolap")) return `https://dolap.com/urun/ps5-${i}`;
        if (domain.includes("letgo")) return `https://www.letgo.com/item/ps5-iid-${i}`;
        return `https://www.gardrops.com/kadin/ps5-${i}`;
      };
      return [1, 2, 3, 4].map((i) => ({
        url: makeUrl(i),
        title: `PlayStation 5 Slim ${19000 + i * 300} TL`,
        description: "İstanbul temiz arızasız.",
      }));
    },
  };

  const engine = new MarketplaceSearchEngine({ provider: simProvider });
  const firstRun = await engine.search({ query: "PlayStation 5 Slim", limitPerSource: 20 });
  const cachedRun = await engine.search({ query: "PlayStation 5 Slim", limitPerSource: 20 });

  const report = {
    note: "Offline deterministic evaluation harness; not live marketplace traffic.",
    priceExtraction: {
      corpusSize: PRICE_CORPUS.length,
      exactMatches: priceCorrect,
      accuracy: Number((priceCorrect / PRICE_CORPUS.length).toFixed(3)),
    },
    defectDetection: {
      corpusSize: DEFECT_CORPUS.length,
      tp,
      fp,
      fn,
      tn,
      precision: Number(precision.toFixed(3)),
      recall: Number(recall.toFixed(3)),
      f1: Number(f1.toFixed(3)),
    },
    normalizationThroughput: {
      documentsProcessed: iterations,
      elapsedMs: Number(normMs.toFixed(2)),
      docsPerSec,
    },
    apiCostSimulation: {
      legacyCallsPerSearch: firstRun.telemetry?.estimatedLegacyApiCalls ?? 24,
      coldSearchCalls: providerCalls,
      warmCachedSearchCalls: cachedRun.telemetry?.totalApiCalls ?? 0,
      coldCallReductionPercent: Number((((24 - providerCalls) / 24) * 100).toFixed(1)),
    },
  };

  console.log(JSON.stringify(report, null, 2));
}

runBenchmarks().catch((err) => {
  console.error(err);
  process.exit(1);
});
