'use strict';
/** Teslim dosyaları: diske akıtarak yazma, ZIP olarak indirme, yedekleme. */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');
const { once } = require('events');

/** İstek gövdesini belleğe almadan dosyaya yazar. target null ise gövde okunup atılır. */
function receive(req, target, limit) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const out = target ? fs.createWriteStream(target, { mode: 0o600 }) : null;
    let size = 0, tooBig = false, settled = false;
    const fail = e => { if (settled) return; settled = true; if (out) out.destroy(); reject(e); };
    req.on('data', c => {
      size += c.length;
      if (size > limit * 2) { fail(new Error('Dosya çok büyük.')); req.destroy(); return; }
      if (size > limit) { tooBig = true; return; }
      if (!out) return;
      hash.update(c);
      if (!out.write(c)) { req.pause(); out.once('drain', () => req.resume()); }
    });
    req.on('end', () => {
      if (settled) return;
      const done = () => { if (!settled) { settled = true; resolve({ size, tooBig, sha: hash.digest('hex') }); } };
      if (out) out.end(done); else done();
    });
    req.on('aborted', () => fail(new Error('Yükleme yarıda kesildi.')));
    req.on('error', fail);
    if (out) out.on('error', () => fail(new Error('Dosya sunucuya yazılamadı. Eğitmeninize bildirin.')));
  });
}

/** Sıkıştırmasız ZIP; dosyalar sırayla okunur, toplam 4 GB altında olmalı. */
async function sendZip(res, entries) {
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  const central = [];
  let offset = 0;
  const write = async b => {
    if (res.destroyed) throw new Error('indirme kesildi');
    offset += b.length;
    if (!res.write(b)) await Promise.race([once(res, 'drain'), once(res, 'close')]);
  };
  for (const e of entries) {
    const data = e.data || await fs.promises.readFile(e.file);
    const name = Buffer.from(e.name, 'utf8'), crc = zlib.crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(0, 8);
    h.writeUInt16LE(time, 10); h.writeUInt16LE(date, 12); h.writeUInt32LE(crc, 14);
    h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); h.copy(c, 6, 4, 30); c.writeUInt32LE(offset, 42);
    central.push(c, name);
    await write(h); await write(name); await write(data);
  }
  const start = offset;
  for (const b of central) await write(b);
  const end = Buffer.alloc(22), n = entries.length;
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(n, 8); end.writeUInt16LE(n, 10);
  end.writeUInt32LE(offset - start, 12); end.writeUInt32LE(start, 16);
  res.end(end);
}

/**
 * data/uploads ve data/teslimler'in kopyasını data/backups altında tutar. Sabit bağ (hard link) kullanıldığı için
 * asıl dosya durduğu sürece ek yer kaplamaz; asıl dosya silinirse kopya keepDays gün daha saklanır.
 */
function mirrorFiles(dataDir, keepDays) {
  for (const kind of ['uploads', 'teslimler']) {
    const src = path.join(dataDir, kind), dst = path.join(dataDir, 'backups', kind);
    fs.mkdirSync(dst, { recursive: true });
    const have = new Set(fs.existsSync(src) ? fs.readdirSync(src) : []);
    for (const id of have) {
      if (fs.existsSync(path.join(dst, id))) continue;
      const tmp = path.join(dst, '.' + id);
      fs.rmSync(tmp, { recursive: true, force: true });
      fs.mkdirSync(tmp);
      for (const f of fs.readdirSync(path.join(src, id))) {
        const a = path.join(src, id, f), b = path.join(tmp, f);
        try { fs.linkSync(a, b); } catch (e) { fs.copyFileSync(a, b); }
      }
      fs.renameSync(tmp, path.join(dst, id));
    }
    if (!keepDays) continue;
    // Klasörün zamanı, asıl dosyanın silindiği ilk fark edildiğinde yenilenir; süre o andan sayılır.
    for (const id of fs.readdirSync(dst)) {
      const d = path.join(dst, id), mark = path.join(d, '.silindi');
      if (have.has(id)) { fs.rmSync(mark, { force: true }); continue; }
      if (!fs.existsSync(mark)) fs.writeFileSync(mark, '');
      else if (Date.now() - fs.statSync(mark).mtimeMs > keepDays * 86400000) fs.rmSync(d, { recursive: true, force: true });
    }
  }
}

function emptyDir(dir) {
  if (!fs.existsSync(dir)) return 0;
  const list = fs.readdirSync(dir);
  list.forEach(f => fs.rmSync(path.join(dir, f), { recursive: true, force: true }));
  return list.length;
}

module.exports = { receive, sendZip, mirrorFiles, emptyDir };
