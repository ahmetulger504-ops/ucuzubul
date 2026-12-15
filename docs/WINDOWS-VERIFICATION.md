# Windows doğrulama kontrol noktası

15 Aralık 2026, Windows, Node.js 24.24.0, npm 10.9.4, Python 3.12.16.
Kaynak: `ucuzubul-live-verification-checkpoint.zip`. Orijinal ZIP ve mevcut
GitHub geçmişi değiştirilmedi. Çalışma dalı: `feat/windows-international-verification`.
Bu belge kararlı sürüm doğrulaması değildir.

## Bu çalışma kopyasında

- Firecrawl 4.60 v2 sözleşmesi yerel bir HTTP sunucusuyla doğrulandı. SDK'da
  `maxRetries: 0` hiç istek göndermiyordu; tek SDK denemesi ayarlandı.
  Ülke ve yalnızca web araması alanları tip denetiminden geçiyor.
- Sabit Firecrawl adresi, arama ve sayfa okuma için ayrı süreç içi dakika sınırı,
  iptal kontrolü ve hatalarda ham istisnanın dışarı taşınmaması eklendi.
  Süreç içi sınır, birden çok sunucu için ortak kota veya fatura garantisi değildir.
- Belirsiz veya desteklenmeyen coğrafi saat diliminde ana sayfa ülke seçimi istiyor.
  Kaynak durumları bağlantı hatası ile sıfır ilanı ayrı gösteriyor.
- Orijinal fiyat korunur. EUR, USD, GBP ve TRY tahmini gösteriminde tarih ve kaynak
  açıklanır; kargo, vergi ve ödeme kuru dahil değildir. Eksik, eski veya farklı
  tarihli veri tahmine dönüştürülmez. Frankfurter üç kuru aynı tarih için döndürdü.
- Almanca, Fransızca, İspanyolca, İtalyanca ve Hollandaca için sınırlı açık kusur
  ifadeleri eklendi. Bu bir durum garantisi veya tam ilan çevirisi değildir.
- npm kilidi, yerel kurulum belgeleri ve kontrollü canlı test iş akışı eklendi.
  Canlı test için kaynak erişim izni ve açık kredi onayı gerekir.

## Bu Windows doğrulamasında geçenler

| Kontrol                                                  | Sonuç                                                                                   |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Node çevrimdışı regresyon                                | 535/535                                                                                 |
| Vitest, REST/MCP ve Firecrawl yerel sözleşme testi dahil | 91/91                                                                                   |
| Python SDK                                               | 5/5                                                                                     |
| Çalışma alanı derlemesi ve TypeScript                    | Geçti                                                                                   |
| Web üretim derlemesi                                     | Geçti                                                                                   |
| ESLint                                                   | 0 hata, mevcut uyarılar var                                                             |
| Prettier                                                 | Geçti                                                                                   |
| npm bağımlılık denetimi                                  | 0 bildirilen güvenlik açığı                                                             |
| Windows Chrome, 390×844                                  | Ülke seçimi, yerel katalog etiketi, ilan kartı, taşma ve tarayıcı hatası kontrolü geçti |
| npm kilidi                                               | `npm ci --dry-run --offline` geçti                                                      |

Bazı paket ve üretim derlemesi uyarıları vardır. Yerel başarı sonuçları canlı
pazaryeri erişimini, güvenlik garantisini veya Docker çalışma zamanını kanıtlamaz.
Ayrıntılı komut çıktıları çalışma klasörünün yanındaki `tools` dizinindedir.

## Ölçüm ve açık işler

Aynı sentetik 2.000 belge yükünde karşılaştırılan iki çalıştırma: 368 → 490 belge/s
(yaklaşık %33 artış). Önbellek simülasyonu soğuk 4, sıcak 0 sağlayıcı çağrısı.
Bu tek karşılaştırma ölçümüdür; üretim verisi, garanti edilen hız veya gerçek maliyet değildir.

- Canlı Firecrawl/pazaryeri doğrulaması yapılmadı. Anahtar veya kredi kullanılmadı.
  [Erişim ve GitHub Secrets kurulumu](MARKETPLACE-ACCESS.md) yol gösterir. Güncel
  sağlayıcı şartlarının ve kaynak başına otomatik erişim izninin doğrulanması gerekir.
- Bu Windows'ta Docker motoru bulunmadığından imaj ve canlı konteyner çalıştırılmadı.
  GitHub Actions dosyaları henüz uzakta çalıştırılmadı.
- Tam İngilizce arayüz, otomatik ilan çevirisi, onaylı yeni kaynak API'leri,
  doğrulanmış kargo/gümrük maliyeti, uluslararası fiyat geçmişi ve dış bildirimler
  bu kontrol noktasında bitmedi. Mevcut Türkçe fiyat izleme çekirdeği korunur.
- GitHub'a göndermeden önce geliştirme dalındaki fark ve testler gözden geçirilmeli.
  Varsayılan dal, sürüm etiketi ve mevcut yayın korunmalı. Kararlı sürüm, yetkili
  canlı doğrulama ve Docker dahil tüm yayın koşulları geçip kullanıcı onayladığında
  yayımlanmalıdır.
