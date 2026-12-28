'use strict';
/**
 * Siber Güvenlik Akademisi Sınav Sistemi - kendi sunucu sürümü.
 * Ortam değişkenleri:
 *   PORT (3000), DATA_DIR (/data), TZ_SINAV (Europe/Istanbul), BASE_URL (örn. https://sinav.alanadi.com, boşsa istekten alınır)
 *   YEDEK_GUN (14): kaç günlük otomatik yedek saklanacağı
 *   KAYIT_GUN (90): giriş, cevap ve değişiklik kayıtlarının kaç gün saklanacağı
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Book } = require('./store');
const { createRuntime } = require('./gas');
const { ensureInitialData } = require('./init');
const { cleanupLoadTest } = require('./yuktesti');
const { resetData } = require('./sifirla');
const { mirrorFiles, receive, sendZip, emptyDir } = require('./dosyalar');
const crypto = require('crypto');
const net = require('net');
const { Kayit, ACTIONS, netOf, browserOf, maskCode } = require('./kayit');

const PORT = Number(process.env.PORT || 3000);
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const TZ = process.env.TZ_SINAV || 'Europe/Istanbul';
const KEEP_DAYS = Number(process.env.YEDEK_GUN || 14);
const PUBLIC = path.join(__dirname, 'public');
const UPLOADS = path.join(DATA_DIR, 'uploads');
const BACKUPS = path.join(DATA_DIR, 'backups');
const FILES = path.join(DATA_DIR, 'teslimler'), TMP = path.join(DATA_DIR, 'gecici');
[DATA_DIR, UPLOADS, BACKUPS, FILES, TMP].forEach(d => fs.mkdirSync(d, { recursive: true }));

emptyDir(TMP);   // yarım kalmış yüklemeler

const book = new Book(path.join(DATA_DIR, 'sinav.db'), TZ);
ensureInitialData(book, DATA_DIR);
const kayit = new Kayit(book.db, Number(process.env.KAYIT_GUN) > 0 ? Number(process.env.KAYIT_GUN) : 90);
kayit.purge();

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
// Bağlantı Cloudflare vekilinden geldiyse (turuncu bulut) öğrencinin adresi CF-Connecting-IP başlığındadır.
const CF = new net.BlockList();
['173.245.48.0/20', '103.21.244.0/22', '103.22.200.0/22', '103.31.4.0/22', '141.101.64.0/18', '108.162.192.0/18', '190.93.240.0/20', '188.114.96.0/20',
  '197.234.240.0/22', '198.41.128.0/17', '162.158.0.0/15', '104.16.0.0/13', '104.24.0.0/14', '172.64.0.0/13', '131.0.72.0/22']
  .forEach(c => { const [a, b] = c.split('/'); CF.addSubnet(a, Number(b), 'ipv4'); });
['2400:cb00::/32', '2606:4700::/32', '2803:f800::/32', '2405:b500::/32', '2405:8100::/32', '2a06:98c0::/29', '2c0f:f248::/32']
  .forEach(c => { const [a, b] = c.split('/'); CF.addSubnet(a, Number(b), 'ipv6'); });
function clientIp(req) {
  let ip = String(req.socket.remoteAddress || '');
  const xff = String(req.headers['x-forwarded-for'] || '');
  if (TRUST_PROXY && xff) {
    const list = xff.split(',').map(s => s.trim()).filter(Boolean);
    if (list.length) ip = list[list.length - 1];
    const cf = String(req.headers['cf-connecting-ip'] || '').trim(), v = net.isIP(ip);
    if (v && net.isIP(cf) && CF.check(ip, v === 6 ? 'ipv6' : 'ipv4')) ip = cf;
  }
  return ip.replace(/^::ffff:(?=\d+\.)/i, '');
}

/* ---------- Kayıtlar ---------- */
const deviceOf = req => String(req.headers['x-cihaz'] || '').replace(/[^\w-]/g, '').slice(0, 64);
const meta = req => ({ ip: clientIp(req), tarayici: browserOf(req.headers['user-agent']) });
function record(list) { try { kayit.write(list); } catch (e) { console.error('[kayit]', e.message); } }
/** Code.gs işlemini isteğin IP ve cihaz bilgisiyle çalıştırır, oluşan kayıtları yazar. f eşzamanlı olmalı. */
function withReq(req, f) {
  const m = meta(req);
  rt.ctx.REQ = { ip: m.ip, net: netOf(m.ip), device: deviceOf(req) };
  try { return f(); } finally {
    rt.ctx.REQ = null;
    record(rt.ctx.LOGS.splice(0).map(x => x.istek ? Object.assign({}, x, m) : x));
  }
}
const lastLogin = new Map();
function logLogin(req, who, tur) {
  const m = meta(req), k = who.code + '|' + m.ip + '|' + deviceOf(req), now = Date.now();
  if (now - (lastLogin.get(k) || 0) < 120000) return;   // sınav listesi yenilenince yeniden yazılmaz
  if (lastLogin.size > 5000) lastLogin.clear();
  lastLogin.set(k, now);
  record([Object.assign({ tur, kod: tur === 'Giriş' ? who.code : '', ad: who.name }, m)]);
}
function logFail(req, code) {
  noteFail(clientIp(req));
  record([Object.assign({ tur: 'Hatalı giriş', uyari: true, detay: 'Yazılan kod: ' + maskCode(code) + (blocked(clientIp(req)) ? ' · Bu adres 10 dakika bekletiliyor' : '') }, meta(req))]);
}
function logAction(req, code, tur, detay, sinav) {
  let ad = ''; try { ad = rt.ctx.findTeacher_(code).name; } catch (e) {}
  record([Object.assign({ tur, ad, sinav: sinav || '', detay }, meta(req))]);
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
      const r = resetData(book, String(args[1] || ''), DATA_DIR, ts);
      logAction(req, args[0], 'Sıfırlama', args[1] === 'hepsi' ? 'Yönetici dışındaki bütün veriler silindi' : 'Notlar silindi');
      return sendJson(res, 200, { ok: true, r });
    } catch (e) {
      if (/bulunamadı/.test(e.message)) noteFail(ip);
      return sendJson(res, 200, { ok: false, error: e.message });
    }
  }
  if (name === 'yukTestiTemizle') {
    // Yük testi verilerini siler; yalnızca yönetici kodu ile.
    try {
      if (!rt.ctx.findTeacher_(args[0]).admin) throw new Error('Bu işlem için yönetici kodu gerekir.');
      const r = cleanupLoadTest(book, DATA_DIR);
      kayit.removeLoadTest();
      return sendJson(res, 200, { ok: true, r });
    } catch (e) {
      if (/bulunamadı/.test(e.message)) noteFail(ip);
      return sendJson(res, 200, { ok: false, error: e.message });
    }
  }
  if (name === 'aApiKayitlar') {
    try {
      if (!rt.ctx.findTeacher_(args[0]).admin) throw new Error('Bu işlem için yönetici yetkisi gerekiyor.');
      const f = args[1] || {};
      if (f.hepsi) logAction(req, args[0], 'Dosya indirme', 'Kayıtlar indirildi');
      return sendJson(res, 200, { ok: true, r: kayit.read(f) });
    } catch (e) { if (/kodu bulunamadı/.test(e.message)) noteFail(ip); return sendJson(res, 200, { ok: false, error: e.message }); }
  }
  if (name === 'tApiDownload') {
    // Teslim dosyaları herkese açık değildir: yetki denetlenir ve kısa ömürlü, tek kullanımlık bağlantı verilir.
    try {
      const o = args[1] || {};
      const list = rt.ctx.downloadList_(args[0], o.exam, o.file, o.question);
      if (!list.length) throw new Error('İndirilecek dosya yok.');
      if (list.reduce((a, f) => a + f.size, 0) > 3.5e9) throw new Error('Toplam boyut tek ZIP için çok büyük. Soru seçip ayrı ayrı indirin.');
      const token = crypto.randomBytes(24).toString('hex');
      tickets.set(token, { list: JSON.parse(JSON.stringify(list)), zip: !o.file, exam: String(o.exam), t: Date.now() });
      logAction(req, args[0], 'Dosya indirme', o.file ? list[0].name : list.length + ' dosya ZIP olarak', o.exam);
      return sendJson(res, 200, { ok: true, r: { url: '/indir/' + token } });
    } catch (e) { if (/kodu bulunamadı/.test(e.message)) noteFail(ip); return sendJson(res, 200, { ok: false, error: e.message }); }
  }
  try {
    const act = Object.prototype.hasOwnProperty.call(ACTIONS, name) ? ACTIONS[name] : null;
    let old = null;
    if (act) try { old = act[1](rt.ctx, args); } catch (e) {}
    const r = withReq(req, () => rt.call(name, args));
    if (act) try { logAction(req, args[0], act[0], act[2](rt.ctx, args, old, r), act[3] ? act[3](args, r) : ''); } catch (e) { console.error('[kayit]', e.message); }
    if (name === 'apiLogin' && !r.staff) { r.kayitGun = kayit.days; logLogin(req, r, 'Giriş'); }
    if (name === 'tApiLogin') logLogin(req, r, 'Panel girişi');
    return sendJson(res, 200, { ok: true, r });
  } catch (e) {
    if (e.status === 404) return sendJson(res, 404, { ok: false, error: e.message });
    if (LOGIN_FNS.has(name) && /bulunamadı/.test(e.message)) logFail(req, args[0]);
    return sendJson(res, 200, { ok: false, error: String(e.message || 'Beklenmeyen hata.') });
  }
}

