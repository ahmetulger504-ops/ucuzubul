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
