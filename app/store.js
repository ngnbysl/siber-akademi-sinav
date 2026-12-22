'use strict';
/**
 * Google E-Tablolar'ın Code.gs tarafından kullanılan kısmını taklit eden, SQLite'a kaydeden depo.
 * Her "sekme" bir satır listesidir; satırlar JSON olarak saklanır. Tüm veri bellekte tutulur,
 * her API çağrısından sonra değişen satırlar tek bir işlemle (transaction) diske yazılır.
 */
const { DatabaseSync } = require('node:sqlite');

const isDate = v => Object.prototype.toString.call(v) === '[object Date]';

function encodeRow(row) {
  return JSON.stringify(row.map(v => isDate(v) ? { $d: v.getTime() } : v === undefined ? '' : v));
}
function decodeRow(text) {
  return JSON.parse(text).map(v => (v && typeof v === 'object' && '$d' in v) ? new Date(v.$d) : v);
}
function cleanValue(v) {
  if (v === undefined || v === null) return '';
  // E-Tablolar'da baştaki ' işareti değeri metin yapar ve kendisi saklanmaz.
  if (typeof v === 'string' && v[0] === "'") return v.slice(1);
  return v;
}

class Range {
  constructor(sheet, row, col, nr, nc) {
    if (row < 1 || col < 1) throw new Error('Geçersiz hücre aralığı.');
    Object.assign(this, { sheet, row, col, nr: nr || 1, nc: nc || 1 });
  }
  getValue() { return this.sheet._get(this.row, this.col); }
  getValues() {
    const out = [];
    for (let i = 0; i < this.nr; i++) {
      const r = [];
      for (let j = 0; j < this.nc; j++) r.push(this.sheet._get(this.row + i, this.col + j));
      out.push(r);
    }
    return out;
  }
  setValue(v) { this.sheet._set(this.row, this.col, cleanValue(v)); this.sheet._trim(); return this; }
  setValues(vals) {
    if (!Array.isArray(vals) || vals.length !== this.nr) throw new Error('Satır sayısı aralıkla uyuşmuyor.');
    for (let i = 0; i < this.nr; i++) {
      if (!Array.isArray(vals[i]) || vals[i].length !== this.nc) throw new Error('Sütun sayısı aralıkla uyuşmuyor.');
      for (let j = 0; j < this.nc; j++) this.sheet._set(this.row + i, this.col + j, cleanValue(vals[i][j]));
    }
    this.sheet._trim();
    return this;
  }
  setFormula(f) {
    // Kullanılan tek formül: =IFERROR(E{r}/F{r}). Değeri hesaplanıp saklanır.
    const m = String(f).match(/^=IFERROR\(E(\d+)\/F(\d+)\)$/i);
    let v = '';
    if (m) {
      const a = Number(this.sheet._get(Number(m[1]), 5)), b = Number(this.sheet._get(Number(m[2]), 6));
      v = b ? a / b : '';
    }
    this.sheet._set(this.row, this.col, v);
    this.sheet._trim();
    return this;
  }
  clearContent() {
    for (let i = 0; i < this.nr; i++) {
      const r = this.sheet.data[this.row - 1 + i];
      if (!r) continue;
      for (let j = 0; j < this.nc; j++) if (this.col - 1 + j < r.length) this.sheet._set(this.row + i, this.col + j, '');
    }
    this.sheet._trim();
    return this;
  }
  /** Yalnızca bu sütunlarda satırları siler ve alttakileri yukarı kaydırır. */
  deleteCells() {
    const d = this.sheet.data;
    for (let i = this.row - 1; i < d.length; i++) {
      const src = d[i + this.nr];
      for (let j = 0; j < this.nc; j++) {
        const c = this.col - 1 + j;
        const v = src ? (src[c] === undefined ? '' : src[c]) : '';
        while (d[i].length <= c) d[i].push('');
        d[i][c] = v;
      }
    }
    this.sheet.full = true;
    this.sheet._trim();
  }
}

class Sheet {
  constructor(book, name, data) {
    this.book = book; this.name = name; this.data = data || [];
    this.dirty = new Set(); this.full = false;
  }
  getName() { return this.name; }
  setName(n) {
    n = String(n);
    if (n === this.name) return this;
    if (this.book.byName.has(n)) throw new Error('"' + n + '" adında bir sekme zaten var.');
    this.book.byName.delete(this.name);
    this.book.renames.push([this.name, n]);
    this.name = n;
    this.book.byName.set(n, this);
    this.book.structDirty = true;
    return this;
  }
  _width() { let w = 1; for (const r of this.data) if (r.length > w) w = r.length; return w; }
  _get(r, c) { const row = this.data[r - 1]; if (!row) return ''; const v = row[c - 1]; return v === undefined || v === null ? '' : v; }
  _set(r, c, v) {
    while (this.data.length < r) { this.data.push([]); this.dirty.add(this.data.length - 1); }
    const row = this.data[r - 1];
    while (row.length < c) row.push('');
    row[c - 1] = v;
    this.dirty.add(r - 1);
  }
  _trim() {
    const d = this.data;
    while (d.length && d[d.length - 1].every(v => v === '' || v === null || v === undefined)) {
      d.pop(); this.full = true;
    }
  }
  getDataRange() {
    const w = this._width(), sheet = this;
    return {
      getValues() {
        return sheet.data.map(r => { const o = new Array(w); for (let i = 0; i < w; i++) o[i] = r[i] === undefined || r[i] === null ? '' : r[i]; return o; });
      }
    };
  }
  getLastRow() { return this.data.length; }
  getMaxRows() { return Math.max(1000, this.data.length); }
  getMaxColumns() { return Math.max(26, this._width()); }
  getRange(row, col, nr, nc) { return new Range(this, row, col, nr, nc); }
  appendRow(vals) {
    const r = this.data.length + 1;
    vals.forEach((v, i) => this._set(r, i + 1, cleanValue(v)));
    if (!vals.length) this._set(r, 1, '');
    return this;
  }
  deleteRow(n) { this.data.splice(n - 1, 1); this.full = true; this._trim(); }
  copyTo() {
    let n = 'Kopya ' + this.name, k = 2;
    while (this.book.byName.has(n)) n = 'Kopya ' + (k++) + ' ' + this.name;
    const sh = this.book._add(n, this.data.map(r => r.slice()));
    sh.full = true;
    return sh;
  }
}

