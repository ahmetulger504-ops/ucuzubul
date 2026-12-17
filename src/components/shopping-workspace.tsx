import { useEffect, useState, type ReactNode } from "react";
import { LanguagePicker } from "@/lib/i18n";
import { useUiLanguage } from "@/lib/i18n-context";
import {
  HISTORY_LIMIT,
  WORKSPACE_KEY,
  WORKSPACE_LIMIT,
  WORKSPACE_CURRENCIES,
  workspaceUrl,
  workspaceAmount,
  readWorkspace,
  type WorkspaceEntry,
  type WorkspaceCurrency,
} from "@/lib/shopping-workspace";

const panel = "rounded-2xl border border-border bg-card p-4 sm:p-5";
const field = "mt-1 block w-full min-w-0 rounded-lg border bg-background px-3 py-2";
const button =
  "rounded-lg border px-3 py-2 text-sm font-semibold hover:bg-muted disabled:opacity-50";
type View = "all" | "favorites" | "compare";
const blank = {
  title: "",
  url: "",
  description: "",
  amount: "",
  currency: "TRY" as WorkspaceCurrency,
};
type PickText = (tr: string, en: string) => string;

type ClaimCategory = "condition_claim" | "fault_claim" | "included_item" | "seller_claim";
type ClaimResult = {
  listings: { listingIndex: number; status: "interpreted" | "unavailable" }[];
  findings: { listingIndex: number; category: ClaimCategory; evidence: string }[];
};
type CompareClaims = (
  listings: { title: string; description: string }[],
  target: "tr" | "en",
) => Promise<ClaimResult | null>;

