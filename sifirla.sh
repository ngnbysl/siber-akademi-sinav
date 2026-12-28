#!/usr/bin/env bash
# Sınav sistemindeki YÖNETİCİ KAYITLARI DIŞINDAKİ TÜM VERİLERİ siler. Sistemin hangi sürümü kurulu olursa olsun çalışır.
#
# Doğrudan GitHub'dan:
#   curl -fsSL https://raw.githubusercontent.com/ngnbysl/siber-akademi-sinav/main/sifirla.sh | sudo bash -s -- --onay EVET
#
# Silinir : öğrenciler, eğitmenler, bütün sorular, sınavlar, notlar (sonuç/cevap/oturum), yüklenen ve teslim edilen dosyalar
# Kalır   : yönetici kayıtları (aynı yönetici koduyla girersiniz) ve Kayıtlar sekmesi
# --kayitlar eklenirse Kayıtlar sekmesi de (giriş, IP, cevap ve değişiklik kayıtları) boşaltılır:
#   ... | sudo bash -s -- --kayitlar --onay EVET
# Önce    : veritabanının tam yedeği data/backups/sifirlama-oncesi-TARIH.db olarak alınır
set -euo pipefail
DIR=/opt/sinav-sistemi
ONAY=""
KAYITLAR=""
while [ $# -gt 0 ]; do
  case "$1" in
    --onay) ONAY="${2:-}"; shift 2 ;;
    --dizin) DIR="${2:-}"; shift 2 ;;
    --kayitlar) KAYITLAR=1; shift ;;
    *) shift ;;
  esac
done
if [ "$(id -u)" -ne 0 ]; then echo "Lütfen sudo ile çalıştırın."; exit 1; fi
if [ ! -f "$DIR/docker-compose.yml" ]; then echo "Sistem bulunamadı: $DIR"; exit 1; fi
if [ "$ONAY" != "EVET" ]; then
  echo "DİKKAT: Yönetici kayıtları dışındaki BÜTÜN VERİLER silinecek:"
  echo "  öğrenciler, eğitmenler, sorular, sınavlar, notlar, yüklenen ve teslim edilen dosyalar."
  if [ -n "$KAYITLAR" ]; then echo "  Kayıtlar sekmesi (giriş, IP, cevap ve değişiklik kayıtları) de silinecek."; fi
  echo "Emin iseniz komutun sonuna  --onay EVET  ekleyip tekrar çalıştırın."
  exit 1
fi
cd "$DIR"
if [ ! -f data/sinav.db ]; then echo "Veritabanı bulunamadı: $DIR/data/sinav.db"; exit 1; fi

echo ">> Sistem durduruluyor..."
docker compose stop sinav >/dev/null

echo ">> Yedek alınıyor ve veriler siliniyor..."
docker compose run --rm -T --no-deps -e KAYITLARI_SIL="$KAYITLAR" sinav node --no-warnings - <<'NODE'
const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const db = new DatabaseSync('/data/sinav.db');
fs.mkdirSync('/data/backups', { recursive: true });
const p = n => String(n).padStart(2, '0'), d = new Date();
let bak = `/data/backups/sifirlama-oncesi-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}.db`;
db.exec("VACUUM INTO '" + bak + "'");

// Yönetici kayıtlarını al (Eğitmenler sekmesi, Rol = Yönetici)
const rows = db.prepare("SELECT idx, data FROM rows WHERE sheet = 'Eğitmenler' ORDER BY idx").all().map(r => JSON.parse(r.data));
const admins = rows.slice(1).filter(r => String(r[2] || '').trim() === 'Yönetici').map(r => { const x = r.slice(0, 5); while (x.length < 5) x.push(''); x[3] = ''; return x; });
if (!admins.length) { console.error('Yönetici kaydı bulunamadı; hiçbir şey silinmedi.'); process.exit(1); }

const count = sheet => db.prepare('SELECT COUNT(*) AS n FROM rows WHERE sheet = ? AND idx > 0').get(sheet).n;
const n = { ogrenci: count('Öğrenciler'), sonuc: count('Sonuçlar'), sinav: count('Sınavlar') };

