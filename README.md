# Siber Güvenlik Akademisi – Sınav Sistemi

Kendi sunucunuzda çalışan çevrim içi sınav sistemi. Öğrenciler, eğitmenler ve yöneticiler aynı adresten, kendi giriş kodlarıyla girer.

- **Adres:** `https://panel.ituctf.com.tr` (alan adı tanımlıysa) ve kurum içinden `http://192.168.1.113`
- **Kurulum klasörü:** `/opt/sinav-sistemi`
- Aşağıdaki komutların hepsi **Ubuntu sunucuda**, SSH ile bağlıyken çalıştırılır. `YONETICIKODU` yerine kendi yönetici kodunuzu yazın.

---

## Sistemle neler yapılabilir

### Öğrenci
- Kendisine verilen giriş koduyla girer ve **sınav listesini** görür. Açılış saatinden önce ve kapanıştan sonra sınava başlayamaz.
- Başlamadan önce **sınav kurallarını** okuyup kabul eder. Süre bundan sonra işler.
- Sorular eğitmenin verdiği sırayla gelir. Her soruda metni, **talimatları** ve varsa ek dosyayı görür. Sorular arasında ileri-geri gezinebilir.
- **Dosya isteyen sorularda dosyasını o sorunun sayfasından yükler** (en fazla 20 MB). "Teslim alındı" yazısını görür, süre bitene kadar dosyasını değiştirebilir, son dosya geçerlidir.
- Yazdığı cevaplar kendiliğinden kaydedilir. Bağlantısı koparsa aynı kodla girip kalan süreyle devam eder.
- **Tek oturum:** Öğrenci kodu aynı anda tek cihazda açık olabilir, ikinci giriş engellenir. Çıkış yapınca ya da sayfayı kapatınca başka cihazdan girip devam edebilir. Cihaz aniden kapanırsa oturum yaklaşık 3 dakika sonra kendiliğinden boşalır.
- Süre bitince sınav kendiliğinden teslim edilir. Süre bitmeden başlamış yüklemenin tamamlanması için 5 dakika pay vardır.

### Eğitmen (kendi oluşturduğu ve yetki verilen sınavlarda)
- **Sınav oluşturur**, sonra sınavın içine **soru ekler**: yeni soru yazar, havuzdaki sorulardan seçer ya da Excel/CSV'den aktarır. Soruların sırasını oklarla değiştirir.
- Beş soru tipi var: **Dosya yükleme**, çoktan seçmeli (tek doğru), çoklu seçim (birden fazla doğru), doğru/yanlış, kısa cevap. Aynı sınavda karışık kullanılabilir.
- Çoklu seçimde öğrenci tam puanı ancak doğru şıkların hepsini, yalnızca onları işaretlerse alır. Excel'de doğru cevap `A,C` biçiminde ya da doğru şıkların kendisiyle yazılır. İstenirse öğrenciye kaç şık seçeceği söylenir ve fazlasını seçemez.
- **Kısmi puan** (çoklu seçim, soru bazında): puan doğru şıklara eşit bölünür. Kaç şık seçileceği söylenmişse yanlış şık puan götürmez; söylenmemişse her yanlış bir doğruyu götürür. Sonuçlarda K sütununda (kısmen doğru) görünür.
- Bir soruda en fazla 26 şık olabilir. Excel'de 5'ten sonrakiler "Ek şıklar" sütununa yazılır.
- Şıkların sırası her öğrenci için rastgele belirlenir. Öğrenci sayfayı yenilese de kendi sırası değişmez.
- **Kalın yazı:** soru metni, talimat, şık, sınav açıklaması ve kurallarda `**iki yıldız arası**` kalın görünür. Panelde metni seçip **K** düğmesine ya da Ctrl+B'ye basılır, Excel'de yıldızlar hücreye yazılır.
- Her soruya talimat, puan, konu ve ek dosya ekler. Dosya sorusunda kabul edilen türleri belirler.
- **Teslimler ve puanlama:** kimin hangi soruya dosya yüklediğini görür, dosyaları tek tek ya da ZIP olarak indirir, puan ve not girer. Birebir aynı dosyayı teslim edenler işaretlenir.
- **Sonuçlar:** diğer sorular otomatik puanlanır. Dosya soruları puanlanana kadar sonuç "puan bekliyor" görünür.