export function ShoppingWorkspace({
  homeHref = "/",
  compareClaims,
  renderSelection,
}: {
  homeHref?: string;
  compareClaims?: CompareClaims;
  renderSelection?: (entries: WorkspaceEntry[]) => ReactNode;
}) {
  const { pick, locale } = useUiLanguage();
  const [entries, setEntries] = useState<WorkspaceEntry[]>([]);
  const [ready, setReady] = useState(false);
  const [canSave, setCanSave] = useState(true);
  const [draft, setDraft] = useState(blank);
  const [view, setView] = useState<View>("all");
  const [notice, setNotice] = useState<"invalid" | "full" | "added" | null>(null);
  useEffect(() => {
    try {
      setEntries(readWorkspace(window.localStorage.getItem(WORKSPACE_KEY)));
    } catch {
      setCanSave(false);
    }
    setReady(true);
  }, []);
  useEffect(() => {
    if (!ready || !canSave) return;
    try {
      window.localStorage.setItem(WORKSPACE_KEY, JSON.stringify(entries));
    } catch {
      setCanSave(false);
    }
  }, [ready, canSave, entries]);
  const add = () => {
    const url = workspaceUrl(draft.url);
    const amount = workspaceAmount(draft.amount);
    if (!url || amount === null || !draft.title.trim()) {
      setNotice("invalid");
      return;
    }
    if (entries.length >= WORKSPACE_LIMIT) {
      setNotice("full");
      return;
    }
    setEntries((current) => [
      {
        id: crypto.randomUUID(),
        title: draft.title.trim(),
        url,
        description: draft.description.trim(),
        currency: draft.currency,
        favorite: false,
        compare: false,
        history: [{ amount, at: new Date().toISOString() }],
      },
      ...current,
    ]);
    setDraft({ ...blank, currency: draft.currency });
    setNotice("added");
    setView("all");
  };
  const patch = (id: string, update: (entry: WorkspaceEntry) => WorkspaceEntry) =>
    setEntries((current) => current.map((row) => (row.id === id ? update(row) : row)));
  const stats = {
    all: entries.length,
    favorites: entries.filter((row) => row.favorite).length,
    compare: entries.filter((row) => row.compare).length,
  };
  const shown = entries.filter(
    (row) => view === "all" || (view === "favorites" ? row.favorite : row.compare),
  );
  const label = {
    all: pick("Tümü", "All"),
    favorites: pick("Favoriler", "Favorites"),
    compare: pick("Karşılaştır", "Compare"),
  };
  return (
    <div className="min-h-screen bg-background">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-5 sm:px-6">
        <a href={homeHref} className="font-bold">
          UcuzuBul
        </a>
        <LanguagePicker />
      </header>
      <main className="mx-auto grid max-w-6xl min-w-0 gap-5 px-4 pb-10 sm:px-6">
        <section className="rounded-2xl bg-muted p-5 sm:p-8">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">
            {pick("Yerel alışveriş alanı", "Local shopping workspace")}
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
            {pick(
              "İlanları elle ekle, favorilerini ayır ve gördüğün fiyatları zaman içinde kaydet. Bu ekran kayıtlarını cihazdan göndermez veya ilan bağlantılarını otomatik açmaz.",
              "Add listings manually, save favorites and track prices you observe over time. This workspace does not send your records off this device or automatically open listing links.",
            )}
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            {pick(
              "Tarayıcı verilerini silersen kayıtlar da silinir. Senkronizasyon yoktur.",
              "Clearing browser data removes these records. They are not synced.",
            )}
          </p>
        </section>
        <div className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,330px)_minmax(0,1fr)]">
          <section className={panel}>
            <h2 className="font-semibold">{pick("İlan ekle", "Add a listing")}</h2>
            <form
              className="mt-3 grid gap-3 text-sm"
              onSubmit={(event) => {
                event.preventDefault();
                add();
              }}
            >
              <label>
                {pick("Başlık", "Title")}{" "}
                <input
                  className={field}
                  maxLength={120}
                  value={draft.title}
                  onChange={(event) => setDraft({ ...draft, title: event.target.value })}
                  required
                />
              </label>
              <label>
                {pick("İlan bağlantısı", "Listing URL")}{" "}
                <input
                  className={field}
                  type="url"
                  maxLength={2000}
                  value={draft.url}
                  onChange={(event) => setDraft({ ...draft, url: event.target.value })}
                  placeholder="https://"
                  required
                />
              </label>
              <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
                <label>
                  {pick("Gözlenen fiyat", "Observed price")}{" "}
                  <input
                    className={field}
                    inputMode="decimal"
                    maxLength={14}
                    value={draft.amount}
                    onChange={(event) => setDraft({ ...draft, amount: event.target.value })}
                    required
                  />
                </label>
                <label>
                  {pick("Para birimi", "Currency")}{" "}
                  <select
                    className={field}
                    value={draft.currency}
                    onChange={(event) =>
                      setDraft({ ...draft, currency: event.target.value as WorkspaceCurrency })
                    }
                  >
                    {WORKSPACE_CURRENCIES.map((code) => (
                      <option key={code} value={code}>
                        {code}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label>
                {pick("Not veya açıklama (isteğe bağlı)", "Note or description (optional)")}{" "}
                <textarea
                  className={field}
                  rows={3}
                  maxLength={600}
                  value={draft.description}
                  onChange={(event) => setDraft({ ...draft, description: event.target.value })}
                />
              </label>
              <button className={button} type="submit" disabled={!ready}>
                {pick("İlanı kaydet", "Save listing")}
              </button>
              {notice && (
                <p role="status">
                  {notice === "added"
                    ? pick("İlan eklendi.", "Listing added.")
                    : notice === "full"
                      ? pick(
                          "100 ilan sınırına ulaştın.",
                          "The workspace holds up to 100 listings.",
                        )
                      : pick(
                          "Bir başlık, HTTP(S) bağlantısı ve geçerli pozitif fiyat gir.",
                          "Enter a title, an HTTP(S) link and a valid positive price.",
                        )}
                </p>
              )}
              {!canSave && (
                <p className="text-destructive" role="alert">
                  {pick(
                    "Tarayıcı depolaması çalışmıyor. Bu oturumdan sonra kayıtlar kalmayabilir.",
                    "Browser storage is unavailable. Entries may not survive this session.",
                  )}
                </p>
              )}
            </form>
          </section>
          <section className="min-w-0 space-y-3">
            <nav
              className="flex flex-wrap gap-2"
              aria-label={pick("İlan listeleri", "Listing lists")}
            >
              {(["all", "favorites", "compare"] as const).map((tab) => (
                <button
                  className={button + " " + (view === tab ? "bg-muted" : "")}
                  type="button"
                  key={tab}
                  aria-pressed={view === tab}
                  onClick={() => setView(tab)}
                >
                  {label[tab]} ({stats[tab]})
                </button>
              ))}
            </nav>
            {view === "compare" && (
              <p className="text-sm text-muted-foreground">
                {pick(
                  "Son gözlenen fiyatları karşılaştır. Farklı para birimleri dönüştürülmez; kargo, komisyon ve stok doğrulanmaz.",
                  "Compare the latest observed prices. Currencies are not converted, and shipping, fees or stock are not verified.",
                )}
              </p>
            )}
            {view === "compare" && shown.length > 0 && renderSelection?.(shown)}
            {view === "compare" && compareClaims && (
              <OptionalClaims
                key={shown.map((row) => row.id).join(":")}
                rows={shown}
                compareClaims={compareClaims}
              />
            )}
            {ready && !shown.length && (
              <p className={panel + " text-sm text-muted-foreground"}>
                {view === "all"
                  ? pick("İlk ilanını ekleyerek başla.", "Add your first listing to get started.")
                  : view === "favorites"
                    ? pick(
                        "İlanları favorilere ekleyerek burada topla.",
                        "Mark listings as favorites to collect them here.",
                      )
                    : pick(
                        "Yan yana görmek istediğin ilanları karşılaştırmaya ekle.",
                        "Add listings to compare them side by side.",
                      )}
              </p>
            )}
            <ul className={"grid min-w-0 gap-3 " + (view === "compare" ? "md:grid-cols-2" : "")}>
              {shown.map((entry) => (
                <WorkspaceCard
                  key={entry.id}
                  entry={entry}
                  locale={locale}
                  pick={pick}
                  patch={(update) => patch(entry.id, update)}
                  remove={() => setEntries((rows) => rows.filter((row) => row.id !== entry.id))}
                />
              ))}
            </ul>
          </section>
        </div>
      </main>
    </div>
  );
}

function OptionalClaims({
  rows,
  compareClaims,
}: {
  rows: WorkspaceEntry[];
  compareClaims: CompareClaims;
}) {
  const { pick, language } = useUiLanguage();
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    language: "tr" | "en";
    claims: ClaimResult | null;
  } | null>(null);
  const labels: Record<ClaimCategory, string> = {
    condition_claim: pick("Durum iddiası", "Condition claim"),
    fault_claim: pick("Kusur iddiası", "Fault claim"),
    included_item: pick("Dahil olduğu söylenen parça", "Claimed included item"),
    seller_claim: pick("Satıcı iddiası", "Seller claim"),
  };
  const request = async () => {
    setLoading(true);
    setResult(null);
    try {
      const claims = await compareClaims(
        rows.map(({ title, description }) => ({ title, description })),
        language,
      );
      setResult({ language, claims });
    } catch {
      setResult({ language, claims: null });
    } finally {
      setLoading(false);
    }
  };
  return (
    <section className={panel + " text-sm"}>
      <h3 className="font-semibold">
        {pick("İsteğe bağlı yerel yapay zekâ", "Optional local AI")}
      </h3>
      <p className="mt-1 text-muted-foreground">
        {pick(
          "Sadece seçtiğin 2–4 ilanın başlığı ve notu yerel araca iletilir; bağlantılar ve fiyatlar gönderilmez. İlan iddiaları doğrulanmaz.",
          "Only the titles and notes of 2–4 selected listings go to the local tool; links and prices are not sent. Listing claims are not verified.",
        )}
      </p>
      <button
        type="button"
        className={button + " mt-2"}
        disabled={loading || rows.length < 2 || rows.length > 4}
        onClick={request}
      >
        {loading
          ? pick("Yorumlanıyor…", "Analyzing…")
          : pick("İlan açıklamalarını yorumla", "Interpret listing descriptions")}
      </button>
      {result?.language === language && (
        <div className="mt-2" role="status">
          {!result.claims ? (
            pick(
              "Yerel yapay zekâ kullanılamıyor. Elle karşılaştırma çalışmaya devam eder.",
              "Local AI is unavailable. Manual comparison still works.",
            )
          ) : result.claims.findings.length === 0 ? (
            pick(
              "Yapay zekâ metinde dayanaklı bir fark bulmadı.",
              "AI did not find a supported difference in the text.",
            )
          ) : (
            <ul className="space-y-1">
              {result.claims.findings.map((finding, index) => (
                <li key={index} className="break-words">
                  <strong>{rows[finding.listingIndex]?.title}</strong> · {labels[finding.category]}:{" "}
                  {finding.evidence}
                </li>
              ))}
            </ul>
          )}
          {result.claims?.listings.some((listing) => listing.status === "unavailable") && (
            <p>{pick("Bazı ilanlar yorumlanamadı.", "Some listings could not be interpreted.")}</p>
          )}
        </div>
      )}
    </section>
  );
}