const H = {
  'Sınavlar': ['Sınav Kodu', 'Sınav Başlığı', 'Soru Sekmesi', 'Süre (dk)', 'Soru Sayısı', 'Açılış', 'Kapanış', 'Aktif', 'Soruları Karıştır', 'Şıkları Karıştır', 'Açıklama (öğrenci görür)'],
  'Öğrenciler': ['Öğrenci Kodu', 'Ad Soyad', 'E-posta', 'Açıklama'],
  'Eğitmenler': ['Giriş Kodu', 'Ad Soyad', 'Rol', 'Modüller', 'Açıklama']
};
const Q = ['Soru ID', 'Tip', 'Soru Metni', 'Ek Dosya (link)', 'Şık A', 'Şık B', 'Şık C', 'Şık D', 'Şık E', 'Doğru Cevap', 'Diğer Kabul Edilen Cevaplar', 'Puan', 'Konu', 'Aktif'];
// Bu boş sekmeler yalnızca eski sürümler içindir; yeni sürüm açılışta tek soru havuzuna çevirir.
const MODULES = ['M01 Siber Güvenliğin Temelleri', 'M02 Ağ Temelleri ve Güvenliği', 'M03 Web Uygulamaları Güvenliği', 'M04 Bilişim Hukuku',
  'M05 İşletim Sistemleri ve Güvenliği', 'M06 Zafiyet Tarama ve Saldırı Yöntemleri'];
const T = {
  'Sonuçlar': ['Teslim Zamanı', 'Sınav Kodu', 'Öğrenci Kodu', 'Ad Soyad', 'Puan', 'Toplam Puan', 'Yüzde', 'Doğru', 'Yanlış', 'Boş', 'Süre (dk)', 'Teslim Şekli'],
  'Cevaplar': ['Teslim Zamanı', 'Sınav Kodu', 'Öğrenci Kodu', 'Soru Sekmesi', 'Soru ID', 'Verilen Cevap', 'Doğru Cevap', 'Sonuç (1 doğru, 0 değil)', 'Alınan Puan'],
  'Oturumlar': ['Öğrenci Kodu', 'Sınav Kodu', 'Başlama', 'Bitiş Sınırı', 'Soru Listesi', 'Kayıtlı Cevaplar', 'Durum', 'Son Kayıt']
};
const order = ['Sınavlar', 'Öğrenciler', 'Eğitmenler'].concat(MODULES, Object.keys(T));
const header = name => H[name] || T[name] || Q;

db.exec('BEGIN');
try {
  db.exec('DELETE FROM rows; DELETE FROM sheets;');
  const addSheet = db.prepare('INSERT INTO sheets (name, ord) VALUES (?, ?)');
  const addRow = db.prepare('INSERT INTO rows (sheet, idx, data) VALUES (?, ?, ?)');
  order.forEach((name, i) => {
    addSheet.run(name, i);
    addRow.run(name, 0, JSON.stringify(header(name)));
  });
  admins.forEach((r, i) => addRow.run('Eğitmenler', i + 1, JSON.stringify(r)));
  try { db.exec('DELETE FROM props'); } catch (e) {}
  // Eski sürümlerde kayıt tablosu yoktur
  if (process.env.KAYITLARI_SIL && db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'kayitlar'").get()) n.kayit = db.prepare('DELETE FROM kayitlar').run().changes;
  db.exec('COMMIT');
} catch (e) { db.exec('ROLLBACK'); throw e; }
db.exec('VACUUM');
db.close();
console.log('   Yedek: data/backups/' + bak.split('/').pop());
console.log('   Silinen: ' + n.ogrenci + ' öğrenci, ' + n.sinav + ' sınav, ' + n.sonuc + ' sonuç ve bütün sorular, cevaplar, oturumlar, eğitmenler.');
if (n.kayit !== undefined) console.log('   Silinen kayıt (giriş, IP, cevap, değişiklik): ' + n.kayit);
console.log('   Kalan: ' + admins.length + ' yönetici kaydı.');
NODE

echo ">> Yüklenen dosyalar siliniyor..."
rm -rf data/uploads data/teslimler data/gecici && mkdir -p data/uploads
rm -f data/ILK-YONETICI-KODU.txt

echo ">> Sistem başlatılıyor..."
docker compose start sinav >/dev/null
for i in $(seq 1 30); do curl -fsS http://127.0.0.1:3000/saglik >/dev/null 2>&1 && break; sleep 2; done
curl -fsS http://127.0.0.1:3000/saglik >/dev/null 2>&1 && echo ">> Tamamlandı. Paneli açıksa yenileyin (F5); yönetici kodunuz aynı." || { echo "!! Sistem yanıt vermiyor: docker compose logs sinav"; exit 1; }
