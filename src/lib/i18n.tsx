import { createContext, useContext, useEffect, useState, type ReactNode } from "react";

export type UiLanguage = "tr" | "en";
export const UI_LANGUAGE_KEY = "ucuzubul-ui-language";
export function parseUiLanguage(value: unknown): UiLanguage {
  return value === "en" ? "en" : "tr";
}
export const english = {
  "Ülkeye göre pazaryerleri": "Marketplaces by country",
  "Önce bir ülke seç": "Choose a country first",
  "Ürününü yaz, seçili ülkedeki pazaryerlerinde arayalım. Açıklamada kusur belirtilen ilanları otomatik gizleyelim.":
    "Enter a product to search marketplaces in the selected country. Hide listings with disclosed defects automatically.",
  "Arama ülkesi": "Search country",
  "Ülke seç": "Choose a country",
  "Ülke cihazın dil ve saat diliminden önerilir. Belirsiz ya da desteklenmeyen konumlarda ülkeyi sen seçersin. GPS kullanılmaz.":
    "Country suggestions use your device language and time zone. Choose manually if the location is uncertain or unsupported. GPS is not used.",
  "Örn: iPhone 13, Nike Air Force 1, kanepe, PS5": "E.g. iPhone 13, Nike Air Force 1, sofa, PS5",
  Ara: "Search",
  "Popüler:": "Popular:",
  "IKEA kanepe": "IKEA sofa",
  "Bölgesel site seçimi": "Regional marketplaces",
  "Ülkeye uygun kayıtlı kaynaklar otomatik seçilir.":
    "Configured sources for the country are selected automatically.",
  "Kusurlu ilanları gizle": "Hide listings with defects",
  "Açıklamada 'kırık, arızalı, hasarlı' geçen ilanları eleriz.":
    "Filter listings that mention breakage, faults, or damage.",
  "En ucuza sırala": "Sort by lowest price",
  "Fiyata, şehre, kaynağa göre detaylı filtre.": "Filter by price, city, and source.",
  "Ürün ara...": "Search for a product...",
  "Doğrulama modu": "Listing condition filter",
  "Sadece sıkıntısız": "Hide disclosed defects",
  "Açıklamada kusur/hasar geçen ilanlar gizlenir.":
    "Hide listings whose descriptions mention defects or damage.",
  Hepsi: "All",
  "Tüm ilanları göster, kusurlulara uyarı işareti ekle.":
    "Show all listings and flag disclosed defects.",
  "Yabancı dilde kusur analizi sınırlıdır; kargo ve teslimat doğrulanmaz.":
    "Foreign-language defect detection is limited; shipping and delivery are not verified.",
  "Gösterim para birimi": "Display currency",
  "Orijinal fiyat": "Original price",
  "Referans kur alınıyor.": "Loading reference exchange rates.",
  "Referans kur alınamadı. Yalnızca orijinal fiyat gösteriliyor.":
    "Reference exchange rates are unavailable. Only the original price is shown.",
  "Kaynak siteler": "Marketplace sources",
  "Seçili değil": "Not selected",
  Aranıyor: "Searching",
  "Arama hatası": "Search failed",
  "Henüz aranmadı": "Not searched yet",
  "En az": "Minimum",
  "En çok": "Maximum",
  Şehir: "City",
  "Örn: İstanbul": "E.g. Istanbul",
  Sıralama: "Sort order",
  "En ucuz": "Lowest price",
  "En pahalı": "Highest price",
  "Fiyat bilgisi": "Price information",
  "Fiyatsız ilanları gizle": "Hide listings without a price",
  "Asla gösterme (kendi kuralların)": "Exclude keywords",
  "Başlık veya açıklamada bu kelime geçen ilanlar gizlenir. Cihazında saklanır, aramalar arası korunur.":
    "Hide listings that mention these words in the title or description. Your choices are saved on this device.",
  "Örn: kılıf, replika": "E.g. case, replica",
  Ekle: "Add",
  "Kaldırmak için tıkla": "Click to remove",
  "Tümünü temizle": "Clear all",
  "Ürün ara": "Search for a product",
  "Aramaya başlamak için üstteki kutucuğa ürün adı yaz.":
    "Enter a product name above to start searching.",
  "Ürün adı 2–120 karakter arasında olmalıdır.": "The product name must be 2–120 characters.",
  "Bu birkaç saniye sürebilir.": "This may take a few seconds.",
  "Arama başarısız oldu.": "Search failed.",
  "Tekrar dene": "Try again",
  "Yerel katalog modu: Bu sonuçlar canlı pazaryeri verisi değildir. Örnek katalog kullanılıyorsa fiyatlar ve ilanlar temsili olabilir.":
    "Local catalog mode: These are not live marketplace results. Sample listings and prices may be illustrative.",
  "Bazı kaynaklar yanıt vermedi. Sonuçlar eksik olabilir.":
    "Some sources did not respond. Results may be incomplete.",
  "Kaynaklara ulaşılamadı. Bu durum ürünün satışta olmadığı anlamına gelmez.":
    "The sources could not be reached. This does not mean the product is unavailable.",
  "Filtrelere uyan ilan bulunamadı. Doğrulama modunu &quot;Hepsi&quot; yaparak tüm ilanları görebilirsin.":
    "No listings match the filters. Choose “All” in the condition filter to show all listings.",
  "Not: Kusur filtresi anahtar kelime bazlıdır ve %100 garanti vermez. Satın almadan önce ilanı orijinal kaynakta mutlaka kontrol et.":
    "The defect filter relies on keywords and cannot guarantee item condition. Check the original listing before buying.",
  hata: "error",
  "görsel yok": "no image",
  "Açıklama yok.": "No description.",
  "Fiyat belirtilmemiş": "Price not specified",
  "Fiyat belirsiz": "Uncertain price",
  "Model farklı olabilir": "Model may differ",
  "Eski ilan": "Older listing",
  "Rezerve olabilir": "May be reserved",
  "⚠ kusur geçiyor": "⚠ defect mentioned",
  "İlana git ↗": "View listing ↗",
  "Son aramalar": "Recent searches",
  Temizle: "Clear",
} as const;
type Message = keyof typeof english;
export function uiText(language: UiLanguage, message: Message): string {
  return language === "en" ? english[message] : message.replaceAll("&quot;", '"');
}
const LanguageContext = createContext({
  language: "tr" as UiLanguage,
  setLanguage: (_language: UiLanguage) => {},
});
export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, update] = useState<UiLanguage>("tr");
  useEffect(() => {
    try {
      update(parseUiLanguage(localStorage.getItem(UI_LANGUAGE_KEY)));
    } catch {
      // Storage is optional.
    }
  }, []);
  useEffect(() => {
    document.documentElement.lang = language;
  }, [language]);
  function setLanguage(value: UiLanguage) {
    update(value);
    try {
      localStorage.setItem(UI_LANGUAGE_KEY, value);
    } catch {
      // Still switch for the current session.
    }
  }
  return (
    <LanguageContext.Provider value={{ language, setLanguage }}>
      {children}
    </LanguageContext.Provider>
  );
}
export function useUiLanguage() {
  const { language, setLanguage } = useContext(LanguageContext);
  return {
    language,
    setLanguage,
    locale: language === "en" ? "en-GB" : "tr-TR",
    t: (message: Message) => uiText(language, message),
    pick: (turkish: string, englishText: string) => (language === "en" ? englishText : turkish),
    regionName: (code: string, fallback: string) => {
      try {
        return new Intl.DisplayNames([language], { type: "region" }).of(code) ?? fallback;
      } catch {
        return fallback;
      }
    },
  };
}
export function LanguagePicker() {
  const { language, setLanguage, pick } = useUiLanguage();
  return (
    <select
      aria-label={pick("Arayüz dili", "Interface language")}
      className="shrink-0 rounded border bg-background px-1 py-1 text-xs"
      value={language}
      onChange={(event) => setLanguage(parseUiLanguage(event.target.value))}
    >
      <option value="tr">Türkçe</option>
      <option value="en">English</option>
    </select>
  );
}
