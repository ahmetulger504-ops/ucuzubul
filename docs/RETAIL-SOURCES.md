# Elektronik ve ikinci el: kaynak izinleri

## Resmî, isteğe bağlı API'ler

- [Best Buy Products API](https://developer.bestbuy.com/apis) ABD ürün kataloğudur. Katalog geçmiş ürünleri de içerir. Ürün fiyatının ne zaman değiştiği, stok alanının güncellenme tarihinden çıkarılmaz. API anahtarı ve [kullanım şartlarına](https://developer.bestbuy.com/legal) uyum gerekir. Resmî şartlarda **50.000/gün, 5/sn** sınırı; satış/teklif bağlamı, atıf ve marka gösterimi, sınırlı önbellek ve yeniden dağıtım koşulları vardır. Hesap açılmadı; herkese garantili ücretsiz hesap veya bu projenin onayı olduğunu varsayma.
- [eBay Browse API](https://developer.ebay.com/api-docs/buy/browse/overview.html) yeni ve ikinci el ürün araması sunar. Uygulama OAuth anahtar çifti ve [ayrı üretim erişimi](https://developer.ebay.com/api-docs/buy/static/buy-requirements.html) gerekir. [Standart çağrı sınırı](https://developer.ebay.com/develop/apis/api-call-limits) çoğu Browse çağrısı için 5.000/gündür. Proje ABD (EBAY_US) ve Birleşik Krallık (EBAY_GB) pazarlarını destekler; eBay Türkiye olarak göstermez. Sabit fiyatı olmayan veya kaynak para birimi uyuşmayan kayıtlar için fiyat üretilmez.
- Türkiye'deki [Trendyol](https://developers.trendyol.com/v3.0/docs/getting-started-1) ve [Hepsiburada](https://developers.hepsiburada.com/en) entegrasyonları satıcı hesabına bağlıdır; geneli kapsayan tüketici araması izni değildir.
- [Awin ürün akışları](https://success.awin.com/s/article/How-can-I-access-a-Product-Feed?language=en_US) izinli yayıncı ve reklamveren ilişkisine göre kullanılabilir. Veri akışına erişebilmek her koşulda yayına veya saklamaya izin verildiği anlamına gelmez. Açık erişim olmadığı için otomatik istek yapılmadı.

## Kullanım sınırları

`POST /v1/products/official-offers` ayrı, özel ve salt okunur bir uçtur. API
Bearer anahtarı, ilgili sağlayıcının sunucu tarafı kimlik bilgileri ve açık yetki
beyanı gerekir. Anahtarsız modda çalışmaz. Arama bu kaynağa otomatik geçmez.
Best Buy adaptörü açık bir arayüzde marka/dağıtım şartları ayrıca sağlanmadan
devreye alınmamalıdır. İçerik fiyat geçmişine, izleyiciye, günlüklere ve örnek
kataloğa otomatik aktarılmaz. `fetchedAt` sorgu zamanıdır, fiyatın veya
ilandaki ürünün güncellenme tarihi değildir. Kaynağa bildirilen kondisyon ve
stok iddiası, bağımsız doğrulama değildir.

## Kullanıcının kendi verisi

Kullanım hakkın olan JSON, CSV, XML veya RSS akış dosyasını tarayıcıda yerel
olarak yükleyebilir ya da kopyalayabilirsin. Tarayıcı iş akışı URL indirmez
ve içeriği sunucuya göndermez. REST ile ayrı kullanımda özel API tokeni ve
içe aktarma anahtarı gerekir; bu katalog sınırlı süreç belleğinde kalır ve
yeniden başlatmada silinir. Satıcının bildirdiği tarih ve içe aktarma zamanı
farklı alanlardır. Tarih veya kondisyon yoksa belirsiz gösterilir. Dosyayı
yüklemek, teklifin hâlâ geçerli veya stokta olduğunu doğrulamaz.

## Canlı kaynak araştırmasının sonucu

- [Pricelists.org resmî okuma API'si](https://pricelists.org/en/agent-docs)
  ve [operator koşulları](https://pricelists.org/en/terms) incelendi.
  Polonya aramasında Samsung Galaxy S25 Ultra, iPhone 17 ve RTX 5060
  için güncel teklif bulunmadı. ASUS ROG NUC RTX 5070 için [tek API
  kaydı](https://pricelists.org/api/agent/v1/products/17788034?currency=PLN&locale=pl)
  vardı; kaynak tarihi 23 Temmuz 2026, durum stok dışı. Güncel teklif olarak
  aramaya eklenmedi ve satıcı/ödeme bağlantısı açılmadı.
- [ABD GSA Auctions](https://gsa.github.io/auctions_api/basics) CC0
  kamu açık artırma akışı ve yalnız başlangıç denemeleri için DEMO_KEY
  belgeliyor. Salt okunur deneme doğrulanabilir gövde dönmedi. Bu nedenle
  ABD açık artırması veya bedeli eklenmedi. İleride bu kaynağın güncel
  teklifi doğrulansa da en yüksek teklif, satış fiyatı değildir.
- [Kanada GCSurplus](https://open.canada.ca/data/en/dataset/1a09c5c1-3554-4b70-9e53-6322a72ec7d4)
  geçmişte satılmış ürünler için açık veri sunar; açık ilan değildir.

## Gerçek kullanıcı açısından

- Yükleme ve filtreleme ekranı Türkiye ve İngilizce arayüzde fiyatı,
  para birimini, kaynak adını, bildirilen kondisyonu, varsa güvenli ürün
  bağlantısını ve kaynaktaki tarihi ayrı ayrı gösterir. Örnek:
  CSV başlıkları `id,title,price,currency,condition,reportedAt,url`.
- Tarayıcıda içe aktarılan kayıtlar sayfa açıkken tutulur; yeniden yüklemede
  kaybolabilir. REST deposu 2.000 satırla sınırlıdır ve süreç kapanınca silinir.
  Üçüncü taraf besleme URL'si sunucudan otomatik indirilmez veya izlenmez.
- Üretim anahtarı olmadan Best Buy ve eBay canlı sonuçları doğrulanmadı.
  Türkiye'de izinli, güncel elektronik/ikinci el kaynağı bulunmadı. Bunlar
  testlerin başarısızlığı değil, canlı kapsamın sınırıdır.
- Bağımsız [Fransa akaryakıt akışı](https://www.data.economie.gouv.fr/explore/assets/prix-des-carburants-en-france-flux-instantane-v2/api/)
  çalışma zamanı kontrolü elektronik kapsam kanıtı değildir. CI bir dış okuma
  yapar, gerçek SearXNG ve self-hosted Firecrawl aynı tarihli veriyi ağ
  çıkışı kapalı konteynerlerde ayrı ayrı işler. Üretimde dış sitelere
  tarama açılmaz.
