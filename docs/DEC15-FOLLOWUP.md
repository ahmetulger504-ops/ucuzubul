# 15 Aralık geliştirme ve doğrulama takibi

Bu kayıt yerel geliştirme dalı içindir. Varsayılan dal, etiket veya sürüm yayınlanmadı.

## Canlı erişim

Bu çalışmada Firecrawl'a veya pazaryerlerine otomatik canlı istek gönderilmedi: **0 kredi**.
Araştırma yalnızca kamuya açık birincil erişim kuralları üzerindeydi.

| Kaynak                                                                                     | Firecrawl canlı test kararı                                                                |
| ------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| [Sahibinden](https://www.sahibinden.com/sozlesmeler/ek-1-kullanim-kosullari-37)            | Otomatik/programatik kullanım kısıtlı; izin doğrulanmadı.                                  |
| [Dolap](https://dolap.com/hakkimizda)                                                      | İnsan erişimine açık olması otomasyon izni değil; izin doğrulanmadı.                       |
| [Letgo](https://help.letgo.com/hc/tr/articles/5329884555282-letgo-Topluluk-Kurallar%C4%B1) | Kamuya açık arama robotu istisnası, Firecrawl veya bu proje için izin olarak doğrulanmadı. |
| [Gardrops](https://www.gardrops.com/aydinlatma-metni.html)                                 | Programatik tüketici araması için izin doğrulanmadı.                                       |
| [eBay](https://developer.ebay.com/api-docs/buy/buy-requirements.html)                      | Resmî Browse API ayrı OAuth ve üretim onayı ister; Firecrawl izni doğrulanmadı.            |
| [Kleinanzeigen](https://themen.kleinanzeigen.de/nutzungsbedingungen/)                      | Otomatik erişim için açık izin gerekir; doğrulanmadı.                                      |
| [Wallapop](https://about.wallapop.com/en/legal-terms-and-conditions/)                      | Otomatik veri çıkarma kısıtları var; doğrulanmadı.                                         |
| [Leboncoin](https://www.leboncoin.fr/dc/cgu)                                               | İzin olmadan otomatik toplama/indeksleme kısıtlı; doğrulanmadı.                            |

Canlı çalıştırıcı varsayılan olarak kapalıdır. Bağımsız doğrulanmış izin listesine göre
`UCUZUBUL_APPROVED_LIVE_SOURCES` yapılandırılır. Yalnızca aynı listeden 1–4 kaynak,
kaynak başına bir arama ve en fazla 10 sonuç; scrape ve retry yoktur. Dedicated Free
anahtarına [Firecrawl panelinde](https://docs.firecrawl.dev/billing#api-key-spend-limits)
8 kredi sınırı koymadan `UCUZUBUL_FIRECRAWL_FREE_SPEND_CAP=8` ayarlanmaz.
Bu değişken tek başına sağlayıcıdaki sınırı doğrulamaz. Önceki çalıştırıcı istenen
kaynağı filtreledikten sonra arama motoruna aktarmıyordu; her çağrı artık tek kaynağa
kilitli. Resmî ücret tarifesi 10 arama sonucu başına 2 kredidir.

## Çalıştırma

- Node paketlerini derle: `npm run build:packages`.
- Yerel gerçek REST/MCP sunucuları ve örnek katalog: `node scripts/run-local-e2e.mjs`.
- Kredi ve kaynak izinleri kapısı: `node --test tests/live-budget.test.mjs`.
- Pazaryeri keşfi: `POST /v1/commerce/marketplaces`.
- Gümrük ve kargo: `POST /v1/commerce/landed-cost`. Bilinmeyen kalem tahmin edilmez;
  para tutarları kuruş/sent cinsindendir. Rota ve beyan koşulları için
  [Ticaret Bakanlığı posta ve hızlı kargo](https://www.ticaret.gov.tr/gumruk-islemleri/sikca-sorulan-sorular/bireysel/posta-ve-hizli-kargo-muafiyeti)
  veya ilgili lisanslı taşıyıcı ve gümrük müşavirinin güncel teklifini kullanın.
- Sıfır/ikinci el: `POST /v1/commerce/compare-conditions`. Tam model ve açık kondisyon
  kanıtı aynı para biriminde karşılaştırılır; istemci beyanı haricen doğrulanmış sayılmaz.
- Çeviri: `UCUZUBUL_OLLAMA_TRANSLATION_MODEL` ile yerel modeli isteğe bağlı yapılandırın.
  Orijinal metin ve fiyat korunur; yalnızca loopback yerel GGUF modellerine erişilir.
  Ollama veya model bulunmazsa uygulama çeviri yok der. Önerilen yerel Ollama
  yapılandırmasında `OLLAMA_NO_CLOUD=1` kullanın. Üretimde arayüz ve Ollama aynı
  geliştirme makinesinde veya aynı loopback alanında çalışmalıdır.
- Docker: Windows'ta Docker/WSL yok, bulutta Docker/Podman veya motor soketi yok.
  Ayrı geliştirme dalı uzaktan çalıştırmaya onaylanırsa katalog tabanlı
  Docker GitHub CI, Firecrawl harcamadan sağlık, REST/MCP ve kalıcılığı sınar.

## Son doğrulama

- Windows Vitest: 101/101; mevcut çevrimdışı Node regresyonları: 535/535; Python SDK: 5/5.
- İki ayrı kredi koruması testi, gerçek loopback REST/MCP ve üç yeni REST ucu geçti.
  REST yeniden başladıktan sonra katalog test takibi kalıcı depodan okundu ve temizlendi.
- TypeScript, paket/web üretim derlemesi, Prettier ve ESLint geçti; ESLint 0 hata, 11 uyarı.
- Windows Chrome 390×844: TR/EN geçişi, dilin yenilemeden sonra korunması, katalog ve
  gerçek Ollama yokken geri dönüş geçti. Pozitif çeviri akışı yalnızca sahte yerel
  Ollama yanıtıyla tarayıcı sonuna kadar test edildi; gerçek çeviri kalitesi doğrulanmadı.
- npm audit bu çalıştırmada 0 bilinen bağımlılık açığı raporladı; tam güvenlik garantisi değildir.
- Sentetik 2.000 belge: 462 belge/s (tek koşu, üretim trafiği değil).
- Docker imajı/çalışma zamanı, izinli canlı pazaryeri verisi ve gerçek çeviri modeli açık.
