# Anahtarsız canlı satıcı fiyatı ve SearXNG çalışma zamanı

Bu kayıt 15 Aralık 2026'da mevcut geliştirme dalına eklenen ikinci kanıtı içerir.
Daha önceki [Open Prices ve Gemma raporu](DEC15-KEYLESS-VERIFICATION.md) korunmuştur.

## Fransa: gerçek ve tarihli istasyon bildirimi

Fransız Ekonomi Bakanlığının [resmî anlık akaryakıt veri seti](https://www.data.economie.gouv.fr/explore/assets/prix-des-carburants-en-france-flux-instantane-v2/api/) ve
[yeniden kullanım şartları](https://www.prix-carburants.gouv.fr/rubrique/opendata/)
esas alındı. Uygulamadaki `POST /v1/products/fuel-prices` ucu Fransa posta
kodu ve seçilen yakıtla çalışır. Ücretsiz kamu veri kaynağı ise Firecrawl ya da
başka bir sağlayıcı anahtarı istemez.

Gerçek Windows REST koşusu, **2026-12-15 20:22:32 UTC** zamanında
**Paris 75015, Gazole** için **6 istasyon kaydı** döndürdü. Örnek:

| İstasyon kimliği | Son bildirilen motorin | Kaynaktaki son fiyat değişikliği |
| ---------------- | ---------------------- | -------------------------------- |
| 75015011         | 2,109 EUR/L            | 15 Aralık 2026 07:31 UTC         |
| 75015036         | 2,159 EUR/L            | 14 Aralık 2026 23:00 UTC         |

Bunlar örnek veri veya fiyat tahmini değildir. Bakanlık akışından okunan
istasyon bildirimleridir. İlk örnek, sorgunun yapıldığı gün kaydedilmişti.
Okuma zamanı ve istasyonun fiyatı değiştirdiği zaman ayrı gösterilir. Bu,
istasyonun stok durumunu, açık olup olmadığını, bugünkü kasa fiyatını veya
veri setinin tamamının aynı anda güncellendiğini doğrulamaz.

- Sorgu bir kullanıcı tıklaması, sabit resmî HTTPS adresi, tam beş haneli
  posta kodu ve tanımlı yakıt türü gerektirir. Yönlendirme izlenmez.
- Boyut, süre ve istek sıklığı sınırlıdır; eşzamanlı aynı sorgular birleştirilir.
  Geçersiz, gelecekteki, yedi günden eski veya kesinti işaretli satırlar elenir.
- Servis hatası sıfır istasyonmuş gibi gösterilmez. Türkiye veya başka ülke
  fiyatıymış gibi sunulmaz.
- Arayüz: arama sayfasında ülkeyi Fransa seç, posta kodunu gir ve yakıtı seç.
  Yazı yazmak ve ülke değiştirmek canlı istek başlatmaz.

## Ayrı çalışma zamanı kontrolü

Sabitlenmiş resmî SearXNG imajı için geliştirme dalında ayrı GitHub Actions
kontrolü vardır. Bu iş gerçek SearXNG sürecini ve gerçek UcuzuBul adaptörünü
bağlar. Her iki konteyner ve istemci yalnızca iç Docker ağındadır. Tek motor
bize ait sentetik test kaynağıdır; dış pazaryerine arama veya alan adı ziyaret
etmez. İzinli ve ilgisiz alan adı ile boş arama durumları ayrı doğrulanır.
Bu çalışma, canlı Fransa fiyat isteğinden bağımsızdır ve sentetik olduğu
açıkça etiketlenir. Sonuç, bu commit'in GitHub Actions sayfasından okunur.

## Sınırlar

Fransız kamu fiyat kaynağı güncel yayımlanan satıcı fiyatını doğrulayan ayrı
bir kategoridir. Türkiye'deki pazaryerleri, eBay ürünleri, stok, kasa fiyatı
ve genel ürün araması için otomatik erişim yetkisi sağlamaz. Firecrawl
bağdaştırıcısı için önceki yerel HTTP testleri korunur. Docker CI yalnızca
geliştirme dalında çalışır; ana dal, etiket, imaj yayını ve sürüm yayını yoktur.

## Yerel doğrulama

Windows: 136/136 Vitest, 535/535 çevrimdışı Node, 5/5 Python ve 2/2
Firecrawl bütçe testi. Paketler, TypeScript, web derlemesi, Prettier ve ESLint
(0 hata; mevcut uyarılar) geçti. Gerçek yerel REST/MCP, takip kalıcılığı ve
Chrome 390×844 kontrolü sürdü.

Self-hosted Firecrawl v2.11.162 için de ayrı bir yalıtılmış CI kontrolü eklendi.
Sabit upstream sürümü, dışarı kapalı Docker ağı ve sentetik SearXNG yanıt sunucusu
kullanır; gerçek Firecrawl adaptörünün davranışını test eder, gerçek pazaryeri
erişimi sağlamaz. Sonuç ilgili CI koşusundan doğrulanmalıdır.
