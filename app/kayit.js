'use strict';
/**
 * Kayıtlar: girişler, sınav oturumu olayları, cevap geçmişi ve panelde yapılan değişiklikler.
 * Aynı veritabanında ayrı bir tabloda durur; süresi dolan kayıtlar kendiliğinden silinir.
 */
const norm = v => String(v == null ? '' : v).toLocaleLowerCase('tr');

/** 2001:db8::1 -> 2001:db8:0:0::/64. Cihazlar IPv6 adresinin son yarısını sık değiştirdiği için ağ kısmı karşılaştırılır. */
function netOf(ip) {
  if (ip.indexOf(':') < 0) return ip;
  const [a, b] = ip.split('%')[0].split('::');
  const l = a ? a.split(':') : [], r = b ? b.split(':') : [];
  const all = b === undefined ? l : l.concat(Array(Math.max(0, 8 - l.length - r.length)).fill('0'), r);
  return all.slice(0, 4).map(x => (parseInt(x, 16) || 0).toString(16)).join(':') + '::/64';
}

function browserOf(ua) {
  ua = String(ua || '');
  const b = (ua.match(/(Edg|OPR|Firefox|Chrome|Safari)\/?/) || [])[1];
  const o = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iOS' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : '';
  return [{ Edg: 'Edge', OPR: 'Opera' }[b] || b || ua.slice(0, 40), o].filter(Boolean).join(' / ');
}

const maskCode = c => { c = String(c || '').trim().slice(0, 40); return c.slice(0, 2) + '*'.repeat(Math.max(0, c.length - 2)); };

class Kayit {
  constructor(db, days) {
    this.db = db; this.days = days;
    db.exec(`CREATE TABLE IF NOT EXISTS kayitlar (id INTEGER PRIMARY KEY, t INTEGER NOT NULL, tur TEXT NOT NULL, uyari INTEGER NOT NULL,
      kod TEXT, ad TEXT, sinav TEXT, ip TEXT, tarayici TEXT, detay TEXT, ara TEXT);
      CREATE INDEX IF NOT EXISTS kayitlar_t ON kayitlar (t);`);
    this.ins = db.prepare('INSERT INTO kayitlar (t, tur, uyari, kod, ad, sinav, ip, tarayici, detay, ara) VALUES (?,?,?,?,?,?,?,?,?,?)');
  }
  /** list: [{tur, uyari, kod, ad, sinav, ip, tarayici, detay}] */
  write(list) {
    if (!list.length) return;
    this.db.exec('BEGIN');
    try {
      list.forEach(x => {
        const v = ['kod', 'ad', 'sinav', 'ip', 'tarayici', 'detay'].map(k => String(x[k] == null ? '' : x[k]).slice(0, 1500));
        this.ins.run(Date.now(), x.tur, x.uyari ? 1 : 0, ...v, norm(x.tur + ' ' + v.join(' ')));
      });
      this.db.exec('COMMIT');
    } catch (e) { this.db.exec('ROLLBACK'); throw e; }
  }
  /** f: {tur, sinav, uyari, ara, once (id), hepsi}. En yeniden eskiye. */
  read(f) {
    const w = ['1=1'], p = [];
    if (f.tur) { w.push('tur = ?'); p.push(String(f.tur)); }
    if (f.sinav) { w.push('sinav = ?'); p.push(String(f.sinav)); }
    if (f.uyari) w.push('uyari = 1');
    if (f.ara) { w.push('instr(ara, ?) > 0'); p.push(norm(f.ara).trim()); }
    const total = this.db.prepare('SELECT count(*) n FROM kayitlar WHERE ' + w.join(' AND ')).get(...p).n;
    if (f.once > 0) { w.push('id < ?'); p.push(Number(f.once)); }
    const rows = this.db.prepare('SELECT id, t, tur, uyari, kod, ad, sinav, ip, tarayici, detay FROM kayitlar WHERE ' + w.join(' AND ') + ' ORDER BY id DESC LIMIT ' + (f.hepsi ? 100000 : 200)).all(...p);
    return { total, rows, gun: this.days, turler: this.db.prepare('SELECT DISTINCT tur FROM kayitlar ORDER BY tur').all().map(r => r.tur) };
  }
  purge() { return this.db.prepare('DELETE FROM kayitlar WHERE t < ?').run(Date.now() - this.days * 86400000).changes; }
  removeLoadTest() { this.db.prepare("DELETE FROM kayitlar WHERE kod LIKE 'YUK-%' OR sinav = 'YUK-TESTI'").run(); }
}

