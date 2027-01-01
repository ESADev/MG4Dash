# MG4Dash'in yerel Android arayüzüne geçişi

Araç birimi Android 9 ve ARM64 kullanıyor. Görsel referans, `89bea932` kaynak ağacındaki Gecko tasarımını çalıştıran mevcut Dash APK’sı. Emülatörde ilk çalıştırılan sürüm `app.mg4dash`, `382`, `1.9.3-beta12-dev`. İş dalı `feat/native-launcher-a866ac2a`, çalışma alanı dalı `job/a866ac2a`. İki deponun ana dalına geçiş için iş sahibinin karar kutusu onayı gerekiyor.

## Yaklaşım

`MainActivity` içindeki eski yerel ana ekran, basit mod, sayfa yönlendirmeleri ve donanım servisleri hazır. Bu ekranın düzeni, yeni Gecko tasarımından farklı. Güncel çatalı ve araç servislerini temel alıp Gecko tasarımındaki yüzeyleri yerel görünümlerle taşıyoruz. Uygulama listesi ve başlatma için `DesignCar` mevcut Android davranışını sağlıyor. Klima, şarj, medya, Android Auto ve MG4Control için de mevcut donanım bağlantıları korunacak.

İlk dilim normal görünümdeki Uygulamalar paneli. `-PnativeAppsPilot`, yalnız debug derlemesinde yerel paneli açar. Soldaki gezinme şeridi, ortak ekran durumu ve diğer ekranlar bu pilotta Gecko'da çalışır. Kurulu uygulamaları açan yerel panel, `DesignCar.launch` üzerinden aynı `ComponentName`, görev bayrakları ve arama ekranı korumasını kullanır. Sabit kısayollar geçiş süresince mevcut tasarımın eylemlerini çağırır. Piksel görünümünün ve Android Auto bölünmüş panelinin Uygulamalar davranışı bu dilimde mevcut ekranda kalır.

Normal Gradle derlemesi yerel launcher’ı paketler. Ortak `DashboardHome` sözleşmesi `MainActivity` yaşam döngüsünü ve Home intent’ini etkin arayüze bağlar. Gecko bağımlılıkları ve launcher HTML/JS dosyaları yalnızca açıkça seçilen `-PgeckoDashboardReference` karşılaştırma derlemesine girer.

## Windows’ta önizlemeyi derleme

Kök çalışma alanındaki `restore-local-files.ps1` ile `design/media` dosyalarını geri yükle. Dash `local.properties` dosyasında SDK 36.1’in yerini belirt. `design/` içinde `npm ci` çalıştır ve `ffmpeg` ile `node` komutlarını PATH üzerinden erişilebilir tut. Dash dizininde aşağıdaki derlemeler aynı çıktı yolunu kullanır. Her sürümün APK’sını sonraki komuttan önce başka bir adla kaydet.

```powershell
.\gradlew.bat :app:assembleEmulatorDebug
.\gradlew.bat :app:assembleCarRelease
.\gradlew.bat -PgeckoDashboardReference :app:assembleEmulatorDebug
.\gradlew.bat -PnativeAppsPilot :app:assembleEmulatorDebug
```

APK yolu `app/build/outputs/apk/emulator/debug/app-emulator-debug.apk`. Emülatör paket kimliği `app.mg4dash.emu`. Yerel önizleme için `home-day.webp` ve `home-night.webp` ana ekran görselleri pakette bulunmalı. Geçiş pilotu ve Gecko referansı normal Gecko tasarım medyasını kullanır.

## Kalan geçiş dilimleri

