# Siber Güvenlik Akademisi – Sınav Sistemi

Kendi sunucunuzda çalışan çevrim içi sınav sistemi: tek giriş ekranı (öğrenci, eğitmen, yönetici), soru bankası, zamanlı sınav, otomatik kayıt ve puanlama, notlar, Excel'e aktarma.

Aşağıdaki komutların hepsi **Ubuntu sunucuda**, SSH ile bağlıyken çalıştırılır. Kopyalayıp yapıştırmanız yeterli.
Ayrıntılı açıklamalar: [KURULUM.md](KURULUM.md)

---

## 1. Kurulum (tek satır)

```bash
curl -fsSL https://raw.githubusercontent.com/ngnbysl/siber-akademi-sinav/main/kurulum.sh | sudo bash
```

Gerekirse git ve Docker'ı kurar, sistemi `/opt/sinav-sistemi` klasörüne indirir ve başlatır. Sonunda **adres** ve **ilk yönetici kodu** görünür.

<details>
<summary>Aynı işi adım adım yapmak isterseniz</summary>

```bash
sudo apt-get update && sudo apt-get install -y git
sudo git clone https://github.com/ngnbysl/siber-akademi-sinav.git /opt/sinav-sistemi
cd /opt/sinav-sistemi
sudo bash kur.sh
```
</details>

## 2. Güncelleme

```bash
curl -fsSL https://raw.githubusercontent.com/ngnbysl/siber-akademi-sinav/main/kurulum.sh | sudo bash
```

ya da

```bash
cd /opt/sinav-sistemi && sudo git fetch origin main && sudo git reset --hard origin/main && sudo bash kur.sh
```

Veritabanı (`data/`), sertifikalar (`caddy/`) ve ayarlar (`.env`) güncellemede silinmez, değişmez. Sınav sırasında güncelleme yapmayın.

## 3. Yönetici kodu

```bash
sudo cat /opt/sinav-sistemi/data/ILK-YONETICI-KODU.txt
```

Kodu not ettikten sonra dosyayı silin:

```bash
sudo rm /opt/sinav-sistemi/data/ILK-YONETICI-KODU.txt
```

## 4. Günlük komutlar

```bash
cd /opt/sinav-sistemi
sudo docker compose ps                         # durum ("healthy" olmalı)
sudo docker compose logs -f sinav              # kayıtları izle (çıkmak için Ctrl+C)
sudo bash kur.sh                               # yeniden başlat
sudo docker compose --profile caddy stop       # durdur
sudo docker compose exec sinav node tools/selftest.js   # otomatik testler
```

## 5. Yük testi (200 kişi)

```bash
cd /opt/sinav-sistemi
sudo docker compose exec sinav node tools/loadtest.js --url http://localhost:3000 --admin YONETICIKODU --n 200
```

Sonunda "BAŞARILI" yazmalı. Test, geçici bir deneme modülü, sınavı ve öğrencileri oluşturur; bitince bunları ve sonuç kayıtlarını kendisi siler. Gerçek verilere dokunmaz. Gerçek bir sınav sürerken çalıştırmayın.

### 5.1 Test verilerini silmek

Test yarıda kesildiyse ya da sistemin eski bir sürümüyle çalıştırıldıysa kalan deneme verilerini silmek için:

```bash
cd /opt/sinav-sistemi
sudo docker compose exec sinav node tools/loadtest.js --url http://localhost:3000 --admin YONETICIKODU --temizle
```

Çıktıda `Test verileri silindi: ... öğrenci, ... sonuç, ...` görünmeli. Panel açıksa sayfayı yenileyin (F5).

Silinenler: "M99 Yük Testi" modülü, YUK-TESTI sınavı, kodu `YUK-` **ve** adı `Yük Testi` ile başlayan deneme öğrencileri, bu sınavın sonuç, cevap ve oturum kayıtları. Gerçek verilere dokunmaz.

### 5.2 Test verileri silinmiyorsa

