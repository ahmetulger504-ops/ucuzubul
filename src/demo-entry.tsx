import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ShoppingWorkspace } from "@/components/shopping-workspace";
import { LanguageProvider } from "@/lib/i18n";
import { useUiLanguage } from "@/lib/i18n-context";
import "./styles.css";

export function Demo() {
  const { pick } = useUiLanguage();
  return (
    <>
      <header className="border-b border-border bg-card px-4 py-3">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold">
            {pick("UcuzuBul · Anahtarsız demo", "UcuzuBul · Keyless demo")}
          </p>
          <p className="basis-full text-xs text-muted-foreground">
            {pick(
              "Canlı ilan yok. Kendi ilanlarını gir; bu demo veriyi sunucuya göndermez.",
              "No live offers. Enter your own listings; this demo does not send data to a server.",
            )}
          </p>
        </div>
      </header>
      <ShoppingWorkspace homeHref="./" />
    </>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("Demo root missing");
createRoot(root).render(
  <StrictMode>
    <LanguageProvider>
      <Demo />
    </LanguageProvider>
  </StrictMode>,
);