- **Aday cevapları:** Sonuçlar'da adayın satırındaki **Cevapları gör** ile her soruya verdiği cevap, doğru cevap ve puan açılır. Soru analizindeki **Cevap dağılımı** her şıkkı kaç adayın seçtiğini gösterir. **Cevapları indir (CSV)** hepsini tek dosyada verir.
- **Şu an sınavda olanlar:** sınavın sayfasında kimlerin sınavda olduğu, IP adresleri ve uyarılar görünür. Öğrencinin cihazı bozulursa **Oturumu kapat** ile beklemeden başka cihazdan girmesi sağlanır.
- Sınav sürerken IP adresi ya da cihazı değişen ve oturumu açıkken ikinci kez girilmeye çalışılan öğrenciler burada ve Sonuçlar'da ⚑ ile işaretlenir.

### Yönetici (ek olarak)
- **Kayıtlar:** girişler, hatalı denemeler, sınav başlama ve teslimleri, cevap değişiklikleri, dosya teslimleri, puan, soru, sınav ve kişi değişiklikleri. Filtrelenir, CSV olarak iner.
- Bütün sınavları görür, sınav ayarlarından eğitmenlere yetki verir.
- **Kişiler:** öğrenci, eğitmen ve yönetici ekler; öğrencileri Excel'den aktarır, kod listesini indirir.
- **Genel Bakış ve Notlar:** sınav özeti ve öğrenci notları, Excel olarak indirilebilir.

### Teslim edilen dosyaların adı
Öğrencinin verdiği ad ne olursa olsun sistem dosyayı yeniden adlandırır: `S03_Ayse-Yilmaz_K0147_v2.pcap`

| Parça | Anlamı |
|---|---|
| `S03` | Sorunun sınavdaki numarası |
| `Ayse-Yilmaz` | Ad soyad |
| `K0147` | Öğrencinin kayıt numarası (giriş kodu değildir, Kişiler sekmesinde görünür) |
| `v2` | Kaçıncı yükleme olduğu |

Öğrenciyle eşleşme veritabanındadır. Orijinal ad, yükleme zamanı ve SHA-256 özeti de saklanır; ZIP içindeki `teslim-listesi.csv` dosyasında yer alır.

### Sistem
- Tek giriş ekranı: kod öğrenciyse sınav listesi, eğitmen ya da yöneticiyse yönetim paneli açılır.
- Alan adıyla **HTTPS**: port açmadan Cloudflare Tunnel ile ya da port açarak Let's Encrypt ile (sertifika otomatik alınır ve yenilenir); kurum içinden IP ile de erişilir.
- 200 öğrencinin aynı anda sınava girmesi için tasarlandı.
- Her gün **otomatik yedek** (son 14 gün).
- Tek satırla **kurulum ve güncelleme**; verilerle birlikte **başka sunucuya taşıma**; **yük testi**; **sıfırlama**.
- Aynı adresten çok sayıda yanlış kod denenirse 10 dakika bekletme. Yüklenen dosyalar tarayıcıda betik çalıştıramaz. Öğrenci dosyalarını yalnızca yetkili eğitmenler indirebilir.

- **Kayıtlar 90 gün saklanır.** Değiştirmek için `.env` dosyasına `KAYIT_GUN=30` gibi bir satır ekleyip `sudo bash kur.sh` çalıştırın. Silinen kayıtlar, yedeklerin süresi dolana kadar yedeklerde kalır. Hatalı girişte yazılan kodlar maskelenir. IP adresi kişisel veridir; öğrenciye sınav kuralları ekranında bilgi verilir.
- Sıfırlama kayıtları silmez; silmek için 8.1'deki `--kayitlar` seçeneği kullanılır.

