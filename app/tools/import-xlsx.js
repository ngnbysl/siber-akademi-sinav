'use strict';
/**
 * Google E-Tablolar'dan indirilen .xlsx dosyasını yeni sisteme aktarır.
 * Kullanım:  node tools/import-xlsx.js /data/google-tablo.xlsx
 * Sunucu durdurulmuşken çalıştırın. Var olan veritabanı önce data/backups klasörüne yedeklenir.
 */
const fs = require('fs');
const path = require('path');
const XLSX = require('../public/vendor/xlsx.full.min.js');
const { Book } = require('../store');
const { parseDate } = require('../gas');
const { ensureInitialData } = require('../init');

const file = process.argv[2];
if (!file || !fs.existsSync(file)) {
  console.error('Kullanım: node tools/import-xlsx.js <google-tablosu.xlsx>');
  process.exit(1);
}
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', '..', 'data'));
const TZ = process.env.TZ_SINAV || 'Europe/Istanbul';
const DB = path.join(DATA_DIR, 'sinav.db');

// Sekme adı -> alınacak sütun sayısı. Soru sekmeleri A1 hücresinden ("Soru ID") tanınır.
const FIXED = { 'Sınavlar': 11, 'Öğrenciler': 4, 'Eğitmenler': 5, 'Sonuçlar': 12, 'Cevaplar': 9, 'Oturumlar': 8 };
const SKIP = new Set(['Kılavuz', 'Soru Analizi']);
const ORDER_TAIL = ['Sonuçlar', 'Cevaplar', 'Oturumlar'];

const wb = XLSX.read(fs.readFileSync(file), { type: 'buffer', cellDates: false, cellNF: true });

function cellValue(c) {
  if (!c) return '';
  if (c.t === 'b') return !!c.v;
  if (c.t === 'n') {
    const fmt = c.z || '';
    if (fmt && XLSX.SSF.is_date(fmt)) {
      const d = XLSX.SSF.parse_date_code(c.v);
      const pad = n => String(n).padStart(2, '0');
      const t = parseDate(d.y + '-' + pad(d.m) + '-' + pad(d.d) + 'T' + pad(d.H) + ':' + pad(d.M) + ':' + pad(Math.floor(d.S)), TZ);
      return t;
    }
    return c.v;
  }
  if (c.t === 'e') return '';
  return c.v == null ? '' : String(c.v);
}

function readSheet(ws, ncols) {
  if (!ws['!ref']) return [];
  const r = XLSX.utils.decode_range(ws['!ref']);
  const rows = [];
  for (let i = 0; i <= r.e.r; i++) {
    const row = [];
    for (let j = 0; j < ncols; j++) row.push(cellValue(ws[XLSX.utils.encode_cell({ r: i, c: j })]));
    rows.push(row);
  }
  while (rows.length && rows[rows.length - 1].every(v => v === '')) rows.pop();
  return rows;
}

const tabs = [];
const report = [];
for (const name of wb.SheetNames) {
  if (SKIP.has(name)) continue;
  const ws = wb.Sheets[name];
  const a1 = ws.A1 ? String(ws.A1.v).trim() : '';
  let ncols = FIXED[name];
  if (!ncols && a1 === 'Soru ID') ncols = 14;
  if (!ncols) { report.push('Atlandı (tanınmayan sekme): ' + name); continue; }
  const rows = readSheet(ws, ncols);
  tabs.push({ name, rows });
  report.push(name + ': ' + Math.max(0, rows.length - 1) + ' satır');
}
['Sınavlar', 'Öğrenciler', 'Eğitmenler'].forEach(n => {
  if (!tabs.some(t => t.name === n)) { console.error('Dosyada "' + n + '" sekmesi yok. Doğru dosyayı seçtiğinizden emin olun.'); process.exit(1); }
});
// Sıra: Sınavlar, Öğrenciler, Eğitmenler, soru sekmeleri, Sonuçlar, Cevaplar, Oturumlar
tabs.sort((a, b) => {
  const k = t => ['Sınavlar', 'Öğrenciler', 'Eğitmenler'].indexOf(t.name) >= 0 ? ['Sınavlar', 'Öğrenciler', 'Eğitmenler'].indexOf(t.name)
    : ORDER_TAIL.indexOf(t.name) >= 0 ? 100 + ORDER_TAIL.indexOf(t.name) : 10;
  return k(a) - k(b);
});

fs.mkdirSync(path.join(DATA_DIR, 'backups'), { recursive: true });
if (fs.existsSync(DB)) {
  const bak = path.join(DATA_DIR, 'backups', 'aktarim-oncesi-' + new Date().toISOString().replace(/[:.]/g, '-') + '.db');
  const old = new Book(DB, TZ); old.backup(bak); old.close();
  ['', '-wal', '-shm'].forEach(s => { if (fs.existsSync(DB + s)) fs.unlinkSync(DB + s); });
  console.log('Eski veritabanı yedeklendi: ' + bak);
}
const book = new Book(DB, TZ);
for (const t of tabs) {
  const sh = book.insertSheet(t.name);
  if (t.rows.length) sh.getRange(1, 1, t.rows.length, t.rows[0].length).setValues(t.rows);
}
ensureInitialData(book, DATA_DIR);   // eksik sekme varsa tamamlar
book.flush();
book.close();
console.log(report.join('\n'));
console.log('\nAktarım tamamlandı. Google tablosundaki giriş kodları aynen geçerli.');