/* ---------- Öğrenci dosya teslimi ---------- */
const tickets = new Map();
setInterval(() => { for (const [k, v] of tickets) if (Date.now() - v.t > 120000) tickets.delete(k); }, 30000).unref();
const MAX_FILE = 20 * 1024 * 1024;

async function handleUpload(req, res) {
  const startedAt = Date.now();
  const h = k => { try { return decodeURIComponent(String(req.headers[k] || '')); } catch (e) { return ''; } };
  const code = h('x-giris-kodu'), exam = h('x-sinav'), q = h('x-soru'), orig = h('x-dosya-adi').replace(/[\x00-\x1f]/g, '').slice(-200);
  const id = crypto.randomBytes(12).toString('hex'), tmp = path.join(TMP, id);
  let err = null;
  try {
    try { withReq(req, () => rt.ctx.uploadCheck_(code, exam, q, orig)); } finally { book.flush(); }
    if (Number(req.headers['content-length']) > MAX_FILE) throw new Error('Dosya 20 MB sınırını aşıyor.');
  } catch (e) { err = e; if (/kodu bulunamadı/.test(e.message)) noteFail(clientIp(req)); }
  try {
    // Hata olsa da gövde okunup atılır; yoksa tarayıcı hata iletisini göremez.
    const f = await receive(req, err ? null : tmp, MAX_FILE);
    if (err) throw err;
    if (f.tooBig) throw new Error('Dosya 20 MB sınırını aşıyor.');
    if (!f.size) throw new Error('Dosya boş.');
    const dir = path.join(FILES, id);
    let r;
    try {
      r = rt.ctx.uploadCommit_(code, exam, q, { id, size: f.size, sha: f.sha, orig, startedAt }, name => {
        fs.mkdirSync(dir); fs.renameSync(tmp, path.join(dir, name));
      });
    } finally { book.flush(); }
    r.oldIds.forEach(o => fs.rm(path.join(FILES, o), { recursive: true, force: true }, () => {}));   // yalnızca son dosya saklanır
    record([Object.assign({ tur: 'Dosya teslimi', kod: code.trim().toUpperCase(), ad: rt.ctx.findStudent_(code).name, sinav: exam, detay: r.file.name + ' (' + orig + ')' }, meta(req))]);
    sendJson(res, 200, { ok: true, r: r.file });
  } catch (e) {
    fs.rm(tmp, { force: true }, () => {});
    if (!res.headersSent && !res.destroyed) sendJson(res, 200, { ok: false, error: String(e.message || 'Dosya yüklenemedi.') });
  }
}

