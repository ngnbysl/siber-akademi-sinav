'use strict';
/**
 * Sistemi sıfırlar. Önce veritabanının tam yedeğini alır.
 *  'notlar' : sonuçlar, cevaplar, oturumlar ve öğrencilerin teslim ettiği dosyalar silinir (öğrenciler, sorular, sınavlar kalır)
 *  'hepsi'  : ilk kurulum hâli: öğrenciler, eğitmenler, sorular, sınavlar, notlar ve yüklenen dosyalar silinir;
 *             yönetici kayıtları kalır.
 */
const fs = require('fs');
const path = require('path');
const { mirrorFiles, emptyDir } = require('./dosyalar');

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
  clearToHeader(book, 'Teslimler');
  clearToHeader(book, 'Değerlendirme');
  mirrorFiles(dataDir);   // silinen dosyalar yedek süresi boyunca data/backups altında kalır
  n.teslim = emptyDir(path.join(dataDir, 'teslimler'));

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
    n.soru = clearToHeader(book, 'Sorular');
    // Yüklenen dosyalar
    n.dosya = emptyDir(path.join(dataDir, 'uploads'));
  }
  book.flush();
  return n;
}

module.exports = { resetData };
