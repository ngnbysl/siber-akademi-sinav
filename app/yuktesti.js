'use strict';
/**
 * Yük testinin oluşturduğu her şeyi siler: YUK-TESTI sınavı ve YUK-S.. soruları,
 * YUK-... deneme öğrencileri ve bunlara ait sonuç, cevap ve oturum kayıtları.
 * Gerçek veriye dokunmaz: yalnızca bu adlarla eşleşen satırları siler.
 */
const fs = require('fs'), path = require('path');
const EXAM = 'YUK-TESTI';
const isTestStudent = r => /^YUK-\d{3,}$/.test(String(r[0]).trim()) && /^Yük Testi /.test(String(r[1]).trim());

function filterSheet(book, name, keep) {
  const sh = book.getSheetByName(name);
  if (!sh || !sh.data.length) return 0;
  const before = sh.data.length;
  sh.data = [sh.data[0]].concat(sh.data.slice(1).filter(keep));
  sh.full = true;
  return before - sh.data.length;
}

function cleanupLoadTest(book, dataDir) {
  const n = {};
  const files = book.getSheetByName('Teslimler');
  const ids = files.data.slice(1).filter(r => String(r[2]).trim() === EXAM).map(r => String(r[0]));
  ids.filter(id => /^[a-f0-9]{24}$/.test(id)).forEach(id => fs.rmSync(path.join(dataDir, 'teslimler', id), { recursive: true, force: true }));
  n.teslim = filterSheet(book, 'Teslimler', r => String(r[2]).trim() !== EXAM);
  filterSheet(book, 'Değerlendirme', r => String(r[0]).trim() !== EXAM);
  n.soru = filterSheet(book, 'Sorular', r => !/^YUK-S\d+$/.test(String(r[0]).trim()));
  n.sinav = filterSheet(book, 'Sınavlar', r => String(r[0]).trim() !== EXAM);
  n.sonuc = filterSheet(book, 'Sonuçlar', r => String(r[1]).trim() !== EXAM);
  n.cevap = filterSheet(book, 'Cevaplar', r => String(r[1]).trim() !== EXAM);
  n.oturum = filterSheet(book, 'Oturumlar', r => String(r[1]).trim() !== EXAM);
  // Deneme öğrencilerine verilen kayıt numaraları (son verilenlerse) geri alınır.
  const nos = book.getSheetByName('Öğrenciler').data.slice(1).filter(isTestStudent).map(r => Number(r[4]) || 0);
  if (nos.length && Number(book.getProp('SON_KAYIT_NO')) === Math.max(...nos)) book.setProp('SON_KAYIT_NO', Math.min(...nos) - 1);
  n.ogrenci = filterSheet(book, 'Öğrenciler', r => !isTestStudent(r));
  book.flush();
  return n;
}

module.exports = { cleanupLoadTest };
