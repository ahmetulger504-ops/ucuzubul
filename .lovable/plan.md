## Amaç
Daha çok ilan getir, sonra "en ucuz + sıkıntısız" filtresi anlamlı çalışsın. Şu an her siteden ~10 snippet çekiyoruz; çoğunda fiyat/şehir eksik olduğu için liste ince kalıyor.

## Yapılacaklar

### 1. Kaynak başına ilan sayısını artır
- `limitPerSource` üst sınırı 20 → **50**; varsayılan 10 → **30**.
- Firecrawl `search` tek çağrıda sınırlı sonuç veriyor. Her kaynak için **2-3 sorgu varyantı** paralel çalıştır ve URL bazında dedup et:
  - `site:domain "<query>"` (tam eşleşme)
  - `site:domain <query> ikinci el`
  - `site:domain <query> satılık`
- Dolap/Gardrops için ek olarak site içi arama URL'sini scrape et (`dolap.com/tr/arama?query=...`, `gardrops.com/arama?q=...`) — bu sayfalardan onlarca ilan linki + fiyat çıkıyor.

### 2. Fiyatsız ilanları da göster ama işaretle
- Şu an fiyat çıkarılamayan ilan liste sonunda kalıyor; kullanıcı bunları "fiyat sor" olarak görebilsin diye "Fiyat bilinmiyor" rozetiyle listelensin, sıralamada en alta atılsın (zaten öyle).
- Sadece "min > 0" gibi kesin fiyat filtresi aktifse fiyatsızlar gizlensin.

### 3. Snippet zenginleştirme (opsiyonel hızlı scrape)
- Snippet'inde fiyat çıkmayan ilk N (örn. 15) ilan için Firecrawl `scrape` markdown ile paralel tur at (kısa timeout, hata olursa snippet ile devam). Böylece fiyat isabet oranı belirgin artar.
- Sahibinden'de bot koruması olduğu için bu tur sık başarısız olabilir; başarısızlıkta ilan yine snippet verisiyle listede kalır.

### 4. Kusur tespitini yumuşat
- "kutusuz / faturasız / aksesuarsız" kelimelerini **kusur değil "uyarı"** kategorisine al — "sıkıntısız" modunda bunları elemesin, sadece kartta küçük not göster. Böylece filtre çok agresif olduğu için boş liste sorunu azalır.
- Ayrı bir `WARN_KEYWORDS` listesi tanımla; `detectDefects` `{ hasDefect, hasWarning, matchedTerms, warnTerms }` döndürsün.

### 5. UI'da toplam sayaç ve durum
- Sonuç sayfası başına "**X ilan bulundu · Y sıkıntısız · Z fiyatlı**" özet çubuğu.
- Kaynak rozetlerinde "N ilan" göster (Sahibinden 12, Dolap 24, ...).

## Dokunulacak dosyalar
- `src/lib/marketplace/search.server.ts` — çoklu sorgu varyantı, dedup, ops. detay scrape, artan limit.
- `src/lib/marketplace-search.functions.ts` — Zod `limitPerSource.max(50).default(30)`.
- `src/lib/defect-keywords.ts` + `src/lib/defect-detector.ts` — WARN ayrımı.
- `src/routes/search.tsx` — özet çubuğu, kaynak sayaçları, "fiyatsızları gizle" toggle'ı.

## Notlar
- Firecrawl kredisi 3x sorgu × 4 site = tek arama başına ~12 arama çağrısı + opsiyonel ~15 scrape. Kullanım artacak; kabul edilebilir mi diye onayını bekliyorum. Kredi tasarrufu istersen varyant sayısını 2'ye indiririm veya detay scrape'i kapalı bırakırım.
