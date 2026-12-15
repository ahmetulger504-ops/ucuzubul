# UcuzuBul anahtarsız arama doğrulaması

15 Aralık 2026, Windows geliştirme dalı. Önceki Docker ve entegrasyon çizgisi
korundu. Çalışma ağacında API anahtarı, abonelik veya üretim yayını yoktur.

## Gerçek ağ ve model sonuçları

- **Açık veri:** Barkod **3274080005003** için resmi Open Prices API yanıt vermeden
  zaman aşımına uğradı. Anahtarsız yedek, veri sahibinin ODbL
  [Open Prices yayımlanmış veri setinden](https://huggingface.co/datasets/openfoodfacts/open-prices)
  8 gerçek tarihli gözlem döndürdü. Aynı sonuç uygulamanın gerçek yerel REST
  ucundan doğrulandı. Bir dönen örnek: **Cristaline 1,5 L, 0,23 EUR, 30 Eylül
  2025, FR; kayıt 143037**. Birim alanı boş; bu bugünkü satış fiyatı, satıcı
  teklifi veya stok doğrulaması değildir. Ücret, anahtar veya Firecrawl kredisi
  kullanılmadı. Birincil API başarılı olarak raporlanmadı.
- **Gerçek yerel model:** Windows'ta kurulu **gemma4:12b**, GGUF,
  8.021.618.941 bayt, bulut kapalı ve loopback üzerinden çalıştırıldı.
  Sentetik Almanca metni İngilizceye doğru çevirdi
  (“The battery is defective. The charging cable is included.”).
  Ayrı sentetik ilan analizinde gerçek model, “Battery defective” ifadesini
  kaynak metinden aynen alıntıladı. Sonuç stok/kusur doğrulaması değil,
  `ai_interpretation` olarak etiketlendi. Aynı analiz yerel REST üzerinden
  de çalıştı. Sıcak koşulda bir ölçüm yaklaşık 0,56 sn çeviri ve 0,84 sn
  yorumdu; soğuk model veya başka donanım için hız garantisi değildir.
- **Olumsuz canlı kapsam testi:** Anahtarsız modda izinli sağlayıcısı
  yapılandırılmayan pazaryeri açık `unavailable/BLOCKED_URL` döndürdü;
  bulut, rastgele arama örneği veya örnek katalog devreye girmedi.

## Çalıştırılan doğrulamalar

| Kontrol                                         | Sonuç                                                                               |
| ----------------------------------------------- | ----------------------------------------------------------------------------------- |
| Vitest                                          | 132/132, 18 dosya                                                                   |
| Mevcut çevrimdışı Node                          | 535/535                                                                             |
| Firecrawl kredi/izin koruması (sahte sağlayıcı) | 2/2                                                                                 |
| Paket derleme, TypeScript, üretim web derlemesi | Geçti                                                                               |
| Gerçek yerel REST/MCP taşıma                    | Geçti; yetkilendirme, örnek katalog, takip verisinin yeniden başlatmada korunması   |
| Windows Chrome 390×844                          | TR/EN, kaynak etiketleri, barkod paneli, kullanıcı tıklamadan ağ isteği yapılmadığı |
| SearXNG ve self-hosted Firecrawl                | Yerel HTTP sözleşme testleri; canlı servis denemesi değil                           |
| JSON-LD                                         | Ağsız Product/Offer çıkarma; eksik alan/tahmini fiyat yok                           |
| Performans                                      | 2.000 sentetik belge, 446 belge/sn; üretim trafiği değildir                         |

## Açık kalanlar

- SearXNG ve self-hosted Firecrawl bağdaştırıcıları var ancak gerçek çalışan
  kurulum ve onaylı canlı pazaryeri indeksi bu makinede doğrulanmadı.
- Sahibinden, Dolap, Letgo, Gardrops, eBay, Kleinanzeigen, Wallapop ve
  Leboncoin için bu projeye açık otomatik canlı erişim yetkisi doğrulanmadı.
  eBay uygulama onayı ve anahtar gerektiren ayrı resmî seçenektir. Aday
  pazaryerleri ülkeye göre seçilir; keşif otomatik erişim hakkı yaratmaz.
- Gerçek perakende veya ikinci el stok kanıtı yoktur. Open Prices arşivi,
  açık veri olarak gerçek geçmiş fiyatı kanıtlar, cari teklif değildir.
- UcuzuBul'un önceki commit'i GitHub Docker çalışma zamanında geçti.
  Yeni commit'in Docker sonucu ayrı CI koşusundan doğrulanmalıdır.
- Gemma sonuçları iki sentetik örnekte doğrulandı; kapsamlı kalite veya
  kesin ilan değerlendirmesi garantisi yok.

Kurulum ve API ayrıntıları: [Anahtarsız arama yapılandırması](KEYLESS-SEARCH.md).

İlk uzak koşu, Linux'ta yarıda kalan HTTP yanıtını okuma testinde zaman
aşımı yakaladı. Sağlayıcı çağrısına ve gövde okumasına açık iptal sınırı eklendi;
test sunucusu açık soketlerini de temizliyor. Windows'taki 14 odaklı test ve
TypeScript geçti; ayrı GitHub koşusu Linux ve Docker doğrulamasını yeniden yapar.
