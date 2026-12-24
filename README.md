# Siber Güvenlik Akademisi – Sınav Sistemi

Kendi sunucunuzda çalışan çevrim içi sınav sistemi. Öğrenciler, eğitmenler ve yöneticiler aynı adresten, kendi giriş kodlarıyla girer.

- **Adres:** `https://panel.ituctf.com.tr` (alan adı tanımlıysa) ve kurum içinden `http://SUNUCU_IP`
- **Kurulum klasörü:** `/opt/sinav-sistemi`
- Aşağıdaki komutların hepsi **Ubuntu sunucuda**, SSH ile bağlıyken çalıştırılır. `YONETICIKODU` yerine kendi yönetici kodunuzu yazın.

---

## Sistemle neler yapılabilir

### Öğrenci
- Kendisine verilen giriş koduyla girer; kod yazılırken gizlenir, istenirse gösterilir.
- Açık olan sınavları listede görür; açılış saatinden önce ve kapanıştan sonra sınava başlayamaz.
- Sınavda geri sayım görür; sorular arasında ileri-geri gezinir, emin olmadığı soruları işaretleyip sonra döner.
- Her cevabı birkaç saniye içinde kendiliğinden kaydedilir. Bağlantısı koparsa aynı kodla girip kaldığı yerden, kalan süreyle devam eder.
- Süre bitince sınav kendiliğinden teslim edilir. Süreyi sunucu tutar; sayfayı yenilemek ya da saati değiştirmek süre kazandırmaz.
- Teslimden sonra yalnızca "teslim edildi" mesajını görür; puanını ve doğru cevapları görmez.

### Eğitmen (yalnızca atandığı modüllerde)
- **Soru ekler, düzenler, siler, pasif yapar.** Üç soru tipi var:
  - Çoktan seçmeli (2–5 şık)
  - Doğru/Yanlış
  - Kısa cevap: büyük/küçük harf, boşluk ve Türkçe karakter farkı önemsenmez, sayılar sayı olarak karşılaştırılır, birden fazla doğru yazım ve düzenli ifade tanımlanabilir
- Her soruya **puan**, **konu** ve **ek dosya** (pcap, görsel, PDF; en fazla 20 MB) ya da bağlantı ekler.
- Soruları **Excel/CSV'den toplu içe aktarır**; panelden açılır listeli, açıklamalı hazır Excel şablonu indirilir.
- **Sınav oluşturur:** süre, soru sayısı (havuzdan her öğrenciye rastgele), açılış/kapanış saati, soruları ve şıkları karıştırma, öğrenciye görünen açıklama, aktif/pasif.
- **Sonuçları görür:** öğrenci sonuçları (puan, doğru/yanlış/boş, süre, teslim şekli), soru bazında başarı oranları; sonuçları CSV olarak indirir.
- Panelde **soru ve puanlama kılavuzu** vardır.

### Yönetici (eğitmenin yapabildiklerine ek olarak, bütün modüllerde)
- **Kişiler:** öğrencileri tek tek ya da Excel'den toplu ekler. Giriş kodları otomatik üretilir ya da elle verilir. Kod yenilenebilir, kod listesi indirilebilir. Eğitmen ve yönetici ekler, eğitmenlere modül atar.
- **Modüller:** modül ekler, adını/numarasını değiştirir (sınavlar, atamalar ve geçmiş notlar birlikte güncellenir), boş modülü siler.
- **Genel Bakış ve Notlar:** modül özeti (giren/girmeyen, ortalama, en düşük/en yüksek), her öğrencinin modül notları ve ortalaması, en çok zorlanılan sorular. Tamamı tek tıkla **Excel** (Notlar, Modül Özeti, Tüm Sonuçlar, Soru İstatistikleri).