class Book {
  constructor(dbPath, tz) {
    this.tz = tz || 'Europe/Istanbul';
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS sheets (name TEXT PRIMARY KEY, ord INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS rows (sheet TEXT NOT NULL, idx INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (sheet, idx));
      CREATE TABLE IF NOT EXISTS props (k TEXT PRIMARY KEY, v TEXT);`);
    this.byName = new Map(); this.order = []; this.renames = []; this.deleted = []; this.structDirty = false; this.active = null;
    const sheets = this.db.prepare('SELECT name FROM sheets ORDER BY ord').all();
    const rowsOf = this.db.prepare('SELECT idx, data FROM rows WHERE sheet = ? ORDER BY idx');
    for (const s of sheets) {
      const data = [];
      for (const r of rowsOf.all(s.name)) data[r.idx] = decodeRow(r.data);
      for (let i = 0; i < data.length; i++) if (!data[i]) data[i] = [];
      this._add(s.name, data, true);
    }
    this.q = {
      del: this.db.prepare('DELETE FROM rows WHERE sheet = ?'),
      delFrom: this.db.prepare('DELETE FROM rows WHERE sheet = ? AND idx >= ?'),
      up: this.db.prepare('INSERT INTO rows (sheet, idx, data) VALUES (?, ?, ?) ON CONFLICT(sheet, idx) DO UPDATE SET data = excluded.data'),
      ren: this.db.prepare('UPDATE rows SET sheet = ? WHERE sheet = ?'),
      clearSheets: this.db.prepare('DELETE FROM sheets'),
      addSheet: this.db.prepare('INSERT INTO sheets (name, ord) VALUES (?, ?)'),
      getProp: this.db.prepare('SELECT v FROM props WHERE k = ?'),
      setProp: this.db.prepare('INSERT INTO props (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v')
    };
  }
  _add(name, data, loading) {
    const sh = new Sheet(this, name, data);
    this.byName.set(name, sh); this.order.push(sh);
    if (!loading) { this.structDirty = true; sh.full = true; }
    return sh;
  }
  /* --- SpreadsheetApp arayüzü --- */
  getSheetByName(n) { return this.byName.get(String(n)) || null; }
  getSheets() { return this.order.slice(); }
  getSpreadsheetTimeZone() { return this.tz; }
  insertSheet(name) {
    name = String(name);
    if (this.byName.has(name)) throw new Error('"' + name + '" adında bir sekme zaten var.');
    return this._add(name, []);
  }
  deleteSheet(sh) {
    const i = this.order.indexOf(sh);
    if (i < 0) return;
    this.order.splice(i, 1); this.byName.delete(sh.name); this.deleted.push(sh.name); this.structDirty = true;
  }
  setActiveSheet(sh) { this.active = sh; return sh; }
  moveActiveSheet(pos) {
    const sh = this.active; if (!sh) return;
    const i = this.order.indexOf(sh); if (i < 0) return;
    this.order.splice(i, 1);
    this.order.splice(Math.max(0, Math.min(this.order.length, pos - 1)), 0, sh);
    this.structDirty = true;
  }
  getProp(k) { const r = this.q.getProp.get(k); return r ? r.v : null; }
  setProp(k, v) { this.q.setProp.run(k, String(v)); }
  /** Bellekteki değişiklikleri tek işlemde diske yazar. */
  flush() {
    const changed = this.order.filter(s => s.full || s.dirty.size);
    if (!changed.length && !this.structDirty) return;
    this.db.exec('BEGIN');
    try {
      for (const n of this.deleted) this.q.del.run(n);
      for (const [a, b] of this.renames) this.q.ren.run(b, a);
      if (this.structDirty) {
        this.q.clearSheets.run();
        this.order.forEach((s, i) => this.q.addSheet.run(s.name, i));
      }
      for (const s of changed) {
        if (s.full) {
          this.q.del.run(s.name);
          s.data.forEach((r, i) => this.q.up.run(s.name, i, encodeRow(r)));
        } else {
          for (const i of s.dirty) if (i < s.data.length) this.q.up.run(s.name, i, encodeRow(s.data[i]));
          this.q.delFrom.run(s.name, s.data.length);
        }
      }
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    for (const s of changed) { s.dirty.clear(); s.full = false; }
    this.deleted = []; this.renames = []; this.structDirty = false;
  }
  backup(file) { this.db.exec("VACUUM INTO '" + String(file).replace(/'/g, "''") + "'"); }
  close() { this.db.close(); }
}

module.exports = { Book, isDate };