Sunucuda şu komutları çalıştırın (`YONETICIKODU` yerine kendi kodunuzu yazın):

```bash
cd /opt/sinav-sistemi
git log --oneline -1
sudo docker compose exec sinav ls /app | grep yuktesti
sudo docker compose exec sinav node tools/loadtest.js --url http://localhost:3000 --admin YONETICIKODU --temizle
```

Çıktılara göre:

| Görülen | Anlamı | Ne yapmalı |
|---|---|---|
| `git log` hata veriyor | Sunucu GitHub'a bağlı değil (eski kurulum) | Aşağıdaki güncelleme komutunu çalıştırın |
| `grep yuktesti` boş çıkıyor | Kod indirilmiş ama çalışan sistem eski; güncelleme yarıda kalmış | Güncelleme komutunu yeniden çalıştırıp hata verip vermediğine bakın |
| Silme komutu silmek yerine yeni bir test başlatıyor (`Hazırlık: ... 200 öğrenci oluşturuluyor`) | Çalışan sistem eski sürüm; eski sürüm `--temizle` seçeneğini tanımaz ve **yeni deneme verisi ekler** | Hemen Ctrl+C ile durdurun, güncelleyin, sonra silme komutunu tekrar çalıştırın |
| `Bu giriş kodu bulunamadı` / `Bu işlem için yönetici kodu gerekir` | Kod yanlış ya da yönetici kodu değil | `--admin` sonrasına yönetici kodunu yazın |
| `Test verileri silindi: 0 öğrenci, ...` ama panelde öğrenci duruyor | Duran öğrenciler yük testinin oluşturduklarından değil (kodları `YUK-` **ve** adları `Yük Testi` ile başlamıyor) | Bunları panelden **Kişiler** sekmesinde tek tek silin |
| `Test verileri silindi: 200 öğrenci, ...` ama panelde hâlâ görünüyor | Panel eski listeyi gösteriyor | Sayfayı yenileyin (F5) |

Güncelleme komutu:

```bash
curl -fsSL https://raw.githubusercontent.com/ngnbysl/siber-akademi-sinav/main/kurulum.sh | sudo bash
```

Güncellemenin tamamlandığını görmek için sonunda `Sistem çalışıyor.` yazmalı; ardından `sudo docker compose exec sinav ls /app | grep yuktesti` komutu `yuktesti.js` göstermeli.

### 5.3 Deneme verilerini elle silmek (her sürümde çalışır)

5.1'deki komut işe yaramazsa (ör. sistem güncellenemediyse) deneme öğrencilerini, sınavı ve modülü panelin kendi silme işlemleriyle silin. İlk satırdaki `YONETICIKODU` yerine kendi yönetici kodunuzu yazıp bloğu olduğu gibi yapıştırın:

```bash
KOD=YONETICIKODU
api(){ curl -s -X POST "http://localhost:3000/api/$1" -H 'Content-Type: application/json' -d "$2"; }
M="M99 Yük Testi"

# 1) Deneme öğrencileri (YUK-001 ... YUK-1000)
n=0; for i in $(seq 1 1000); do c=$(printf 'YUK-%03d' $i); api aApiDeleteStudent "[\"$KOD\",\"$c\"]" | grep -q '"ok":true' && n=$((n+1)); done; echo "Silinen deneme öğrencisi: $n"

# 2) Deneme sınavı
api tApiDeleteExam "[\"$KOD\",\"$M\",\"YUK-TESTI\"]"; echo

# 3) Modüldeki bütün sorular
for id in $(api tApiQuestions "[\"$KOD\",\"$M\"]" | python3 -c "import json,sys; d=json.load(sys.stdin); print(' '.join(q['id'] for q in (d.get('r') or [])))"); do
  api tApiDeleteQuestion "[\"$KOD\",\"$M\",\"$id\"]" >/dev/null
done

# 4) Modülün kendisi
api aApiDeleteModule "[\"$KOD\",\"$M\"]"; echo
```

