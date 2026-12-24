'use strict';
/**
 * Siber Güvenlik Akademisi Sınav Sistemi - kendi sunucu sürümü.
 * Ortam değişkenleri:
 *   PORT (3000), DATA_DIR (/data), TZ_SINAV (Europe/Istanbul), BASE_URL (örn. https://sinav.alanadi.com, boşsa istekten alınır)
 *   YEDEK_GUN (14): kaç günlük otomatik yedek saklanacağı
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Book } = require('./store');
const { createRuntime } = require('./gas');
const { ensureInitialData } = require('./init');
const { cleanupLoadTest } = require('./yuktesti');
const { resetData } = require('./sifirla');

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const TZ = process.env.TZ_SINAV || 'Europe/Istanbul';
const KEEP_DAYS = Number(process.env.YEDEK_GUN || 14);
const PUBLIC = path.join(__dirname, 'public');
const UPLOADS = path.join(DATA_DIR, 'uploads');
const BACKUPS = path.join(DATA_DIR, 'backups');
[DATA_DIR, UPLOADS, BACKUPS].forEach(d => fs.mkdirSync(d, { recursive: true }));

const book = new Book(path.join(DATA_DIR, 'sinav.db'), TZ);
ensureInitialData(book, DATA_DIR);

let currentBase = (process.env.BASE_URL || '').replace(/\/+$/, '');
const rt = createRuntime({ book, codeFile: path.join(__dirname, 'Code.gs'), uploadDir: UPLOADS, baseUrl: () => currentBase });

/* ---------- Yardımcılar ---------- */
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.pdf': 'application/pdf', '.txt': 'text/plain; charset=utf-8', '.log': 'text/plain; charset=utf-8', '.csv': 'text/csv; charset=utf-8',
  '.json': 'application/json', '.pcap': 'application/vnd.tcpdump.pcap', '.pcapng': 'application/octet-stream', '.zip': 'application/zip',
  '.ico': 'image/x-icon' };
const INLINE = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.pdf', '.txt', '.log', '.csv', '.json']);

function securityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
}
function send(res, status, body, type, extra) {
  securityHeaders(res);
  res.writeHead(status, Object.assign({ 'Content-Type': type || 'text/plain; charset=utf-8' }, extra || {}));
  res.end(body);
}
function sendJson(res, status, obj) { send(res, status, JSON.stringify(obj), 'application/json; charset=utf-8', { 'Cache-Control': 'no-store' }); }
function sendFile(res, file, extra) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Bulunamadı');
    const ext = path.extname(file).toLowerCase();
    securityHeaders(res);
    res.writeHead(200, Object.assign({ 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Content-Length': st.size }, extra || {}));
    fs.createReadStream(file).pipe(res);
  });
}
// Alan adı tanımlıysa (SITE_ADRESI=panel.ornek.com) yüklenen dosya bağlantıları her zaman https://alan-adı ile üretilir;
// böylece IP ile yüklenen bir dosya internetten bağlanan öğrencilerde de açılır.
const SITE = String(process.env.TUNNEL_TOKEN ? (process.env.TUNNEL_ADRES || '') : (process.env.SITE_ADRESI || '')).trim();
const SITE_BASE = SITE && !SITE.startsWith(':') && !/^https?:\/\/$/.test(SITE) ? 'https://' + SITE.replace(/^https?:\/\//, '').replace(/\/+$/, '') : '';
function baseFromRequest(req) {
  if (process.env.BASE_URL) return process.env.BASE_URL.replace(/\/+$/, '');
  if (SITE_BASE) return SITE_BASE;
  const proto = String(req.headers['x-forwarded-proto'] || (req.socket.encrypted ? 'https' : 'http')).split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || 'localhost').split(',')[0].trim();
  return proto + '://' + host;
}
// Ters vekil (Caddy/nginx) arkasında gerçek istemci adresi X-Forwarded-For listesinin son öğesidir.
const TRUST_PROXY = process.env.TRUST_PROXY !== '0';
function clientIp(req) {
  const xff = String(req.headers['x-forwarded-for'] || '');
  if (TRUST_PROXY && xff) { const list = xff.split(',').map(s => s.trim()).filter(Boolean); if (list.length) return list[list.length - 1]; }
  return String(req.socket.remoteAddress || '');
}

/* ---------- Kod deneme sınırı: aynı IP'den çok sayıda yanlış kod ---------- */
const FAIL_LIMIT = 60, FAIL_WINDOW = 10 * 60 * 1000;
const fails = new Map();
function blocked(ip) {
  const f = fails.get(ip);
  if (!f) return false;
  if (Date.now() - f.first > FAIL_WINDOW) { fails.delete(ip); return false; }
  return f.n >= FAIL_LIMIT;
}
function noteFail(ip) {
  const f = fails.get(ip);
  if (!f || Date.now() - f.first > FAIL_WINDOW) fails.set(ip, { first: Date.now(), n: 1 }); else f.n++;
}
setInterval(() => { const now = Date.now(); for (const [k, f] of fails) if (now - f.first > FAIL_WINDOW) fails.delete(k); }, 60000).unref();

