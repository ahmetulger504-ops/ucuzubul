# RC2 karar ölçütleri

RC2 bir sürüm adayıdır; bu belge sürüm veya üretim dağıtımı yapmaz.

| Alan            | Yayın öncesi ölçüt                                                                                                                                                          |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Temel değer     | Kullanıcı boş çalışma alanından iki kendi ilanını ekleyebilmeli, favoriye/karşılaştırmaya koyabilmeli, fiyat tarihçesini görebilmeli ve yenilemeden sonra geri dönebilmeli. |
| Anahtarsız demo | Statik çıktı anahtar veya sunucu istememeli; ağ erişimi ve örnek ilan iddiası olmamalı.                                                                                     |
| Yerel model     | İddialar doğru ilana bağlanmalı; alıntı yoksa eksik bilgi diye görünmeli. Gemma yoksa manuel çalışma kullanılabilir kalmalı.                                                |
| Veri bütünlüğü  | Özel katalog yeniden başlatmada korunmalı; yetkisiz yazım reddedilmeli; hatalı ağ yanıtı eski kataloğu silmemeli.                                                           |
| Ağ ve izinler   | Otomatik yenileme yalnız açıkça izinli sabit URL'lerle, etkinleştirilince çalışmalı. Dış sağlayıcı yoksa izin kısıtı atlanmamalı.                                           |
| Teknik kanıt    | Önceki ve yeni testler, sıfır ESLint uyarısı, paketler ve web derlemesi, Docker/REST/MCP, masaüstü ve mobil akış, iki dil ve hata durumları.                                |
| Yayın kapsamı   | Canlı eBay ve Türkiye ikinci el kapsamı onay ve canlı kanıt olmadan vaat edilmez. Demo barındırma ve etiket/sürüm yayını ayrı onay gerektirir.                              |

Yedekleme ve birden fazla cihaz kullanımı önemli sonraki adımlardır.
Fiyat grafiği yalnız elle alınan gözlemleri gösterir; bildirim veya
otomatik mağaza fiyat geçmişi değildir. Üretim zafiyet testi veya yük testi
yapılmış sayılmaz.

## 16 Aralık 2026 doğrulama kaydı

- Windows: 172 uygulama testi, 535 eski çevrimdışı Node testi, 5 Python SDK
  testi, 2 kredi sınırı testi. Paketler, TypeScript, web ve statik demo derlendi;
  ESLint 0 uyarı, Prettier başarılı. Gerçek yerel REST/MCP ve takip
  kalıcılığı ayrıca doğrulandı.
- Chrome 390×844: sıfır kayıtla başlangıç, iki test amaçlı manuel kayıt,
  favori, karşılaştırma, fiyat gözlemi/grafik ve yenileme; kayıtlar kaldı.
  Katalog dosyası tamamen yeniden yüklemeden sonra kaldı, silince geri gelmedi.
  Statik demo ayrıca dış istek olmadan aynı Chrome boyutunda çalıştı.
- Gerçek Gemma 4:12B, Windows üzerinde bulutsuz bir sentetik örnekte iki ilana
  pil arızasını ve dahil olan kabloyu doğru bağladı (13,5 sn soğuk çağrı).
  Ayrı çeviri model kodunu, 120,50 EUR tutarını ve kablonun dahil olmadığı
  bilgisini korudu (11,6 sn). Bunlar geniş kalite veya hız garantisi değildir.
- URL yenileme testleri çevrimdışıdır. Katalog dosyası yeniden başlatmada ayrı
  bir gerçek HTTP kontrolünde doğrulandı. İzinli gerçek elektronik kaynağı
  olmadığı için dış satıcı yenilemesi canlı olarak doğrulanmadı.

Son dal çalışma zamanlarını GitHub Actions üzerinden incele. RC2'yi anahtarsız
ve yerel alışveriş akışıyla sınırlandır; eBay üretim erişimi, Türkiye canlı
elektronik ve herkesin açabileceği barındırılmış demo ayrı aşamalardır.
