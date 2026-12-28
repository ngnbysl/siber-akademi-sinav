'use strict';
/**
 * Eski (modüllü) sürümün verisini tek soru havuzuna taşır. Yalnızca eski biçimde veri varsa çalışır ve önce yedek alır.
 *  - Modül sekmelerindeki sorular "Sorular" sekmesinde toplanır.
 *  - Her sınava, bağlı olduğu modülün bütün soruları sırasıyla eklenir.
 *  - Eğitmenler, atandıkları modüllerin sınav ve sorularını görmeye devam eder.
 *  - Öğrencilere kayıt numarası verilir.
 */
const fs = require('fs');
const path = require('path');

const text = v => String(v == null ? '' : v).trim();
const split = v => text(v).split(/[,;]/).map(x => x.trim()).filter(Boolean);

function migrate(book, dataDir) {
  const { HEADERS, TAIL } = require('./init');
  const get = n => book.getSheetByName(n);
  const old = book.getSheets().filter(s => s.name !== 'Sorular' && text(s.data[0] && s.data[0][0]) === 'Soru ID');
  const needNo = get('Öğrenciler').data.slice(1).some(r => text(r[0]) && !(Number(r[4]) > 0));
  if (!old.length && !needNo) return false;

  if (old.length) {
    const backups = path.join(dataDir, 'backups');
    fs.mkdirSync(backups, { recursive: true });
    const base = path.join(backups, 'guncelleme-oncesi-' + new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-'));
    let file = base + '.db';
    for (let k = 2; fs.existsSync(file); k++) file = base + '-' + k + '.db';
    book.flush();
    book.backup(file);
    console.log('[güncelleme] Modüller tek soru havuzuna taşınıyor. Önce yedek alındı: ' + file);
  }

  const pool = get('Sorular'), used = new Set(pool.data.slice(1).map(r => text(r[0])));
  const teachers = get('Eğitmenler').data.slice(1);
  const ids = {}, order = {}, codes = {};
  old.forEach(s => {
    const map = ids[s.name] = {}; order[s.name] = [];
    codes[s.name] = teachers.filter(r => text(r[2]) !== 'Yönetici' && split(r[3]).indexOf(s.name) >= 0).map(r => text(r[0]).toUpperCase()).join(', ');
    s.data.slice(1).filter(r => text(r[0])).forEach(r => {
      const id = text(r[0]);
      if (map[id]) return;
      let nid = id;
      for (let k = 2; used.has(nid); k++) nid = id + '-' + k;
      used.add(nid); map[id] = nid; order[s.name].push(nid);
      const row = r.slice(0, 14);
      while (row.length < 14) row.push('');
      row[0] = nid;
      pool.data.push(row.concat(['', '', codes[s.name]]));
    });
  });
  const examTab = {};
  get('Sınavlar').data.slice(1).forEach(r => {
    const tab = text(r[2]);
    if (!ids[tab]) return;
    examTab[text(r[0])] = tab;
    while (r.length < 14) r.push('');
    r[2] = ''; r[11] = JSON.stringify(order[tab]); r[12] = codes[tab];
  });
  get('Oturumlar').data.slice(1).forEach(r => {
    const map = ids[examTab[text(r[1])]];
    if (!map) return;
    try {
      r[4] = JSON.stringify(JSON.parse(r[4] || '[]').map((p, i) => Object.assign(p, { id: map[p.id] || p.id, n: p.n || i + 1 })));
      const a = JSON.parse(r[5] || '{}'), b = {};
      Object.keys(a).forEach(k => { b[map[k] || k] = a[k]; });
      r[5] = JSON.stringify(b);
    } catch (e) { console.error('[güncelleme] oturum okunamadı: ' + r[0] + ' / ' + r[1]); }
  });
  get('Cevaplar').data.slice(1).forEach(r => {
    const map = ids[text(r[3])];
    if (!map) return;
    r[4] = map[text(r[4])] || r[4]; r[3] = 'Sorular';
  });
  if (old.length) teachers.forEach(r => { r[3] = ''; });
  const students = get('Öğrenciler').data.slice(1);
  let no = students.reduce((m, r) => Math.max(m, Number(r[4]) || 0), Number(book.getProp('SON_KAYIT_NO')) || 0);
  students.forEach(r => { if (!text(r[0]) || Number(r[4]) > 0) return; while (r.length < 5) r.push(''); r[4] = ++no; });
  Object.entries(Object.assign({}, HEADERS, TAIL)).forEach(([n, h]) => { const s = get(n); s.data[0] = h.slice(); s.full = true; });
  old.forEach(s => book.deleteSheet(s));
  book.flush();
  book.setProp('SON_KAYIT_NO', no);
  if (old.length) console.log('[güncelleme] Tamamlandı: ' + old.length + ' modül, ' + (pool.data.length - 1) + ' soru.');
  return true;
}

module.exports = { migrate };