/* ---------- API ---------- */
const LOGIN_FNS = new Set(['apiLogin', 'tApiLogin']);
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', c => { size += c.length; if (size > limit) { reject(Object.assign(new Error('İstek çok büyük.'), { status: 413 })); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}
async function handleApi(req, res, name) {
  const ip = clientIp(req);
  if (LOGIN_FNS.has(name) && blocked(ip)) return sendJson(res, 429, { ok: false, error: 'Çok fazla hatalı deneme yapıldı. 10 dakika sonra tekrar deneyin.' });
  let args;
  try {
    const body = await readBody(req, name === 'tApiUpload' ? 30 * 1024 * 1024 : 2 * 1024 * 1024);
    args = body ? JSON.parse(body) : [];
    if (!Array.isArray(args)) throw new Error('Geçersiz istek.');
  } catch (e) { return sendJson(res, e.status || 400, { ok: false, error: e.message || 'Geçersiz istek.' }); }
  currentBase = baseFromRequest(req);
  if (name === 'sistemiSifirla') {
    // Notları ya da bütün verileri siler (önce yedek alır); yalnızca yönetici kodu ile.
    try {
      if (!rt.ctx.findTeacher_(args[0]).admin) throw new Error('Bu işlem için yönetici kodu gerekir.');
      const ts = formatDate(new Date(), TZ, "yyyy-MM-dd'_'HH-mm-ss");
      return sendJson(res, 200, { ok: true, r: resetData(book, String(args[1] || ''), DATA_DIR, ts) });
    } catch (e) {
      if (/bulunamadı/.test(e.message)) noteFail(ip);
      return sendJson(res, 200, { ok: false, error: e.message });
    }
  }
  if (name === 'yukTestiTemizle') {
    // Yük testi verilerini siler; yalnızca yönetici kodu ile.
    try {
      if (!rt.ctx.findTeacher_(args[0]).admin) throw new Error('Bu işlem için yönetici kodu gerekir.');
      return sendJson(res, 200, { ok: true, r: cleanupLoadTest(book) });
    } catch (e) {
      if (/bulunamadı/.test(e.message)) noteFail(ip);
      return sendJson(res, 200, { ok: false, error: e.message });
    }
  }
  try {
    const r = rt.call(name, args);
    return sendJson(res, 200, { ok: true, r });
  } catch (e) {
    if (e.status === 404) return sendJson(res, 404, { ok: false, error: e.message });
    if (LOGIN_FNS.has(name) && /bulunamadı/.test(e.message)) noteFail(ip);
    return sendJson(res, 200, { ok: false, error: String(e.message || 'Beklenmeyen hata.') });
  }
}

/* ---------- Sunucu ---------- */
const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch (e) { return send(res, 400, 'Geçersiz adres'); }
  const p = decodeURIComponent(url.pathname);
  if (req.method === 'POST' && p.startsWith('/api/')) return handleApi(req, res, p.slice(5));
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'İzin verilmeyen yöntem');
  const noCache = { 'Cache-Control': 'no-cache' };
  if (p === '/' || p === '/index.html') {
    const panel = ['panel', 'hoca'].indexOf(url.searchParams.get('p')) >= 0;
    return sendFile(res, path.join(PUBLIC, panel ? 'panel.html' : 'index.html'), noCache);
  }
  if (p === '/panel' || p === '/panel/') return sendFile(res, path.join(PUBLIC, 'panel.html'), noCache);
  if (p === '/saglik') return send(res, 200, 'ok');
  if (p.startsWith('/img/') || p.startsWith('/vendor/')) {
    const f = path.normalize(path.join(PUBLIC, p));
    if (!f.startsWith(PUBLIC + path.sep)) return send(res, 404, 'Bulunamadı');
    return sendFile(res, f, { 'Cache-Control': 'public, max-age=86400' });
  }
  const m = p.match(/^\/dosya\/([a-f0-9]{24})\/([^/]+)$/);
  if (m) {
    const f = path.join(UPLOADS, m[1], m[2]);
    if (path.dirname(f) !== path.join(UPLOADS, m[1])) return send(res, 404, 'Bulunamadı');
    const ext = path.extname(f).toLowerCase();
    const disp = (INLINE.has(ext) ? 'inline' : 'attachment') + "; filename*=UTF-8''" + encodeURIComponent(m[2]);
    // Yüklenen dosyalar betik çalıştıramaz.
    return sendFile(res, f, { 'Content-Disposition': disp, 'Content-Security-Policy': 'sandbox', 'Cache-Control': 'private, max-age=3600' });
  }
  send(res, 404, 'Bulunamadı');
});
server.keepAliveTimeout = 65000;
server.headersTimeout = 70000;

/* ---------- Otomatik yedek ---------- */
const { formatDate } = require('./gas');
function stamp(d) { return formatDate(d, TZ, 'yyyy-MM-dd'); }
function backupNow() {
  try {
    const file = path.join(BACKUPS, 'sinav-' + stamp(new Date()) + '.db');
    if (fs.existsSync(file)) fs.unlinkSync(file);
    book.backup(file);
    const files = fs.readdirSync(BACKUPS).filter(f => /^sinav-\d{4}-\d{2}-\d{2}\.db$/.test(f)).sort();
    files.slice(0, Math.max(0, files.length - KEEP_DAYS)).forEach(f => fs.unlinkSync(path.join(BACKUPS, f)));
    console.log('[yedek] ' + file);
  } catch (e) { console.error('[yedek] başarısız:', e.message); }
}
setTimeout(backupNow, 5000).unref();
setInterval(backupNow, 6 * 60 * 60 * 1000).unref();

function shutdown() {
  console.log('Kapatılıyor...');
  server.close(() => { try { book.flush(); book.close(); } catch (e) {} process.exit(0); });
  setTimeout(() => process.exit(0), 5000).unref();
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);

server.listen(PORT, () => console.log('Sınav sistemi çalışıyor: http://localhost:' + PORT + ' (API: ' + rt.functions.length + ' işlem)'));
module.exports = { server, book, rt };
