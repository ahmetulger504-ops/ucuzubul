import { ArchiveLinks } from "@/components/archive-links";
import { LanguagePicker } from "@/lib/i18n";
import { useUiLanguage } from "@/lib/i18n-context";
import {
  REGIONS,
  suggestRegion,
  regionSources,
  isRegion,
  type Region,
} from "@ucuzubul/core/regions";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SearchAutocomplete } from "@/components/search-autocomplete";
import { useSearchHistory } from "@/lib/use-search-history";

export const Route = createFileRoute("/")({
  component: Index,
});

function Index() {
  const { t, pick, regionName, language } = useUiLanguage();
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [country, setCountry] = useState<Region | "">("");
  useEffect(() => {
    const detected = suggestRegion(
      navigator.language,
      Intl.DateTimeFormat().resolvedOptions().timeZone,
    );
    if (detected) setCountry(detected);
  }, []);
  useEffect(() => {
    document.title =
      language === "en"
        ? "UcuzuBul · Compare second-hand listings"
        : "UcuzuBul · İkinci el ilanları karşılaştır";
  }, [language]);
  const { push: pushHistory } = useSearchHistory();

  const submit = (val: string) => {
    const query = val.trim();
    if (query.length < 2 || query.length > 120 || !country) return;
    pushHistory(query);
    navigate({
      to: "/search",
      search: {
        q: query,
        country,
        sources: regionSources(country).join(","),
        mode: "safe",
        sort: "cheap",
        min: 0,
        max: 0,
        city: "",
        priced: 0,
      },
    });
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-[oklch(0.98_0.02_60)] to-background">
      <header className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-5 sm:px-6">
        <div className="flex items-center gap-2">
          <span
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-lg font-bold"
            style={{
              background: "var(--color-brand)",
              color: "var(--color-brand-foreground)",
            }}
          >
            U
          </span>
          <span className="text-base font-bold tracking-tight sm:text-lg">UcuzuBul</span>
        </div>
        <nav className="flex items-center gap-2 text-xs text-muted-foreground sm:text-sm">
          <LanguagePicker />
          <Link
            to="/workspace"
            className="rounded-lg border px-2 py-1 font-semibold text-foreground"
          >
            {pick("Alışveriş alanı", "Shopping workspace")}
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-3xl px-4 pt-7 pb-16 text-center sm:px-6 sm:pt-14">
        <span
          className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium"
          style={{
            background: "var(--color-brand-soft)",
            color: "var(--color-brand)",
          }}
        >
          <span className="h-1.5 w-1.5 rounded-full" style={{ background: "var(--color-brand)" }} />
          {country
            ? pick(
                `${regionSources(country).length} pazaryeri`,
                `${regionSources(country).length} marketplaces`,
              )
            : t("Önce bir ülke seç")}
        </span>
        <h1 className="mt-5 text-balance text-4xl font-extrabold tracking-tight sm:text-5xl">
          {pick("İkinci el ilanlarını karşılaştır.", "Compare second-hand listings.")}
        </h1>
        <p className="mt-4 text-base text-muted-foreground sm:text-lg">
          {pick(
            "Ürünü ve ülkeyi seç. İlanları bul, gördüğün fiyatları kaydet ve değişimleri takip et.",
            "Choose a product and country. Find listings, save asking prices and track changes.",
          )}
        </p>

        <label className="mt-6 inline-flex items-center gap-2 text-sm">
          {t("Arama ülkesi")}
          <select
            className="rounded-lg border bg-card p-2"
            value={country}
            onChange={(e) => {
              if (isRegion(e.target.value)) setCountry(e.target.value);
            }}
          >
            <option value="" disabled>
              {t("Ülke seç")}
            </option>
            {Object.entries(REGIONS).map(([code, r]) => (
              <option key={code} value={code}>
                {regionName(code, r.label)}
              </option>
            ))}
          </select>
        </label>
        <p className="text-xs text-muted-foreground">
          {t(
            "Ülke cihazın dil ve saat diliminden önerilir. Belirsiz ya da desteklenmeyen konumlarda ülkeyi sen seçersin. GPS kullanılmaz.",
          )}
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit(q);
          }}
          className="mx-auto mt-6 flex w-full max-w-2xl items-center gap-2 rounded-2xl border border-border bg-card p-2 shadow-sm"
        >
          <SearchAutocomplete
            value={q}
            onChange={setQ}
            onSubmit={submit}
            autoFocus
            placeholder={pick("Örn. iPhone 13, PS5", "e.g. iPhone 13, PS5")}
            containerClassName="min-w-0 flex-1"
            inputClassName="w-full rounded-xl bg-transparent px-2 py-3 text-base outline-none sm:px-4 placeholder:text-muted-foreground"
          />
          <button
            type="submit"
            disabled={q.trim().length < 2 || q.trim().length > 120 || !country}
            className="inline-flex items-center justify-center rounded-xl px-6 py-3 text-sm font-semibold transition disabled:opacity-50"
            style={{
              background: "var(--color-brand)",
              color: "var(--color-brand-foreground)",
            }}
          >
            {t("Ara")}
          </button>
        </form>

        <div className="mx-auto mt-6 flex max-w-2xl flex-wrap items-center justify-center gap-2 text-xs text-muted-foreground">
          <span>{t("Popüler:")}</span>
          {["iPhone 13", "PlayStation 5", "Nike Air Force", t("IKEA kanepe")].map((s) => (
            <button
              key={s}
              onClick={() => setQ(s)}
              className="rounded-full border border-border bg-card px-3 py-1 transition hover:border-foreground/30"
            >
              {s}
            </button>
          ))}
        </div>

        <div className="mt-8 rounded-2xl border bg-card/70 px-3 py-4">
          <ArchiveLinks />
        </div>
        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          {[
            {
              t: t("Bölgesel site seçimi"),
              d: t("Ülkeye uygun kayıtlı kaynaklar otomatik seçilir."),
            },
            {
              t: t("Kusurlu ilanları gizle"),
              d: t("Açıklamada 'kırık, arızalı, hasarlı' geçen ilanları eleriz."),
            },
            {
              t: t("En ucuza sırala"),
              d: t("Fiyata, şehre, kaynağa göre detaylı filtre."),
            },
          ].map((f) => (
            <div key={f.t} className="rounded-2xl border border-border bg-card p-5 text-left">
              <h3 className="text-sm font-semibold">{f.t}</h3>
              <p className="mt-1 text-sm text-muted-foreground">{f.d}</p>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
