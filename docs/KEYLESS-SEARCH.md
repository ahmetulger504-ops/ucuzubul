# UcuzuBul: anahtarsız arama yapılandırması

`UCUZUBUL_SEARCH_MODE=keyless` kullan. Bu mod Firecrawl bulutuna veya örnek kataloğa
otomatik geçmez; bir arama servisinin yapılandırılmaması ya da kaynak izninin olmaması
açıkça erişilemez sonuçtur. Önceki çevrimdışı demo ayrı moddur.

- **SearXNG:** Operatöre ait, yerel ya da özel Docker ağındaki `searxng` servisini
  `UCUZUBUL_SEARXNG_URL` ile tanımla. SearXNG'de JSON formatını etkinleştir.
  Yalnızca otomatik aramaya izin veren motorlar veya kendi [izinli indeksin](https://docs.searxng.org/dev/engines/offline/search-indexer-engines.html)
  kullanılmalı; ücretsiz, herkese açık rastgele örnekler önerilmez. [Resmî Search API](https://docs.searxng.org/dev/search_api.html).
- **Self-hosted Firecrawl:** [Resmî Compose kurulumu](https://docs.firecrawl.dev/contributing/self-host)
  özel ağda veya loopback üzerinde çalıştırılır. `UCUZUBUL_LOCAL_FIRECRAWL_URL`, yerel
  API'nin taban adresidir; bir bulut adresi veya gömülü kimlik bilgisi kabul edilmez.
  Yerel Firecrawl'ın arama sağlayıcısının da izinli olduğu ayrıca doğrulanmalı.
  Çıktı, yalnızca bir arama dizini bağlantısıdır; stok doğrulaması ve sayfa taraması yoktur.
- **Kaynak izinleri:** `UCUZUBUL_SEARXNG_APPROVED_SOURCES` ve
  `UCUZUBUL_LOCAL_FIRECRAWL_APPROVED_SOURCES` ayrı açık izin listeleridir. Boş liste
  herhangi bir pazaryerine otomatik istek göndermez. Bölge bazlı kayıtlı site adayları
  `POST /v1/commerce/marketplaces` ile görülebilir; kayıtlı olmak izin sahibi olmak değildir.
- **Geçiş:** SearXNG, sonra izin verilmiş yerel Firecrawl. Yalnızca geçici servis
  hatasında kalan toplam istek bütçesi içinden geçiş yapılır. İzin reddi,
  hız sınırı veya boş fakat başarılı yanıt, aynı isteği başka yerden dolaştırmaz.
- **Açık gıda fiyatları:** Kullanıcı barkodu seçerek
  `POST /v1/products/observed-prices` kullanabilir. Birincil
  [Open Prices API](https://openfoodfacts.github.io/documentation/docs/Open-prices/prices/prices_list/)
  zaman aşımında, aynı veri sahibinin [ODbL arşivine](https://huggingface.co/datasets/openfoodfacts/open-prices)
  sınırlı, anahtarsız barkod sorgusu yapılır. HTTP izin reddi, hız sınırı ve yönlendirmede
  bu geçiş yoktur. Stok, satıcı teklifi veya güncel kasa fiyatı değildir. Gösterilen
  tutar tarihli bir topluluk kaydıdır. Örnek veriler yalnızca testlerde kullanılır.
- **JSON-LD:** `POST /v1/products/json-ld` yalnızca verilen HTML'i okur. Ürün
  ve tekil Offer alanlarını döndürür; uzaktaki bağlamları veya URL'leri açmaz,
  ilan fiyatı ya da stok doğrulamaz. AggregateOffer'dan tekil satıcı fiyatı üretmez.
- **Gemma:** Ollama'yı bulut kapalı ve loopback ile çalıştır. Çeviri için
  `UCUZUBUL_OLLAMA_TRANSLATION_MODEL=gemma4:12b`, yerel ilan yorumu için
  `UCUZUBUL_LOCAL_LISTING_AI=1`. `POST /v1/listings/local-ai` sonucu AI yorumu
  olarak etiketlenir; deterministik fiyat, kusur veya gerçek stok değiştirilmez.