### Sistemde olmayanlar
- Sonuçların e-postayla gönderilmesi, öğrencinin puanını görmesi
- Soru başına ayrı süre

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

**Modüllü eski sürümden geçiş:** ilk açılışta kendiliğinden yapılır ve önce `data/backups/guncelleme-oncesi-TARIH.db` yedeği alınır. Modüllerdeki sorular tek havuzda toplanır, her sınava bağlı olduğu modülün soruları eklenir, eğitmenler eski modüllerinin sınavlarını görmeye devam eder, notlar korunur.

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
sudo docker compose --profile caddy --profile tunnel stop   # durdur
sudo docker compose exec sinav node tools/selftest.js    # otomatik testler
```

## 5. HTTPS: panel.ituctf.com.tr

### 5.0 Bu kurulumun değerleri

| | Değer |
|---|---|
| Alan adı | `panel.ituctf.com.tr` |
| DNS | Cloudflare (`ituctf.com.tr`) |
| Genel (dış) IP | `160.75.158.65`, İTÜ ağına ait (ITU-NET, 160.75.0.0/16) |
| Sınav sunucusunun iç IP'si | `192.168.1.113` |

Genel IP İTÜ ağında olduğu için dışarıdan gelen 80/443 bağlantıları büyük olasılıkla üniversitenin güvenlik duvarında durur. Bu durumda Let's Encrypt sunucuya ulaşamaz, sertifika alınamaz ve tarayıcı `ERR_SSL_PROTOCOL_ERROR` verir. İki çözüm var:

| | Yol A: Cloudflare Tunnel (önerilen) | Yol B: Port açtırma + Let's Encrypt |
|---|---|---|
| Port açmak | **Gerekmez** | İTÜ'de ve pfSense'te 80/443 açılmalı |
| Sertifika | Cloudflare verir | Let's Encrypt (Caddy otomatik alır) |
| İTÜ BİDB'den izin | Gerekmez (yalnızca dışarıya çıkış) | Gelen 80/443 için gerekir |
| Kurum içinden erişim | Aynı adresle, ek ayar yok | Host Override gerekir |

İki yolda da kurum içinden `http://192.168.1.113` ile erişim devam eder.

### 5.1 Yol A: Cloudflare Tunnel (port açmadan)

Sunucu Cloudflare'e kendisi bağlanır; dışarıdan gelen istekler bu bağlantı üzerinden sunucuya ulaşır.

**1. Eski DNS kaydını silin.** Cloudflare panelinde `ituctf.com.tr` → **DNS → Records** → `panel` adlı **A** kaydını silin (tünel kendi kaydını oluşturacak).

**2. Tüneli oluşturun.** Cloudflare panelinde **Networking → Tunnels → Create Tunnel** (eski arayüzde: Zero Trust → Networks → Tunnels → Create a tunnel → Cloudflared).
- Ad: `sinav`
- Kurulum ekranında gösterilen komuttaki `--token` sonrasındaki uzun değeri kopyalayın. Bu **tünel token'ı**dır; kimseyle paylaşmayın.

**3. Yayın kuralı ekleyin.** Tünelin **Routes** sekmesinde **Add route → Published application**:

| Alan | Değer |
|---|---|
| Subdomain | `panel` |
| Domain | `ituctf.com.tr` |
| Service URL | `http://sinav:3000` |

**Add route** deyin. Cloudflare `panel.ituctf.com.tr` için DNS kaydını kendisi oluşturur.