### Sistem
- Tek giriş ekranı: kod öğrenciyse sınav listesi, eğitmen ya da yöneticiyse yönetim paneli açılır.
- Alan adıyla **HTTPS** (Let's Encrypt sertifikası otomatik alınır ve yenilenir); kurum içinden IP ile de erişilir.
- 200 öğrencinin aynı anda sınava girmesi için tasarlandı; testte 1000 sanal öğrenci hatasız tamamladı.
- Her gün **otomatik yedek** (son 14 gün).
- Tek satırla **kurulum ve güncelleme**; verilerle birlikte **başka sunucuya taşıma**; **yük testi**; **sıfırlama**.
- Aynı adresten çok sayıda yanlış kod denenirse 10 dakika bekletme. Yüklenen dosyalar tarayıcıda betik çalıştıramaz.

### Sistemde olmayanlar
- Sonuçların e-postayla gönderilmesi, öğrencinin puanını görmesi
- Soru başına ayrı süre
- Sınav başına soru seçme: sınav, bağlı olduğu modülün bütün aktif sorularından çeker. Farklı sınavlara farklı sorular için ayrı modül açın.

---

## 1. Kurulum

```bash
curl -fsSL https://raw.githubusercontent.com/ngnbysl/siber-akademi-sinav/main/kurulum.sh | sudo bash
```

Gerekirse git ve Docker'ı kurar, sistemi `/opt/sinav-sistemi` klasörüne indirir ve başlatır. Sonunda **adres** ve **ilk yönetici kodu** görünür. İlk kurulum birkaç dakika sürebilir.

Gerekenler: Ubuntu 22.04/24.04, internete çıkabilen sunucu, `sudo` yetkisi. 200 öğrenci için 2 çekirdek, 2–4 GB bellek yeterli.

## 2. Güncelleme

```bash
curl -fsSL https://raw.githubusercontent.com/ngnbysl/siber-akademi-sinav/main/kurulum.sh | sudo bash
```

Veritabanı, yüklenen dosyalar, yedekler, sertifikalar ve ayarlar korunur. Sistem yarım dakika kadar durup yeniden başlar; **sınav sırasında güncellemeyin.**

## 3. Yönetici kodu

```bash
sudo cat /opt/sinav-sistemi/data/ILK-YONETICI-KODU.txt
```

Kodla giriş yaptıktan sonra not edip dosyayı silin:

```bash
sudo rm /opt/sinav-sistemi/data/ILK-YONETICI-KODU.txt
```

Diğer yöneticileri ve eğitmenleri panelden **Kişiler** sekmesinde ekleyin.

## 4. Günlük komutlar

```bash
cd /opt/sinav-sistemi
sudo docker compose ps                                   # durum ("healthy" olmalı)
sudo docker compose logs -f sinav                        # kayıtları izle (çıkmak için Ctrl+C)
sudo bash kur.sh                                         # yeniden başlat
sudo docker compose --profile caddy stop                 # durdur
sudo docker compose exec sinav node tools/selftest.js    # otomatik testler
```

## 5. HTTPS (Let's Encrypt) – panel.ituctf.com.tr

Alan adı tanımlandığında sistem iki adresten açılır:

| Adres | Kimler için | Bağlantı |
|---|---|---|
| `https://panel.ituctf.com.tr` | internetten ve kurum içinden | şifreli (HTTPS), sertifika otomatik |
| `http://SUNUCU_IP` | yalnızca kurum içinden | şifresiz (HTTP) |

Let's Encrypt yerel adreslere (`192.168.x.x`) sertifika vermez; bu yüzden IP ile erişim `http` olarak kalır. Adımları sırayla yapın, her adımın sonunda bir kontrol var.

### 5.1 Genel IP adresi

```bash
curl -s https://ifconfig.me; echo
```

Çıkan adres kurumun internete çıktığı **genel IP**'dir. `192.168.` ile başlıyorsa genel IP değildir; ağ yöneticinize sorun.

### 5.2 DNS kaydı

Alan adını aldığınız firmanın panelinde **DNS yönetimi**'ne kayıt ekleyin:

| Tür | Ad / Host | Değer |
|---|---|---|
| **A** | **panel** | 5.1'deki genel IP |

Cloudflare kullanıyorsanız turuncu bulutu kapatın (**DNS only**).

**Kontrol** (Windows komut isteminde; birkaç dakika–bir saat sürebilir): `nslookup panel.ituctf.com.tr 8.8.8.8` genel IP'yi göstermeli.

### 5.3 Port yönlendirme

pfSense'te **Firewall → NAT → Port Forward → Add**, iki kural:

| Alan | 1. kural | 2. kural |
|---|---|---|
| Interface | WAN | WAN |
| Protocol | TCP | TCP |
| Destination | WAN address | WAN address |
| Destination port | HTTP (80) | HTTPS (443) |
| Redirect target IP | sunucunun yerel IP'si | sunucunun yerel IP'si |
| Redirect target port | HTTP (80) | HTTPS (443) |
| Filter rule association | Add associated filter rule | Add associated filter rule |

**Save** ve **Apply Changes**. pfSense'in önünde bir modem daha varsa aynı yönlendirmeyi o modemde pfSense'in WAN adresine doğru da yapın.

**Kontrol:** Telefonda Wi-Fi'yi kapatıp mobil veriyle `http://panel.ituctf.com.tr` adresini açın; "zaman aşımı" vermemeli.

### 5.4 Alan adını sisteme tanımlama

```bash
cd /opt/sinav-sistemi
sudo sed -i 's/^SITE_ADRESI=.*/SITE_ADRESI=panel.ituctf.com.tr/' .env
grep SITE_ADRESI .env
sudo ufw allow 80,443/tcp
sudo bash kur.sh
```

`grep` satırı `SITE_ADRESI=panel.ituctf.com.tr` göstermeli. `ufw` kurulu değilse o satır hata verir; atlayabilirsiniz. `kur.sh` sonunda iki adresi de yazar.

### 5.5 Sertifika kontrolü

Bir dakika bekleyip:

```bash
cd /opt/sinav-sistemi
sudo docker compose logs caddy | grep -i -E "certificate|error" | tail -20
```

`certificate obtained successfully` görünüyorsa tamamdır. Hata varsa:

| Kayıtlarda görünen | Neden | Ne yapmalı |
|---|---|---|
| `no such host`, `NXDOMAIN`, `DNS problem` | A kaydı yok ya da yayılmadı | 5.2'yi kontrol edin; bekleyip `sudo bash kur.sh` |
| `timeout`, `connection refused` | 80/443 yönlendirmesi eksik | 5.3'ü kontrol edin; mobil veriyle deneyin |
| `too many failed authorizations`, `rateLimited` | Çok sayıda başarısız deneme | Sorunu düzeltin, 1 saat bekleyip `sudo bash kur.sh` |

### 5.6 Kurum içinden alan adıyla açılması

Alan adı dışarıdan açılıp kurum içinden açılmıyorsa pfSense'te **Services → DNS Resolver → Host Overrides → Add**: Host `panel`, Domain `ituctf.com.tr`, IP sunucunun yerel IP'si. **Save** ve **Apply Changes**. Bu arada kurum içinden IP ile girmeye devam edebilirsiniz.

### 5.7 Tarayıcı `ERR_SSL_PROTOCOL_ERROR` veriyorsa

Bu hata, tarayıcının `https` ile bağlandığı ama sunucunun o adres için geçerli bir sertifika sunamadığı anlamına gelir. Sırayla kontrol edin:

**1. Hangi adresi açtınız?**

| Açılan adres | Durum | Çözüm |
|---|---|---|
| `https://SUNUCU_IP` (ör. `https://192.168.85.155`) | IP ile `https` çalışmaz; Let's Encrypt yerel IP'lere sertifika vermez | IP ile girerken `http://SUNUCU_IP` yazın. Tarayıcı kendiliğinden `https`'e çeviriyorsa adresi elle `http://` ile yazın |
| `https://panel.ituctf.com.tr` | Aşağıdaki 2. ve 3. adım | |

**2. Sertifika alındı mı?**

```bash
cd /opt/sinav-sistemi
grep SITE_ADRESI .env
sudo docker compose logs caddy | grep -i -E "certificate|error|challenge" | tail -20
```

| Görülen | Anlamı | Çözüm |
|---|---|---|
| `SITE_ADRESI=:80` | Alan adı tanımlanmamış; sistem `https` sunmuyor | 5.4'teki adımı yapın |
| `certificate obtained successfully` yok, hata satırları var | Sertifika alınamamış; Caddy'nin elinde sertifika olmadığı için tarayıcı bu hatayı verir | Hata satırına göre 5.5'teki tabloya bakın; genelde DNS kaydı (5.2) ya da 80/443 yönlendirmesi (5.3) eksiktir |
| `certificate obtained successfully` var | Sertifika hazır; sorun yönlendirmede | 3. adıma geçin |

**3. 443 portu doğru yere mi gidiyor?**

pfSense'in kendi yönetim ekranı da varsayılan olarak 443 portunu kullanır. İstek sınav sunucusu yerine pfSense'e giderse bu hata görülebilir.

| Kontrol | Doğrusu |
|---|---|
| pfSense **Firewall → NAT → Port Forward**, 443 kuralı | Redirect target IP: sınav sunucusunun yerel IP'si, Redirect target port: 443 |
| Telefonda mobil veriyle `https://panel.ituctf.com.tr` | Açılmalı. Dışarıdan açılıp kurum içinden açılmıyorsa Host Override eksiktir (5.6) |
| pfSense **System → Advanced → Admin Access**, TCP port | pfSense yönetim ekranının portu 443'ten farklı olsun (ör. 8443) ki dışarıdan gelen 443 isteğiyle çakışmasın |

Sertifikayı pfSense'te, Cloudflare'de ya da başka bir yerde **elle tanımlamanız gerekmez**; Caddy kendisi alır ve yeniler. Cloudflare kullanıyorsanız kayıt **DNS only** (gri bulut) olmalı.

### 5.8 Alan adını kaldırmak

```bash
cd /opt/sinav-sistemi
sudo sed -i 's/^SITE_ADRESI=.*/SITE_ADRESI=:80/' .env
sudo bash kur.sh
```

## 6. Yük testi

200 öğrencinin aynı anda giriş yapıp sınava girmesini, cevap vermesini ve teslim etmesini taklit eder:

```bash
cd /opt/sinav-sistemi
sudo docker compose exec sinav node tools/loadtest.js --url http://localhost:3000 --admin YONETICIKODU --n 200
```

Sonunda **"BAŞARILI"** yazmalı; "en yavaş" sütunu birkaç saniyenin altındaysa sunucu yeterlidir. Test geçici bir deneme modülü, sınavı ve öğrencileri oluşturur ve bitince **hepsini kendisi siler**; gerçek verilere dokunmaz. Gerçek bir sınav sürerken çalıştırmayın.

Test yarıda kesilirse kalanları silmek için sonuna `--n 200` yerine `--temizle` yazın.

## 7. Yedekler

Sistem her gün kendiliğinden yedek alır (son 14 gün): `/opt/sinav-sistemi/data/backups/`

```bash
sudo ls -lh /opt/sinav-sistemi/data/backups/
```

Yedekler aynı sunucuda durur; haftada bir başka bir yere kopyalayın. Windows'ta PowerShell'de:

```powershell
scp -r KULLANICI@SUNUCU_IP:/opt/sinav-sistemi/data/backups .\sinav-yedek
```

Okuma izni hatası alırsanız önce sunucuda: `sudo chmod -R a+r /opt/sinav-sistemi/data/backups`

**Yedekten geri dönmek** (dosya adını kendi yedeğinizle değiştirin):

```bash
cd /opt/sinav-sistemi
sudo docker compose stop sinav
sudo cp data/sinav.db data/sinav-onceki.db
sudo rm -f data/sinav.db-wal data/sinav.db-shm
sudo cp data/backups/sinav-2026-12-20.db data/sinav.db
sudo docker compose start sinav
```

## 8. Sıfırlama

Her iki komut da silmeden önce tam yedek alır (`data/backups/sifirlama-oncesi-TARIH.db`) ve sonuna `--onay EVET` yazılmadan hiçbir şey silmez. Gerçek bir sınav sürerken çalıştırmayın. Bitince paneli F5 ile yenileyin.

### 8.1 Yönetici dışında her şeyi silmek

```bash
curl -fsSL https://raw.githubusercontent.com/ngnbysl/siber-akademi-sinav/main/sifirla.sh | sudo bash -s -- --onay EVET
```

- **Silinir:** öğrenciler, eğitmenler, sorular, sınavlar, bütün notlar, sonradan eklenen modüller, yüklenen dosyalar.
- **Kalır:** yönetici kayıtları (aynı kodla girersiniz) ve boş M01–M06 modülleri.

### 8.2 Yalnızca notları silmek

Sonuçlar, cevaplar ve oturumlar silinir; **öğrenciler, eğitmenler, sorular ve sınavlar kalır** (ör. yeni döneme başlarken).

```bash
cd /opt/sinav-sistemi
sudo docker compose exec sinav node tools/sifirla.js --admin YONETICIKODU --notlar --onay EVET
```

### 8.3 Sıfırlamayı geri almak

7. bölümdeki "Yedekten geri dönmek" adımlarını `data/backups/sifirlama-oncesi-...db` dosyasıyla uygulayın:

```bash
sudo ls /opt/sinav-sistemi/data/backups/ | grep sifirlama
```

Yüklenen dosyalar yedeğe dahil değildir; 8.1 bunları geri getirilemez biçimde siler.

## 9. Başka sunucuya taşıma

**Verilerle birlikte:** Eski sunucuda arşiv hazırlayın (sistem birkaç saniye durur):

```bash
cd /opt/sinav-sistemi && sudo bash tasi-paketle.sh
```

Oluşan `/opt/sinav-tasima-TARIH.tar.gz` dosyasını yeni sunucuya kopyalayıp yeni sunucuda:

```bash
sudo mkdir -p /opt && sudo tar xzf ~/sinav-tasima-*.tar.gz -C /opt
cd /opt/sinav-sistemi && sudo bash kur.sh
```

Sonra eski sunucudaki sistemi kapatın (`cd /opt/sinav-sistemi && sudo docker compose --profile caddy down`); iki kopya aynı anda kullanılırsa veriler ayrışır. Alan adı kullanıyorsanız DNS kaydını yeni sunucunun genel IP'sine çevirin.

**Boş, yeni bir kurulum:** yeni sunucuda yalnızca 1. bölümdeki komutu çalıştırın.

## 10. Sorun giderme

| Durum | Ne yapmalı |
|---|---|
| Adres açılmıyor | `cd /opt/sinav-sistemi && sudo docker compose ps` ile durumu, `sudo docker compose logs --tail 50 sinav` ile kayıtları görün; `sudo bash kur.sh` ile yeniden başlatın |
| Alan adı tanımlıyken HTTPS açılmıyor | 5.5'teki sertifika kontrolü |
| Tarayıcı `ERR_SSL_PROTOCOL_ERROR` veriyor | 5.7 |
| Panelde değişiklik görünmüyor | Sayfayı F5 ile yenileyin |
| Güncelleme yarıda kaldı | Güncelleme komutunu yeniden çalıştırın; sonunda `Sistem çalışıyor.` yazmalı |
| Sunucu açılınca sistem gelmiyor | Docker açılışta başlar ve sistem kendiliğinden ayağa kalkar; gelmiyorsa `sudo bash kur.sh` |

---

## Klasör yapısı

| Yol | Ne işe yarar |
|---|---|
| `kurulum.sh` | GitHub'dan indirip kurar ya da günceller |
| `kur.sh` | Sistemi derleyip başlatır, web sunucusu ayarını üretir |
| `sifirla.sh` | Yönetici dışında bütün verileri siler (önce yedek alır) |
| `tasi-paketle.sh` | Verilerle birlikte taşıma arşivi hazırlar |
| `app/` | Sunucu (Node.js, SQLite), ekranlar (`public/`) ve araçlar (`tools/`) |
| `data/` | Veritabanı, yüklenen dosyalar, yedekler (sunucuda oluşur, depoda yer almaz) |
| `UBUNTU-NOTLARI.md` | Sunucunun ağ ve ekran ayarları için komutlar |

Sunucuda başka bir web sunucusu (nginx/Apache) 80/443 portlarını kullanıyorsa `kur.sh` yalnızca uygulamayı `127.0.0.1:3000` adresinde başlatır; o web sunucusundan bu adrese yönlendirme yapın.
