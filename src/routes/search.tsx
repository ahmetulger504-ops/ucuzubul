import {
  forgetLocalProductFeed,
  ingestLocalProductFeed,
  rememberLocalProductFeed,
  restoreLocalProductFeed,
} from "@/lib/local-feed-storage";
import {
  parseProductFeed,
  PRODUCT_FEED_FORMATS,
  PRODUCT_FEED_MAX_LENGTH,
} from "@ucuzubul/core/product-feed";
import { lookupFranceFuel } from "@/lib/fr-fuel.functions";
import { lookupOpenPrices } from "@/lib/open-prices.functions";
import { translateListing } from "@/lib/listing-translation.functions";
import { LanguagePicker } from "@/lib/i18n";
import { useUiLanguage } from "@/lib/i18n-context";
import {
  REGIONS,
  regionSources,
  regionalPrice,
  isRegion,
  type Region,
} from "@ucuzubul/core/regions";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import { useEffect, useMemo, useState } from "react";
import { searchMarketplaces } from "@/lib/marketplace-search.functions";
import { useExclusionKeywords } from "@/lib/use-exclusion-keywords";
import { getReferenceRates } from "@/lib/exchange-rates.functions";
import {
  DISPLAY_CURRENCIES,
  isDisplayCurrency,
  convertReferencePrice,
  type DisplayCurrency,
  type RateSnapshot,
} from "@/lib/exchange-rates";
import { ManualSearch } from "@/components/manual-search";
import { SearchAutocomplete } from "@/components/search-autocomplete";
import { useSearchHistory } from "@/lib/use-search-history";
import {
  SOURCE_LABEL,
  type Listing,
  type MarketplaceSource,
  type SearchResponse,
} from "@/lib/marketplace/types";

const searchSchema = z.object({
  archive: fallback(z.number(), 0).optional(),
  country: fallback(z.enum(["TR", "DE", "FR", "ES", "IT", "NL", "GB", "US"]), "TR").default("TR"),
  q: fallback(z.string(), "").default(""),
  sources: fallback(z.string(), "sahibinden,dolap,letgo,gardrops").default(
    "sahibinden,dolap,letgo,gardrops",
  ),
  mode: fallback(z.string(), "safe").default("safe"), // "safe" | "all"
  sort: fallback(z.string(), "cheap").default("cheap"), // "cheap" | "expensive"
  min: fallback(z.number(), 0).default(0),
  max: fallback(z.number(), 0).default(0),
  city: fallback(z.string(), "").default(""),
  priced: fallback(z.number(), 0).default(0), // 1 = fiyatsızları gizle
});

export const Route = createFileRoute("/search")({
  validateSearch: zodValidator(searchSchema),
  component: SearchPage,
  head: ({ match }) => {
    const q = (match.search as { q?: string } | undefined)?.q?.toString() ?? "";
    const title = q ? `${q} — 2. el arama sonuçları · UcuzuBul` : "Arama · UcuzuBul";
    return {
      meta: [
        { title },
        {
          name: "description",
          content: q
            ? `${q} için bölgesel pazaryerlerinde 2. el ilanlar.`
            : "2. el pazaryerlerinde ürün arama.",
        },
      ],
    };
  },
});