Sonra paneli **F5** ile yenileyin.

- `Silinen deneme öğrencisi: 0` yazarsa ya kod yanlış ya da duran öğrencilerin kodları `YUK-` ile başlamıyor.
- Son satır `{"ok":true,...}` yazarsa modül silinmiştir. `Bu modülde ... soru var` ya da `Bu modüle bağlı sınav var` yazarsa bloğu bir kez daha çalıştırın.
- Bu yöntem yalnızca kodu bire bir tutan öğrencileri siler; gerçek öğrencilere dokunmaz.
- Testin **sonuç ve cevap kayıtları** bu yöntemle silinmez; Genel Bakış'ta "(listede yok)" diye görünebilirler. Bunlar için sistemi güncelleyip 5.1'deki `--temizle` komutunu bir kez çalıştırın.
- Sistemle gelen M01–M06 gibi gerçek modüller bu bloktan etkilenmez. Onları silmek için panelde **Modüller** sekmesindeki **Sil** düğmesini kullanın (yalnızca içinde soru ve sınav olmayan modül silinir).

## 6. HTTPS (Let's Encrypt) – panel.ituctf.com.tr

Alan adı tanımlandığında sistem **iki adresten birden** açılır:

| Adres | Kimler için | Bağlantı |
|---|---|---|
| `https://panel.ituctf.com.tr` | internetten ve kurum içinden | şifreli (HTTPS), sertifika otomatik |
| `http://192.168.85.155` | yalnızca kurum içinden | şifresiz (HTTP), eskisi gibi |

Alan adı tarafı henüz çalışmasa bile IP ile erişim kesilmez. Let's Encrypt `192.168.x.x` gibi yerel adreslere sertifika vermez; bu yüzden IP adresi `http` olarak kalır.

Sertifikayı Caddy, Let's Encrypt'ten kendisi alır ve süresi dolmadan kendisi yeniler. Aşağıdaki adımları sırayla yapın; her adımın sonunda bir kontrol var.

### 6.0 Sistemi güncelleyin (bir kez)

"İki adresten birden açılma" özelliği bu sürümle geldi:

```bash
curl -fsSL https://raw.githubusercontent.com/ngnbysl/siber-akademi-sinav/main/kurulum.sh | sudo bash
```

Sonunda `Sistem çalışıyor.` yazmalı.

### 6.1 Genel IP adresinizi öğrenin

Sunucuda:

```bash
curl -s https://ifconfig.me; echo
```

Çıkan adres kurumunuzun internete çıktığı **genel IP**'dir (ör. `85.105.12.34`). `192.168.` ile başlıyorsa genel IP değildir; ağ yöneticinize sorun.

### 6.2 DNS kaydı

`ituctf.com.tr` alan adını aldığınız firmanın panelinde **DNS yönetimi**'ne yeni kayıt ekleyin:

| Alan | Değer |
|---|---|
| Tür | **A** |
| Ad / Host | **panel** |
| Değer / IP | 6.1'deki genel IP |

Cloudflare kullanıyorsanız turuncu bulutu kapatın (**DNS only**).

**Kontrol** (Windows komut isteminde; birkaç dakika–bir saat sürebilir):

```
nslookup panel.ituctf.com.tr 8.8.8.8
```

Genel IP görünmeli.

### 6.3 Port yönlendirme (80 ve 443)

pfSense'te **Firewall → NAT → Port Forward → Add**:

| Alan | 1. kural | 2. kural |
|---|---|---|
| Interface | WAN | WAN |
| Protocol | TCP | TCP |
| Destination | WAN address | WAN address |
| Destination port | HTTP (80) | HTTPS (443) |
| Redirect target IP | 192.168.85.155 | 192.168.85.155 |
| Redirect target port | HTTP (80) | HTTPS (443) |
| Filter rule association | Add associated filter rule | Add associated filter rule |

