'use strict';
/**
 * Yük testinin oluşturduğu her şeyi siler: M99 Yük Testi modülü, YUK-TESTI sınavı,
 * YUK-... deneme öğrencileri ve bunlara ait sonuç, cevap ve oturum kayıtları.
 * Gerçek veriye dokunmaz: yalnızca bu adlarla eşleşen satırları siler.
 */
const TAB = 'M99 Yük Testi', EXAM = 'YUK-TESTI';
const isTestStudent = r => /^YUK-\d{3,}$/.test(String(r[0]).trim()) && /^Yük Testi /.test(String(r[1]).trim());

function filterSheet(book, name, keep) {
  const sh = book.getSheetByName(name);
  if (!sh || !sh.data.length) return 0;
  const before = sh.data.length;
  sh.data = [sh.data[0]].concat(sh.data.slice(1).filter(keep));
  sh.full = true;
  return before - sh.data.length;
}

function cleanupLoadTest(book) {
  const n = {};
  n.sinav = filterSheet(book, 'Sınavlar', r => String(r[0]).trim() !== EXAM);
  n.sonuc = filterSheet(book, 'Sonuçlar', r => String(r[1]).trim() !== EXAM);
  n.cevap = filterSheet(book, 'Cevaplar', r => String(r[1]).trim() !== EXAM);
  n.oturum = filterSheet(book, 'Oturumlar', r => String(r[1]).trim() !== EXAM);
  n.ogrenci = filterSheet(book, 'Öğrenciler', r => !isTestStudent(r));
  const t = book.getSheetByName('Eğitmenler');
  if (t) t.data.slice(1).forEach((r, i) => {
    const list = String(r[3] || '').split(/[,;]/).map(s => s.trim()).filter(Boolean);
    if (list.indexOf(TAB) >= 0) { r[3] = list.filter(x => x !== TAB).join(', '); t.dirty.add(i + 1); }
  });
  const m = book.getSheetByName(TAB);
  n.modul = m ? 1 : 0;
  if (m) book.deleteSheet(m);
  book.flush();
  return n;
}

module.exports = { cleanupLoadTest };
