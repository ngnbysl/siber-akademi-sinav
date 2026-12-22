'use strict';
/**
 * Code.gs'i (Google Apps Script sürümüyle birebir aynı dosya) Node.js içinde çalıştırır.
 * Kullandığı Google hizmetlerinin (SpreadsheetApp, DriveApp, Utilities...) yerel karşılıklarını sağlar.
 */
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const crypto = require('crypto');

/* ---------- Saat dilimi yardımcıları ---------- */
function partsIn(date, tz) {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const o = {};
  f.formatToParts(date).forEach(p => { if (p.type !== 'literal') o[p.type] = p.value; });
  return o;
}
function offsetMs(date, tz) {
  const p = partsIn(date, tz);
  const asUtc = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  return asUtc - Math.floor(date.getTime() / 1000) * 1000;
}
function formatDate(d, tz, fmt) {
  const p = partsIn(new Date(d), tz);
  const map = { yyyy: p.year, MM: p.month, dd: p.day, HH: p.hour, mm: p.minute, ss: p.second };
  let out = '', i = 0;
  while (i < fmt.length) {
    if (fmt[i] === "'") { const j = fmt.indexOf("'", i + 1); out += fmt.slice(i + 1, j < 0 ? undefined : j); i = j < 0 ? fmt.length : j + 1; continue; }
    const tok = ['yyyy', 'MM', 'dd', 'HH', 'mm', 'ss'].find(t => fmt.startsWith(t, i));
    if (tok) { out += map[tok]; i += tok.length; } else { out += fmt[i++]; }
  }
  return out;
}
function parseDate(s, tz) {
  const m = String(s).match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (!m) throw new Error('Tarih biçimi geçersiz: ' + s);
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +(m[6] || 0));
  let t = guess - offsetMs(new Date(guess), tz);
  t = guess - offsetMs(new Date(t), tz);
  return new Date(t);
}

/* ---------- Güvenli rastgelelik (giriş kodları için) ---------- */
function secureRandom() { return crypto.randomInt(0, 2 ** 47) / 2 ** 47; }

/**
 * opts: { book, codeFile, uploadDir, baseUrl: () => 'https://alan.adi' }
 * Dönen: { call(name, args), functions: [...] }
 */
function createRuntime(opts) {
  const { book, uploadDir } = opts;
  const SafeMath = Object.create(Math);
  SafeMath.random = secureRandom;

  const fileApi = {
    createFile(blob) {
      const id = crypto.randomBytes(12).toString('hex');
      const name = String(blob.name || 'ek').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 150) || 'ek';
      const dir = path.join(uploadDir, id);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, name), blob.bytes);
      return { setSharing() {}, getUrl: () => opts.baseUrl() + '/dosya/' + id + '/' + encodeURIComponent(name), getId: () => id };
    },
    getId: () => 'yerel'
  };

  const ctx = {
    console, JSON, Math: SafeMath, Number, String, Boolean, Object, Array, RegExp, Error, Date, parseInt, parseFloat, isNaN, isFinite,
    encodeURIComponent, decodeURIComponent,
    SpreadsheetApp: {
      openById: () => book, getActiveSpreadsheet: () => book, Dimension: { ROWS: 'ROWS', COLUMNS: 'COLUMNS' },
      getUi() { throw new Error('Bu işlem yalnızca tablo menüsünden yapılabilir.'); }
    },
    LockService: { getScriptLock: () => ({ tryLock: () => true, waitLock() {}, releaseLock() {} }) },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => book.getProp(k), setProperty: (k, v) => book.setProp(k, v) }) },
    DriveApp: {
      Access: { ANYONE_WITH_LINK: 'ANYONE_WITH_LINK' }, Permission: { VIEW: 'VIEW' },
      getFolderById: () => fileApi, createFolder: () => fileApi
    },
    Utilities: {
      formatDate: (d, tz, f) => formatDate(d, tz, f),
      parseDate: (s, tz) => parseDate(s, tz),
      base64Decode: b => Buffer.from(String(b || ''), 'base64'),
      newBlob: (bytes, mime, name) => ({ bytes, mime, name })
    },
    ScriptApp: { getService: () => ({ getUrl: () => opts.baseUrl() + '/' }) },
    HtmlService: { XFrameOptionsMode: {}, createHtmlOutputFromFile() { throw new Error('Kullanılmıyor.'); } }
  };
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(opts.codeFile, 'utf8'), ctx, { filename: 'Code.gs' });

  // Yalnızca arayüzün çağırdığı API fonksiyonları dışarı açılır (adı api/tApi/aApi ile başlayanlar).
  const functions = Object.keys(ctx).filter(k => /^(api|tApi|aApi)[A-Z]\w*$/.test(k) && typeof ctx[k] === 'function');
  const allowed = new Set(functions);
  return {
    functions,
    ctx,
    call(name, args) {
      if (!allowed.has(name)) { const e = new Error('Bilinmeyen işlem.'); e.status = 404; throw e; }
      try {
        // Sonucu bu ortamın nesnelerine çevirir (Date -> sayı vb. Apps Script ile aynı davranış).
        const r = ctx[name].apply(null, Array.isArray(args) ? args : []);
        return r === undefined ? null : JSON.parse(JSON.stringify(r));
      } finally {
        book.flush();
      }
    }
  };
}

module.exports = { createRuntime, formatDate, parseDate };