function handleDownload(req, res, token) {
  const t = tickets.get(token);
  if (!t) return send(res, 404, 'İndirme bağlantısının süresi dolmuş. Panelden yeniden indirin.');
  if (req.method === 'HEAD') return send(res, 200, '');
  tickets.delete(token);
  const file = f => path.join(FILES, f.id, f.name);
  if (!t.zip) return sendFile(res, file(t.list[0]), { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="' + t.list[0].name + '"', 'Cache-Control': 'no-store' });
  const cell = v => { v = String(v == null ? '' : v); if (/^[=+@-]/.test(v)) v = "'" + v; return '"' + v.replace(/"/g, '""') + '"'; };
  const csv = '\ufeff' + [['Soru No', 'Kayıt No', 'Ad Soyad', 'Dosya', 'Orijinal ad', 'Yükleme zamanı', 'Boyut (bayt)', 'SHA-256']]
    .concat(t.list.map(f => [f.qno, f.no, f.student, f.name, f.orig, f.at, f.size, f.sha])).map(r => r.map(cell).join(';')).join('\r\n');
  const base = t.exam.normalize('NFD').replace(/[^A-Za-z0-9._-]/g, '') || 'sinav';
  securityHeaders(res);
  res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': 'attachment; filename="' + base + '-teslimler.zip"', 'Cache-Control': 'no-store' });
  sendZip(res, t.list.map(f => ({ name: base + '/S' + String(f.qno).padStart(2, '0') + '/' + f.name, file: file(f) }))
    .concat([{ name: base + '/teslim-listesi.csv', data: Buffer.from(csv) }])).catch(e => { console.error('[zip]', e.message); res.destroy(); });
}

/* ---------- Sunucu ---------- */
const server = http.createServer((req, res) => {
  let url;
  try { url = new URL(req.url, 'http://x'); } catch (e) { return send(res, 400, 'Geçersiz adres'); }
  let p;
  try { p = decodeURIComponent(url.pathname); } catch (e) { return send(res, 400, 'Geçersiz adres'); }
  if (req.method === 'POST' && p === '/yukle') return handleUpload(req, res);
  if (req.method === 'POST' && p.startsWith('/api/')) return handleApi(req, res, p.slice(5));
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'İzin verilmeyen yöntem');
  const dl = p.match(/^\/indir\/([a-f0-9]{48})$/);
  if (dl) return handleDownload(req, res, dl[1]);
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
server.requestTimeout = 6 * 60 * 1000;   // yavaş bağlantıda 20 MB yükleme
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
    mirrorFiles(DATA_DIR, KEEP_DAYS);
    kayit.purge();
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
module.exports = { server, book, rt, kayit };
