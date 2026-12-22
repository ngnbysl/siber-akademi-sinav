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
cd /opt/sinav-sistemi && sudo git pull && sudo bash kur.sh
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

Test yarıda kesilirse kalan deneme verilerini silmek için:

```bash
sudo docker compose exec sinav node tools/loadtest.js --url http://localhost:3000 --admin YONETICIKODU --temizle
```

## 6. HTTPS (Let's Encrypt)

Ön koşullar: alan adının DNS'te **genel IP'nizi** gösteren bir A kaydı olmalı ve modem/güvenlik duvarında **TCP 80 ve 443** sunucuya yönlendirilmiş olmalı.

```bash
cd /opt/sinav-sistemi
sudo sed -i 's/^SITE_ADRESI=.*/SITE_ADRESI=sinav.alanadiniz.com/' .env     # kendi alan adınızı yazın
sudo bash kur.sh
sudo docker compose logs caddy | grep -i -E "certificate|error"            # "certificate obtained successfully" görünmeli
```

Alan adını kaldırıp IP ile (http) çalışmaya dönmek için:

```bash
cd /opt/sinav-sistemi
sudo sed -i 's/^SITE_ADRESI=.*/SITE_ADRESI=:80/' .env
sudo bash kur.sh
```

Güvenlik duvarı açıksa:

```bash
sudo ufw allow 80,443/tcp
```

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

---

## Klasör yapısı

- `kurulum.sh` – GitHub'dan indirip kurar / günceller
- `kur.sh` – sistemi kurar ya da yeniden başlatır
- `tasi-paketle.sh` – verilerle birlikte taşıma arşivi hazırlar
- `app/` – sunucu (Node.js, SQLite), ekranlar ve araçlar (`tools/`)
- `data/` – veritabanı, yüklenen dosyalar, yedekler (sunucuda oluşur, depoda yer almaz)
