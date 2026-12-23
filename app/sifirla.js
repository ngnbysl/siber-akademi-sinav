'use strict';
/**
 * Sistemi sıfırlar. Önce veritabanının tam yedeğini alır.
 *  'notlar' : sonuçlar, cevaplar ve oturumlar silinir (öğrenciler, sorular, sınavlar kalır)
 *  'hepsi'  : ilk kurulum hâli: öğrenciler, eğitmenler, sorular, sınavlar, notlar ve yüklenen dosyalar silinir;
 *             M01–M06 boş modüller ve yönetici kayıtları kalır.
 */
const fs = require('fs');
const path = require('path');
const { MODULE_HEADER, MODULES } = require('./init');

function clearToHeader(book, name) {
  const sh = book.getSheetByName(name);
  if (!sh || !sh.data.length) return 0;
  const n = sh.data.length - 1;
  sh.data = [sh.data[0]]; sh.full = true;
  return Math.max(0, n);
}

function resetData(book, mode, dataDir, stamp) {
  if (mode !== 'notlar' && mode !== 'hepsi') throw new Error('Geçersiz sıfırlama türü.');
  const backups = path.join(dataDir, 'backups');
  fs.mkdirSync(backups, { recursive: true });
  book.flush();
  let backup = path.join(backups, 'sifirlama-oncesi-' + stamp + '.db');
  for (let k = 2; fs.existsSync(backup); k++) backup = path.join(backups, 'sifirlama-oncesi-' + stamp + '-' + k + '.db');
  book.backup(backup);

  const n = { yedek: path.basename(backup) };
  n.sonuc = clearToHeader(book, 'Sonuçlar');
  n.cevap = clearToHeader(book, 'Cevaplar');
  n.oturum = clearToHeader(book, 'Oturumlar');

  if (mode === 'hepsi') {
    n.ogrenci = clearToHeader(book, 'Öğrenciler');
    n.sinav = clearToHeader(book, 'Sınavlar');
    const t = book.getSheetByName('Eğitmenler');
    if (t && t.data.length) {
      const before = t.data.length;
      t.data = [t.data[0]].concat(t.data.slice(1).filter(r => String(r[2] || '').trim() === 'Yönetici'));
      t.data.slice(1).forEach(r => { r[3] = ''; });
      t.full = true;
      n.egitmen = before - t.data.length;
    }
    // Bütün soru sekmelerini sil, M01–M06'yı boş olarak yeniden oluştur
    const qs = book.getSheets().filter(s => String(s.data[0] && s.data[0][0] || '').trim() === 'Soru ID');
    n.soru = qs.reduce((a, s) => a + s.data.slice(1).filter(r => String(r[0] || '').trim()).length, 0);
    n.modul = qs.length;
    qs.forEach(s => book.deleteSheet(s));
    const fresh = MODULES.map(name => { const s = book.insertSheet(name); s.appendRow(MODULE_HEADER); return s; });
    // Sıra: Sınavlar, Öğrenciler, Eğitmenler, modüller, diğerleri
    const head = ['Sınavlar', 'Öğrenciler', 'Eğitmenler'].map(x => book.getSheetByName(x)).filter(Boolean);
    const rest = book.order.filter(s => head.indexOf(s) < 0 && fresh.indexOf(s) < 0);
    book.order = head.concat(fresh, rest);
    book.structDirty = true;
    // Yüklenen dosyalar
    const up = path.join(dataDir, 'uploads');
    n.dosya = 0;
    if (fs.existsSync(up)) for (const d of fs.readdirSync(up)) { fs.rmSync(path.join(up, d), { recursive: true, force: true }); n.dosya++; }
  }
  book.flush();
  return n;
}

module.exports = { resetData };
