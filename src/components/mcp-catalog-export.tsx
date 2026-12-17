import { useUiLanguage } from "@/lib/i18n-context";
import { selectedCatalog } from "@/lib/mcp-catalog";
import type { WorkspaceEntry } from "@/lib/shopping-workspace";

export function McpCatalogExport({ entries }: { entries: WorkspaceEntry[] }) {
  const { pick } = useUiLanguage();
  const rows = selectedCatalog(entries);
  function download() {
    const data = new Blob([JSON.stringify(rows, null, 2) + "\n"], { type: "application/json" });
    const href = URL.createObjectURL(data);
    const link = document.createElement("a");
    link.href = href;
    link.download = "ucuzubul-katalog.json";
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
  return (
    <section className="space-y-2 rounded-xl border bg-card p-4 text-sm">
      <h2 className="font-semibold">
        {pick("Yapay zekâ asistanıyla kullan", "Use with an AI assistant")}
      </h2>
      <p className="text-muted-foreground">
        {pick(
          "Dosya seçtiğin ilanların başlıklarını, bağlantılarını, son fiyatlarını ve kayıt tarihlerini içerir. Asistanına bağlamadan önce kişisel bilgileri kontrol et.",
          "The file contains titles, links, last prices and dates of the selected listings. Check for personal information before connecting it to your assistant.",
        )}
      </p>
      {rows.length < entries.length && (
        <p role="status">
          {pick(
            "Yalnızca desteklenen sitelerin herkese açık HTTPS ilan bağlantıları ve ülkeyle eşleşen para birimleri eklenir. Yinelenen bağlantılar birleştirilir.",
            "Only public HTTPS listing links from supported sites with the local currency are eligible. Duplicate links are combined.",
          )}
        </p>
      )}
      <button
        type="button"
        disabled={!rows.length}
        onClick={download}
        className="rounded-lg border px-3 py-2 font-semibold hover:bg-muted disabled:opacity-50"
      >
        {pick("MCP kataloğunu indir", "Download MCP catalog")} ({rows.length}/{entries.length})
      </button>
      {rows.length > 0 && (
        <details>
          <summary className="cursor-pointer">
            {pick("Asistana bağlama", "Connect to an assistant")}
          </summary>
          <p className="my-2">
            {pick(
              "İndirdiğin dosyayı UcuzuBul MCP klasörüne taşı. Codex için bu komutu çalıştır ve çıktıyı istemci ayarlarına ekle. Diğer istemciler için codex yerine claude, cursor, gemini veya vscode yaz.",
              "Move the file to the UcuzuBul MCP folder. Run this command and add the result to your Codex settings. Replace codex with claude, cursor, gemini or vscode for other clients.",
            )}
          </p>
          <code className="block break-all rounded-md bg-muted p-2 text-xs">
            node ucuzubul.mjs --config codex --catalog ucuzubul-katalog.json
          </code>
        </details>
      )}
    </section>
  );
}
