'use strict';
/** İlk açılışta boş veritabanına sekmeleri ve ilk yönetici kodunu oluşturur. */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { migrate } = require('./migrate');

const HEADERS = {
  'Sınavlar': ['Sınav Kodu', 'Sınav Başlığı', 'Soru Sekmesi', 'Süre (dk)', 'Soru Sayısı', 'Açılış', 'Kapanış', 'Aktif', 'Soruları Karıştır', 'Şıkları Karıştır', 'Açıklama (öğrenci görür)',
    'Sorular (sırasıyla)', 'Eğitmenler', 'Kurallar'],
  'Öğrenciler': ['Öğrenci Kodu', 'Ad Soyad', 'E-posta', 'Açıklama', 'Kayıt No'],
  'Eğitmenler': ['Giriş Kodu', 'Ad Soyad', 'Rol', '', 'Açıklama']
};
const QUESTION_HEADER = ['Soru ID', 'Tip', 'Soru Metni', 'Ek Dosya (link)', 'Şık A', 'Şık B', 'Şık C', 'Şık D', 'Şık E', 'Doğru Cevap', 'Diğer Kabul Edilen Cevaplar', 'Puan', 'Konu', 'Aktif',
  'Talimat', 'İzinli Dosya Türleri', 'Ekleyen', 'Ek Şıklar', 'Seçim Sayısını Göster', 'Kısmi Puan'];
HEADERS['Sorular'] = QUESTION_HEADER;
const TAIL = {
  'Sonuçlar': ['Teslim Zamanı', 'Sınav Kodu', 'Öğrenci Kodu', 'Ad Soyad', 'Puan', 'Toplam Puan', 'Yüzde', 'Doğru', 'Yanlış', 'Boş', 'Süre (dk)', 'Teslim Şekli', 'Değerlendirme Bekleyen', 'Kısmen Doğru'],
  'Cevaplar': ['Teslim Zamanı', 'Sınav Kodu', 'Öğrenci Kodu', 'Soru Sekmesi', 'Soru ID', 'Verilen Cevap', 'Doğru Cevap', 'Sonuç (1 doğru, 0,5 kısmen, 0 değil)', 'Alınan Puan', 'Soru Puanı'],
  'Oturumlar': ['Öğrenci Kodu', 'Sınav Kodu', 'Başlama', 'Bitiş Sınırı', 'Soru Listesi', 'Kayıtlı Cevaplar', 'Durum', 'Son Kayıt', 'Kural Onayı', 'Cihazlar', 'IP Adresleri', 'Engellenen Giriş'],
  'Teslimler': ['Dosya No', 'Yükleme Zamanı', 'Sınav Kodu', 'Öğrenci Kodu', 'Kayıt No', 'Ad Soyad', 'Soru ID', 'Soru No', 'Sürüm', 'Dosya Adı', 'Orijinal Ad', 'Boyut (bayt)', 'SHA-256'],
  'Değerlendirme': ['Sınav Kodu', 'Öğrenci Kodu', 'Soru ID', 'Puan', 'Not', 'Değerlendiren', 'Zaman']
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
  Object.keys(HEADERS).forEach(n => need(n, HEADERS[n]));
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
  migrate(book, dataDir);
}

module.exports = { ensureInitialData, HEADERS, TAIL };
