'use strict';
/** İlk açılışta boş veritabanına sekmeleri ve ilk yönetici kodunu oluşturur. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const HEADERS = {
  'Sınavlar': ['Sınav Kodu', 'Sınav Başlığı', 'Soru Sekmesi', 'Süre (dk)', 'Soru Sayısı', 'Açılış', 'Kapanış', 'Aktif', 'Soruları Karıştır', 'Şıkları Karıştır', 'Açıklama (öğrenci görür)'],
  'Öğrenciler': ['Öğrenci Kodu', 'Ad Soyad', 'E-posta', 'Açıklama'],
  'Eğitmenler': ['Giriş Kodu', 'Ad Soyad', 'Rol', 'Modüller', 'Açıklama']
};
const MODULE_HEADER = ['Soru ID', 'Tip', 'Soru Metni', 'Ek Dosya (link)', 'Şık A', 'Şık B', 'Şık C', 'Şık D', 'Şık E', 'Doğru Cevap', 'Diğer Kabul Edilen Cevaplar', 'Puan', 'Konu', 'Aktif'];
const MODULES = ['M01 Siber Güvenliğin Temelleri', 'M02 Ağ Temelleri ve Güvenliği', 'M03 Web Uygulamaları Güvenliği', 'M04 Bilişim Hukuku',
  'M05 İşletim Sistemleri ve Güvenliği', 'M06 Zafiyet Tarama ve Saldırı Yöntemleri'];
const TAIL = {
  'Sonuçlar': ['Teslim Zamanı', 'Sınav Kodu', 'Öğrenci Kodu', 'Ad Soyad', 'Puan', 'Toplam Puan', 'Yüzde', 'Doğru', 'Yanlış', 'Boş', 'Süre (dk)', 'Teslim Şekli'],
  'Cevaplar': ['Teslim Zamanı', 'Sınav Kodu', 'Öğrenci Kodu', 'Soru Sekmesi', 'Soru ID', 'Verilen Cevap', 'Doğru Cevap', 'Sonuç (1 doğru, 0 değil)', 'Alınan Puan'],
  'Oturumlar': ['Öğrenci Kodu', 'Sınav Kodu', 'Başlama', 'Bitiş Sınırı', 'Soru Listesi', 'Kayıtlı Cevaplar', 'Durum', 'Son Kayıt']
};
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function newCode(len) { let s = ''; for (let i = 0; i < len; i++) s += CODE_CHARS[crypto.randomInt(CODE_CHARS.length)]; return s; }

function ensureInitialData(book, dataDir) {
  let created = false;
  const need = (name, header) => {
    if (book.getSheetByName(name)) return;
    book.insertSheet(name).appendRow(header);
    created = true;
  };
  const fresh = book.getSheets().length === 0;
  Object.keys(HEADERS).forEach(n => need(n, HEADERS[n]));
  if (fresh) MODULES.forEach(n => need(n, MODULE_HEADER));
  Object.keys(TAIL).forEach(n => need(n, TAIL[n]));

  const t = book.getSheetByName('Eğitmenler');
  const hasPeople = t.getDataRange().getValues().slice(1).some(r => String(r[0]).trim());
  if (!hasPeople) {
    const code = newCode(8);
    t.appendRow([code, 'Yönetici', 'Yönetici', '', 'İlk kurulumda oluşturuldu']);
    const file = path.join(dataDir, 'ILK-YONETICI-KODU.txt');
    fs.writeFileSync(file, 'İlk yönetici giriş kodu: ' + code + '\n\nGiriş yaptıktan sonra bu dosyayı silin.\n', { mode: 0o600 });
    console.log('\n==============================================');
    console.log(' İlk yönetici giriş kodu: ' + code);
    console.log(' (data/ILK-YONETICI-KODU.txt dosyasına da yazıldı)');
    console.log('==============================================\n');
    created = true;
  }
  if (created) book.flush();
}

module.exports = { ensureInitialData, HEADERS, MODULE_HEADER, TAIL, MODULES };
