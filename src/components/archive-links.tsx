import { Link } from "@tanstack/react-router";
import { regionSources } from "@ucuzubul/core/regions";
import { useUiLanguage } from "@/lib/i18n-context";

const products = [
  ["iPhone 13 Pro 128 GB", "TR"],
  ["PlayStation 5", "TR"],
  ["Vivo X200 Pro 512 GB", "DE"],
] as const;

export function ArchiveLinks() {
  const { pick, regionName } = useUiLanguage();
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-muted-foreground">
        {pick(
          "16 Aralık 2026 arşivi · Geçmiş fiyatlar",
          "16 December 2026 archive · Historical prices",
        )}
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        {products.map(([q, country]) => (
          <Link
            key={q}
            to="/search"
            search={{
              q,
              country,
              archive: 1,
              sources: regionSources(country).join(","),
              mode: "safe",
              sort: "cheap",
              min: 0,
              max: 0,
              city: "",
              priced: 0,
            }}
            className="rounded-xl border bg-card px-3 py-2 text-sm font-medium hover:border-foreground/40"
          >
            {q}{" "}
            <span className="text-xs text-muted-foreground">· {regionName(country, country)}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}