/* ---------- Panelde yapılan değişiklikler ---------- */
const FIELDS = {
  soru: { type: 'Tip', text: 'Metin', correct: 'Doğru cevap', alternatives: 'Diğer cevaplar', points: 'Puan', options: 'Şıklar', active: 'Aktif', pick: 'Seçim sayısını göster', partial: 'Kısmi puan', instructions: 'Talimat', topic: 'Konu', attachment: 'Ek dosya', fileTypes: 'Dosya türleri' },
  sinav: { title: 'Başlık', minutes: 'Süre', count: 'Soru sayısı', open: 'Açılış', close: 'Kapanış', active: 'Aktif', shuffleQ: 'Soruları karıştır', desc: 'Açıklama', rules: 'Kurallar', questions: 'Sorular', teachers: 'Yetkili sayısı' }
};
const show = v => { v = v === true ? 'Evet' : v === false ? 'Hayır' : v == null ? '' : typeof v === 'object' ? (typeof v.getTime === 'function' ? new Date(v).toISOString() : JSON.stringify(v)) : String(v); return v.length > 120 ? v.slice(0, 120) + '…' : v || '(boş)'; };
function snap(kind, x) {
  if (!x) return null;
  const o = {};
  Object.keys(FIELDS[kind]).forEach(k => { o[k] = show(k === 'teachers' ? x[k].length : x[k]); o['_' + k] = JSON.stringify(k === 'teachers' ? x[k].slice() : x[k]); });
  return o;
}
function diff(kind, a, b) {
  if (!b) return 'silindi';
  if (!a) return 'yeni';
  return Object.keys(FIELDS[kind]).filter(k => a['_' + k] !== b['_' + k]).map(k => FIELDS[kind][k] + ': ' + a[k] + ' → ' + b[k]).join(' · ') || 'değişiklik yok';
}

/** Her işlem: [tür, önceki durumu alan f(ctx, args), ayrıntıyı yazan f(ctx, args, önceki, sonuç), sınav kodu f(args)] */
const soru = (c, id) => snap('soru', c.readQuestions_().find(q => q.id === String(id || '').trim()));
const sinav = (c, id) => snap('sinav', c.readExams_().find(e => e.id === String(id || '').trim()));
const kisi = (c, tab, code) => { const p = c.peopleRows_(tab, 5).find(x => x.code === c.normCode_(code)); return p ? p.name : ''; };
const puan = (c, a) => { const g = c.gradesOf_(String(a[1]), c.normCode_(a[2]))[String(a[3])]; return g ? String(g.points) : '(yok)'; };
const T = 'Eğitmenler', O = 'Öğrenciler', none = () => null;
const ACTIONS = {
  tApiGrade: ['Puanlama', puan, (c, a, old) => kisi(c, O, a[2]) + ' (' + a[2] + '), ' + a[3] + ': ' + old + ' → ' + puan(c, a), a => a[1]],
  tApiSaveQuestion: ['Soru', (c, a) => soru(c, a[2] && a[2].id), (c, a, old, r) => r.id + ' · ' + diff('soru', old, soru(c, r.id)), a => a[1]],
  tApiImportQuestions: ['Soru', none, (c, a, o, r) => r.added.length + ' soru içe aktarıldı: ' + r.added.join(', '), a => a[1]],
  tApiSetActive: ['Soru', (c, a) => soru(c, a[1]), (c, a, old) => a[1] + ' · ' + diff('soru', old, soru(c, a[1]))],
  tApiDeleteQuestion: ['Soru', none, (c, a) => a[1] + ' silindi'],
  tApiUpload: ['Soru', none, (c, a, o, r) => 'Ek dosya yüklendi: ' + r.name],
  tApiSaveExam: ['Sınav', (c, a) => sinav(c, a[1] && String(a[1].id || '').toUpperCase()), (c, a, old, r) => diff('sinav', old, sinav(c, r.id)), (a, r) => r.id],
  tApiSetExamQuestions: ['Sınav', (c, a) => sinav(c, a[1]), (c, a, old) => diff('sinav', old, sinav(c, a[1])), a => a[1]],
  tApiDeleteExam: ['Sınav', none, () => 'Sınav silindi', a => a[1]],
  tApiAnswersAll: ['Dosya indirme', none, (c, a, o, r) => 'Aday cevapları indirildi (' + r.length + ' satır)', a => a[1]],
  tApiCloseSession: ['Oturum kapatma', none, (c, a) => kisi(c, O, a[2]) + ' (' + a[2] + ') öğrencisinin açık oturumu kapatıldı', a => a[1]],
  aApiAddStudents: ['Kişi', none, (c, a, o, r) => r.added.length + ' öğrenci eklendi'],
  aApiUpdateStudent: ['Kişi', (c, a) => kisi(c, O, a[1]), (c, a, old) => 'Öğrenci güncellendi: ' + old + ' → ' + kisi(c, O, a[1])],
  aApiDeleteStudent: ['Kişi', (c, a) => kisi(c, O, a[1]), (c, a, old) => 'Öğrenci silindi: ' + old + ' (' + a[1] + ')'],
  aApiNewStudentCode: ['Kişi', (c, a) => kisi(c, O, a[1]), (c, a, old) => old + ' için yeni öğrenci kodu üretildi'],
  aApiSaveTeacher: ['Kişi', none, (c, a) => (a[2] ? 'Eklendi: ' : 'Güncellendi: ') + a[1].name + ' (' + a[1].role + ')'],
  aApiDeleteTeacher: ['Kişi', (c, a) => kisi(c, T, a[1]), (c, a, old) => 'Eğitmen/yönetici silindi: ' + old]
};

module.exports = { Kayit, ACTIONS, netOf, browserOf, maskCode };