**Save** ve **Apply Changes** deyin. pfSense'in önünde bir modem daha varsa ve pfSense'in WAN adresi yerel bir adresse (`192.168.x.x`), aynı yönlendirmeyi o modemde pfSense'in WAN adresine doğru da yapın.

**Kontrol:** Telefonda Wi-Fi'yi kapatıp mobil veriyle `http://panel.ituctf.com.tr` adresini açın. "Zaman aşımı" vermemeli.

### 6.4 Sunucuda alan adını tanımlayın

```bash
cd /opt/sinav-sistemi
sudo sed -i 's/^SITE_ADRESI=.*/SITE_ADRESI=panel.ituctf.com.tr/' .env
grep SITE_ADRESI .env
sudo ufw allow 80,443/tcp
sudo bash kur.sh
```

`grep` satırı `SITE_ADRESI=panel.ituctf.com.tr` göstermeli. Hiçbir şey göstermezse satırı ekleyip `kur.sh`'yi tekrar çalıştırın:

```bash
echo 'SITE_ADRESI=panel.ituctf.com.tr' | sudo tee -a .env
sudo bash kur.sh
```

`ufw` kurulu değilse o satır hata verir; atlayabilirsiniz. `kur.sh` sonunda iki adresi de yazar.

**Kontrol:** `http://192.168.85.155` kurum içinden açılmaya devam etmeli.

### 6.5 Sertifikayı kontrol edin

Bir dakika bekleyip:

```bash
cd /opt/sinav-sistemi
sudo docker compose logs caddy | grep -i -E "certificate|error" | tail -20
```

`certificate obtained successfully` görünüyorsa tamamdır: **https://panel.ituctf.com.tr** açılır, adres çubuğunda kilit simgesi görünür.

Hata görünüyorsa:

| Kayıtlarda görünen | Neden | Ne yapmalı |
|---|---|---|
| `no such host`, `NXDOMAIN`, `DNS problem` | A kaydı yok ya da yayılmadı | 6.2'yi kontrol edin; bekleyip `sudo bash kur.sh` |
| `timeout`, `connection refused`, `Fetching http://...` | 80/443 yönlendirmesi eksik | 6.3'ü kontrol edin; mobil veriyle deneyin |
| `too many failed authorizations`, `rateLimited` | Çok sayıda başarısız deneme | Sorunu düzeltin, 1 saat bekleyip `sudo bash kur.sh` |

Kayıtları canlı izlemek: `cd /opt/sinav-sistemi && sudo docker compose logs -f caddy` (çıkmak için Ctrl+C).

### 6.6 Kurum içinden alan adıyla açılması

Alan adı dışarıdan açılıp kurum içinden açılmıyorsa, pfSense'te **Services → DNS Resolver → Host Overrides → Add**:

| Host | Domain | IP Address |
|---|---|---|
| `panel` | `ituctf.com.tr` | `192.168.85.155` |

**Save** ve **Apply Changes**. Hemen denemek için kendi Windows bilgisayarınızda **Not Defteri'ni yönetici olarak** açıp `C:\Windows\System32\drivers\etc\hosts` dosyasının sonuna şu satırı da ekleyebilirsiniz:

```
192.168.85.155 panel.ituctf.com.tr
```

Bu arada kurum içinden `http://192.168.85.155` ile girmeye devam edebilirsiniz.

### 6.7 Alan adını kaldırmak (yalnızca IP ile çalışmak)

```bash
cd /opt/sinav-sistemi
sudo sed -i 's/^SITE_ADRESI=.*/SITE_ADRESI=:80/' .env
sudo bash kur.sh
```

### 6.8 Alan adını girdikten sonra IP ile açılmıyorsa

Sistem eski sürümdedir (eski sürümde alan adı tanımlanınca IP ile erişim kapanıyordu). 6.0'daki güncelleme komutunu çalıştırın, sonra `sudo bash kur.sh`. Acil erişim gerekiyorsa önce 6.7 ile IP'ye dönün.

