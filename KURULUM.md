# Sınav Sistemi – Kendi Sunucunuza Kurulum

Bu klasör, Siber Güvenlik Akademisi sınav sisteminin Google'a bağlı olmayan sürümüdür.
Ekranlar Google sürümüyle aynıdır: tek giriş, sınav, yönetim paneli, modüller, notlar, Excel, kılavuz ve şablonlar.
Veriler sunucunuzdaki tek bir veritabanı dosyasında (`data/sinav.db`) tutulur.

**Sıra:** kurulum → (isteğe bağlı) yük testi → (isteğe bağlı) Google verilerini aktarma → deneme sınavı → gerçek sınav.

---

## 0. Gerekenler

- Ubuntu bir sunucu (22.04/24.04 önerilir). 200 öğrenci için **2 çekirdek ve 2–4 GB bellek** yeterli.
- Sunucunun internete çıkabilmesi (Docker'ı ve hazır parçaları indirmek için).
- SSH ile bağlanabilmeniz ve `sudo` yetkiniz.
- Alan adı **isteğe bağlı**. Yoksa sistem sunucunun IP adresiyle açılır (`http://IP`). Alan adını sonradan da ekleyebilirsiniz (aşağıda "Alan adı eklemek").

## GitHub'dan kurulum (önerilen)

Kod herkese açık `ngnbysl/siber-akademi-sinav` deposunda durur. Sunucuda tek satır yeterli:

```bash
curl -fsSL https://raw.githubusercontent.com/ngnbysl/siber-akademi-sinav/main/kurulum.sh | sudo bash
```

Gerekirse git'i ve Docker'ı kurar, sistemi `/opt/sinav-sistemi` klasörüne indirir ve başlatır. Bu yol kullanılırsa aşağıdaki 1. ve 2. adımlara gerek kalmaz.

**Güncelleme:** Aynı satırı yeniden çalıştırın ya da `cd /opt/sinav-sistemi && sudo git fetch origin main && sudo git reset --hard origin/main && sudo bash kur.sh`. Veritabanı (`data/`), sertifikalar (`caddy/`) ve ayarlar (`.env`) depoda yer almaz; güncellemede silinmez, değişmez.

Sistem daha önce zip/tar.gz ile `/opt/sinav-sistemi` klasörüne kurulduysa aynı satır o kurulumu verileri koruyarak GitHub'a bağlar.

---

## 1. Dosyaları sunucuya kopyalayın (GitHub kullanmıyorsanız)

Kendi bilgisayarınızda, zip'in bulunduğu klasörde:

```bash
scp sinav-sunucu.zip kullanici@SUNUCU_IP:~
```

Sunucuda:

```bash
sudo apt-get install -y unzip
unzip sinav-sunucu.zip
sudo mv sinav-sunucu /opt/sinav-sistemi
```

## 2. Kurun ve başlatın

```bash
cd /opt/sinav-sistemi
sudo ./kur.sh
```

Komutun yaptıkları:

- Docker yoksa kurar.
- Ayar dosyasını (`.env`) oluşturur.
- Sistemi derleyip başlatır.
- Sonunda **adresi** ve **ilk yönetici giriş kodunu** gösterir.

İlk derleme birkaç dakika sürebilir. Sunucuda 80/443 portlarını kullanan başka bir web sunucusu (nginx, Apache) varsa komut bunu fark eder ve yalnızca uygulamayı başlatır. Bu durumda aşağıdaki **Yol B** ile yönlendirme yapın.

Güvenlik duvarı açıksa portlara izin verin: `sudo ufw allow 80,443/tcp`.

### Alan adı eklemek

1. Alan adı panelinizde (DNS) bir A kaydı ekleyin: ad `sinav`, değer sunucunun genel (public) IP adresi.
2. Sunucuda `sudo nano /opt/sinav-sistemi/.env` dosyasını açın. `SITE_ADRESI=:80` satırını `SITE_ADRESI=sinav.alanadiniz.com` yapın.
3. `sudo bash kur.sh` komutunu çalıştırın. HTTPS sertifikası kendiliğinden alınır. Sistem kurum içinden IP adresiyle (`http://IP`) açılmaya da devam eder.

Bunun için sunucunun 80 ve 443 portlarının internetten erişilebilir olması gerekir; yerel ağdaki bir sunucuda modem/güvenlik duvarında yönlendirme gerekebilir.

### Yol B – Sunucuda zaten nginx/Apache varsa

`kur.sh` bu durumda yalnızca uygulamayı başlatır. Uygulama yalnızca sunucunun içinden `127.0.0.1:3000` adresinde dinler. Mevcut web sunucunuza bu alt alan adını uygulamaya yönlendirmesini söyleyin.

**nginx için** `/etc/nginx/sites-available/sinav` dosyası:

```nginx
server {
    server_name sinav.alanadiniz.com;
    client_max_body_size 32m;
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 120s;
    }
}
```

Etkinleştirip ücretsiz sertifikayı alın:

```bash
sudo ln -s /etc/nginx/sites-available/sinav /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo apt-get install -y certbot python3-certbot-nginx
sudo certbot --nginx -d sinav.alanadiniz.com
```

**Apache için** önce şu komutu çalıştırın: `sudo a2enmod proxy proxy_http headers ssl`. Sonra bir sanal sunucu (VirtualHost) tanımına şunları ekleyin:

```apache
ProxyPreserveHost On
RequestHeader set X-Forwarded-Proto "https"
ProxyPass / http://127.0.0.1:3000/
ProxyPassReverse / http://127.0.0.1:3000/
LimitRequestBody 33554432
```

Sertifika için `sudo certbot --apache -d sinav.alanadiniz.com` komutunu kullanın.

**cPanel/Plesk kullanıyorsanız** alt alan adı için "Reverse Proxy" / "Proxy mode" ayarıyla `http://127.0.0.1:3000` adresine yönlendirin. Bu menüyü bulamazsanız hosting firmanızdan destek isteyin.

## 3. Giriş yapın

Tarayıcıda `kur.sh`'nin gösterdiği adresi açın ve ilk yönetici koduyla giriş yapın; yönetim paneli açılmalı.
Kodu daha sonra görmek için: `sudo cat /opt/sinav-sistemi/data/ILK-YONETICI-KODU.txt`.
Giriş yaptıktan sonra kodu bir yere not edip bu dosyayı silin: `sudo rm /opt/sinav-sistemi/data/ILK-YONETICI-KODU.txt`.

## 4. Yük testi

Bu test, sunucunuzda 200 öğrencinin aynı anda sınava girmesini taklit eder. Komutları `/opt/sinav-sistemi` klasöründe çalıştırın:

```bash
sudo docker compose exec sinav node tools/loadtest.js --url http://localhost:3000 --admin YONETICIKODU --n 200
```

Sonunda **"BAŞARILI: Tüm öğrencilerin sınavı eksiksiz kaydedildi."** yazmalı. Tabloda "en yavaş" sütunu birkaç saniyenin altındaysa sunucu yeterli demektir.

Test, geçici olarak "M99 Yük Testi" modülü, YUK-TESTI sınavı ve YUK-001… öğrencileri oluşturur. Bitince bunları ve bunlara ait sonuç, cevap ve oturum kayıtlarını kendisi siler; gerçek verilere dokunmaz. Gerçek bir sınav sürerken çalıştırmayın, sunucuya yük bindirir.

- Test yarıda kesilirse kalanları silmek için komutun sonuna `--n 200` yerine `--temizle` yazın.
- Deneme verilerini incelemek için silinmesin isterseniz sonuna `--birak` ekleyin; sonra `--temizle` ile silin.

## 5. Google tablosundaki verileri aktarın

1. Google E-Tablolar'da "Siber Güvenlik Akademisi Sınav Sistemi" tablosunu açın.
2. **Dosya → İndir → Microsoft Excel (.xlsx)** ile indirin.
3. Dosyayı sunucuya kopyalayın. Kendi bilgisayarınızda:
   ```bash
   scp "Siber Güvenlik Akademisi Sınav Sistemi.xlsx" kullanici@SUNUCU_IP:~/google.xlsx
   ```
4. Sunucuda aktarın:
   ```bash
   cd /opt/sinav-sistemi
   sudo mv ~/google.xlsx data/google.xlsx
   sudo docker compose stop sinav
   sudo docker compose run --rm sinav node tools/import-xlsx.js /data/google.xlsx
   sudo docker compose start sinav
   ```

Aktarım; soruları, sınavları, öğrencileri, eğitmenleri, sonuçları ve cevapları getirir. Var olan veritabanı önce `data/backups/` klasörüne yedeklenir. Herkesin giriş kodu aynen geçerli kalır; Google'daki yönetici kodunuzla girin. İlk kurulumda oluşan yönetici kodu ve yük testi verileri silinir. Sonra şu dosyaları silin:

```bash
sudo rm -f data/ILK-YONETICI-KODU.txt data/google.xlsx
```

Daha önce Google Drive'a yüklenmiş ek dosyaların linkleri Drive'da kalır ve çalışmaya devam eder. Yeni yüklenen ekler sunucunuzda tutulur (`data/uploads/`).

## 6. Deneme sınavı ve geçiş

1. Panelden kendinize bir deneme öğrencisi ekleyin, deneme sınavını telefon ve bilgisayardan çözün.
2. Her şey yolundaysa öğrencilere yeni adresi (`https://sinav.alanadiniz.com`) duyurun.
3. Ana alan adınızda Google sürümünü gösteren `index.html` dosyasını artık bu adrese yönlendirebilir ya da kaldırabilirsiniz.
4. Google sürümünü bir süre yedek olarak bırakın. Ancak iki sistem birbirine bağlı değildir: aynı sınavı ikisinde birden açmayın.

---

## Günlük kullanım

Komutları `/opt/sinav-sistemi` klasöründe, `sudo` ile çalıştırın.

| İş | Komut |
|---|---|
| Durumu görmek | `docker compose ps` |
| Kayıtları (log) izlemek | `docker compose logs -f sinav` |
| Yeniden başlatmak | `docker compose restart sinav` |
| Durdurmak / başlatmak | `docker compose --profile caddy stop` / `./kur.sh` |
| Otomatik testleri çalıştırmak | `docker compose exec sinav node tools/selftest.js` |

### Yedekler

- Sistem her 6 saatte bir `data/backups/sinav-YYYY-AA-GG.db` dosyasını yeniler (günde bir dosya). Son 14 gün saklanır; süreyi `.env` içindeki `YEDEK_GUN` ile değiştirebilirsiniz.
- **Yedekler aynı sunucuda durur.** Sunucu tümden bozulursa onlar da gider. Haftada bir `data/backups/` klasörünü ve `data/uploads/` klasörünü başka bir yere kopyalayın:
  ```bash
  scp -r kullanici@SUNUCU_IP:/opt/sinav-sistemi/data/backups ./sinav-yedek
  ```
  (Sunucuda dosyalar uygulama kullanıcısına aittir; okunamazsa önce sunucuda `sudo chmod -R a+r data/backups` çalıştırın.)
- **Yedekten geri dönmek için:**
  ```bash
  docker compose stop sinav
  sudo cp data/sinav.db data/sinav-bozuk.db
  sudo rm -f data/sinav.db-wal data/sinav.db-shm
  sudo cp data/backups/sinav-2026-12-20.db data/sinav.db
  docker compose start sinav
  ```

### Güncelleme

Size yeni bir sürüm gönderildiğinde `data/`, `caddy/` klasörlerine ve `.env` dosyasına dokunmadan diğer dosyaları değiştirin, sonra `sudo ./kur.sh` çalıştırın.

---

## Başka bir sunucuya taşıma

Bütün sanal makineyi taşımanız gerekmez. Her şey (program, ayarlar, veritabanı, yüklenen dosyalar, yedekler, HTTPS sertifikaları) `/opt/sinav-sistemi` klasöründedir.

1. **Eski sunucuda** arşivi hazırlayın. Sistem birkaç saniye durur, sonra yeniden başlar:
   ```bash
   cd /opt/sinav-sistemi && sudo ./tasi-paketle.sh
   ```
   `/opt/sinav-tasima-TARIH.tar.gz` dosyası oluşur.
2. **Dosyayı yeni sunucuya kopyalayın**, örneğin kendi bilgisayarınızdan `scp` ile.
3. **Yeni sunucuda** (Ubuntu, internete çıkabiliyor olmalı):
   ```bash
   sudo mkdir -p /opt && sudo tar xzf ~/sinav-tasima-*.tar.gz -C /opt
   cd /opt/sinav-sistemi && sudo ./kur.sh
   ```
   `kur.sh` gerekirse Docker'ı da kurar.
4. **Eski sunucudaki sistemi kapatın:** `cd /opt/sinav-sistemi && sudo docker compose --profile caddy down`. İki kopya aynı anda kullanılırsa veriler ayrışır.
5. Alan adı kullanıyorsanız DNS kaydını yeni sunucunun IP'sine çevirin.

Bütün giriş kodları, sorular, sınavlar ve notlar aynen taşınır.

---

## Sınav günü kontrol listesi

- [ ] Sınavdan bir gün önce yönetim panelinde sınavı **Aktif** yapın, süreyi ve soru sayısını kontrol edin.
- [ ] Aktif soru sayısı, sınavdaki soru sayısından az olmasın.
- [ ] Sınavdan önce `docker compose ps` ile sistemin "healthy" olduğunu görün.
- [ ] Sınav sırasında sunucuyu yeniden başlatmayın, güncelleme yapmayın.
- [ ] Bir öğrencinin bağlantısı koparsa aynı kodla yeniden girer, kaldığı yerden devam eder (cevaplar otomatik kaydedilir).
- [ ] Sınavdan sonra panelde Genel Bakış → **Excel olarak indir** ile notları alın.

---

## Güvenlik notları

- Yönetici kodu her şeye erişim verir; kimseyle paylaşmayın. Ele geçtiyse panelden yeni bir yönetici ekleyip eskisini silin.
- Aynı IP adresinden 10 dakika içinde 60 yanlış kod denenirse o adres 10 dakika bekletilir. Öğrenciler aynı kurum ağından (aynı IP) bağlanıyorsa, kodlarını dikkatli yazmaları yeterli; 60 hata sınırı kalabalık bir sınıf için de geniştir.
- Yüklenen dosyaları linki bilen herkes açabilir; ek dosyalara kişisel ya da gizli bilgi koymayın.
- `data/` klasörü öğrencilerin kişisel verilerini içerir. KVKK açısından sunucuya erişimi sınırlı tutun ve yedekleri güvenli bir yerde saklayın.
- Sunucunun güncellemelerini düzenli yapın: `sudo apt-get update && sudo apt-get upgrade`.
