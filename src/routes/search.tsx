import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { zodValidator, fallback } from "@tanstack/zod-adapter";
import { z } from "zod";
import { useEffect, useMemo, useState } from "react";
import { searchMarketplaces } from "@/lib/marketplace-search.functions";
import { useExclusionKeywords } from "@/lib/use-exclusion-keywords";
import { SearchAutocomplete } from "@/components/search-autocomplete";
import { useSearchHistory } from "@/lib/use-search-history";
import {
  SOURCE_LABEL,
  type Listing,
  type MarketplaceSource,
  type SearchResponse,
} from "@/lib/marketplace/types";

const ALL_SOURCES: MarketplaceSource[] = [
  "sahibinden",
  "dolap",
  "letgo",
  "gardrops",
];

const searchSchema = z.object({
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
    const q =
      (match.search as { q?: string } | undefined)?.q?.toString() ?? "";
    const title = q
      ? `${q} — 2. el arama sonuçları · UcuzBul`
      : "Arama · UcuzBul";
    return {
      meta: [
        { title },
        {
          name: "description",
          content: q
            ? `${q} için Sahibinden, Dolap, Letgo ve Gardrops'ta en ucuz 2. el ilanlar.`
            : "2. el pazaryerlerinde ürün arama.",
        },
      ],
    };
  },
});

function parseSources(csv: string): MarketplaceSource[] {
  const set = new Set(
    csv
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean),
  );
  return ALL_SOURCES.filter((s) => set.has(s));
}

function SearchPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: "/search" });
  const sources = parseSources(search.sources);
  const query = search.q.trim();
  const {
    keywords: exclusions,
    add: addExclusion,
    remove: removeExclusion,
    clear: clearExclusions,
  } = useExclusionKeywords();
  const [exclusionInput, setExclusionInput] = useState("");
  const [headerQ, setHeaderQ] = useState(query);
  const { push: pushHistory } = useSearchHistory();

  useEffect(() => {
    if (query.length >= 2) pushHistory(query);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const searchFn = useServerFn(searchMarketplaces);

  const { data, isFetching, isError, error, refetch } = useQuery<SearchResponse>({
    queryKey: ["marketplace-search", query, sources.join(",")],
    enabled: query.length >= 2 && sources.length > 0,
    staleTime: 60_000,
    queryFn: () =>
      searchFn({
        data: { query, sources, limitPerSource: 25 },
      }),
  });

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
      list = list.filter((l) => l.priceTL !== null);
    }
    if (exclusions.length > 0) {
      list = list.filter((l) => {
        const hay = `${l.title} ${l.description}`.toLowerCase();
        return !exclusions.some((k) => hay.includes(k));
      });
    }
    if (search.min > 0) {
      list = list.filter((l) => l.priceTL !== null && l.priceTL >= search.min);
    }
    if (search.max > 0) {
      list = list.filter((l) => l.priceTL !== null && l.priceTL <= search.max);
    }
    if (search.city.trim()) {
      const c = search.city.trim().toLowerCase();
      list = list.filter((l) => (l.city ?? "").toLowerCase().includes(c));
    }
    if (search.sort === "cheap") {
      list = [...list].sort(
        (a, b) =>
          (a.priceTL ?? Number.POSITIVE_INFINITY) -
          (b.priceTL ?? Number.POSITIVE_INFINITY),
      );
    } else if (search.sort === "expensive") {
      list = [...list].sort(
        (a, b) =>
          (b.priceTL ?? Number.NEGATIVE_INFINITY) -
          (a.priceTL ?? Number.NEGATIVE_INFINITY),
      );
    }
    return list;
  }, [allListings, exclusions, search.mode, search.priced, search.min, search.max, search.city, search.sort]);

  const stats = useMemo(() => {
    const total = allListings.length;
    const clean = allListings.filter((l) => !l.hasDefect).length;
    const priced = allListings.filter((l) => l.priceTL !== null).length;
    return { total, clean, priced };
  }, [allListings]);

  const updateSearch = (patch: Record<string, unknown>) =>
    navigate({
      search: (prev: Record<string, unknown>) => ({ ...prev, ...patch }),
    });

  const toggleSource = (s: MarketplaceSource) => {
    const next = sources.includes(s)
      ? sources.filter((x) => x !== s)
      : [...sources, s];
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
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-6 py-4">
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
            <span className="font-bold tracking-tight">UcuzBul</span>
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
            className="ml-auto flex flex-1 max-w-xl items-center gap-1 rounded-xl border border-border bg-background pr-1"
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
              placeholder="Ürün ara..."
              containerClassName="flex-1"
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
              Ara
            </button>
          </form>
        </div>
      </header>

      <main className="mx-auto grid max-w-6xl gap-6 px-6 py-6 lg:grid-cols-[280px_1fr]">
        {/* Filters */}
        <aside className="space-y-5 lg:sticky lg:top-6 lg:self-start">
          <FilterCard title="Doğrulama modu">
            <label className="flex items-start gap-2 rounded-lg p-2 hover:bg-muted">
              <input
                type="radio"
                name="mode"
                checked={search.mode === "safe"}
                onChange={() => updateSearch({ mode: "safe" })}
                className="mt-1"
              />
              <div>
                <div className="text-sm font-medium">Sadece sıkıntısız</div>
                <div className="text-xs text-muted-foreground">
                  Açıklamada kusur/hasar geçen ilanlar gizlenir.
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
                <div className="text-sm font-medium">Hepsi</div>
                <div className="text-xs text-muted-foreground">
                  Tüm ilanları göster, kusurlulara uyarı işareti ekle.
                </div>
              </div>
            </label>
          </FilterCard>

          <FilterCard title="Kaynak siteler">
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
                  {perSourceCount[s] ?? 0}
                </span>
              </label>
            ))}
          </FilterCard>

          <FilterCard title="Fiyat aralığı (TL)">
            <div className="flex items-center gap-2">
              <input
                type="number"
                min={0}
                value={search.min || ""}
                onChange={(e) =>
                  updateSearch({ min: Number(e.target.value) || 0 })
                }
                placeholder="En az"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none"
              />
              <span className="text-muted-foreground">–</span>
              <input
                type="number"
                min={0}
                value={search.max || ""}
                onChange={(e) =>
                  updateSearch({ max: Number(e.target.value) || 0 })
                }
                placeholder="En çok"
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none"
              />
            </div>
          </FilterCard>

          <FilterCard title="Şehir">
            <input
              type="text"
              value={search.city}
              onChange={(e) => updateSearch({ city: e.target.value })}
              placeholder="Örn: İstanbul"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none"
            />
          </FilterCard>

          <FilterCard title="Sıralama">
            <select
              value={search.sort}
              onChange={(e) => updateSearch({ sort: e.target.value })}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm outline-none"
            >
              <option value="cheap">En ucuz</option>
              <option value="expensive">En pahalı</option>
            </select>
          </FilterCard>

          <FilterCard title="Fiyat bilgisi">
            <label className="flex items-center gap-2 rounded-lg p-2 hover:bg-muted">
              <input
                type="checkbox"
                checked={search.priced === 1}
                onChange={(e) =>
                  updateSearch({ priced: e.target.checked ? 1 : 0 })
                }
              />
              <span className="text-sm">Fiyatsız ilanları gizle</span>
            </label>
          </FilterCard>

          <FilterCard title="Asla gösterme (kendi kuralların)">
            <p className="px-1 pb-1 text-xs text-muted-foreground">
              Başlık veya açıklamada bu kelime geçen ilanlar gizlenir. Cihazında
              saklanır, aramalar arası korunur.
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
                placeholder="Örn: kılıf, replika"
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
                Ekle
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
                      title="Kaldırmak için tıkla"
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
                  Tümünü temizle
                </button>
              </>
            )}
          </FilterCard>
        </aside>

        {/* Results */}
        <section className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-baseline gap-3">
            <h1 className="text-2xl font-bold tracking-tight">
              {query ? `“${query}” için sonuçlar` : "Ürün ara"}
            </h1>
            {data && (
              <span className="text-sm text-muted-foreground">
                {filtered.length} gösteriliyor · {stats.total} bulundu ·{" "}
                {stats.clean} sıkıntısız · {stats.priced} fiyatlı
              </span>
            )}
          </div>

          {!query && (
            <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
              Aramaya başlamak için üstteki kutucuğa ürün adı yaz.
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
                    Sahibinden, Dolap, Letgo ve Gardrops taranıyor…
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Bu birkaç saniye sürebilir.
                  </div>
                </div>
              </div>
            </div>
          )}

          {isError && (
            <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">
              <div className="font-semibold text-destructive">
                Arama başarısız oldu.
              </div>
              <div className="mt-1 text-muted-foreground">
                {(error as Error)?.message}
              </div>
              <button
                onClick={() => refetch()}
                className="mt-3 rounded-lg border border-border bg-card px-3 py-1.5 text-xs font-medium"
              >
                Tekrar dene
              </button>
            </div>
          )}

          {data && (
            <>
              <SourceStatus response={data} />
              {filtered.length === 0 && !isFetching ? (
                <div className="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
                  Filtrelere uyan ilan bulunamadı. Doğrulama modunu
                  &quot;Hepsi&quot; yaparak tüm ilanları görebilirsin.
                </div>
              ) : (
                <ul className="grid gap-3">
                  {filtered.map((l) => (
                    <ListingCard key={l.id} listing={l} />
                  ))}
                </ul>
              )}
            </>
          )}

          <p className="pt-4 text-xs text-muted-foreground">
            Not: Kusur filtresi anahtar kelime bazlıdır ve %100 garanti vermez.
            Satın almadan önce ilanı orijinal kaynakta mutlaka kontrol et.
          </p>
        </section>
      </main>
    </div>
  );
}

function FilterCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <div className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </div>
      <div className="space-y-1">{children}</div>
    </div>
  );
}

function SourceStatus({ response }: { response: SearchResponse }) {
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
          title={r.error ?? ""}
        >
          <span className="font-semibold text-foreground">
            {SOURCE_LABEL[r.source]}
          </span>
          {r.error ? "hata" : `${r.listings.length} ilan`}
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

function ListingCard({ listing }: { listing: Listing }) {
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
            görsel yok
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="flex items-start justify-between gap-3">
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
          {listing.description || "Açıklama yok."}
        </p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2">
          <div className="text-lg font-bold sm:text-xl">
            {listing.priceTL !== null
              ? `${listing.priceTL.toLocaleString("tr-TR")} ₺`
              : "Fiyat belirtilmemiş"}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {listing.city && <span>{listing.city}</span>}
            {listing.hasDefect && (
              <span
                className="rounded-md border px-2 py-0.5"
                style={{
                  borderColor: "oklch(0.7 0.15 30 / 0.4)",
                  color: "oklch(0.55 0.18 30)",
                  background: "oklch(0.97 0.03 30)",
                }}
                title={`Uyarı: ${listing.matchedDefectTerms.join(", ")}`}
              >
                ⚠ kusur geçiyor
              </span>
            )}
            {!listing.hasDefect && listing.hasWarning && (
              <span
                className="rounded-md border border-border bg-muted px-2 py-0.5 text-muted-foreground"
                title={`Not: ${listing.matchedWarningTerms.join(", ")}`}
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
              İlana git ↗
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
        <li
          key={i}
          className="flex gap-4 rounded-2xl border border-border bg-card p-4"
        >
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
