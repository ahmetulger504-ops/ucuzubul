# İlk kullanım: alışveriş çalışma alanı

1. UcuzuBul'u aç ve **Alışveriş çalışma alanı**na gir. API anahtarı veya hesap gerekmez.
2. Almayı düşündüğün bir ilanın başlığını, HTTPS bağlantısını, görünen fiyatını ve
   açıklamasını ekle. İkinci ilanı da aynı şekilde gir. Doğru para birimini seç.
   Garanti veya kusur bilinmiyorsa ilanı doğrulanmış gibi işaretleme.
3. Favorileri işaretle ve karşılaştırılacak ilanları seç. Farklı para birimleri
   otomatik olarak birbirine çevrilmez. İlanların kargo ve garanti koşullarını
   satıcı metninden veya kendi notlarından kontrol et.
4. Aynı ilanın fiyatı değiştiğinde yeni bir gözlem kaydet. Grafik yerel ve
   tarihli kayıtları gösterir; mağazanın tüm geçmişi ya da satış fiyatı değildir.
5. Yerel Ollama açık ve izin verilmişse seçili en fazla dört ilanın metnindeki
   iddiaları alıntı seviyesinde karşılaştırabilirsin. Model ilan bağlantısını
   ziyaret etmez ve söylenen kusurun veya stok durumunun doğru olduğunu doğrulamaz.

Bilgiler mevcut tarayıcı profiline ve site adresine bağlıdır; gizli mod,
tarayıcı verisini temizleme veya farklı adrese geçmek geçmişi kaybettirebilir.
Cihazlar arasında otomatik eşitleme yoktur. İlandaki telefon, adres, özel
mesaj veya ödeme bilgilerini açıklama kutusuna yapıştırma.

## Anahtarsız statik demo

```sh
npm ci --legacy-peer-deps --ignore-scripts
npm run build:demo
npm run preview:demo
```

Tarayıcıda terminalin gösterdiği yerel adresi aç. `dist/demo` statik çıktısı
arka uç, API anahtarı veya hesap gerektirmez. Sıfır örnek ilanla açılır; dış
API isteği güvenlik ilkesiyle kapalıdır. İlanlar normal tarayıcı profili
kullanıldığında yalnız o profilde saklanır. Kendi adresine statik olarak
dağıtılabilir; bu çalışmada herkese açık bir adrese dağıtılmadı.

## Kendi katalog dosyan

Arama ekranındaki **Yerel teklif dosyası karşılaştır** paneli JSON, CSV, XML
ve RSS okur. Son başarılı dosya, ham girdi olarak bu tarayıcıda kalır;
**Yerel dosyayı kaldır** ile silinebilir. Veri başkasına aitse kullanma
ve saklama hakkını önceden kontrol et. Önerilen CSV başlıkları
`id,title,price,currency,condition,reportedAt,url`.

## Yerel REST katalog deposu ve onaylı yenileme

Dosya seçeneği yoksa REST kataloğu süreç kapanınca silinir. Diskte saklamak
için `UCUZUBUL_PRODUCT_FEED_FILE` değerini, yalnız kullanıcıya açık mevcut bir
dizindeki dosyaya ayarla. Aynı dosyayı tek API süreci kullanmalı. Yerel
yüklemek ve silmek için normal API Bearer anahtarına ek olarak farklı
`UCUZUBUL_PRODUCT_FEED_IMPORT_TOKEN` gerekir. Silme ucu
`POST /v1/product-feeds/forget` ve gövdesi `{"source":"magazam"}`.

Ağ yenilemesi varsayılan olarak kapalıdır. Açmak için
`UCUZUBUL_PRODUCT_FEED_REFRESH_ENABLED=1` ve
`UCUZUBUL_PRODUCT_FEED_REFRESH_CONFIG` kullan. Operatör, sağlayıcıdan açık
kullanım iznini aldıktan sonra bire bir HTTPS URL'yi hem izin listesine
hem besleme kaydına ekler. Aşağıdaki alan adları temsilidir; gerçek veri
kaynağı veya çalışma garantisi değildir:

```json
{
  "allowedUrls": ["https://feed.example.com/data/products.json"],
  "feeds": [
    {
      "id": "remote-magaza",
      "url": "https://feed.example.com/data/products.json",
      "format": "json",
      "listingHosts": ["www.example.com"]
    }
  ],
  "intervalMs": 900000,
  "runOnStart": false
}
```

En sık 15 dakikada bir kontrol yapılabilir. Başarısız ve boş yanıt eski
kayıtları değiştirmez. Yönlendirmeler, özel ağ adresleri ve sorgu dizesi
taşıyan URL'ler kabul edilmez. İzni kaldırıp süreci yeniden başlatmak,
önceki uzak veriyi sorgularda görünmez kılar; yerel diskteki dosyanın kurum
saklama politikasına göre ayrıca yönetilmesi gerekir. Bu seçenek izinli
bir katalog içindir; pazaryeri tarayıcısı değildir.