**4. Sunucuda tüneli tanımlayın** (`BURAYA_TOKEN` yerine kopyaladığınız token'ı yazın):

```bash
cd /opt/sinav-sistemi
sudo sed -i 's/^SITE_ADRESI=.*/SITE_ADRESI=:80/' .env
sudo sed -i '/^TUNNEL_TOKEN=/d;/^TUNNEL_ADRES=/d' .env
echo 'TUNNEL_TOKEN=BURAYA_TOKEN' | sudo tee -a .env > /dev/null
echo 'TUNNEL_ADRES=panel.ituctf.com.tr' | sudo tee -a .env > /dev/null
sudo bash kur.sh
```

**5. Kontrol edin:**

```bash
cd /opt/sinav-sistemi
sudo docker compose --profile tunnel logs --tail 20 tunnel
```

`Registered tunnel connection` satırları görünmeli. Ardından telefondan (mobil veriyle) ve kurum içinden `https://panel.ituctf.com.tr` açılmalı. Cloudflare panelinde tünelin durumu **Healthy** olmalı.

**Dikkat:**
- pfSense'te `panel.ituctf.com.tr` için daha önce **Host Override** eklediyseniz silin; yoksa kurum içinden açılmaz.
- Tünel dışarıya **7844** portundan (TCP/UDP) bağlanır. Kayıtlarda bağlantı hatası görürseniz İTÜ BİDB'den sunucunun Cloudflare'e 7844 portundan çıkışına izin istenmeli.
- Tüneli kapatmak için `.env` içindeki `TUNNEL_TOKEN=` satırını boşaltıp `sudo bash kur.sh` çalıştırın.

### 5.2 Yol B: Port açtırma ve pfSense kuralları

Bu yolda Let's Encrypt, sertifika vermeden önce sunucuya internetten 80/443 portundan ulaşmalıdır.

**1. pfSense WAN adresini kontrol edin:** **Status → Interfaces → WAN**, IPv4 Address.
- `160.75.158.65` ise pfSense doğrudan İTÜ ağına bağlı; 2. adımdaki kurallar pfSense'te yapılır, İTÜ'den yalnızca bu IP'ye gelen 80/443 için izin istenir.
- Yerel bir adres (`10.x`, `172.16–31.x`, `192.168.x`) ise pfSense'in önünde İTÜ'ye ait başka bir cihaz var. İTÜ BİDB'den 160.75.158.65'e gelen TCP 80/443'ün pfSense'in WAN adresine yönlendirilmesini isteyin.

**2. Port yönlendirme (NAT):** **Firewall → NAT → Port Forward → Add** (aşağı oklu düğme), iki kural:

| Alan | 1. kural | 2. kural |
|---|---|---|
| Interface | WAN | WAN |
| Address Family | IPv4 | IPv4 |
| Protocol | TCP | TCP |
| Source | Any | Any |
| Destination | WAN address | WAN address |
| Destination port range | HTTP (80) | HTTPS (443) |
| Redirect target IP | `192.168.1.113` | `192.168.1.113` |
| Redirect target port | HTTP (80) | HTTPS (443) |
| Description | `Sinav HTTP` | `Sinav HTTPS` |
| Filter rule association | Add associated filter rule | Add associated filter rule |

**Save** ve **Apply Changes**. **Firewall → Rules → WAN** altında bu iki kural için otomatik izin kuralı oluştuğunu görün.

**3. pfSense'in kendi yönetim ekranını 80/443'ten çekin:** **System → Advanced → Admin Access**:
- **TCP port:** `8443` (bundan sonra pfSense'e `https://PFSENSE_IP:8443` ile girersiniz)
- **WebGUI redirect:** "Disable webConfigurator redirect rule" kutusunu işaretleyin

**Save**. Böylece 80/443 sınav sunucusuyla çakışmaz.

**4. Kurum içinden alan adıyla erişim:** **Services → DNS Resolver → Host Overrides → Add**:

| Host | Domain | IP Address |
|---|---|---|
| `panel` | `ituctf.com.tr` | `192.168.1.113` |

**Save** ve **Apply Changes**.

**5. Sunucuda alan adını tanımlayın:**

```bash
cd /opt/sinav-sistemi
sudo sed -i 's/^SITE_ADRESI=.*/SITE_ADRESI=panel.ituctf.com.tr/' .env
sudo sed -i 's/^TUNNEL_TOKEN=.*/TUNNEL_TOKEN=/' .env
sudo ufw allow 80,443/tcp
sudo bash kur.sh
```

`ufw` kurulu değilse o satır hata verir; atlayabilirsiniz. Cloudflare'de `panel` kaydı **A, 160.75.158.65, DNS only (gri bulut)** olmalı.

**6. Kontrol edin:**

```bash
cd /opt/sinav-sistemi
sudo docker compose logs caddy | grep -i -E "certificate|error|challenge" | tail -20
```

| Kayıtlarda görünen | Neden | Ne yapmalı |
|---|---|---|
| `certificate obtained successfully` | Tamam | `https://panel.ituctf.com.tr` açılmalı |
| `timeout`, `connection refused`, `Timeout during connect` | Dışarıdan 80/443 sunucuya ulaşmıyor | 1–3. adımlar; İTÜ'den izin alındı mı? Telefonun mobil verisiyle `http://panel.ituctf.com.tr` deneyin |
| `no such host`, `NXDOMAIN`, `DNS problem` | DNS kaydı yanlış | Cloudflare'de A kaydı 160.75.158.65 ve DNS only olmalı |
| `too many failed authorizations`, `rateLimited` | Çok sayıda başarısız deneme | Sorunu düzeltin, 1 saat bekleyip `sudo bash kur.sh` |

### 5.3 Tarayıcı `ERR_SSL_PROTOCOL_ERROR` veriyorsa

| Durum | Neden | Çözüm |
|---|---|---|
| `https://192.168.1.113` açtınız | IP ile `https` çalışmaz | `http://192.168.1.113` yazın |
| `https://panel.ituctf.com.tr`, Yol B, 5.2/6'da sertifika yok | Sertifika alınamamış (dışarıdan ulaşılamıyor) | 5.2'yi tamamlayın ya da Yol A'ya geçin |
| Kurum içinden açılmıyor, mobil veriyle açılıyor | Kurum içinden istek pfSense'e gidiyor | Yol B: Host Override (5.2/4) ve pfSense yönetim portu (5.2/3). Yol A: Host Override'ı silin |

Sırayla şu üç denemeyi yapın; hangisinin başarısız olduğu sorunun yerini gösterir.

**1. Sunucuda** (Caddy sertifikayı doğru sunuyor mu):

```bash
curl -sI --resolve panel.ituctf.com.tr:443:127.0.0.1 https://panel.ituctf.com.tr | head -1
sudo docker compose -f /opt/sinav-sistemi/docker-compose.yml logs caddy | grep -i "certificate obtained"
```

`HTTP/2 200` geliyorsa sunucu tarafı tamamdır.

**2. Dışarıdan:** telefonda Wi-Fi'yi kapatıp mobil veriyle `https://panel.ituctf.com.tr` açın. Açılıyorsa İTÜ ve port yönlendirme doğru çalışıyordur.

**3. Kurum içinden:** açılmıyor ama mobil veriyle açılıyorsa bilgisayarınız 160.75.158.65'e gidip pfSense'in kendi 443 sayfasına düşüyordur. pfSense'te Host Override (`panel` / `ituctf.com.tr` → `192.168.1.113`) ekleyin, yönetim portunu 8443'e alın (5.2, adım 3–4), sonra bilgisayarda DNS önbelleğini temizleyin:

```
ipconfig /flushdns
```

Sertifikayı pfSense'te ya da Cloudflare'de **elle tanımlamanız gerekmez**.

### 5.3.1 Kayıtlarda `lookup ... on 127.0.0.11:53: server misbehaving`

Sertifika alınmış (`certificate obtained successfully`), ancak konteyner dış adları çözemiyor. Bu, sertifikanın **yenilenmesini** engeller (Let's Encrypt sertifikası 90 gün geçerlidir). Sunucudan ve konteynerden deneyin:

```bash
nslookup acme-v02.api.letsencrypt.org
sudo docker exec sinav-caddy nslookup acme-v02.api.letsencrypt.org
ip route | grep default        # ağ geçidi (pfSense) IP'si
```

Konteynerde çözülmüyorsa Docker'a DNS sunucusu verin (`192.168.1.1` yerine yukarıdaki ağ geçidi IP'sini yazın):

```bash
echo '{ "dns": ["192.168.1.1", "1.1.1.1"] }' | sudo tee /etc/docker/daemon.json
sudo systemctl restart docker
cd /opt/sinav-sistemi && sudo bash kur.sh
sudo docker exec sinav-caddy nslookup acme-v02.api.letsencrypt.org
```

Sunucunun kendisinde de çözülmüyorsa sorun Ubuntu'nun DNS ayarındadır (`UBUNTU-NOTLARI.md`, DNS bölümü).

### 5.4 Alan adından vazgeçip yalnızca IP ile çalışmak

```bash
cd /opt/sinav-sistemi
sudo sed -i 's/^SITE_ADRESI=.*/SITE_ADRESI=:80/' .env
sudo sed -i 's/^TUNNEL_TOKEN=.*/TUNNEL_TOKEN=/' .env
sudo bash kur.sh
```

## 6. Yük testi

200 öğrencinin aynı anda giriş yapıp sınava girmesini, cevap vermesini ve teslim etmesini taklit eder:

```bash
cd /opt/sinav-sistemi
sudo docker compose exec sinav node tools/loadtest.js --url http://localhost:3000 --admin YONETICIKODU --n 200
```

Sonunda **"BAŞARILI"** yazmalı; "en yavaş" sütunu birkaç saniyenin altındaysa sunucu yeterlidir. Her öğrenci bir de 500 KB dosya yükler (`--dosya 5000` ile 5 MB). Test geçici bir deneme sınavı, soruları ve öğrencileri oluşturur ve bitince **hepsini kendisi siler**; gerçek verilere dokunmaz. Gerçek bir sınav sürerken çalıştırmayın.

Test yarıda kesilirse kalanları silmek için sonuna `--n 200` yerine `--temizle` yazın.

## 7. Yedekler

Sistem her gün kendiliğinden yedek alır (son 14 gün): `/opt/sinav-sistemi/data/backups/`. Soru ekleri `uploads/`, öğrenci teslimleri `teslimler/` alt klasöründedir. Silinen dosyaların kopyası 14 gün daha saklanır.

```bash
sudo ls -lh /opt/sinav-sistemi/data/backups/
```

Yedekler aynı sunucuda durur; haftada bir başka bir yere kopyalayın. Teslim dosyaları büyük olabileceğinden diskte yer olduğunu `df -h /opt` ile denetleyin (200 öğrenci, 3 soru, 20 MB en çok 12 GB). Windows'ta PowerShell'de:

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

Silinen teslim dosyalarını da geri almak için (sistem durdurulmuşken): `sudo mkdir -p data/teslimler data/uploads && sudo cp -a data/backups/teslimler/. data/teslimler/ && sudo cp -a data/backups/uploads/. data/uploads/`

## 8. Sıfırlama

Her iki komut da silmeden önce tam yedek alır (`data/backups/sifirlama-oncesi-TARIH.db`) ve sonuna `--onay EVET` yazılmadan hiçbir şey silmez. Gerçek bir sınav sürerken çalıştırmayın. Bitince paneli F5 ile yenileyin.

### 8.1 Yönetici dışında her şeyi silmek

```bash
curl -fsSL https://raw.githubusercontent.com/ngnbysl/siber-akademi-sinav/main/sifirla.sh | sudo bash -s -- --onay EVET
```

- **Silinir:** öğrenciler, eğitmenler, sorular, sınavlar, bütün notlar, yüklenen ve teslim edilen dosyalar.
- **Kalır:** yönetici kayıtları (aynı kodla girersiniz) ve Kayıtlar sekmesi.

Kayıtlar sekmesini de (giriş, IP, cevap ve değişiklik kayıtları) boşaltmak için `--kayitlar` ekleyin:

```bash
curl -fsSL https://raw.githubusercontent.com/ngnbysl/siber-akademi-sinav/main/sifirla.sh | sudo bash -s -- --kayitlar --onay EVET
```

### 8.2 Yalnızca notları silmek

Sonuçlar, cevaplar, oturumlar ve teslim edilen dosyalar silinir; **öğrenciler, eğitmenler, sorular ve sınavlar kalır** (ör. yeni döneme başlarken).

```bash
cd /opt/sinav-sistemi
sudo docker compose exec sinav node tools/sifirla.js --admin YONETICIKODU --notlar --onay EVET
```

### 8.3 Sıfırlamayı geri almak

7. bölümdeki "Yedekten geri dönmek" adımlarını `data/backups/sifirlama-oncesi-...db` dosyasıyla uygulayın:

```bash
sudo ls /opt/sinav-sistemi/data/backups/ | grep sifirlama
```

Dosyaların kopyası `data/backups/uploads` ve `data/backups/teslimler` altında 14 gün daha kalır.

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

Sonra eski sunucudaki sistemi kapatın (`cd /opt/sinav-sistemi && sudo docker compose --profile caddy --profile tunnel down`); iki kopya aynı anda kullanılırsa veriler ayrışır. Alan adı kullanıyorsanız DNS kaydını yeni sunucunun genel IP'sine çevirin.

**Boş, yeni bir kurulum:** yeni sunucuda yalnızca 1. bölümdeki komutu çalıştırın.

## 10. Sorun giderme

| Durum | Ne yapmalı |
|---|---|
| Adres açılmıyor | `cd /opt/sinav-sistemi && sudo docker compose ps` ile durumu, `sudo docker compose logs --tail 50 sinav` ile kayıtları görün; `sudo bash kur.sh` ile yeniden başlatın |
| Alan adı tanımlıyken HTTPS açılmıyor | 5. bölüm: Yol A'da 5.1/5, Yol B'de 5.2/6 |
| Tarayıcı `ERR_SSL_PROTOCOL_ERROR` veriyor | 5.3 |
| Caddy kayıtlarında `server misbehaving` | 5.3.1 |
| Panelde değişiklik görünmüyor | Sayfayı F5 ile yenileyin |
| Güncelleme yarıda kaldı | Güncelleme komutunu yeniden çalıştırın; sonunda `Sistem çalışıyor.` yazmalı |
| Sunucu açılınca sistem gelmiyor | Docker açılışta başlar ve sistem kendiliğinden ayağa kalkar; gelmiyorsa `sudo bash kur.sh` |

---

## Klasör yapısı

| Yol | Ne işe yarar |
|---|---|
| `app/kayit.js` | Giriş, cevap ve değişiklik kayıtları |
| `kurulum.sh` | GitHub'dan indirip kurar ya da günceller |
| `kur.sh` | Sistemi derleyip başlatır, web sunucusu ayarını üretir |
| `sifirla.sh` | Yönetici dışında bütün verileri siler (önce yedek alır) |
| `tasi-paketle.sh` | Verilerle birlikte taşıma arşivi hazırlar |
| `app/` | Sunucu (Node.js, SQLite), ekranlar (`public/`) ve araçlar (`tools/`) |
| `data/` | Veritabanı, yüklenen dosyalar, yedekler (sunucuda oluşur, depoda yer almaz) |
| `UBUNTU-NOTLARI.md` | Sunucunun ağ ve ekran ayarları için komutlar |

Sunucuda başka bir web sunucusu (nginx/Apache) 80/443 portlarını kullanıyorsa `kur.sh` yalnızca uygulamayı `127.0.0.1:3000` adresinde başlatır; o web sunucusundan bu adrese yönlendirme yapın.