function WorkspaceCard({
  entry,
  locale,
  pick,
  patch,
  remove,
}: {
  entry: WorkspaceEntry;
  locale: string;
  pick: PickText;
  patch: (update: (entry: WorkspaceEntry) => WorkspaceEntry) => void;
  remove: () => void;
}) {
  const [amount, setAmount] = useState("");
  const [invalid, setInvalid] = useState(false);
  const [confirmRemove, setConfirmRemove] = useState(false);
  const price = new Intl.NumberFormat(locale, {
    style: "currency",
    currency: entry.currency,
    maximumFractionDigits: 4,
  });
  const currencyLabel = entry.currency;
  const latest = entry.history.at(-1)!;
  const date = (value: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(
      new Date(value),
    );
  const series = entry.history.map((point) => point.amount);
  const min = Math.min(...series),
    max = Math.max(...series);
  const points = series
    .map(
      (value, index) =>
        `${10 + (280 * index) / Math.max(1, series.length - 1)},${64 - 56 * ((value - min) / (max - min || 1))}`,
    )
    .join(" ");
  return (
    <li className={panel + " min-w-0 break-words"}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold">{entry.title}</h3>
          <p className="text-lg font-semibold">
            {price.format(latest.amount)}{" "}
            <span className="text-xs text-muted-foreground">({currencyLabel})</span>
          </p>
          <p className="text-xs text-muted-foreground">
            {pick("Elle kaydedilen fiyat:", "Manually observed price:")}{" "}
            <time dateTime={latest.at}>{date(latest.at)}</time>
          </p>
        </div>
        <a className="text-sm underline" href={entry.url} target="_blank" rel="noopener noreferrer">
          {pick("İlanı aç", "Open listing")} ↗
        </a>
      </div>
      {entry.description && (
        <p className="mt-2 whitespace-pre-wrap text-sm text-muted-foreground">
          {entry.description}
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          className={button}
          type="button"
          aria-pressed={entry.favorite}
          onClick={() => patch((row) => ({ ...row, favorite: !row.favorite }))}
        >
          {entry.favorite
            ? pick("Favoriden çıkar", "Remove favorite")
            : pick("Favoriye ekle", "Add favorite")}
        </button>
        <button
          className={button}
          type="button"
          aria-pressed={entry.compare}
          onClick={() => patch((row) => ({ ...row, compare: !row.compare }))}
        >
          {entry.compare
            ? pick("Karşılaştırmadan çıkar", "Remove from compare")
            : pick("Karşılaştırmaya ekle", "Add to compare")}
        </button>
        <button className={button} type="button" onClick={() => setConfirmRemove(!confirmRemove)}>
          {pick("Sil…", "Delete…")}
        </button>
      </div>
      {confirmRemove && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={button} onClick={remove}>
            {pick("İlanı ve geçmişini sil", "Delete listing and history")}
          </button>
          <button type="button" className={button} onClick={() => setConfirmRemove(false)}>
            {pick("Vazgeç", "Cancel")}
          </button>
        </div>
      )}
      <details className="mt-4">
        <summary className="cursor-pointer font-semibold">
          {pick("Fiyat geçmişi", "Price history")} ({entry.history.length})
        </summary>
        {series.length > 1 && (
          <figure className="my-2">
            <svg
              className="h-20 w-full text-teal-600"
              viewBox="0 0 300 72"
              preserveAspectRatio="none"
              role="img"
              aria-label={pick(
                "Elle kaydedilen fiyat geçmişi çizgisi",
                "Trend of manually recorded prices",
              )}
            >
              <polyline
                points={points}
                fill="none"
                stroke="currentColor"
                vectorEffect="non-scaling-stroke"
                strokeWidth="2"
              />
            </svg>
            <figcaption className="text-xs text-muted-foreground">
              {pick("En düşük", "Lowest")} {price.format(min)} · {pick("En yüksek", "Highest")}{" "}
              {price.format(max)}
            </figcaption>
          </figure>
        )}
        <ol className="mt-2 max-h-36 space-y-1 overflow-auto text-xs text-muted-foreground">
          {[...entry.history].reverse().map((point, index) => (
            <li key={point.at + index}>
              <time dateTime={point.at}>{date(point.at)}</time> · {price.format(point.amount)}
            </li>
          ))}
        </ol>
        <form
          className="mt-2 flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            const next = workspaceAmount(amount);
            if (next === null) {
              setInvalid(true);
              return;
            }
            patch((row) => ({
              ...row,
              history: [...row.history, { amount: next, at: new Date().toISOString() }].slice(
                -HISTORY_LIMIT,
              ),
            }));
            setAmount("");
            setInvalid(false);
          }}
        >
          <label className="text-sm">
            {pick("Yeni gözlenen fiyat", "New observed price")} ({currencyLabel}){" "}
            <input
              className={field}
              maxLength={14}
              inputMode="decimal"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              required
            />
          </label>
          <button className={button} type="submit">
            {pick("Fiyatı ekle", "Add price")}
          </button>
        </form>
        {invalid && (
          <p className="mt-2 text-xs text-destructive" role="alert">
            {pick("Geçerli bir pozitif fiyat gir.", "Enter a valid positive price.")}
          </p>
        )}
      </details>
    </li>
  );
}
