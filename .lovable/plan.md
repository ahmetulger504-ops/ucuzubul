# 2. El Fiyat Karşılaştırma Sitesi — Plan

Kullanıcının aradığı ürünü Sahibinden, Dolap, Letgo ve Gardrops'ta eş zamanlı olarak arayan, en ucuzdan pahalıya sıralayan, detaylı filtreleme ve "sıkıntısız ürün" doğrulaması yapan bir web uygulaması.

## Ne yapacak?

1. Kullanıcı arama kutusuna ürün adı yazar (örn. "iPhone 13", "Nike Air Force").
2. Uygulama 4 siteye eş zamanlı arama isteği gönderir (Firecrawl search + scrape).
3. Sonuçlar tek listede toplanır, fiyata göre sıralanır.
4. Filtreler ve "Doğrulama modu" seçimine göre eleme yapılır.
5. Her karta: görsel, başlık, fiyat, kaynak site (rozet), şehir/satıcı, orijinal ilana git butonu.

## Doğrulama modu (kullanıcının istediği 2 seçenek)

Arama sonuçları üstünde bir toggle:

- **Sadece sıkıntısız ilanlar** (varsayılan): Açıklamada kusur/hasar geçen ilanlar gizlenir. Türkçe negatif kelime sözlüğü ile filtre — örn. `kırık, çatlak, arızalı, sorunlu, hasarlı, çizik, ekran değişen, batarya değişen, tamir, orjinal değil, parça, defolu, lekeli, yırtık, söküklü, tadilat, aksesuarsız, kutusuz` (liste düzenlenebilir sabit olarak `src/lib/defect-keywords.ts` içinde tutulur). Ayrıca açıklama çok kısaysa (< 40 karakter) veya foto sayısı 0 ise elenir.
- **Hepsi**: Tüm ilanlar listelenir, kusurlu olanlar üzerine küçük bir uyarı rozeti eklenir ("Açıklamada 'kırık' geçiyor" gibi).

## Filtreler (sol/üst panel)

- Fiyat aralığı (min–max, TL)
- Kaynak siteler (checkbox: Sahibinden, Dolap, Letgo, Gardrops)
- Şehir (metin arama)
- Sıralama: En ucuz / En pahalı / En yeni
- Anahtar kelime dahil et / hariç tut (virgülle)
- Doğrulama modu (yukarıdaki toggle)

## Teknik uygulama

**Frontend**: TanStack Start, mevcut route yapısı.
- `src/routes/index.tsx` — arama kutusu + landing.
- `src/routes/search.tsx` — arama sonuçları, filtre paneli, sıralama, sonsuz/yükle-daha butonu. URL search params ile filtre durumu (`?q=...&min=...&sources=...&mode=safe`).

**Backend (server functions)**:
- `src/lib/marketplace-search.functions.ts` — `searchAllMarketplaces({ query, sources })` server fn. İçeride 4 kaynak için paralel Firecrawl çağrısı yapar (`Promise.allSettled`).
- `src/lib/marketplace/*.server.ts` — her site için ayrı adapter (Firecrawl search endpoint'ine site-scoped query gönderir: `site:sahibinden.com "<query>"` gibi, veya doğrudan site arama URL'ini scrape eder). Sonucu ortak `Listing` şemasına normalize eder: `{ id, title, priceTL, city, imageUrl, url, source, description, postedAt? }`.
- `src/lib/defect-detector.ts` — açıklamada kusur kelimesi taraması, `{ hasDefect, matchedTerms[] }` döner. Hem client hem server tarafında kullanılır (server tarafında ön filtre, client tarafında toggle).

**Firecrawl entegrasyonu**:
- Firecrawl connector'ünü `standard_connectors--connect` ile bağlayacağız. `FIRECRAWL_API_KEY` server env'e enjekte edilir.
- Her adapter için tercih: (a) `firecrawl.search(query, { scrapeOptions })` genel; (b) belirli site arama sayfası URL'ini `firecrawl.scrape(url, { formats: ['markdown','json'], jsonOptions: { schema } })` ile Zod şemasına çıkart.
- Hız için sonuç başına ilk 10–20 ilan; kart tıklanınca detay scrape opsiyonel (v2).

**Bekleme durumu**:
- 4 site aynı anda sorgulanır; hepsi bitmeden önce gelen sonuçlar TanStack Query ile ayrı query keyleri altında tutulabilir, ama basit tutmak için tek `useSuspenseQuery` + backend'de `Promise.allSettled` — başarısız site için karta "Sahibinden'den sonuç alınamadı" satırı gösterilir.

## Önemli uyarılar (kullanıcıya net anlatılacak)

- Bu siteler resmi API sunmaz; scraping bot koruması nedeniyle bazı sorgular boş dönebilir veya yavaşlayabilir. Firecrawl kredisi tükenirse arama başarısız olur.
- "Sıkıntısız" filtresi anahtar kelime bazlıdır — %100 garanti değildir, sadece satıcının açıklamada belirttiği bariz kusurları eler. Kullanıcı yine de ilanı orijinal kaynakta kontrol etmelidir (her kartta uyarı notu).
- Sahibinden ve Letgo çoğunlukla agresif bot koruması uygular; Dolap/Gardrops daha kolay scrape edilir. İlk sürüm sonrası hangi kaynağın ne kadar güvenilir çalıştığını birlikte göreceğiz.

## Aşamalar

1. Firecrawl connector bağla, `FIRECRAWL_API_KEY` doğrula.
2. `Listing` tipi + defect-detector + 4 marketplace adapter (önce Dolap & Gardrops gibi kolay olanlar, sonra Sahibinden & Letgo).
3. `searchAllMarketplaces` server fn.
4. `/` arama kutusu + `/search` sonuç sayfası (filtre paneli, doğrulama toggle, kart listesi).
5. SEO head metadata (Türkçe başlık/açıklama), basit tema (Türk pazaryeri hissi: temiz beyaz + turuncu vurgu — final onayı build sırasında).

Onaylarsan build moduna geçip 1. adımdan başlıyorum.
