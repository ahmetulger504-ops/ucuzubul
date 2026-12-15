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
        ? "UcuzBul · Compare second-hand listings"
        : "UcuzBul · İkinci el ilanları karşılaştır";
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
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-6">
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
          <span className="text-lg font-bold tracking-tight">UcuzBul</span>
        </div>
        <nav className="flex items-center gap-2 text-sm text-muted-foreground">
          <LanguagePicker />
          <Link
            to="/workspace"
            className="rounded-lg border px-2 py-1 font-semibold text-foreground"
          >
            {pick("Alışveriş alanı", "Shopping workspace")}
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-3xl px-6 pt-16 pb-24 text-center sm:pt-24">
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
                `${regionSources(country).length} pazaryeri, tek arama`,
                `${regionSources(country).length} marketplaces, one search`,
              )
            : t("Önce bir ülke seç")}
        </span>
        <h1 className="mt-6 text-4xl font-extrabold tracking-tight sm:text-6xl">
          {pick("İkinci elin en ucuzunu bul.", "Find the lowest second-hand prices.")}
        </h1>
        <p className="mt-4 text-base text-muted-foreground sm:text-lg">
          {t(
            "Ürününü yaz, seçili ülkedeki pazaryerlerinde arayalım. Açıklamada kusur belirtilen ilanları otomatik gizleyelim.",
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
          className="mx-auto mt-10 flex w-full max-w-2xl flex-col gap-3 rounded-2xl border border-border bg-card p-2 shadow-sm sm:flex-row sm:items-center sm:gap-2"
        >
          <SearchAutocomplete
            value={q}
            onChange={setQ}
            onSubmit={submit}
            autoFocus
            placeholder={t("Örn: iPhone 13, Nike Air Force 1, kanepe, PS5")}
            containerClassName="w-full flex-1"
            inputClassName="w-full rounded-xl bg-transparent px-4 py-3 text-base outline-none placeholder:text-muted-foreground"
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

        <div className="mt-16 grid gap-4 sm:grid-cols-3">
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