1. API 28 Uygulamalar pilotunda iki panelin görünümü karşılaştırıldı. Yatay hareketle Tümü sekmesi, dikey liste kaydırması, Hesap Makinesi başlatma ve Home intent’iyle yeniden çizilmiş ana ekran doğrulandı. Android görünüm ağacında panel başlığı `android.widget.TextView`, Hesap Makinesi hedefi yerel bir düğme kabı. Gece/Normal durum sınandı.
2. Yerel gezinme şeridi, park hâli ana ekranı, medya denetimleri ve Uygulamalar ikinci önizlemede bağlı. Araç kliplerinin akışı, açılış, sürüş ve şarj sahneleri, sürüklemeli fan ayarı, özel profiller ve tam medya sayfası hâlâ taşınacak. `design/app.js` ve `design/car.js` içindeki yazılan ayarlar, optimistik değer beklemeleri ve açılış davranışları referans. Gece/gündüz ve Normal/Piksel görünümü ayrı doğrulanmalı.
3. Klima, enerji, araç ve ayar panellerini taşı. Şarj ekranında `f841ab02` ile korunan başlat/durdur ve akım sınırı erişimini doğrula. Sayfa ayarları ve temalar için Gecko'daki kayıtları güncellemeyle koru.
4. Android Auto'ya ait yerel `AutoField` yüzey bağlama ve bağlantı kaybı davranışını koru. Gecko piksel yakalama kullanan perdeyi yerel yüzeye geçir. Sol/sağ, en dar ve en geniş panel, tekrar bağlanma ve Home tuşu senaryolarını ayrı çalıştır. Sonra Gecko oturumu, localhost sunucusu ve Gecko bağımlılıklarını çıkar.
5. Eşleşik emülatör ölçümleri, API 28 davranışları, APK içeriği, araç APK imzası ve gerçek araç denemesi. Karar kutusunda görüntüler, test APK’sı ve açık farklar ile onay. Onaydan sonra gereken son kontroller ve iki depo ana dalına geçiş.

## Ölçüm ve kanıt

API 28 x86_64 emülatörü, 1920×720 ve 160 dpi. Her aday için aynı emülatör, aynı ekran, aynı tema ve sahne, aynı bekleme süresi ve örnek aralığı kullanılır. App süreci ve `:alt_süreç` süreçlerinin toplam PSS değeri karşılaştırılır. CPU tek çekirdeği tam kullanan sürecin `%100` aldığı ölçekle kaydedilir. `scripts/measure-launcher.ps1` ham çıktıları ve `summary.json` özetini üretir. Bunun için paket adına uygun `-Package` verilir. Yerel eski ana ekran, Gecko motorunun yüklenmediği kaynak ölçümü için karşılaştırma noktası olabilir. Son APK’nın kabul ölçümü, görünüm ve davranış geçişi tamamlanan yeni ana ekran üzerinde yapılacak.

İlk gözlem mevcut APK’nın ana ekranında üç örnekte 388438–390338 KiB toplam PSS, ortalama 389552,67 KiB ve ortalama %16,15 CPU. Bu, uzun süre açık emülatörde alınan ön gözlem. Kullanıcının ilk 75/500 MB ve %33/%57 değerlerinin koşulları yeniden kurulmuş sayılmıyor. Yerel pilotun Gecko açık kaldığı sıradaki ölçümü, nihai kazanım olarak kullanılmayacak.

İkinci ölçüm iki `emulatorDebug` APK ve `app.mg4dash.emu` paketiyle sırayla alındı. Her kurulumdan sonra süreç kapatılıp ana ekran açıldı. 40 saniye bekleme ardından beş saniyelik üç CPU penceresi ve paket süreçlerinin PSS örnekleri kaydedildi. Her iki varyantta Tümü listesinden Hesap Makinesi açıldı ve Home intent’iyle ana ekran yeniden görüntülendi.

| API 28 ana ekranı | Toplam ortalama PSS | CPU, tek çekirdek ölçeği |
| --- | ---: | ---: |
| Gecko referansı | 534,28 MiB | %9,449 |
| Yerel önizleme | 71,23 MiB | %4,449 |

Ham PSS örnekleri Gecko’da 552916, 542871 ve 545517 KiB, yerel önizlemede 72395, 73111 ve 73327 KiB. Bu ölçümde yerel önizleme PSS değeri yaklaşık %87 düştü. CPU gözlemi de düştü. Şarj kısayolları, sahne animasyonları ve Android Auto bölünmüş yüzey henüz aynı kapsama gelmediği için bu fark tamamlanmış eşdeğer iş yüküne genellenemez. Son araç APK’sı için aynı ölçüm tekrarlanmalı.

Ölçülen önizleme APK’sında `libxul.so`, `libmozglue.so`, `assets/omni.ja`, GeckoView DEX adları ve `assets/design/index.html` bulunmadı. Ölçülen Gecko referansında bunların hepsi vardı. Ölçülen APK SHA-256 değerleri sırasıyla `8178f4e75276c180205dae0fa47749c75e58e89b508b38743d64d880e22cb6d0` ve `2fe585f4b1c2fe8957db1596b75adff61d672a38d7f8340e0347d789bb32a0c4`.