## 7. Yedekler

Sistem her gün kendiliğinden yedek alır (son 14 gün): `/opt/sinav-sistemi/data/backups/`

Yedekleri görmek:

```bash
sudo ls -lh /opt/sinav-sistemi/data/backups/
```

Yedeği **kendi bilgisayarınıza** almak (bu komut Windows'ta PowerShell'de çalışır):

```powershell
scp -r sgmyo@192.168.85.155:/opt/sinav-sistemi/data/backups .\sinav-yedek
```

Okuma izni hatası alırsanız önce sunucuda: `sudo chmod -R a+r /opt/sinav-sistemi/data/backups`

Yedekten geri dönmek (tarihi kendi yedeğinizle değiştirin):

```bash
cd /opt/sinav-sistemi
sudo docker compose stop sinav
sudo cp data/sinav.db data/sinav-bozuk.db
sudo rm -f data/sinav.db-wal data/sinav.db-shm
sudo cp data/backups/sinav-2026-12-20.db data/sinav.db
sudo docker compose start sinav
```

## 8. Başka sunucuya taşıma (verilerle birlikte)

Eski sunucuda:

```bash
cd /opt/sinav-sistemi && sudo bash tasi-paketle.sh
```

Oluşan `/opt/sinav-tasima-TARIH.tar.gz` dosyasını yeni sunucuya kopyalayın, sonra yeni sunucuda:

```bash
sudo mkdir -p /opt && sudo tar xzf ~/sinav-tasima-*.tar.gz -C /opt
cd /opt/sinav-sistemi && sudo bash kur.sh
```

Eski sunucudaki sistemi kapatın:

```bash
cd /opt/sinav-sistemi && sudo docker compose --profile caddy down
```

Verisiz (boş) yeni bir kurulum için yeni sunucuda yalnızca 1. adımdaki tek satırı çalıştırın.

## 9. Google tablosundan veri aktarma (isteğe bağlı)

Google E-Tablolar'da **Dosya → İndir → Microsoft Excel (.xlsx)** ile indirin. Dosyayı sunucuya kopyalayın (Windows PowerShell'de):

```powershell
scp "Siber Güvenlik Akademisi Sınav Sistemi.xlsx" sgmyo@192.168.85.155:~/google.xlsx
```

Sunucuda aktarın (mevcut veriler önce yedeklenir, sonra yerine Google verileri gelir):

```bash
cd /opt/sinav-sistemi
sudo mv ~/google.xlsx data/google.xlsx
sudo docker compose stop sinav
sudo docker compose run --rm sinav node tools/import-xlsx.js /data/google.xlsx
sudo docker compose start sinav
sudo rm data/google.xlsx
```

## 10. Ubuntu ağ ayarları

Ağ kartının adını ve IP'sini görmek:

```bash
ip -br a
ip route | grep default        # ağ geçidi
```

Sabit IP ve DNS (kart adını, IP'yi, ağ geçidini ve DNS'i kendi ağınıza göre değiştirin):

```bash
sudo tee /etc/netplan/50-cloud-init.yaml > /dev/null <<'EOF'
network:
  version: 2
  ethernets:
    ens33:
      dhcp4: false
      addresses: [192.168.85.155/24]
      routes:
        - to: default
          via: 192.168.85.1
      nameservers:
        addresses: [192.168.85.1, 1.1.1.1]
EOF
sudo chmod 600 /etc/netplan/*.yaml
sudo netplan try
```

`netplan try` ayarı dener; 120 saniye içinde Enter'a basmazsanız eskisine döner. SSH bağlantınız koparsa bekleyin, kendiliğinden geri gelir.

IP'yi DHCP'den alıp yalnızca DNS'i elle vermek için `ethernets` altını şöyle yazın:

```yaml
    ens33:
      dhcp4: true
      dhcp4-overrides:
        use-dns: false
      nameservers:
        addresses: [1.1.1.1, 8.8.8.8]
```

