## Amaç

Daha çok **fiyatlı** ilan yakalamak için sorgu varyantlarını genişlet ve kaynak başına toplam ilan tavanını yükselt.

## Değişiklikler

### `src/lib/marketplace/search.server.ts`

- Varyant listesini 3'ten **6**'ya çıkar (Firecrawl `site:` araması varyant başına farklı SERP getirir → dedup sonrası net ilan sayısı büyür):
  1. `site:{domain} "{query}"`
  2. `site:{domain} {query} ikinci el`
  3. `site:{domain} {query} satılık`
  4. `site:{domain} {query} fiyat` _(fiyat kelimesi snippet'te fiyat çıkma ihtimalini artırır)_
  5. `site:{domain} {query} TL`
  6. `site:{domain} {query} temiz` _(kusursuz ilanlarda sık geçer, sıkıntısız modu için besleyici)_
- `perVariant` hesabını gevşet: `Math.max(10, Math.ceil(limit * 0.6))` — her varyant kendi başına daha çok sonuç çeksin, dedup zaten fazlasını kırpar.
- Dedup sonrası `slice(limit)` yerine **fiyatlı ilanları önce, fiyatsızları sonra** koyarak `slice(limit)` uygula — böylece limit dolarken fiyatsızlar fiyatlıları dışarı atmaz.

### `src/lib/marketplace-search.functions.ts`

- `limitPerSource` üst sınırı 50 → **80**, varsayılan 30 → **50**.

### `src/routes/search.tsx`

- `queryFn` içindeki `limitPerSource: 30` → **50**.

## Notlar

- Firecrawl çağrısı arama başına 4 site × 6 varyant = **24 search call**'a çıkar (önceden 12). Kredi tüketimi iki katına çıkacak; kabul edilebilir değilse varyant sayısını 4'e indirebilirim.
- Scrape yapmadığımız için gecikme artışı sınırlı (paralel `Promise.allSettled`); pratikte 1-2 saniye ek gecikme bekliyorum.
