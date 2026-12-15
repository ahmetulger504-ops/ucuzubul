# UcuzuBul AI v0.3.0 RC2

**Pre-release / Ön sürüm.** No stable release is being announced.

## English

Compared with [RC1](https://github.com/ahmetulger504-ops/ucuzubul/releases/tag/v0.3.0-rc.1), RC2 adds:

- A Turkish/English local shopping workspace: enter your own listings, save favorites,
  select items for comparison, and plot prices you observed. No real marketplace
  listing is generated or included in the public demo.
- Browser-side JSON, CSV, XML and RSS import, plus an optional authenticated,
  atomic local REST catalog store. Approved, exact HTTPS feed refresh is explicitly
  opt-in; malformed or unavailable responses leave previous data intact.
- Optional offline Ollama Gemma 4:12B comparison of up to four listing
  descriptions, with evidence attributed to the original listing. Translation
  rejects changes to model codes or numeric claims.
- Keyless SearXNG and self-hosted Firecrawl adapters. Optional Best Buy and eBay
  work only with authorized access; the verified public data workflow uses
  dated French government fuel observations.
- A static, empty-by-default web demo, a mobile-friendly onboarding flow,
  and updated CI with zero-warning ESLint.

**Limits:** Live electronics and second-hand marketplace search are **not verified**.
The public demo has no backend or Ollama and sends no listing data to a server.
The full app can use local Ollama separately. Stored browser data does not sync
between devices; observation charts are not marketplace or completed-sale history.
The eBay production-access packet is a draft, not an approved application.

## Türkçe

[RC1’e](https://github.com/ahmetulger504-ops/ucuzubul/releases/tag/v0.3.0-rc.1) göre RC2:

- Manuel ilan, favori, karşılaştırma ve kendi fiyat gözlemlerinden grafik sunan,
  Türkçe ve İngilizce yerel alışveriş çalışma alanı ekler.
- JSON, CSV, XML ve RSS dosyalarını tarayıcıda açar; isteğe bağlı özel REST
  deposunda katalog yeniden başlatmada kalır. Yalnız açıkça izinli, tam HTTPS
  adresleri otomatik yenilenebilir. Hatalı yanıt eski kaydı değiştirmez.
- Yerel Ollama Gemma 4:12B, en fazla dört ilanın açıklamasındaki iddiaları
  doğru ilana bağlar. Çeviri, model kodu ya da fiyat rakamı değişirse reddedilir.
- Anahtarsız SearXNG ve self-hosted Firecrawl desteği sağlar. Best Buy ve eBay
  yalnız yetkili erişimle açılır. Gerçek açık veri testi Fransa akaryakıt
  gözlemlerine aittir, elektronik ilanı değildir.
- Boş başlayan statik demo, mobil ilk kullanım ekranı ve sıfır ESLint uyarılı CI ekler.

**Sınırlar:** Canlı elektronik ve ikinci el araması **doğrulanmadı**. Herkese
açık demo arka uç veya Ollama kullanmaz, ilan verisini sunucuya göndermez.
Ollama tam uygulamada isteğe bağlıdır. Tarayıcı kayıtları cihazlar arasında
eşitlenmez; fiyat grafiği yalnız kullanıcının gözlemlerini gösterir.
eBay üretim erişimi belgesi başvuru taslağıdır; onay değildir.

## Install / Kurulum

[Public keyless demo](https://ahmetulger504-ops.github.io/ucuzubul/) ·
[English quickstart](docs/RELEASE-QUICKSTART-EN.md) ·
[Türkçe ilk kullanım](docs/FIRST-USE.md)

The keyless demo ZIP contains static files. Extract it and serve the folder
with a static HTTP server (for example, `python -m http.server 8080`), then
open `http://localhost:8080`. It contains no user data, credentials, or sample offers.

ZIP statik dosyalardan oluşur. Arşivi açtıktan sonra klasörü bir statik HTTP
sunucusunda çalıştır. ZIP, kişisel veri, anahtar veya örnek ilan içermez.
