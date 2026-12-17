import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { SOURCE_DOMAIN } from "@ucuzubul/core/regions";
import { SOURCE_LABEL, type MarketplaceSource } from "@/lib/marketplace/types";
import { useUiLanguage } from "@/lib/i18n-context";
import { WORKSPACE_KEY, readWorkspace, type WorkspaceEntry } from "@/lib/shopping-workspace";
import { ArchiveLinks } from "./archive-links";

export function ManualSearch({ query, sources }: { query: string; sources: MarketplaceSource[] }) {
  const { pick, locale } = useUiLanguage();
  const [saved, setSaved] = useState<WorkspaceEntry[]>([]);
  useEffect(() => {
    const refresh = () => {
      try {
        setSaved(readWorkspace(localStorage.getItem(WORKSPACE_KEY)));
      } catch {
        setSaved([]);
      }
    };
    refresh();
    window.addEventListener("storage", refresh);
    return () => window.removeEventListener("storage", refresh);
  }, []);
  const fold = (text: string) =>
    text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "").replace(/ı/g, "i");
  const terms = fold(query).split(/\s+/);
  const matches = saved.filter((row) =>
    terms.every((term) => fold(row.title + " " + row.description).includes(term)),
  );
  return (
    <>
      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <h2 className="font-bold">{pick("Pazaryerlerinde ara", "Search marketplaces")}</h2>
        <p className="text-sm text-muted-foreground">
          {pick(
            "Otomatik arama için bir sağlayıcı bağlı değil. Seçtiğin sitenin ilanlarını Google’da yeni sekmede arayabilirsin.",
            "No automatic search provider is connected. Choose a site to search its listings on Google in a new tab.",
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          {sources.map((source) => (
            <a
              key={source}
              target="_blank"
              rel="noopener noreferrer"
              href={
                "https://www.google.com/search?" +
                new URLSearchParams({ q: "site:" + SOURCE_DOMAIN[source] + " " + query })
              }
              className="rounded-xl border bg-background px-3 py-2 text-sm font-semibold hover:bg-muted"
            >
              {SOURCE_LABEL[source]}
            </a>
          ))}
        </div>
        <div className="border-t pt-4">
          <h3 className="font-semibold">
            {pick("Alışveriş alanındaki eşleşmeler", "Matches in your workspace")} ({matches.length}
            )
          </h3>
          {matches.length > 0 && (
            <ul className="my-2 divide-y">
              {matches.map((row) => (
                <li
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
                >
                  <span className="min-w-0 break-words">{row.title}</span>
                  <strong>
                    {new Intl.NumberFormat(locale, {
                      style: "currency",
                      currency: row.currency,
                    }).format(row.history[row.history.length - 1].amount)}
                  </strong>
                </li>
              ))}
            </ul>
          )}
          <p className="my-2 text-sm text-muted-foreground">
            {pick(
              "Bu tarayıcıda sakladığın tüm ilanlarda aranır. Fiyatlar son kaydettiğin tutarlardır.",
              "Search covers all listings in this browser and shows the last prices you recorded.",
            )}
          </p>
          <Link
            to="/workspace"
            className="inline-block rounded-xl bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground"
          >
            {pick("İlan ekle ve karşılaştır", "Add and compare listings")}
          </Link>
        </div>
      </section>
      <section className="rounded-2xl border bg-card p-4 text-center">
        <ArchiveLinks />
      </section>
    </>
  );
}
