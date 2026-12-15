# Chrome uzantısı: uygulanabilirlik

**Öneri: önce tek işlevli bir Manifest V3 prototipi.** Kullanıcı tarayıcı
düğmesine tıklar; varsa açık sekmenin yalnız başlığı ve HTTPS bağlantısı
bir önizleme formuna getirilir. Fiyat ve açıklamayı kullanıcı kendisi yazar
veya yapıştırır. Kayıt, onaydan sonra yerel alana gider. Sayfa okumadan
başlamak, pazaryeri izni ve gizlilik riski açısından daha iyi bir başlangıçtır.

- İlk sürümde yalnız `activeTab` ve `storage` düşünülür. Genel site
  izni, tarayıcı geçmişi, çerez, oturum, form şifresi, izleyici,
  arka planda tarama veya arka planda API çağrısı yok.
- Sekme başlığı/bağlantısı için açık kullanıcı hareketi; fiyat ve
  açıklama için düzenlenebilir önizleme. Uygun olmadığı sürece özel
  veya kimlik içeren URL'ler aktarılmaz. Kullanıcı çıkarken tüm yerel
  kayıtlarını silebilmelidir.
- Chrome'un izni, mağazanın veri çıkarma izni yerine geçmez. İzinli
  sayfa metni seçimi gerekirse önce sitenin koşulları ve gerekli açık
  yetki ayrı değerlendirilir. Mevcut aşamada sayfa DOM'u okunmaz.
- GitHub sürümü ve Chrome Web Store yayını bu değerlendirmeden ayrıdır.
  Bu çalışmada uzantı yüklenmedi veya yayımlanmadı.

Resmî kaynaklar: [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab),
[Chrome gizlilik yaklaşımı](https://developer.chrome.com/docs/extensions/develop/security-privacy/user-privacy),
[Chrome Web Store geliştirici koşulları](https://developer.chrome.com/docs/webstore/program-policies/).
