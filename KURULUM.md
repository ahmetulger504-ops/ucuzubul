# UcuzuBul MCP

UcuzuBul, yapay zekâ asistanının ilanları incelemesi için 14 salt okunur araç sunar.
Kusur ifadelerini bulur, model ve kapasiteyi denetler, aynı pazardaki ilanları karşılaştırır.
İlan açma, satın alma, satıcıya mesaj gönderme ve fiyat takibi başlatma yetkisi yoktur.

## İlk deneme

**Claude Desktop** kullanıyorsan indirdiğin `UcuzuBul.mcpb` dosyasını aç ve izinleri incele.
Yerel uzantılara izin veren sürümlerde kurulumu uygulama tamamlar. Bu paket imzasızdır.
Kurumsal politikan izin vermiyorsa kurumun desteklediği kurulum yolunu kullan.

**Codex, Cursor, Gemini CLI, VS Code ve diğer MCP istemcileri** için ZIP dosyasını
kalıcı bir klasöre çıkar. [Node.js](https://nodejs.org/) 22.16 veya daha güncel bir LTS
sürümü kullan. Bu klasörde terminal aç ve şu komutu çalıştır.

```sh
node ucuzubul.mjs --check
```

14 araç, 1 istem şablonu ve 1 kaynak görünmeli. Taşınabilir sürümde `npm install`
gerekmez. Windows'ta `Kontrol-ve-ayarlar.cmd` dosyası da testi çalıştırıp bu
bilgisayardaki doğru dosya yollarıyla ayarları gösterir.

İsteğe bağlı Python örneğini çalıştırmak istersen ayrı bir Python 3.10+ sanal
ortamında `python -m pip install "mcp>=1.27,<2"` ve ardından `python ornek.py`
komutlarını kullan. Örnek MCP sunucusuna bağlanıp arşivdeki iPhone kaydını okur.

## Asistanı bağla

Bir istemci için tek kurulum yöntemi seç. Ayarları birleştirirken diğer sunucuları
koru. Daha sonra klasörü taşırsan ayarları yeni konumdan tekrar üret.

| İstemci        | Paket klasöründe çalıştır           | Çıktının yeri                                       |
| -------------- | ----------------------------------- | --------------------------------------------------- |
| Codex          | `node ucuzubul.mjs --config codex`  | `~/.codex/config.toml` dosyasına ilgili bölümü ekle |
| Claude Desktop | `node ucuzubul.mjs --config claude` | `claude_desktop_config.json` içindeki `mcpServers`  |
| Cursor         | `node ucuzubul.mjs --config cursor` | `~/.cursor/mcp.json` içindeki `mcpServers`          |
| Gemini CLI     | `node ucuzubul.mjs --config gemini` | `~/.gemini/settings.json` içindeki `mcpServers`     |
| VS Code        | `node ucuzubul.mjs --config vscode` | `.vscode/mcp.json` içindeki `servers`               |

İstemci bir komut ve bağımsız değişken soruyorsa komut olarak `node`, tek argüman
olarak `ucuzubul.mjs` dosyasının tam yolunu ver. İstemci stdio sunucusunu kendisi
başlatır. Terminalden argümansız çalıştırırsan sunucu sessizce MCP iletisi bekler.
Yeniden başlatılmış istemcide veya yeni sohbette UcuzuBul araçlarını seç.

### Örnek istekler

- “UcuzuBul ile bağlantıyı kontrol et ve Türkiye'deki kayıtlı pazaryerlerini göster.”
- “UcuzuBul ile şu ilan metnini incele. Telefon çiziksiz ama şarj soketi çalışmıyor.”
- “UcuzuBul'un 16 Aralık 2026 arşivinden Türkiye'deki iPhone 13 Pro 128 GB kaydını göster. Gözlem tarihini belirt.”
- “İzinli web aramanla iki ikinci el PS5 ilanı bul. Gerçekten açtığın sayfalardan gördüğün fiyat, tarih ve kusurları UcuzuBul ile karşılaştır. Açamadığın sayfaları belirt.”

## ChatGPT ve HTTP

Bu dosya yerel bir MCP sunucusudur. Masaüstünde stdio kullanan araçlar doğrudan
bağlanır. ChatGPT buluttan çalıştığı için bilgisayarındaki `127.0.0.1` adresine
doğrudan erişemez ve ZIP'i sohbete yüklemek tek başına kurulum sağlamaz.
ChatGPT için hesabına bağlı özel MCP eklentisini, yetkilendirilmiş bir MCP
tünelini veya uygun kimlik doğrulamalı uzak HTTPS hizmetini kullan.
[ChatGPT bağlantı kılavuzu](https://developers.openai.com/plugins/deploy/connect-chatgpt)
ve [güvenli MCP tünelleri](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels)
güncel gereksinimleri açıklar. Yerel sürümün özellikleri eski bir bulut eklentisine
otomatik aktarılmaz.

Streamable HTTP kullanan yerel bir istemci için aşağıdaki komutu çalıştır ve terminali açık tut.

```sh
node ucuzubul.mjs --http
```

- Bağlantı adresi `http://127.0.0.1:3100/mcp` olur. Bu adresi MCP istemcisine gir.
- [Sağlık kontrolü](http://127.0.0.1:3100/health) tarayıcıda açılabilir. `/mcp` bölümünün çalışması için MCP el sıkışması gerekir.
- Port doluysa `--port 3110` ekle ve istemci adresini de değiştir. Durdurmak için Ctrl+C kullan.
- Gerekirse `UCUZUBUL_MCP_TOKEN` ortam değişkeniyle bir Bearer anahtarı belirle. Ağ arayüzlerinde dinleme için anahtar zorunludur. Yerel HTTP'yi çıplak hâlde internete açma. Uzak kurulumda erişim kontrolü, HTTPS ve istemcinin desteklediği kimlik doğrulama gerekir. Bu uygulama bir OAuth sunucusu sağlamaz.
- Tarayıcıdan gelen istekler için gerektiğinde tek bir güvenilir kökeni `UCUZUBUL_MCP_ORIGIN` ile belirt. Bu seçenek CORS sunucusu sağlamaz.

## Verilerin kaynağı

Anahtar gerekmez. Paket varsayılan olarak pazaryerlerini taramaz ve ücretli
arama çağrısı yapmaz. Web araştırmasını destekleyen asistan, gördüğü alanları
analiz araçlarına iletebilir. Web araması yoksa ilan metnini ve fiyatı sen
verebilirsin. Telefon, adres, özel mesaj, kimlik bilgisi veya imzalı bağlantı ekleme.
İstemciye ve bağlı yapay zekâ hizmetine iletilen bilgiler onların veri işleme
koşullarına tabidir.

- `get_search_diagnostics` hangi veri kaynaklarının açık olduğunu bildirir.
- `search_products` olağan çalışmada açıkça tanımlanmış yerel katalogda arar.
  Katalog yoksa `unavailable` döner. Bu yanıt piyasada ilan bulunmadığını göstermez.
- Sadece `mode="archive"` seçilirse projedeki 16 Aralık 2026 tarihli üç kayıt
  aranır. Bunlar Türkiye'den iPhone 13 Pro 128 GB ve PlayStation 5, Almanya'dan
  Vivo X200 Pro 512 GB gözlemleridir. Güncel fiyat ve stok doğrulanmaz.
- `calculate_market_value` aynı koşullardaki beş ayrı, yeterince güncel sayfa
  gözlemi olmadan fiyat tahmin etmez. Çıktı, ilan fiyatlarının medyanıdır.
- `verify_listing` adres biçimini ve varsa kayıtlı kanıtı inceler. Sunucu sayfayı ziyaret etmez.
- `translate_listing` bilinen ifadeleri çevirir, kalanı istemciye bırakır.
  İsteğe bağlı Gemma kullanımı için yerel Ollama kurulumu ve açık izin gerekir.

## Uygulamada seçtiğin ilanları bağla

Kaynak paketindeki web uygulamasıyla MCP ayrı çalışır. Tarayıcı kayıtları kendiliğinden
MCP'ye veya hesabına yüklenmez. Şu adımlarla istediğin ilanları aktarabilirsin.

1. Kaynak paketini çıkar ve klasöründe `node baslat.mjs` çalıştır. [Alışveriş alanına](http://127.0.0.1:3000/workspace) git.
2. İlan ekle ve **Karşılaştırmaya ekle** düğmesine bas. **Karşılaştır** sekmesinden **MCP kataloğunu indir** seçeneğini kullan.
3. Dosyada kişisel bilgi bulunmadığını kontrol et. `ucuzubul-katalog.json` dosyasını `ucuzubul.mjs` yanına taşı. Kaynak paketindeysen bu klasör `dist/mcp` olur.
4. Aşağıdaki komutları bu klasörde çalıştır. İstemcine göre `codex` seçimini değiştir. Üretilen ayar ile önceki UcuzuBul kaydını güncelle ve istemciyi yeniden başlat.

```sh
node ucuzubul.mjs --check --catalog ucuzubul-katalog.json
node ucuzubul.mjs --config codex --catalog ucuzubul-katalog.json
```

Asistanına “UcuzuBul ile kendi kataloğumda Türkiye'deki iPhone 13 kayıtlarını ara.
Kaydettiğim tutarı ve gözlem gününü göster.” gibi bir istek ver. Kayıtlarınla eşleşen
ürünü ve ülkeyi kullan. Değişiklikleri aktarmak için yeniden dışa aktar, aynı
dosyayı güncelle ve istemciyi yeniden başlat. Claude Desktop'ta katalog bağlamak
için elle yapılandırmayı seç. İmzasız uzantının varsayılan ayarı dosya okumaz.

Yalnızca desteklenen sitelerin HTTPS ilan bağlantıları ve ülkeye uygun para
birimiyle kaydedilen fiyatlar alınır. Sorgu parametresi gerektiren bağlantılar
dışarıda kalabilir. Aynı bağlantının en yeni kaydı alınır. Dosyada başlık, bağlantı,
son fiyat, para birimi ve UTC gözlem günü vardır. Notlar, favoriler ve eski fiyatlar
tarayıcıda kalır. Kayıt, ilanı gördüğün tarihteki gözlemini temsil eder.

## Kendi kataloğunu kullanmak

Yalnızca paylaşma iznin olan kayıtları kullan. Aşağıdaki örnek ayrı bir yerel
katalogla çalışan istemci ayarını üretir. `katalog.json` yerine gerçek dosyanı yaz.

```sh
node ucuzubul.mjs --config codex --catalog katalog.json
```

Katalog en fazla 10 MB ve 20.000 kayıtlık bir JSON dizisidir. Her nesnede
`title` ve desteklenen bir pazaryerinin herkese açık HTTPS ilan bağlantısı
olan `url` bulunur. İsteğe bağlı `description` içine ilandaki tutarı para birimiyle
yazabilirsin. `observedOn` gözlem gününü YYYY-AA-GG şeklinde tutar.
Kesin kaydettiğin tutar için `observedPrice` nesnesine pozitif sayısal `amount`
ve ülkenin para birimini gösteren `currency` ekle. Bu durumda `observedOn`
zorunludur. Bu alan, metinden çıkarılan tutara göre önceliklidir.
`publishedTime` varsa ilanın yayımlanma anıdır. İki tarih birbirinden bağımsızdır.
`--history` yalnız UcuzuBul takip dosyasındaki mevcut fiyat geçmişini okumak içindir.
Katalog ve geçmiş dosyalarını internete açık bir hizmete bağlama.

## İsteğe bağlı Docker çalıştırması

Bu bölüm taşınabilir ZIP için geçerlidir. Docker kullanıyorsan paketin bulunduğu
klasörde `UCUZUBUL_MCP_TOKEN` ortam değişkenini uzun ve rastgele bir gizli değerle
ayarla. Anahtarı dosyaya veya istem metnine yazma. Komutlar yalnızca yerel bilgisayarın
3100 numaralı bağlantı noktasını kullanır.

```sh
docker build -t ucuzubul-mcp .
docker run --rm --read-only --cap-drop ALL --security-opt no-new-privileges -p 127.0.0.1:3100:3100 -e UCUZUBUL_MCP_TOKEN ucuzubul-mcp
```

HTTP istemcisinde `Authorization` başlığına `Bearer` ve bir boşluktan sonra
aynı anahtarı yaz. Varsayılan imaj kişisel katalog ve geçmiş dosyaları içermez.
Bu işlem ChatGPT için bir internet adresi veya OAuth bağlantısı oluşturmaz.

## Sorun giderme

- `node` bulunamadıysa Node.js kurulumunu ve terminalde `node --version` çıktısını kontrol et.
- İstemci araçları görmezse `--config` çıktısındaki tam yolları, JSON/TOML sözdizimini ve istemcinin MCP iznini denetle.
- `401` yanıtında istemci ve sunucu anahtarlarının eşleştiğini kontrol et. `403` yanıtında adresi ve izinli kökeni denetle.
- Kaldırmak için istemciden yalnızca `ucuzubul` kaydını ya da kurduğun uzantıyı kaldır.