Yerel kanıtlar kök worktree’de `scratch/native-dash/` altına kaydedilir. Uygulama paketi ve sürümü, ekran görüntüsü, komut ve sonuç adları birlikte kaydedilmelidir. Ham `adb` ölçüm çıktıları ve imzalama malzemeleri Git’e girmez.

Gecko ayarları için taşınacak değerler `skin`, `theme`, `sound`, `engineKey`, `profileKey`, `heatAt`, `outsideAt`, `fastAt`, `profiles` ve `trackFavourites`. Android Auto yerleşimi ile otomatik açılma zaten `Prefs` içinde. Bu verileri mevcut sürümden doğrudan yükseltmede korumak için gerçek Gecko profil yolu ve profil depolama yapısı doğrulanmalı. `localhost` portu aynı kökeni seçer. Sunucunun geçici porta düştüğü kurulumlar ayrı kayıt tutmuş olabilir. Birden fazla kayıt bulunduğunda hangisinin kullanıcıya ait etkin ayar olduğunu dosya zamanına bakarak varsayma.

## Yerel ekranlar ve kalan eşlik kontrolleri

API 28 önizlemesinde Klima, Enerji, Araç, medya ve ayarlar sırasıyla yerel görünümlere taşındı. Şarj düğmeleri `DesignCar` üzerinden mevcut servisleri çağırır. Kilidi açma ve başlatma geçişleri birbirini iptal eden, sıralı işlemler. Android Auto’nun emülatör yüzeyi, sol ve sağ bölme düzenini ve dar/geniş komşu paneli sınamak için kullanılıyor. Gerçek araçtaki ActivityView, bağlantı kaybı ve yeniden bağlanma araç testi gerektiriyor. Araç güvenli bir test ortamında park hâlindeyken doğrula.

Normal sahnelerde MP4 ve WebP, Piksel sahnelerinde paketlenen 6 FPS sprite’lar yerel olarak oynatılır. Piksel görünümünde yazı tipi ve nötr renkler uygulanır. Özgün Piksel ikonları, geçiş maskeleri ve bazı köşeler hâlâ birebir değil. Android Auto yan panelinde arka plan ve şarj araçları var. Arka plan kadrajı yaklaşık, yüzey geçiş perdesi eksik. Profil seçimleri okunur ve çağrılır. Yerel profil düzenleyicisinde ikon seçenekleri metinle gösterilir. Motor sesi ve medya sayfasındaki bazı ikon ve animasyonlar görsel inceleme gerektiriyor.