DHCP adresini yenilemek:

```bash
sudo networkctl renew ens33
```

Kart kapalıysa (DOWN):

```bash
sudo ip link set ens33 up && sudo networkctl up ens33
```

DNS'i kontrol etmek:

```bash
resolvectl status ens33
ping -c 2 google.com
```

## 11. Konsol / grafik arayüz (Ubuntu)

```bash
sudo systemctl set-default multi-user.target    # açılışta konsol (sınav sunucusu için önerilen)
sudo systemctl set-default graphical.target     # açılışta grafik arayüz
sudo systemctl isolate graphical.target         # şimdi grafik arayüze geç
sudo systemctl isolate multi-user.target        # şimdi konsola dön
```

## 12. Sıfırlama: bütün verileri silmek

### 12.1 Yönetici dışında her şeyi silmek (tek satır)

Sunucuda çalıştırın. Sistemin hangi sürümü kurulu olursa olsun çalışır, güncelleme gerektirmez:

```bash
curl -fsSL https://raw.githubusercontent.com/ngnbysl/siber-akademi-sinav/main/sifirla.sh | sudo bash -s -- --onay EVET
```

- **Silinir:** öğrenciler, eğitmenler, bütün sorular, sınavlar, bütün notlar (sonuçlar, cevaplar, oturumlar; listede olmayan öğrencilerinkiler dahil), sonradan eklenen modüller, yüklenen dosyalar.
- **Kalır:** yönetici kayıtları (aynı yönetici koduyla girersiniz) ve boş M01–M06 modülleri.
- **Önce yedek alınır:** `data/backups/sifirlama-oncesi-TARIH.db`
- Sistem yaklaşık yarım dakika durur ve kendiliğinden yeniden başlar. Sonunda `Tamamlandı.` yazar. Panel açıksa sayfayı yenileyin (F5).
- `--onay EVET` yazılmazsa hiçbir şey silinmez, yalnızca uyarı gösterilir.
- Gerçek bir sınav sürerken çalıştırmayın.

Sistem `/opt/sinav-sistemi` dışında bir klasördeyse sonuna `--dizin /klasor/yolu` ekleyin.

### 12.2 Yalnızca notları silmek

Bütün sonuçlar, cevaplar ve oturumlar silinir; **öğrenciler, eğitmenler, sorular ve sınavlar kalır** (ör. yeni döneme başlarken). Bu seçenek için sistemin güncel olması gerekir (2. bölüm):

```bash
cd /opt/sinav-sistemi
sudo docker compose exec sinav node tools/sifirla.js --admin YONETICIKODU --notlar --onay EVET
```

### 12.3 Sıfırlamayı geri almak

Sıfırlamadan önce alınan yedeğe dönün (dosya adını `ls` çıktısındaki adla değiştirin):

```bash
cd /opt/sinav-sistemi
sudo ls data/backups/ | grep sifirlama
sudo docker compose stop sinav
sudo rm -f data/sinav.db-wal data/sinav.db-shm
sudo cp data/backups/sifirlama-oncesi-2026-12-23_09-00-00.db data/sinav.db
sudo docker compose start sinav
```

Yüklenen dosyalar (`data/uploads/`) yedeğe dahil değildir; "her şeyi silmek" bunları geri getirilemez biçimde siler.

---

## Klasör yapısı

- `kurulum.sh` – GitHub'dan indirip kurar / günceller
- `kur.sh` – sistemi kurar ya da yeniden başlatır
- `tasi-paketle.sh` – verilerle birlikte taşıma arşivi hazırlar
- `sifirla.sh` – yönetici dışında bütün verileri siler (önce yedek alır)
- `app/tools/sifirla.js` – yalnızca notları siler
- `app/` – sunucu (Node.js, SQLite), ekranlar ve araçlar (`tools/`)
- `data/` – veritabanı, yüklenen dosyalar, yedekler (sunucuda oluşur, depoda yer almaz)