function parseSources(csv: string, available: MarketplaceSource[]): MarketplaceSource[] {
  const set = new Set(
    csv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  const selected = available.filter((s) => set.has(s));
  return selected.length ? selected : available;
}

function SearchPage() {
  const { t, pick, regionName, language } = useUiLanguage();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/search" });
  const country: Region = isRegion(search.country) ? search.country : "TR";
  const [displayCurrency, setDisplayCurrency] = useState<DisplayCurrency | "">("");
  const fxFn = useServerFn(getReferenceRates);
  const convert = displayCurrency !== "" && displayCurrency !== REGIONS[country].currency;
  const rates = useQuery({
    queryKey: ["reference-exchange-rates"],
    queryFn: () => fxFn(),
    enabled: convert,
    staleTime: 3_600_000,
    retry: false,
  });
  const ALL_SOURCES = regionSources(country);
  const sources = parseSources(search.sources, ALL_SOURCES);
  const query = search.q.trim();
  const archive = search.archive === 1;
  const [filtersOpen, setFiltersOpen] = useState(false);

  useEffect(() => {
    const label = language === "en" ? "Search results" : "Arama sonuçları";
    document.title = query ? `${query} · ${label} · UcuzuBul` : `${label} · UcuzuBul`;
  }, [language, query]);
  const {
    keywords: exclusions,
    add: addExclusion,
    remove: removeExclusion,
    clear: clearExclusions,
  } = useExclusionKeywords();
  const [exclusionInput, setExclusionInput] = useState("");
  const [headerQ, setHeaderQ] = useState(query);
  useEffect(() => setHeaderQ(query), [query]);
  const { push: pushHistory } = useSearchHistory();

  useEffect(() => {
    if (query.length >= 2 && query.length <= 120) pushHistory(query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const searchFn = useServerFn(searchMarketplaces);

  const { data, isFetching, isError, refetch } = useQuery<SearchResponse>({
    queryKey: ["marketplace-search", query, country, sources.join(","), archive],
    enabled: query.length >= 2 && query.length <= 120 && sources.length > 0,
    staleTime: 60_000,
    queryFn: () =>
      searchFn({
        data: { query, country, sources, limitPerSource: 25, archive },
      }),
  });

  const manual =
    data?.status === "unavailable" &&
    data.results.every(
      (r) =>
        r.errorCode === "MISSING_CREDENTIALS" ||
        (data.telemetry?.configuredProvider === "keyless_fallback" &&
          r.errorCode === "BLOCKED_URL"),
    );
  const allListings: Listing[] = useMemo(() => {
    if (!data) return [];
    return data.results.flatMap((r) => r.listings);
  }, [data]);

  const filtered: Listing[] = useMemo(() => {
    let list = allListings;
    if (search.mode === "safe") {
      list = list.filter((l) => !l.hasDefect);
    }
    if (search.priced === 1) {
      list = list.filter((l) => regionalPrice(l, country) !== null);
    }
    if (exclusions.length > 0) {
      list = list.filter((l) => {
        const hay = `${l.title} ${l.description}`.toLowerCase();
        return !exclusions.some((k) => hay.includes(k));
      });
    }
    if (search.min > 0) {
      list = list.filter((l) => (regionalPrice(l, country) ?? -1) >= search.min);
    }
    if (search.max > 0) {
      list = list.filter((l) => (regionalPrice(l, country) ?? Infinity) <= search.max);
    }
    if (country === "TR" && search.city.trim()) {
      const c = search.city.trim().toLocaleLowerCase("tr-TR");
      list = list.filter((l) => (l.city ?? "").toLocaleLowerCase("tr-TR").includes(c));
    }
    if (search.sort === "cheap") {
      list = [...list].sort(
        (a, b) =>
          (regionalPrice(a, country) ?? Number.POSITIVE_INFINITY) -
          (regionalPrice(b, country) ?? Number.POSITIVE_INFINITY),
      );
    } else if (search.sort === "expensive") {
      list = [...list].sort(
        (a, b) =>
          (regionalPrice(b, country) ?? Number.NEGATIVE_INFINITY) -
          (regionalPrice(a, country) ?? Number.NEGATIVE_INFINITY),
      );
    }
    return list;
  }, [
    allListings,
    exclusions,
    search.mode,
    search.priced,
    search.min,
    search.max,
    search.city,
    search.sort,
    country,
  ]);

  const stats = useMemo(() => {
    const total = allListings.length;
    const clean = allListings.filter((l) => !l.hasDefect).length;
    const priced = allListings.filter((l) => regionalPrice(l, country) !== null).length;
    return { total, clean, priced };
  }, [allListings, country]);

  const updateSearch = (patch: Record<string, unknown>) =>
    navigate({
      search: (prev: Record<string, unknown>) => ({ ...prev, ...patch }),
    });

  const toggleSource = (s: MarketplaceSource) => {
    const next = sources.includes(s) ? sources.filter((x) => x !== s) : [...sources, s];
    updateSearch({
      sources: (next.length ? next : ALL_SOURCES).join(","),
    });
  };

  const perSourceCount = useMemo(() => {
    const map: Record<string, number> = {};
    for (const l of allListings) map[l.source] = (map[l.source] ?? 0) + 1;
    return map;
  }, [allListings]);

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-4 sm:flex-nowrap sm:gap-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2">
            <span
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-base font-bold"
              style={{
                background: "var(--color-brand)",
                color: "var(--color-brand-foreground)",
              }}
            >
              U
            </span>
            <span className="font-bold tracking-tight">UcuzuBul</span>
          </Link>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const val = headerQ.trim();
              if (val.length >= 2) {
                pushHistory(val);
                updateSearch({ q: val });
              }
            }}
            className="order-last flex w-full min-w-0 items-center gap-1 rounded-xl border border-border bg-background pr-1 sm:order-none sm:ml-auto sm:max-w-xl sm:flex-1"
          >
            <SearchAutocomplete
              value={headerQ}
              onChange={setHeaderQ}
              onSubmit={(v) => {
                const val = v.trim();
                if (val.length >= 2) {
                  pushHistory(val);
                  updateSearch({ q: val });
                }
              }}
              placeholder={t("Ürün ara...")}
              containerClassName="min-w-0 flex-1"
              inputClassName="w-full rounded-xl bg-transparent px-4 py-2 text-sm outline-none"
            />
            <button
              type="submit"
              className="rounded-lg px-4 py-1.5 text-sm font-semibold"
              style={{
                background: "var(--color-brand)",
                color: "var(--color-brand-foreground)",
              }}
            >
              {t("Ara")}
            </button>
          </form>
          <Link to="/workspace" className="ml-auto text-sm font-semibold hover:underline sm:ml-0">
            {pick("Alışveriş alanı", "Workspace")}
          </Link>
          <LanguagePicker />
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl grid-cols-[minmax(0,1fr)] gap-4 px-4 py-4 sm:px-6 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-6 lg:py-6">
        {/* Filters */}
        <button
          type="button"
          aria-expanded={filtersOpen}
          aria-controls="search-filters"
          onClick={() => setFiltersOpen(!filtersOpen)}
          className="flex items-center justify-between rounded-xl border bg-card px-4 py-3 text-sm font-semibold lg:hidden"
        >
          <span>
            {filtersOpen ? pick("Filtreleri kapat", "Close filters") : pick("Filtreler", "Filters")}{" "}
            · {regionName(country, REGIONS[country].label)}
          </span>
          <span aria-hidden>{filtersOpen ? "−" : "+"}</span>
        </button>
        <aside
          id="search-filters"
          className={`${filtersOpen ? "block" : "hidden"} space-y-4 lg:block lg:sticky lg:top-6 lg:self-start`}
        >
          {!manual && (
            <FilterCard title={t("Doğrulama modu")}>
              <label className="flex items-start gap-2 rounded-lg p-2 hover:bg-muted">
                <input
                  type="radio"
                  name="mode"
                  checked={search.mode === "safe"}
                  onChange={() => updateSearch({ mode: "safe" })}
                  className="mt-1"
                />
                <div>
                  <div className="text-sm font-medium">{t("Sadece sıkıntısız")}</div>
                  <div className="text-xs text-muted-foreground">
                    {t("Açıklamada kusur/hasar geçen ilanlar gizlenir.")}
                  </div>
                </div>
              </label>
              <label className="flex items-start gap-2 rounded-lg p-2 hover:bg-muted">
                <input
                  type="radio"
                  name="mode"
                  checked={search.mode === "all"}
                  onChange={() => updateSearch({ mode: "all" })}
                  className="mt-1"
                />
                <div>
                  <div className="text-sm font-medium">{t("Hepsi")}</div>
                  <div className="text-xs text-muted-foreground">
                    {t("Tüm ilanları göster, kusurlulara uyarı işareti ekle.")}
                  </div>
                </div>
              </label>
            </FilterCard>
          )}

          <FilterCard title={t("Arama ülkesi")}>
            <select
              aria-label={t("Arama ülkesi")}
              value={country}
              className="w-full rounded-lg border bg-background p-2"
              onChange={(e) => {
                const next = e.target.value as Region;
                updateSearch({
                  country: next,
                  sources: regionSources(next).join(","),
                  min: 0,
                  max: 0,
                  city: "",
                });
              }}
            >
              {Object.entries(REGIONS).map(([code, r]) => (
                <option key={code} value={code}>
                  {regionName(code, r.label)}
                </option>
              ))}
            </select>
            {country !== "TR" && (
              <p className="mt-2 text-xs text-muted-foreground">
                {t("Yabancı dilde kusur analizi sınırlıdır; kargo ve teslimat doğrulanmaz.")}
              </p>
            )}
          </FilterCard>
          {!manual && (
            <FilterCard title={t("Gösterim para birimi")}>
              <select
                aria-label={t("Gösterim para birimi")}
                className="w-full rounded-lg border bg-background p-2"
                value={displayCurrency}
                onChange={(e) => {
                  const next = e.target.value;
                  if (next === "" || isDisplayCurrency(next)) setDisplayCurrency(next);
                }}
              >
                <option value="">{t("Orijinal fiyat")}</option>
                {DISPLAY_CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
              {convert && (
                <p className="mt-2 text-xs text-muted-foreground" role="status">
                  {rates.isFetching
                    ? t("Referans kur alınıyor.")
                    : rates.data
                      ? pick(
                          `Frankfurter referans kuru, ${rates.data.date}. Kargo, vergi ve ödeme kuru dahil değil.`,
                          `Frankfurter reference rates, ${rates.data.date}. Excludes shipping, taxes and payment exchange rates.`,
                        )
                      : t("Referans kur alınamadı. Yalnızca orijinal fiyat gösteriliyor.")}
                </p>
              )}
            </FilterCard>
          )}

          <FilterCard title={t("Kaynak siteler")}>
            {ALL_SOURCES.map((s) => (
              <label
                key={s}
                className="flex items-center justify-between gap-2 rounded-lg p-2 hover:bg-muted"
              >
                <span className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={sources.includes(s)}
                    onChange={() => toggleSource(s)}
                  />
                  {SOURCE_LABEL[s]}
                </span>
                <span className="text-xs text-muted-foreground">
                  {!sources.includes(s)
                    ? t("Seçili değil")
                    : isFetching
                      ? t("Aranıyor")
                      : manual
                        ? pick("Elle ara", "Manual search")
                        : data?.results.find((r) => r.source === s)?.error
                          ? t("Arama hatası")
                          : !data
                            ? t("Henüz aranmadı")
                            : pick(
                                `${perSourceCount[s] ?? 0} sonuç`,
                                `${perSourceCount[s] ?? 0} results`,
                              )}
                </span>
              </label>
            ))}
          </FilterCard>

          {!manual && (
            <>
              <FilterCard
                title={pick(
                  `Fiyat aralığı (${REGIONS[country].currency})`,
                  `Price range (${REGIONS[country].currency})`,
                )}
              >
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    value={search.min || ""}
                    onChange={(e) => updateSearch({ min: Number(e.target.value) || 0 })}
                    placeholder={t("En az")}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none"
                  />
                  <span className="text-muted-foreground">–</span>
                  <input
                    type="number"
                    min={0}
                    value={search.max || ""}
                    onChange={(e) => updateSearch({ max: Number(e.target.value) || 0 })}
                    placeholder={t("En çok")}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none"
                  />
                </div>
              </FilterCard>

              {country === "TR" && (
                <FilterCard title={t("Şehir")}>
                  <input
                    type="text"
                    value={search.city}
                    onChange={(e) => updateSearch({ city: e.target.value })}
                    placeholder={t("Örn: İstanbul")}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none"
                  />
                </FilterCard>
              )}
              <FilterCard title={t("Sıralama")}>
                <select
                  aria-label={t("Sıralama")}
                  value={search.sort}
                  onChange={(e) => updateSearch({ sort: e.target.value })}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none"
                >
                  <option value="cheap">{t("En ucuz")}</option>
                  <option value="expensive">{t("En pahalı")}</option>
                </select>
              </FilterCard>

              <FilterCard title={t("Fiyat bilgisi")}>
                <label className="flex items-center gap-2 rounded-lg p-2 hover:bg-muted">
                  <input
                    type="checkbox"
                    checked={search.priced === 1}
                    onChange={(e) => updateSearch({ priced: e.target.checked ? 1 : 0 })}
                  />
                  <span className="text-sm">{t("Fiyatsız ilanları gizle")}</span>
                </label>
              </FilterCard>

              <FilterCard title={t("Asla gösterme (kendi kuralların)")}>
                <p className="px-1 pb-1 text-xs text-muted-foreground">
                  {t(
                    "Başlık veya açıklamada bu kelime geçen ilanlar gizlenir. Cihazında saklanır, aramalar arası korunur.",
                  )}
                </p>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!exclusionInput.trim()) return;
                    addExclusion(exclusionInput);
                    setExclusionInput("");
                  }}
                  className="flex items-center gap-2"
                >
                  <input
                    type="text"
                    value={exclusionInput}
                    onChange={(e) => setExclusionInput(e.target.value)}
                    placeholder={t("Örn: kılıf, replika")}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none"
                  />
                  <button
                    type="submit"
                    className="shrink-0 rounded-lg px-3 py-2 text-xs font-semibold"
                    style={{
                      background: "var(--color-brand)",
                      color: "var(--color-brand-foreground)",
                    }}
                  >
                    {t("Ekle")}
                  </button>
                </form>
                {exclusions.length > 0 && (
                  <>
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {exclusions.map((k) => (
                        <button
                          key={k}
                          type="button"
                          onClick={() => removeExclusion(k)}
                          className="group inline-flex items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-xs hover:border-destructive/50 hover:text-destructive"
                          title={t("Kaldırmak için tıkla")}
                        >
                          <span>{k}</span>
                          <span className="text-muted-foreground group-hover:text-destructive">
                            ×
                          </span>
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={clearExclusions}
                      className="mt-2 text-xs text-muted-foreground underline-offset-2 hover:underline"
                    >
                      {t("Tümünü temizle")}
                    </button>
                  </>
                )}
              </FilterCard>
            </>
          )}
        </aside>

        {/* Results */}
        <section className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="min-w-0 break-words text-2xl font-bold tracking-tight">
              {query ? pick(`“${query}” için sonuçlar`, `Results for “${query}”`) : t("Ürün ara")}
            </h1>
            {data && !manual && (
              <span className="text-sm text-muted-foreground">
                {pick(
                  `${filtered.length} gösteriliyor · ${stats.total} bulundu · ${stats.clean} kusur belirtilmemiş · ${stats.priced} fiyatlı`,
                  `${filtered.length} shown · ${stats.total} found · ${stats.clean} with no detected defect · ${stats.priced} with prices`,
                )}
              </span>
            )}
          </div>

          {/^(?:[0-9]{8}|[0-9]{12,14})$/.test(query) && (
            <BarcodeObservations key={country + ":" + query} barcode={query} country={country} />
          )}
          {country === "FR" && <FranceFuelPanel />}
          {archive && (
            <div
              role="status"
              className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
            >
              <strong>{pick("Arşiv · 16 Aralık 2026", "Archive · 16 December 2026")}</strong>
              <p className="mt-1">
                {pick(
                  "Yalnızca o gün kaydedilen üç ilanda aranır. Bugünkü fiyat ve stok doğrulanmadı.",
                  "Only three listings recorded that day are searched. Current prices and stock are unverified.",
                )}
              </p>
              <button
                type="button"
                onClick={() => updateSearch({ archive: undefined })}
                className="mt-2 font-semibold underline"
              >
                {pick("Arşivden çık", "Leave archive")}
              </button>
            </div>
          )}
          {manual && <ManualSearch query={query} sources={sources} />}
          <ImportedOffersPanel />
          {!query && (
            <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
              {t("Aramaya başlamak için üstteki kutucuğa ürün adı yaz.")}
            </div>
          )}

          {query && (query.length < 2 || query.length > 120) && (
            <div role="alert" className="rounded-xl border border-border bg-card p-4 text-sm">
              {t("Ürün adı 2–120 karakter arasında olmalıdır.")}
            </div>
          )}
          {query && isFetching && !data && <SkeletonList />}

          {query && isFetching && !data && (
            <div
              className="rounded-xl border border-border bg-card p-4 text-sm"
              role="status"
              aria-live="polite"
            >
              <div className="flex items-center gap-3">
                <span className="inline-block h-4 w-4 animate-spin rounded-full border-2 border-muted border-t-foreground" />
                <div>
                  <div className="font-semibold">
                    {pick("Seçilen kaynaklar aranıyor…", "Searching selected sources…")}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {t("Bu birkaç saniye sürebilir.")}
                  </div>
                </div>
              </div>
            </div>
          )}

          {isError && (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
              <div className="font-semibold text-destructive">{t("Arama başarısız oldu.")}</div>
              <div className="mt-1 text-muted-foreground">
                {pick("Kaynaklara tekrar bağlanmayı dene.", "Try connecting to the sources again.")}
              </div>
              <button
                onClick={() => refetch()}
                className="mt-3 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium"
              >
                {t("Tekrar dene")}
              </button>
            </div>
          )}

          {data && !manual && (
            <>
              {!archive && <ProviderStatus response={data} />}
              <SourceStatus response={data} />
              {data.telemetry?.provider === "authorized_local_catalog" && (
                <div role="status" className="rounded-xl border border-border bg-card p-4 text-sm">
                  {t(
                    "Yerel katalog modu: Bu sonuçlar canlı pazaryeri verisi değildir. Örnek katalog kullanılıyorsa fiyatlar ve ilanlar temsili olabilir.",
                  )}
                </div>
              )}
              {data.status === "partial" && (
                <div role="status" className="rounded-xl border border-border bg-card p-4 text-sm">
                  {t("Bazı kaynaklar yanıt vermedi. Sonuçlar eksik olabilir.")}
                </div>
              )}
              {data.status === "unavailable" && (
                <div
                  role="alert"
                  className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm"
                >
                  {t("Kaynaklara ulaşılamadı. Bu durum ürünün satışta olmadığı anlamına gelmez.")}
                  <button onClick={() => refetch()} className="ml-3 underline">
                    {t("Tekrar dene")}
                  </button>
                </div>
              )}
              {data.status === "unavailable" ? null : filtered.length === 0 && !isFetching ? (
                <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
                  {archive && !stats.total
                    ? pick(
                        "Bu ürün için seçtiğin kaynaklarda arşiv kaydı yok.",
                        "No archive record for this product in the selected sources.",
                      )
                    : pick(
                        "Filtrelerle eşleşen ilan yok. Filtreleri değiştirip tekrar dene.",
                        "No matching listings. Try changing the filters.",
                      )}
                </div>
              ) : (
                <ul className="grid gap-3">
                  {filtered.map((l) => (
                    <ListingCard
                      key={l.id}
                      listing={l}
                      displayCurrency={convert ? displayCurrency : ""}
                      rates={rates.data}
                    />
                  ))}
                </ul>
              )}
            </>
          )}

          <p className="pt-4 text-xs text-muted-foreground">
            {t(
              "Not: Kusur filtresi anahtar kelime bazlıdır ve %100 garanti vermez. Satın almadan önce ilanı orijinal kaynakta mutlaka kontrol et.",
            )}
          </p>
        </section>
      </main>
    </div>
  );
}

function FilterCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </div>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function providerLabel(provider: string | undefined, pick: (tr: string, en: string) => string) {
  switch (provider) {
    case "recorded_archive":
      return pick("Arşiv", "Archive");
    case "firecrawl":
      return "Firecrawl";
    case "firecrawl_self_hosted":
      return pick("Yerel Firecrawl", "Self-hosted Firecrawl");
    case "searxng":
      return "SearXNG";
    case "keyless_fallback":
      return pick("Anahtarsız yedek sağlayıcı", "Keyless fallback provider");
    case "open_prices":
      return "Open Prices";
    case "none":
      return pick("Yok", "None");
    case "authorized_local_catalog":
      return pick("Yetkili yerel katalog", "Authorized local catalog");
    case "fixture":
    case "demo":
    case "test_fixture":
      return pick("Test verisi", "Test fixture");
    case "ebay_browse":
      return "eBay Browse API";
    case "google_shopping":
      return "Google Shopping";
    case "serpapi":
      return "SerpAPI";
    default:
      return pick("Belirtilmedi", "Not reported");
  }
}

const FEED_FORMATS = PRODUCT_FEED_FORMATS;
type FeedFormat = (typeof FEED_FORMATS)[number];
const FEED_CONDITIONS = ["new", "used", "refurbished", "unknown"] as const;
const FEED_LIMIT = PRODUCT_FEED_MAX_LENGTH;
type FeedResult = ReturnType<typeof parseProductFeed>;

function ImportedOffersPanel() {
  const { pick, locale } = useUiLanguage();
  const [format, setFormat] = useState<FeedFormat>("csv");
  const [text, setText] = useState("");
  const [imported, setImported] = useState<FeedResult | null>(null);
  const [storageState, setStorageState] = useState<"saved" | "unavailable" | null>(null);
  useEffect(() => {
    try {
      const saved = restoreLocalProductFeed(window.localStorage);
      if (saved) {
        setImported(saved);
        setStorageState("saved");
      }
    } catch {
      // Browser storage can be disabled; the current session can still parse feeds.
    }
  }, []);
  const [error, setError] = useState<"read" | "parse" | "size" | null>(null);
  const [condition, setCondition] = useState<(typeof FEED_CONDITIONS)[number] | "all">("all");
  const [keyword, setKeyword] = useState("");
  const conditions = {
    new: pick("Sıfır", "New"),
    used: pick("İkinci el", "Used"),
    refurbished: pick("Yenilenmiş", "Refurbished"),
    unknown: pick("Belirtilmemiş", "Not reported"),
  };
  const visible = (imported?.records ?? []).filter(
    (row) =>
      (condition === "all" || row.condition === condition) &&
      (!keyword.trim() ||
        row.title.toLocaleLowerCase(locale).includes(keyword.trim().toLocaleLowerCase(locale))),
  );
  const importText = () => {
    setError(null);
    try {
      const parsed = ingestLocalProductFeed(format, text, new Date().toISOString());
      if (parsed.result.records.length === 0) {
        setError("parse");
        return;
      }
      setImported(parsed.result);
      try {
        setStorageState(
          rememberLocalProductFeed(window.localStorage, parsed.snapshot) ? "saved" : "unavailable",
        );
      } catch {
        setStorageState("unavailable");
      }
    } catch {
      setError(text.length > FEED_LIMIT ? "size" : "parse");
    }
  };
  const readFile = async (file: File | null | undefined) => {
    if (!file) return;
    setError(null);
    setText("");
    if (file.size > FEED_LIMIT * 4) {
      setError("size");
      return;
    }
    try {
      const content = await file.text();
      if (content.length > FEED_LIMIT) {
        setError("size");
        return;
      }
      const suffix = file.name.split(".").at(-1)?.toLowerCase();
      const detected = FEED_FORMATS.find((candidate) => candidate === suffix);
      if (detected) setFormat(detected);
      setText(content);
    } catch {
      setError("read");
    }
  };
  return (
    <details className="rounded-xl border border-border bg-card p-4 text-sm">
      <summary className="cursor-pointer font-semibold">
        {pick("Yerel teklif dosyası karşılaştır", "Compare a local offer file")}
      </summary>
      <p className="mt-2 text-muted-foreground">
        {pick(
          "Dosya bu tarayıcıda okunur ve yüklenmez. Kayıtlar bildirilmiş fiyatlardır; güncel stok, ürün durumu veya ödeme fiyatı doğrulanmaz.",
          "The file is read in this browser and not uploaded. Records are reported prices, not verified stock, condition, or checkout quotes.",
        )}
      </p>
      <form
        className="mt-3 space-y-2"
        onSubmit={(event) => {
          event.preventDefault();
          importText();
        }}
      >
        <div className="flex flex-wrap gap-2">
          <label className="min-w-0 text-xs">
            <span className="block">{pick("Biçim", "Format")}</span>
            <select
              className="mt-1 rounded border bg-background px-2 py-1"
              value={format}
              onChange={(event) => setFormat(event.target.value as FeedFormat)}
            >
              {FEED_FORMATS.map((value) => (
                <option key={value} value={value}>
                  {value.toUpperCase()}
                </option>
              ))}
            </select>
          </label>
          <label className="block min-w-0 text-xs">
            <span className="block">{pick("Yerel dosya", "Local file")}</span>
            <input
              className="mt-1 max-w-full text-xs"
              type="file"
              accept=".csv,.json,.xml,.rss"
              onChange={(event) => {
                void readFile(event.currentTarget.files?.[0]);
              }}
            />
          </label>
        </div>
        <label className="block text-xs">
          <span className="block">{pick("Dosya metni", "Feed text")}</span>
          <textarea
            className="mt-1 w-full rounded border bg-background p-2 font-mono"
            rows={4}
            maxLength={FEED_LIMIT}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <button
          className="rounded border px-3 py-1 disabled:opacity-50"
          type="submit"
          disabled={!text.trim()}
        >
          {pick("Dosyayı yerelde işle", "Parse file locally")}
        </button>
      </form>
      {error && (
        <p className="mt-2 text-xs text-destructive" role="alert">
          {error === "size"
            ? pick(
                "Dosya 180.000 karakter sınırını aşıyor.",
                "The file exceeds the 180,000-character limit.",
              )
            : error === "read"
              ? pick("Dosya okunamadı.", "The file could not be read.")
              : pick(
                  "Dosya bu biçimde işlenemedi.",
                  "The file could not be parsed as this format.",
                )}
        </p>
      )}
      {storageState && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          <p role="status">
            {storageState === "saved"
              ? pick(
                  "Son geçerli dosya bu tarayıcıda saklandı.",
                  "Last valid feed saved in this browser.",
                )
              : pick(
                  "Tarayıcı dosyayı saklayamadı veya silemedi.",
                  "Browser storage could not save or remove the feed.",
                )}
          </p>
          {imported && (
            <button
              type="button"
              className="rounded border px-3 py-1"
              onClick={() => {
                let erased = false;
                try {
                  erased = forgetLocalProductFeed(window.localStorage);
                } catch {
                  /* unavailable */
                }
                if (!erased) {
                  setStorageState("unavailable");
                  return;
                }
                setImported(null);
                setText("");
                setStorageState(null);
              }}
            >
              {pick("Yerel dosyayı kaldır", "Remove saved feed")}
            </button>
          )}
        </div>
      )}
      {imported && (
        <div className="mt-3 space-y-2">
          <div className="flex flex-wrap gap-2">
            <label className="text-xs">
              {pick("Bildirilmiş durum", "Reported condition")}{" "}
              <select
                className="rounded border bg-background p-1"
                value={condition}
                onChange={(event) => setCondition(event.target.value as typeof condition)}
              >
                <option value="all">{pick("Tümü", "All")}</option>
                {FEED_CONDITIONS.map((value) => (
                  <option key={value} value={value}>
                    {conditions[value]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs">
              {pick("Başlık filtresi", "Title filter")}{" "}
              <input
                className="max-w-full rounded border bg-background p-1"
                value={keyword}
                onChange={(event) => setKeyword(event.target.value)}
              />
            </label>
          </div>
          <p className="text-xs text-muted-foreground" role="status">
            {pick(
              `Gösterilen: ${Math.min(40, visible.length)} / ${visible.length}. Alınan: ${imported.records.length}. Reddedilen: ${imported.rejected}.`,
              `Showing ${Math.min(40, visible.length)} of ${visible.length}. Imported: ${imported.records.length}. Rejected: ${imported.rejected}.`,
            )}
          </p>
          <ul className="space-y-1">
            {visible.slice(0, 40).map((row, index) => (
              <li
                className="break-words rounded border border-border p-2"
                key={row.id + ":" + index}
              >
                <span className="font-semibold">{row.title}</span>
                {row.url && (
                  <a
                    href={row.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline text-xs"
                  >
                    {pick("Bildirilen ürün bağlantısı", "Reported product link")}
                  </a>
                )}
                {" · "}
                {row.price} {row.currency}
                {" · "}
                {conditions[row.condition]}
                <p className="text-xs text-muted-foreground">
                  {row.reportedAt ? (
                    <>
                      {pick("Bildirim tarihi:", "Reported date:")}{" "}
                      <time dateTime={row.reportedAt}>{row.reportedAt}</time>
                    </>
                  ) : (
                    pick("Bildirim tarihi yok.", "No reported date.")
                  )}
                </p>
              </li>
            ))}
          </ul>
        </div>
      )}
    </details>
  );
}

const FR_FUELS = ["gazole", "sp95", "sp98", "e10", "e85", "gplc"] as const;
type FranceFuel = (typeof FR_FUELS)[number];

type FranceFuelResult = NonNullable<Awaited<ReturnType<typeof lookupFranceFuel>>>;

function FranceFuelResults({
  data,
  locale,
  pick,
}: {
  data: FranceFuelResult;
  locale: string;
  pick: (tr: string, en: string) => string;
}) {
  const dateTime = (value: string) => {
    const date = new Date(value);
    return Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat(locale, {
          day: "numeric",
          month: "short",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          timeZone: "Europe/Paris",
          timeZoneName: "short",
        }).format(date)
      : pick("Belirtilmedi", "Not reported");
  };
  const eur = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: "EUR",
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">
        {pick("Sorgulama zamanı:", "Lookup time:")}{" "}
        <time dateTime={data.retrievedAt}>{dateTime(data.retrievedAt)}</time>
      </p>
      {data.prices.length === 0 ? (
        <p>
          {pick(
            "Bu posta kodunda bu yakıt için yayımlanmış fiyat bulunamadı.",
            "No published price was found for this fuel in this postcode.",
          )}
        </p>
      ) : (
        <ul className="space-y-2">
          {data.prices.map((station) => {
            const age = Date.parse(data.retrievedAt) - Date.parse(station.updatedAt);
            const freshness =
              !Number.isFinite(age) || age < 0
                ? pick("Güncellik bilinmiyor", "Freshness unknown")
                : age >= 7 * 86400_000
                  ? pick("7 gün veya daha eski bildirim", "Report is 7 days old or older")
                  : pick("Son 7 gün içinde bildirildi", "Reported within the last 7 days");
            return (
              <li key={station.id} className="rounded border border-border px-3 py-2">
                <p className="font-semibold">{eur.format(station.amount)} / L</p>
                <p>
                  {station.address} · {station.city}
                </p>
                <p className="text-xs text-muted-foreground">
                  {pick("Kaynakta fiyat değişim zamanı:", "Price changed at source:")}{" "}
                  <time dateTime={station.updatedAt}>{dateTime(station.updatedAt)}</time>
                </p>
                <p className="text-xs text-muted-foreground">{freshness}</p>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function FranceFuelPanel() {
  const { pick, locale } = useUiLanguage();
  const lookup = useServerFn(lookupFranceFuel);
  const [postcode, setPostcode] = useState("");
  const [fuel, setFuel] = useState<FranceFuel>("gazole");
  const [submitted, setSubmitted] = useState<{ postcode: string; fuel: FranceFuel } | null>(null);
  const result = useQuery({
    queryKey: ["france-official-fuel", submitted?.postcode, submitted?.fuel],
    queryFn: () => (submitted ? lookup({ data: submitted }) : null),
    enabled: submitted !== null,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    retry: false,
    staleTime: 120_000,
  });
  const fuels: Record<FranceFuel, string> = {
    gazole: pick("Motorin (Gazole)", "Diesel (Gazole)"),
    sp95: "SP95",
    sp98: "SP98",
    e10: "E10",
    e85: "E85",
    gplc: pick("LPG (GPLc)", "LPG (GPLc)"),
  };
  return (
    <aside
      className="rounded-xl border border-border bg-card p-4 text-sm"
      aria-label={pick("Fransa resmi akaryakıt fiyatları", "Official French fuel prices")}
    >
      <h2 className="font-semibold">
        {pick("Fransa resmi akaryakıt fiyatları", "Official French fuel prices")}
      </h2>
      <p className="mt-1 text-muted-foreground">
        {pick(
          "Bildirilen litre fiyatlarıdır. İstasyondaki güncel stok veya ödeme fiyatı doğrulanmaz.",
          "Station-reported price per litre. Current stock and checkout price are not verified.",
        )}
      </p>
      <form
        className="mt-3 flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (/^[0-9]{5}$/.test(postcode) && !result.isFetching) {
            if (submitted?.postcode === postcode && submitted.fuel === fuel) void result.refetch();
            else setSubmitted({ postcode, fuel });
          }
        }}
      >
        <label className="min-w-0 text-xs">
          <span className="block">{pick("Posta kodu", "Postcode")}</span>
          <input
            className="mt-1 w-28 rounded-md border bg-background px-2 py-1 text-sm"
            value={postcode}
            onChange={(event) => setPostcode(event.target.value.replace(/[^0-9]/g, "").slice(0, 5))}
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={5}
            placeholder="75001"
            required
            pattern="[0-9]{5}"
          />
        </label>
        <label className="min-w-0 text-xs">
          <span className="block">{pick("Yakıt", "Fuel")}</span>
          <select
            className="mt-1 max-w-full rounded-md border bg-background px-2 py-1 text-sm"
            value={fuel}
            onChange={(event) => setFuel(event.target.value as FranceFuel)}
          >
            {FR_FUELS.map((option) => (
              <option key={option} value={option}>
                {fuels[option]}
              </option>
            ))}
          </select>
        </label>
        <button
          className="rounded-md border px-3 py-1 disabled:opacity-50"
          type="submit"
          disabled={!/^[0-9]{5}$/.test(postcode) || result.isFetching}
        >
          {pick("Fiyatları ara", "Look up prices")}
        </button>
      </form>
      {submitted && (
        <div role="status" className="mt-3 space-y-1">
          <p className="font-medium">
            {submitted.postcode} · {fuels[submitted.fuel]}
          </p>
          {result.isFetching ? (
            <p>{pick("Resmi kaynak aranıyor…", "Looking up the official source…")}</p>
          ) : !result.data ? (
            <p>
              {pick(
                "Resmi fiyat kaynağına şu anda ulaşılamadı.",
                "The official price source is currently unavailable.",
              )}
            </p>
          ) : (
            <FranceFuelResults data={result.data} locale={locale} pick={pick} />
          )}
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        {pick("Kaynak:", "Source:")}{" "}
        <a
          href="https://www.prix-carburants.gouv.fr/"
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          {pick("Fransa devletinin akaryakıt fiyatları", "French government fuel prices")}
        </a>
      </p>
    </aside>
  );
}

function BarcodeObservations({ barcode, country }: { barcode: string; country: Region }) {
  const { pick, locale, regionName } = useUiLanguage();
  const lookup = useServerFn(lookupOpenPrices);
  const [requested, setRequested] = useState(false);
  const observation = useQuery({
    queryKey: ["open-prices-barcode", barcode, country],
    queryFn: () => lookup({ data: { barcode, country } }),
    enabled: requested,
    retry: false,
    staleTime: 60_000,
  });
  const format = (value: number, currency: string) => {
    try {
      return new Intl.NumberFormat(locale, { style: "currency", currency }).format(value);
    } catch {
      return new Intl.NumberFormat(locale).format(value) + " " + currency;
    }
  };
  return (
    <aside
      aria-label={pick("Barkod fiyat gözlemleri", "Barcode price observations")}
      className="rounded-xl border border-border bg-card p-4 text-sm"
    >
      <h2 className="font-semibold">
        {pick("Barkod fiyat gözlemleri", "Barcode price observations")}
      </h2>
      <p className="mt-1 text-muted-foreground">
        {pick(
          "Topluluk tarafından kaydedilen fiyatlar. Güncel satış teklifi veya stok doğrulaması değildir.",
          "Community-recorded prices. These are not current offers or stock verification.",
        )}
      </p>
      {!requested && (
        <button
          type="button"
          className="mt-2 rounded border px-3 py-1"
          onClick={() => setRequested(true)}
        >
          {pick("Barkod fiyatlarına bak", "Look up barcode prices")}
        </button>
      )}
      {requested && (
        <div role="status" className="mt-2">
          {observation.isFetching ? (
            <p>{pick("Gözlemler aranıyor…", "Looking up observations…")}</p>
          ) : !observation.data ? (
            <p>
              {pick("Open Prices şu anda yanıt vermiyor.", "Open Prices is currently unavailable.")}
            </p>
          ) : observation.data.observations.length === 0 ? (
            <p>
              {pick(
                "Bu barkod için seçilen ülkede gözlem bulunamadı.",
                "No observations were found for this barcode in the selected country.",
              )}
            </p>
          ) : (
            <ul className="space-y-1">
              {observation.data.observations.map((item) => (
                <li key={item.id}>
                  <strong>{format(item.amount, item.currency)}</strong>
                  {" · "}
                  <time dateTime={item.date}>{item.date}</time>
                  {" · "}
                  {item.country
                    ? regionName(item.country, item.country)
                    : pick("Ülke belirtilmemiş", "Country not reported")}
                  {item.pricePer === "UNIT"
                    ? pick(" · Adet başına", " · Per unit")
                    : item.pricePer === "KILOGRAM"
                      ? pick(" · Kilogram başına", " · Per kilogram")
                      : ""}
                  {item.discounted ? pick(" · İndirimli", " · Discounted") : ""}
                  {item.productName ? " · " + item.productName : ""}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="mt-2 text-xs text-muted-foreground">
        {pick("Kaynak:", "Source:")}{" "}
        <a
          href={
            observation.data?.source === "open-prices-dataset"
              ? "https://huggingface.co/datasets/openfoodfacts/open-prices"
              : "https://prices.openfoodfacts.org/"
          }
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          {observation.data?.attribution || "Open Prices · Open Food Facts"}
        </a>
      </p>
    </aside>
  );
}

function ProviderStatus({ response }: { response: SearchResponse }) {
  const { pick } = useUiLanguage();
  const telemetry = response.telemetry as
    (NonNullable<SearchResponse["telemetry"]> & { configuredProvider?: string }) | undefined;
  return (
    <div className="rounded-xl border border-border bg-card p-3 text-xs text-muted-foreground">
      <dl className="flex flex-wrap gap-x-4 gap-y-1">
        <div>
          <dt className="inline font-semibold">
            {pick("Yapılandırılan sağlayıcı:", "Configured provider:")}{" "}
          </dt>
          <dd className="inline">{providerLabel(telemetry?.configuredProvider, pick)}</dd>
        </div>
        <div>
          <dt className="inline font-semibold">
            {pick("Yanıtta bildirilen sağlayıcı:", "Provider reported in this response:")}{" "}
          </dt>
          <dd className="inline">{providerLabel(telemetry?.provider, pick)}</dd>
        </div>
      </dl>
      <p className="mt-1">
        {pick(
          "Sağlayıcı bilgisi fiyatın veya stokun doğrulandığı anlamına gelmez.",
          "Provider information does not verify prices or stock.",
        )}
      </p>
    </div>
  );
}

function SourceStatus({ response }: { response: SearchResponse }) {
  const { t, pick } = useUiLanguage();
  return (
    <div className="flex flex-wrap gap-2">
      {response.results.map((r) => (
        <span
          key={r.source}
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs ${
            r.error
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-border bg-card text-muted-foreground"
          }`}
          title={r.error ? pick("Kaynak yanıt vermedi", "Source did not respond") : undefined}
        >
          <span className="font-semibold text-foreground">{SOURCE_LABEL[r.source]}</span>
          {(r.telemetry as { provider?: string } | undefined)?.provider && (
            <span>{providerLabel((r.telemetry as { provider?: string }).provider, pick)}</span>
          )}

          {r.error ? t("hata") : pick(`${r.listings.length} ilan`, `${r.listings.length} listings`)}
        </span>
      ))}
    </div>
  );
}

function safeDisplayUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function ListingCard({
  listing,
  displayCurrency,
  rates,
}: {
  listing: Listing;
  displayCurrency: DisplayCurrency | "";
  rates?: RateSnapshot | null;
}) {
  const { t, pick, locale, language } = useUiLanguage();
  const translate = useServerFn(translateListing);
  const [working, setWorking] = useState(false);
  const [translation, setTranslation] = useState<{
    title: string;
    description: string;
    target: "tr" | "en";
  } | null>(null);
  const [unavailable, setUnavailable] = useState<"tr" | "en" | null>(null);
  const requestTranslation = async () => {
    setWorking(true);
    setUnavailable(null);
    try {
      const result = await translate({
        data: { title: listing.title, description: listing.description, target: language },
      });
      setTranslation(result);
      if (!result) setUnavailable(language);
    } catch {
      setUnavailable(language);
    } finally {
      setWorking(false);
    }
  };
  const original =
    listing.priceTL !== null
      ? { amount: listing.priceTL, currency: "TRY" as const }
      : listing.originalPrice;
  const converted =
    original && displayCurrency && displayCurrency !== original.currency
      ? convertReferencePrice(original.amount, original.currency, displayCurrency, rates)
      : null;
  const safeHref = safeDisplayUrl(listing.url) ?? "#";
  const safeImage = safeDisplayUrl(listing.imageUrl);
  return (
    <li className="group flex gap-3 rounded-2xl border border-border bg-card p-3 transition hover:border-foreground/20 sm:gap-4 sm:p-4">
      <div className="h-24 w-24 shrink-0 overflow-hidden rounded-xl bg-muted sm:h-28 sm:w-28">
        {safeImage ? (
          <img
            src={safeImage}
            alt={listing.title}
            loading="lazy"
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-xs text-muted-foreground">
            {t("görsel yok")}
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="line-clamp-2 text-sm font-semibold hover:underline sm:text-base"
          >
            {listing.title}
          </a>
          <span
            className="shrink-0 rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider"
            style={{
              background: "var(--color-brand-soft)",
              color: "var(--color-brand)",
            }}
          >
            {SOURCE_LABEL[listing.source]}
          </span>
        </div>
        <p className="mt-1 line-clamp-2 text-xs text-muted-foreground sm:text-sm">
          {listing.description || t("Açıklama yok.")}
        </p>
        <div className="mt-2 space-y-1 text-xs">
          <button
            type="button"
            disabled={working}
            onClick={requestTranslation}
            className="underline disabled:opacity-50"
          >
            {working
              ? pick("Çevriliyor…", "Translating…")
              : pick("İlanı Türkçeye çevir", "Translate listing into English")}
          </button>
          <div role="status">
            {unavailable === language && (
              <p>
                {pick(
                  "Yerel çeviri şu anda kullanılamıyor.",
                  "Local translation is currently unavailable.",
                )}
              </p>
            )}
            {translation?.target === language && (
              <div lang={language}>
                <p className="font-semibold">
                  {pick("Makine çevirisi", "Machine translation")}: {translation.title}
                </p>
                <p>{translation.description}</p>
              </div>
            )}
          </div>
        </div>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
          <div className="text-lg font-bold sm:text-xl">
            {listing.priceTL !== null
              ? `${listing.priceTL.toLocaleString(locale)} ₺`
              : listing.originalPrice
                ? new Intl.NumberFormat(locale, {
                    style: "currency",
                    currency: listing.originalPrice.currency,
                  }).format(listing.originalPrice.amount)
                : t("Fiyat belirtilmemiş")}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {converted !== null && displayCurrency && (
              <span>
                {pick("Yaklaşık", "Approximately")}{" "}
                {new Intl.NumberFormat(locale, {
                  style: "currency",
                  currency: displayCurrency,
                }).format(converted)}
              </span>
            )}
            {listing.evidence?.observedOn && (
              <time dateTime={listing.evidence.observedOn}>{listing.evidence.observedOn}</time>
            )}
            {listing.evidence?.provider && (
              <span>{providerLabel(listing.evidence.provider, pick)}</span>
            )}
            {(listing.evidence?.inputType as string | undefined) === "index_lead" && (
              <span>
                {pick(
                  "Arama dizini bağlantısı, stok veya fiyat doğrulanmadı",
                  "Search index lead, stock or price not verified",
                )}
              </span>
            )}
            {listing.evidence?.inputType === "search_result" && (
              <span>{pick("Arama sonucu", "Search result")}</span>
            )}
            {(listing.priceTL !== null || listing.originalPrice) && (
              <span className="rounded-md border border-border px-2 py-0.5">
                {listing.evidence?.provider === "recorded_archive" ||
                listing.freshnessStatus === "stale"
                  ? pick(
                      "Geçmiş fiyat, güncelliği doğrulanmadı",
                      "Historical price, not verified as current",
                    )
                  : pick("Gözlenen fiyat, doğrulanmadı", "Observed price, not verified")}
              </span>
            )}
            {listing.city && <span>{listing.city}</span>}
            {(listing.priceTL !== null || listing.originalPrice) &&
              listing.priceConfidence < 0.5 && (
                <span className="rounded-md border border-border px-2 py-0.5">
                  {t("Fiyat belirsiz")}
                </span>
              )}
            {listing.variantMismatch && (
              <span className="rounded-md border border-border px-2 py-0.5">
                {t("Model farklı olabilir")}
              </span>
            )}
            {listing.freshnessStatus === "stale" && (
              <span className="rounded-md border border-border px-2 py-0.5">{t("Eski ilan")}</span>
            )}
            {listing.availabilityStatus === "reserved" && (
              <span className="rounded-md border border-border px-2 py-0.5">
                {t("Rezerve olabilir")}
              </span>
            )}
            {listing.hasDefect && (
              <span
                className="rounded-md border px-2 py-0.5"
                style={{
                  borderColor: "oklch(0.7 0.15 30 / 0.4)",
                  color: "oklch(0.55 0.18 30)",
                  background: "oklch(0.97 0.03 30)",
                }}
                title={pick(
                  `Uyarı: ${listing.matchedDefectTerms.join(", ")}`,
                  `Warning: ${listing.matchedDefectTerms.join(", ")}`,
                )}
              >
                {t("⚠ kusur geçiyor")}
              </span>
            )}
            {!listing.hasDefect && listing.hasWarning && (
              <span
                className="rounded-md border border-border bg-muted px-2 py-0.5 text-muted-foreground"
                title={pick(
                  `Not: ${listing.matchedWarningTerms.join(", ")}`,
                  `Note: ${listing.matchedWarningTerms.join(", ")}`,
                )}
              >
                {listing.matchedWarningTerms[0]}
              </span>
            )}
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-md border border-border px-2 py-1 font-medium text-foreground hover:bg-muted"
            >
              {t("İlana git ↗")}
            </a>
          </div>
        </div>
      </div>
    </li>
  );
}

function SkeletonList() {
  return (
    <ul className="grid gap-3">
      {Array.from({ length: 5 }).map((_, i) => (
        <li key={i} className="flex gap-4 rounded-2xl border border-border bg-card p-4">
          <div className="h-28 w-28 shrink-0 animate-pulse rounded-xl bg-muted" />
          <div className="flex-1 space-y-2 py-2">
            <div className="h-4 w-3/4 animate-pulse rounded bg-muted" />
            <div className="h-3 w-full animate-pulse rounded bg-muted" />
            <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
            <div className="h-6 w-24 animate-pulse rounded bg-muted" />
          </div>
        </li>
      ))}
    </ul>
  );
}