Yükseltme okuması API 28’de doğrulanan `mozilla/<profil>/storage/default/http+++localhost+18792/ls/data.sqlite` yapısını kullanır. Varsayılan profil `profiles.ini` dosyasından seçilir. 18792–18796 aralığında farklı değerler içeren ayarlar için etkin köken doğrulanamadığından yerel varsayılan veya önceden kaydedilmiş tercih kullanılır. Gecko’nun UTF-8/yerel UTF-16 ve raw Snappy biçimleri desteklenir. [Mozilla LSValue](https://raw.githubusercontent.com/mozilla/gecko-dev/master/dom/localstorage/LSValue.cpp) · [Snappy biçimi](https://github.com/google/snappy/blob/main/format_description.txt)

API 28’de Gecko’daki `Koyu` tercihi yazıldı ve yerel APK aynı paket üzerine veri silmeden kuruldu. Yerel ayar dosyasında `Koyu` ve aktarım işareti görüldü. Emülatörde Android Auto bölmesi açıldı, bölücü sürüklendi, yüzey karşı tarafa alındı ve Back ana ekrana döndü. Önceki derlemede şarj sınırı düzenleyicisi açıldı. Kanıt kareleri `scratch/native-dash/wave2-*-*.png` altında. Android Auto testinde mock yüzey kullanıldı.

Güncel emülatör APK’sı `scratch/native-dash/native-wave2-final-emulator.apk`. Ayarlardan Piksel seçimi kaydedildi, uygulama yeniden oluşturuldu ve Normal’e dönüldü. APK içeriğinde yerel Piksel yazı tipi doğrulandı. GeckoView kitaplıkları, DEX adları ve launcher HTML dosyası bulunmadı.

ARM64 aday `scratch/native-dash/MG4Dash-native-9980dd87-device-candidate.apk`. `assembleCarRelease` lint ve R8 ile tamamlandı. APK’da Gecko motoru, DEX adları ve launcher HTML dosyası bulunmadı. v1/v2 imzaları ve kök çalışma alanında belgelenen platform sertifikası doğrulandı. `app.mg4dash`, `versionCode=382`, `minSdk=28` ve `arm64-v8a` mevcut USB APK’sıyla eşleşir. SHA-256 `a01d75ccaf7e0d71e7204c245ec7a1ebd48d360e46e474036ee3b62f244d2736`. Aday fiziksel araca kurulmadı.

Güncel adayın emülatör karşılığında, aynı 40 saniyelik bekleme ve üç örnekle Gecko **526,96 MiB / %9,356 CPU**, yerel **74,28 MiB / %5,046 CPU** ölçüldü. Her iki APK ile Hesap Makinesi açıldı ve Home intent’iyle launcher’a dönüldü. Ham veriler `scratch/native-dash/wave2-matched-*` altında. `GeckoDashboardPreferencesImportTest`, Türkçe UTF-8, eşleşmemiş UTF-16 birimi, örtüşen Snappy kopyası ve bozuk ya da büyük girdilerin reddini doğruladı.

## Araçta denenecek aday

Varsayılan derleme yerel launcher’ı içeriyor. Android Auto perdesi ilk kareyi kontrol ediyor ve beş saniye sonunda yüzeyi gösteriyor. Emülatörde simüle bölme, ana ekrandaki fan sürüklemesi ve Normal/Piksel ekranları sınandı. Gerçek telefonun yeniden bağlanması ve araçta şarj komutları fiziksel doğrulama gerektiriyor. Android Auto köşe maskesi düz renk kullanıyor. Bazı Piksel panellerinde renk ve kenar ayrıntıları, sahne geçişlerinde ise maske ve çapraz solma referanstan farklı.

Son testte API 28 emülatöründe 40 saniye sonra alınan üç örneğin ortalaması Gecko’da **526,43 MiB / %10,194 CPU**, yerel adayda **73,86 MiB / %5,441 CPU**. Her iki APK uygulama açılışı ve Home dönüşü senaryosundan geçti. Ham ölçümler `scratch/native-dash/release-matched-*`, ekranlar `scratch/native-dash/native-final-*.png` altında. Ayar kodlaması testleri tekrar geçti.

İlk araç paketi `scratch/native-dash/MG4Dash-native-car-review.apk`. SHA-256 `2f263142bef7f9f44da8d01550ab6503ff359a808e6e9c34567b5a7329fe9df6`. Lint, R8, v1/v2 platform imzaları, `app.mg4dash` paket kimliği, `versionCode=382`, API 28 ve ARM64 doğrulandı. APK’da Gecko motoru, DEX sınıfları ve tarayıcı launcher dosyaları bulunmadı. İş sahibinin sonraki araç denemesi aşağıdaki revizyona temel oldu.

Pilot Barlow 500/600 yazı tiplerini `design/package-lock.json` içindeki Fontsource paketinin Latin ve Latin Extended alt kümelerinden SFNT biçimine dönüştürerek kullanır (`licenses/Barlow-OFL.txt`). Kısayol simgeleri tasarımın kullandığı aynı Lucide şekilleridir (`licenses/lucide-ISC.txt`).

## Araç denemesi sonrası revizyon

İş sahibi önceki imzalı adayı araçta denedi. Animasyonların eksikliği, Android varsayılanı gibi görünen kontroller, Android Auto bölücüsü ve arka planı ile direksiyon ısıtma düğmesinin ses vermemesi açık kaldı. Bu deneme birleştirme onayı değildi.

- Referans APK, API 28 emülatöründe 1920×720 ve 160 dpi ile yeniden açıldı. Normal ana ekran ve şarj hâlindeki Android Auto bölmesi için referans kareler `scratch/native-dash/refine-gecko-*.png` altında. Bunlar aracın çalıştırdığı Gecko tasarımını kullanır.
- Bölücü yönü ortak tercihte Android Auto yüzeyinin konumudur. Yerel sürüm bu alanı komşu gösterge panelinin konumu olarak okuduğu için eski kayıt karşı tarafa açılıyordu. Yerel okuma ve yazma Gecko anlamını kullanır. Bölücünün 8×120 çizgisi, 24 piksellik boşluk, köşe maskesi ve araç görselinin referans sahne ölçeği yerel çizime taşındı. Home intent veya Back ana ekrana döner.
- Yerel ana ekranın düğme animasyonları, rail göstergesi ve sayfa geçişleri eklendi. Gecko’nun dokunma sesi, aynı ses örneklerini üreten yerel bir AudioTrack ile ses tercihine bağlı olarak çalınır. Paylaşılan sürgü çizimi Android’in klavye ve erişilebilirlik davranışını kullanır. Sürükleme iptali araç komutunu göndermeden önceki değere döner.
- Home, Klima ve Android Auto içindeki direksiyon ısıtma kontrolleri, Gecko ile aynı `DesignCar.set` ve `CarBridge.toggleWheelHeat` yolunu kullanıyor. Geri bildirimin bir kısmını açıklayan dokunma sesi artık taşındı. Ses komutun araçta çalıştığının kanıtı değildir. Emülatör gerçek direksiyon ısıtıcısını ve araç tarafındaki ses veya durum dönüşünü sınayamaz.
- Emülatörde Android Auto yüzeyi sağdayken ve soldayken açıldı. Bölücü daraltıldı, genişletildi ve tutamaktan diğer tarafa alındı. Android görünüm ağacında şarjı başlatma ve kilit kontrolleri her genişlikte, direksiyon ısıtma da geniş yerleşimde görüldü. Kanıt kareleri `scratch/native-dash/polish-aa-*.png` altında. Bu deneme simüle Android Auto yüzeyini kullandı.
- Referansla eşleşik Normal ana ekran ölçümü 40 saniye bekleme ardından beş saniyelik üç örnekle tekrarlandı. Bu revizyonun ara derlemesi `MG4Dash-native-polish-emulator.apk` ile ortalama toplam PSS ve tek çekirdek ölçeğinde CPU, Gecko’da **505,35 MiB / %13,335**, yerelde **65,29 MiB / %8,683**. Ham veriler `scratch/native-dash/polish-paired-*` altında. Ölçüm durağan ana ekranı kapsar.
- Araç revizyonu `scratch/native-dash/MG4Dash-native-parity-car.apk`, SHA-256 `0eb57f95b33f27765accb56fe3abcaadfe40c625b09bb6b1436601fc2259610f`. `app.mg4dash`, sürüm kodu 382, en düşük API 28 ve ARM64 önceki araç paketiyle eşleşiyor. Lint, R8 ve platform v1/v2 imzası doğrulandı. Araç ve emülatör APK’ları Gecko motoru, sınıfları ve launcher HTML dosyası için denetlendi.
- Bu araç revizyonunun emülatör karşılığında aynı ölçüm yöntemiyle **69,79 MiB / %10,050 CPU** görüldü. `scratch/native-dash/parity-wave` altında üç örnek var. Klima, Enerji ve Araç ekranları açıldı. Uygulamalar listesinden Hesap Makinesi başlatıldı ve Home intent’i MG4Dash’i öne getirdi.

### Birleştirme öncesi açık kabul ölçütleri

Araçta ısıtmanın durumunu, Android Auto yeniden bağlantısını ve gerçek şarj komutlarını doğrula. Görsel kabul için Normal ve Piksel'de iki taraftaki Android Auto bölmesini ve ana ekran dönüşünü eşleştir. Bu revizyonda sayfalar grup hâlinde hareket ediyor. Gecko öğe başına gecikme uyguluyor. Isıtma dalgası dokunmada hareket eder ve ardından sabit kalır. Gecko’da ısıtma boyunca döner. Yerel emülatörde sürekli yeniden çizim ilk denemede CPU’yu artırdığı için bu kapsam daraltıldı. Android Auto bölücüsü direnç ve sürükleme sınırlarını izliyor, bırakma animasyonu ayrı duruyor. Bölme içindeyken medya ekranının davranışı, dinamik sahne katmanları ve Piksel görünümündeki bazı kenar ve gölgeler de karşılaştırılacak.
