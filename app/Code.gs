/**
 * Siber Güvenlik Akademisi - Sınav Sistemi
 * Sınav mantığı. gas.js bu dosyayı Node.js içinde çalıştırır; tablolar SQLite'ta saklanır (store.js).
 * Sorular tek bir havuzdadır ("Sorular"); her sınav, kendi soru listesini sırasıyla tutar.
 */

const SHEET_ID = 'yerel';

const TAB = {
  EXAMS: 'Sınavlar',
  STUDENTS: 'Öğrenciler',
  RESULTS: 'Sonuçlar',
  ANSWERS: 'Cevaplar',
  SESSIONS: 'Oturumlar',
  TEACHERS: 'Eğitmenler',
  QUESTIONS: 'Sorular',
  FILES: 'Teslimler',
  GRADES: 'Değerlendirme'
};
const Q_HEADER = 'Soru ID';
const ATTACH_FOLDER = 'Sınav Ekleri';
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

const TYPE = { MC: 'Çoktan seçmeli', MULTI: 'Çoklu seçim', TF: 'Doğru/Yanlış', SHORT: 'Kısa cevap', FILE: 'Dosya yükleme' };
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('');   // soru başına en fazla 26 şık
const GRACE_MS = 60 * 1000;      // Ağ gecikmesi için süre bitiminden sonra tanınan pay
const MAX_ANSWER_LEN = 500;
const UPLOAD_EXTRA_MS = 5 * 60 * 1000;   // Süre bitmeden başlayan yüklemenin tamamlanması için tanınan pay
const MAX_VERSIONS = 30;                 // Bir öğrencinin aynı soruya en çok kaç kez dosya yükleyebileceği
const FILE_MARK = '(dosya)';
const DEFAULT_TYPES = 'pdf, docx, xlsx, pptx, txt, log, png, jpg, jpeg, zip, pcap, pcapng';

/* ------------------------------------------------------------------ */
/* Öğrenci arayüzünün çağırdığı fonksiyonlar                           */
/* ------------------------------------------------------------------ */

/* server.js her istekten önce doldurur: {ip, net, device}. Boşsa erişim kaydı tutulmaz. */
var REQ = null;
/* Bu istekte oluşan kayıtlar; server.js veritabanına yazar. */
var LOGS = [];

function log_(tur, student, examId, detay, uyari, noReq) {
  if (REQ) LOGS.push({ tur: tur, uyari: !!uyari, kod: student.code, ad: student.name, sinav: examId, detay: detay, istek: !noReq });
}

/*
 * Tek oturum: öğrenci kodu aynı anda tek cihazda açık olabilir. Açık sayfa düzenli olarak "buradayım" der (apiPing).
 * Çıkış yapılınca ya da sayfa kapanınca oturum hemen boşalır; cihaz kapanır ya da bağlantı koparsa OPEN_MS sonra boşalır.
 * Tarayıcılar arka plandaki sayfada zamanlayıcıyı dakikada bire düşürdüğü için süre bundan uzun tutulur.
 */
const OPEN_MS = 150 * 1000;
var OPEN = {}, LAST_BLOCK = {};
const OPEN_ERROR = 'Bu kodla şu anda başka bir cihazda ya da tarayıcıda açık bir oturum var. Önce oradan çıkış yapın ya da sayfayı kapatın. O cihaz kapandıysa yaklaşık 3 dakika sonra yeniden deneyin.';

function access_(student, mode) {
  if (!REQ) return;
  const now = Date.now(), dev = REQ.device || 'bilinmeyen', cur = OPEN[student.code];
  if (cur && cur.device !== dev && now - cur.t < OPEN_MS) {
    const key = student.code + '|' + dev + '|' + mode;
    if (now - (LAST_BLOCK[key] || 0) > (mode === 'giris' ? 500 : 300000)) {   // sayfanın kendi yinelediği istekler bir kez yazılır
      LAST_BLOCK[key] = now;
      let exam = '';
      const sh = sheet_(TAB.SESSIONS);
      rows_(TAB.SESSIONS).forEach((r, i) => {
        if (normCode_(r[0]) !== student.code || String(r[6]).trim() !== 'Devam' || now > new Date(r[3]).getTime() + GRACE_MS) return;
        exam = String(r[1]).trim();
        sh.getRange(i + 2, 12).setValue((Number(r[11]) || 0) + 1);
      });
      log_('İkinci giriş engellendi', student, exam, 'Kod başka bir cihazda açıkken ' + (mode === 'giris' ? 'giriş denendi' : 'işlem denendi'), true);
    }
    throw new Error(OPEN_ERROR);
  }
  OPEN[student.code] = { device: dev, t: now };
  trackAccess_(student, mode);
}

/** Açık sayfanın 30 saniyede bir gönderdiği "buradayım" iletisi. */
function apiPing(code) { access_(findStudent_(code), 'ping'); return { ok: true }; }

/** Çıkış ya da sayfanın kapanması. Yalnızca oturumu açan cihaz kapatabilir. */
function apiLogout(code, device) {
  const c = normCode_(code), cur = OPEN[c];
  if (cur && device && cur.device === String(device)) delete OPEN[c];
  return { ok: true };
}

/** Cihaz sütunu: JSON dizisi. Önceki sürümün tek cihaz ("x") ve açık kilit ("?x") yazımı da okunur. */
function devices_(v) { v = String(v || ''); return v.charAt(0) === '[' ? parseList_(v) : v ? [v.replace(/^\?/, '')] : []; }

/**
 * Sınav sürerken aynı kodla başka bir cihazdan ya da farklı bir IP adresinden gelinirse kaydeder ve işaretler.
 * mode: 'giris' | 'basla' | 'kayit' | 'ping'
 */
function trackAccess_(student, mode) {
  if (!REQ) return;
  const sh = sheet_(TAB.SESSIONS), now = Date.now(), dev = REQ.device || 'bilinmeyen';
  rows_(TAB.SESSIONS).forEach((r, i) => {
    if (normCode_(r[0]) !== student.code || String(r[6]).trim() !== 'Devam' || now > new Date(r[3]).getTime() + GRACE_MS) return;
    const row = i + 2, exam = String(r[1]).trim(), devs = devices_(r[9]), nets = parseList_(r[10]);
    if (devs.indexOf(dev) < 0) {
      sh.getRange(row, 10).setValue(JSON.stringify(devs.concat(dev).slice(-20)));
      if (devs.length) log_('Farklı cihaz', student, exam, (devs.length + 1) + '. cihaz ya da tarayıcı · ' + { giris: 'Giriş yaptı', basla: 'Sınavı açtı', kayit: 'Cevap ya da dosya gönderdi', ping: 'Sayfa açık' }[mode], true);
    }
    if (REQ.net && nets.indexOf(REQ.net) < 0) {
      sh.getRange(row, 11).setValue(JSON.stringify(nets.concat(REQ.net).slice(-20)));
      if (nets.length) log_('Farklı IP', student, exam, 'Önceki: ' + nets.join(', ') + ' · Yeni: ' + REQ.net, true);
    }
  });
}

/** Değişen cevapları kaydeder. */
function logAnswers_(student, examId, s, now) {
  if (!REQ) return;
  let qmap = null;
  s.plan.forEach((p, i) => {
    const a = s.saved[p.id] || '', b = now[p.id] || '';
    if (a === b) return;
    qmap = qmap || indexBy_(readQuestions_(), 'id');
    const q = qmap[p.id];
    if (q) log_('Cevap', student, examId, 'Soru ' + (i + 1) + ' (' + p.id + '): ' + (displayAnswer_(q, a) || '(boş)') + ' → ' + (displayAnswer_(q, b) || '(boş)'));
  });
}

function apiLogin(code) {
  let student;
  try { student = findStudent_(code); }
  catch (e) {
    // Öğrenci değilse eğitmen ya da yönetici olabilir: aynı giriş ekranından panele yönlendirilir.
    let t = null;
    try { t = findTeacher_(code); } catch (e2) {}
    if (!t) throw e;
    return { staff: true, panelUrl: ScriptApp.getService().getUrl() + '?p=panel' };
  }
  access_(student, 'giris');
  const now = new Date();
  const exams = readExams_().filter(e => e.active);
  const list = exams.map(e => {
    let s = findSession_(student.code, e.id);
    if (s && s.status === 'Devam' && now.getTime() > s.deadline.getTime() + GRACE_MS) {
      finalize_(s, student, e, s.saved, 'Süre doldu');
      s = findSession_(student.code, e.id);
    }
    let status = 'acik', info = '';
    if (s && s.status === 'Tamamlandı') status = 'tamamlandi';
    else if (s && s.status === 'Devam') status = 'devam';
    else if (e.open && now < e.open) { status = 'kapali'; info = 'Açılış: ' + fmtDate_(e.open); }
    else if (e.close && now > e.close) { status = 'kapali'; info = 'Sınav kapandı'; }
    return {
      id: e.id, title: e.title, minutes: e.minutes, desc: e.desc, rules: e.rules,
      count: examCount_(e), status: status, info: info,
      openIn: status === 'kapali' && e.open && now < e.open ? e.open.getTime() - now.getTime() : 0   // açılışa kalan ms; adayın saatine bağlı değildir
    };
  });
  return { code: student.code, name: student.name, exams: list };
}

/** accepted: öğrenci sınav kurallarını okuyup kabul etti mi (yalnızca ilk başlatmada aranır). */
function apiStart(code, examId, accepted) {
  const student = findStudent_(code);
  const exam = findExam_(examId);
  return withLock_(() => {
    const now = new Date();
    access_(student, 'basla');
    let s = findSession_(student.code, exam.id);
    if (s && s.status === 'Devam' && now.getTime() <= s.deadline.getTime() + GRACE_MS) log_('Sınava döndü', student, exam.id, '');
    if (s && s.status === 'Tamamlandı') throw new Error('Bu sınavı zaten tamamladınız.');
    if (s && now.getTime() > s.deadline.getTime() + GRACE_MS) {
      finalize_(s, student, exam, s.saved, 'Süre doldu');
      throw new Error('Bu sınavın süresi doldu. Cevaplarınız teslim edildi.');
    }
    if (!s) {
      if (exam.open && now < exam.open) throw new Error('Sınav henüz açılmadı. Açılış: ' + fmtDate_(exam.open));
      if (exam.close && now > exam.close) throw new Error('Sınav kapandı.');
      if (exam.rules && accepted !== true) throw new Error('Başlamak için sınav kurallarını kabul edin.');
      const pool = examQuestions_(exam).filter(q => q.active);
      if (!pool.length) throw new Error('Bu sınavda henüz soru yok. Eğitmeninize bildirin.');
      let picked = exam.shuffleQ ? shuffle_(pool) : pool.slice();
      if (exam.count && exam.count < picked.length) picked = picked.slice(0, exam.count);
      const plan = picked.map(q => ({
        id: q.id, n: q.no,
        o: hasOptions_(q.type) ? shuffle_(q.letters) : []   // şık sırası her öğrenci için rastgele; oturumda saklanır
      }));
      let deadline = new Date(now.getTime() + exam.minutes * 60000);
      if (exam.close && exam.close < deadline) deadline = exam.close;
      sheet_(TAB.SESSIONS).appendRow([student.code, exam.id, now, deadline, JSON.stringify(plan), '{}', 'Devam', now,
        exam.rules ? now : '', REQ ? JSON.stringify([REQ.device || 'bilinmeyen']) : '', REQ && REQ.net ? JSON.stringify([REQ.net]) : '[]', 0]);
      log_('Sınava başladı', student, exam.id, 'Süre sonu: ' + fmtDate_(deadline));
      s = findSession_(student.code, exam.id);
    }
    const qmap = indexBy_(readQuestions_(), 'id');
    const files = latestFiles_(exam.id, student.code);
    const questions = s.plan.map((p, i) => {
      const q = qmap[p.id];
      if (!q) return { key: p.id, no: i + 1, type: TYPE.SHORT, text: '(Bu soru soru bankasından silinmiş.)', attachment: '', options: [] };
      return {
        key: q.id, no: i + 1, type: q.type, text: q.text, instructions: q.instructions, attachment: safeUrl_(q.attachment),
        types: q.type === TYPE.FILE ? q.fileTypes : [], file: q.type === TYPE.FILE && files[q.id] ? publicFile_(files[q.id]) : null,
        options: hasOptions_(q.type) ? p.o.filter(l => q.options[l]).map(l => ({ k: l, t: q.options[l] })) : [],
        pick: q.type === TYPE.MULTI && q.pick ? lettersOf_(q.correct).length : 0, partial: q.type === TYPE.MULTI && q.partial
      };
    });
    return {
      examId: exam.id, title: exam.title, desc: exam.desc,
      deadline: s.deadline.getTime(), serverNow: Date.now(),
      questions: questions, saved: s.saved
    };
  });
}

/** partial: answers yalnızca o sayfada değişen cevaplardır; kayıtlı olanlarla birleştirilir (iki cihaz birbirinin cevabını silmez). */
function apiSave(code, examId, answers, partial) {
  const student = findStudent_(code);
  return withLock_(() => {
    const s = findSession_(student.code, String(examId));
    if (!s || s.status !== 'Devam') throw new Error('Aktif bir sınav oturumu bulunamadı.');
    if (Date.now() > s.deadline.getTime() + GRACE_MS) throw new Error('Süre doldu.');
    access_(student, 'kayit');
    const clean = cleanAnswers_(partial ? Object.assign({}, s.saved, answers) : answers, s.plan);
    logAnswers_(student, String(examId), s, clean);
    const sh = sheet_(TAB.SESSIONS);
    sh.getRange(s.row, 6).setValue(JSON.stringify(clean));
    sh.getRange(s.row, 8).setValue(new Date());
    return { ok: true, savedAt: Date.now() };
  });
}

function apiSubmit(code, examId, answers, auto, partial) {
  const student = findStudent_(code);
  const exam = findExam_(examId);
  return withLock_(() => {
    const s = findSession_(student.code, exam.id);
    if (!s) throw new Error('Sınav oturumu bulunamadı.');
    if (s.status === 'Tamamlandı') return { ok: true };
    access_(student, 'kayit');
    const late = Date.now() > s.deadline.getTime() + GRACE_MS;
    const final = late ? s.saved : cleanAnswers_(partial ? Object.assign({}, s.saved, answers) : answers, s.plan);
    logAnswers_(student, exam.id, s, final);
    finalize_(s, student, exam, final, late || auto ? 'Süre doldu' : 'Öğrenci teslim etti');
    return { ok: true };
  });
}

/* ---------- Dosya teslimi (server.js, dosyayı diske yazmadan önce ve sonra çağırır) ---------- */

/** Yükleme başlamadan önceki denetim. Geçersizse hata verir. */
function uploadCheck_(code, examId, qid, origName) {
  const student = findStudent_(code);
  const exam = findExam_(examId);
  const s = findSession_(student.code, exam.id);
  if (!s || s.status !== 'Devam') throw new Error('Aktif bir sınav oturumu bulunamadı.');
  if (Date.now() > s.deadline.getTime() + GRACE_MS) throw new Error('Süre doldu. Yeni dosya yüklenemez.');
  access_(student, 'kayit');
  const p = s.plan.filter(x => x.id === String(qid))[0];
  const q = p && readQuestions_().filter(x => x.id === p.id)[0];
  if (!q || q.type !== TYPE.FILE) throw new Error('Bu soruya dosya yüklenmez.');
  const ext = extOf_(origName);
  if (q.fileTypes.indexOf(ext) < 0) throw new Error('Bu dosya türü kabul edilmiyor. İzin verilen türler: ' + q.fileTypes.join(', '));
  if (filesOf_(exam.id, student.code, q.id).length >= MAX_VERSIONS) throw new Error('Bu soruya en fazla ' + MAX_VERSIONS + ' kez dosya yüklenebilir.');
  return { ext: ext };
}

/**
 * Diske yazılmış dosyayı öğrenciyle ilişkilendirir ve adını verir.
 * f: {id, size, sha, orig, startedAt}. place(ad): dosyayı kalıcı yerine taşır. Dönen: {file, oldIds}
 */
function uploadCommit_(code, examId, qid, f, place) {
  const student = findStudent_(code);
  const exam = findExam_(examId);
  const s = findSession_(student.code, exam.id);
  if (!s) throw new Error('Sınav oturumu bulunamadı.');
  const now = Date.now(), end = s.deadline.getTime();
  // Süre bitmeden başlayan yükleme, bu arada sınav süre dolduğu için kapanmış olsa da kabul edilir.
  if (f.startedAt > end + GRACE_MS || now > end + GRACE_MS + UPLOAD_EXTRA_MS) throw new Error('Süre doldu. Dosya kabul edilmedi.');
  if (s.status !== 'Devam' && now <= end) throw new Error('Sınavı teslim ettiniz. Dosya değiştirilemez.');
  const p = s.plan.filter(x => x.id === String(qid))[0];
  if (!p) throw new Error('Soru bulunamadı.');
  const old = filesOf_(exam.id, student.code, p.id);
  const version = old.length + 1;
  const name = 'S' + pad_(p.n || s.plan.indexOf(p) + 1, 2) + '_' + slug_(student.name) + '_K' + pad_(student.no, 4) + '_v' + version + '.' + extOf_(f.orig);
  place(name);
  const row = [f.id, new Date(now), exam.id, student.code, student.no, student.name, p.id, p.n || s.plan.indexOf(p) + 1,
    version, name, String(f.orig).slice(0, 200), f.size, f.sha];
  sheet_(TAB.FILES).appendRow(row.map(safeText_));
  if (s.status !== 'Devam') refreshResult_(exam.id, student.code);
  return { file: publicFile_(latestFiles_(exam.id, student.code)[p.id]), oldIds: old.map(x => x.id) };
}

function readFiles_() {
  return rows_(TAB.FILES).filter(r => String(r[0]).trim()).map(r => ({
    id: String(r[0]), at: r[1], exam: String(r[2]), code: normCode_(r[3]), no: r[4], student: String(r[5]), qid: String(r[6]),
    qno: Number(r[7]) || 0, version: Number(r[8]) || 1, name: String(r[9]), orig: String(r[10]), size: Number(r[11]) || 0, sha: String(r[12])
  }));
}

function filesOf_(examId, code, qid) {
  return readFiles_().filter(f => f.exam === examId && f.code === code && f.qid === qid);
}

/** Öğrencinin her soru için geçerli (son) dosyası. */
function latestFiles_(examId, code) {
  const m = {};
  readFiles_().forEach(f => { if (f.exam === examId && f.code === code && (!m[f.qid] || f.version > m[f.qid].version)) m[f.qid] = f; });
  return m;
}

function publicFile_(f) {
  return { name: f.name, orig: f.orig, size: f.size, version: f.version, at: isDate_(f.at) ? fmtDate_(f.at) : String(f.at) };
}

function extOf_(name) {
  const m = String(name || '').trim().toLowerCase().match(/\.([a-z0-9]{1,10})$/);
  return m ? m[1] : '';
}

function pad_(n, len) {
  let s = String(n == null ? '' : n);
  while (s.length < len) s = '0' + s;
  return s;
}

/** Ayşe Yılmaz -> Ayse-Yilmaz */
function slug_(v) {
  const map = { ş: 's', Ş: 'S', ğ: 'g', Ğ: 'G', ü: 'u', Ü: 'U', ö: 'o', Ö: 'O', ç: 'c', Ç: 'C', ı: 'i', İ: 'I', â: 'a', î: 'i', û: 'u' };
  const t = String(v || '').replace(/[şŞğĞüÜöÖçÇıİâîû]/g, c => map[c]).normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return t || 'Ogrenci';
}

/* ------------------------------------------------------------------ */
/* Puanlama (saf fonksiyonlar)                                         */
/* ------------------------------------------------------------------ */

function normalize_(v) {
  return String(v == null ? '' : v)
    .replace(/[İIı]/g, 'i')
    .toLowerCase()
    .replace(/ş/g, 's').replace(/ğ/g, 'g').replace(/ü/g, 'u')
    .replace(/ö/g, 'o').replace(/ç/g, 'c').replace(/â/g, 'a').replace(/î/g, 'i').replace(/û/g, 'u')
    .replace(/\s+/g, '')
    .replace(/^[.,;:]+|[.,;:]+$/g, '');
}

/** **kalın** işaretlerini kaldırır; sonuç, kayıt ve karşılaştırmalarda düz metin kullanılır. */
function plain_(v) { return String(v == null ? '' : v).replace(/(^|[^\p{L}\p{N}_*\/])\*\*([^\s*]|[^\s*][^*\n]*[^\s*])\*\*/gu, '$1$2'); }

function letterOf_(v) {
  const m = String(v == null ? '' : v).trim().toUpperCase().match(/^([A-Z])(?![A-Z0-9ÇĞİÖŞÜ])/);
  return m ? m[1] : '';
}

function hasOptions_(type) { return type === TYPE.MC || type === TYPE.MULTI; }

/** "C, A" / "AC" / "A ve C" -> ['A', 'C']. Harf listesi değilse boş dizi. Bitişik yazım yalnızca A-E için geçerlidir. */
function lettersOf_(v) {
  const s = String(v == null ? '' : v).replace(/\sve\s/gi, ',').trim().toUpperCase();
  const parts = /^[A-E]+$/.test(s) ? s.split('') : s.split(/[\s,;.\/|+&)-]+/).filter(Boolean);
  return parts.every(p => LETTERS.indexOf(p) >= 0) ? LETTERS.filter(l => parts.indexOf(l) >= 0) : [];
}

/** Çoklu seçimde doğru cevap: harfler ("A,C") ya da şıkların kendisi ("21 | 443"). Sonuç "A,C" biçimindedir. */
function multiCorrect_(correct, options) {
  let ls = lettersOf_(correct);
  if (!ls.length) {
    const find = sep => String(correct).split(sep).map(x => normalize_(plain_(x))).filter(Boolean)
      .map(p => LETTERS[(options || []).findIndex(o => o && normalize_(plain_(o)) === p)]);
    const hit = [/[|\n]/, /[|\n;,]/].map(find).filter(a => a.length && a.every(Boolean))[0];
    if (hit) ls = LETTERS.filter(l => hit.indexOf(l) >= 0);
  }
  return ls.length ? ls.join(',') : correct;
}

function tfOf_(v) {
  const n = normalize_(v);
  if (!n) return '';
  if (/^(d|t|true|evet)/.test(n)) return 'D';
  if (/^(y|f|false|hayir)/.test(n)) return 'Y';
  return '';
}

function sameShort_(answer, expected) {
  const raw = String(answer == null ? '' : answer).trim();
  const exp = String(expected == null ? '' : expected).trim();
  if (!raw || !exp) return false;
  if (/^re:/i.test(exp)) {
    try { return new RegExp(exp.slice(3).trim(), 'i').test(raw); } catch (e) { return false; }
  }
  const num = /^-?\d+([.,]\d+)?$/;
  if (num.test(raw) && num.test(exp)) return parseFloat(raw.replace(',', '.')) === parseFloat(exp.replace(',', '.'));
  return normalize_(raw) === normalize_(exp);
}

/**
 * Kabul edilen cevaplar: doğru cevap ve | ile ayrılmış alternatifler.
 * "re:" ile başlayan düzenli ifade, içinde | bulunabileceği için listenin sonuna yazılır
 * ve satırın geri kalanının tamamı ifade olarak alınır.
 */
function acceptedAnswers_(q) {
  const list = [q.correct];
  let alt = String(q.alternatives || '');
  const m = alt.match(/(^|\|)\s*re:/i);
  if (m) {
    const at = m.index + m[1].length;
    list.push(alt.slice(at).trim());
    alt = alt.slice(0, m.index);
  }
  return list.concat(alt.split('|')).map(s => String(s).trim()).filter(Boolean);
}

/**
 * Çoklu seçimde kazanılan pay (0-1). Kısmi puan kapalıysa yalnızca tam eşleşme 1 alır.
 * Kısmi puan açıkken: seçilecek sayı söylenmişse her doğru şık payını alır, yanlış puan götürmez (fazla seçim zaten yapılamaz);
 * sayı söylenmemişse ya da sınır aşılmışsa her yanlış bir doğruyu götürür, yoksa bütün şıkları işaretleyen tam puan alırdı.
 */
function multiShare_(q, answer) {
  const right = lettersOf_(q.correct), given = lettersOf_(answer);
  if (!right.length || !given.length) return 0;
  const hit = given.filter(l => right.indexOf(l) >= 0).length, miss = given.length - hit;
  if (hit === right.length && !miss) return 1;
  if (!q.partial) return 0;
  return Math.max(0, hit - (q.pick && given.length <= right.length ? 0 : miss)) / right.length;
}

/** q: {type, correct, alternatives, points}. Dönen: {status: 'dogru'|'kismen'|'yanlis'|'bos', points} */
function grade_(q, answer) {
  const empty = answer == null || String(answer).trim() === '';
  if (empty) return { status: 'bos', points: 0 };
  let ok = false;
  if (q.type === TYPE.MC) ok = letterOf_(answer) !== '' && letterOf_(answer) === letterOf_(q.correct);
  else if (q.type === TYPE.MULTI) {
    const share = multiShare_(q, answer);
    if (share > 0 && share < 1) return { status: 'kismen', points: Math.round(q.points * share * 100) / 100 };
    ok = share === 1;
  } else if (q.type === TYPE.TF) ok = tfOf_(answer) !== '' && tfOf_(answer) === tfOf_(q.correct);
  else {
    ok = acceptedAnswers_(q).some(c => sameShort_(answer, c));
  }
  return { status: ok ? 'dogru' : 'yanlis', points: ok ? q.points : 0 };
}

/** Bir soru sekmesinin satırlarını kontrol eder. rows: başlık hariç ham satırlar. */
function validateQuestionRows_(tabName, rows) {
  const problems = [];
  const seen = {};
  rows.forEach((r, i) => {
    const line = tabName + ' satır ' + (i + 2) + ': ';
    const id = String(r[0] || '').trim();
    const type = String(r[1] || '').trim();
    const text = String(r[2] || '').trim();
    if (!id && !type && !text) return;
    if (!id) problems.push(line + 'Soru ID boş.');
    else if (seen[id]) problems.push(line + id + ' kimliği satır ' + seen[id] + ' ile aynı.');
    else seen[id] = i + 2;
    if ([TYPE.MC, TYPE.MULTI, TYPE.TF, TYPE.SHORT, TYPE.FILE].indexOf(type) < 0) problems.push(line + 'Tip geçersiz: "' + type + '".');
    if (!text) problems.push(line + 'Soru metni boş.');
    const correct = String(r[9] == null ? '' : r[9]).trim();
    if (!correct && type !== TYPE.FILE) problems.push(line + 'Doğru cevap boş.');
    if (hasOptions_(type)) {
      const filled = LETTERS.filter((l, k) => optionCells_(r)[k]);
      if (filled.length < 2) problems.push(line + type + ' sorusunda en az 2 şık olmalı.');
      const right = lettersOf_(correct);
      if (type === TYPE.MULTI) {
        if (correct && (!right.length || right.some(l => filled.indexOf(l) < 0))) problems.push(line + 'Doğru cevap "' + correct + '" dolu şıkların harflerinden oluşmalı (örnek: A,C).');
      } else if (right.length > 1) problems.push(line + 'Birden fazla doğru şık için tipi "' + TYPE.MULTI + '" yapın.');
      else if (correct && filled.indexOf(letterOf_(correct)) < 0) problems.push(line + 'Doğru cevap "' + correct + '" dolu bir şıkkın harfi değil.');
    }
    if (type === TYPE.TF && correct && !tfOf_(correct)) problems.push(line + 'Doğru/Yanlış sorusunda doğru cevap D ya da Y olmalı.');
    if (r[3] && !safeUrl_(r[3])) problems.push(line + 'Ek dosya linki http(s) ile başlamalı.');
    const p = Number(r[11]);
    if (r[11] !== '' && r[11] != null && !(p > 0)) problems.push(line + 'Puan pozitif bir sayı olmalı.');
  });
  return problems;
}

/* ------------------------------------------------------------------ */
/* Sınavı bitirme ve kayıt                                             */
/* ------------------------------------------------------------------ */

function finalize_(s, student, exam, answers, how) {
  const now = new Date();
  const qmap = indexBy_(readQuestions_(), 'id');
  const rows = [];
  s.plan.forEach(p => {
    const q = qmap[p.id];
    if (!q) return;
    if (q.type === TYPE.FILE) {   // elle değerlendirilir; refreshResult_ doldurur
      rows.push([now, exam.id, student.code, TAB.QUESTIONS, q.id, '', FILE_MARK, '', 0, q.points]);
      return;
    }
    const a = answers[p.id];
    const g = grade_(q, a);
    rows.push([now, exam.id, student.code, TAB.QUESTIONS, q.id, displayAnswer_(q, a), displayAnswer_(q, q.correct),
      g.status === 'dogru' ? 1 : g.status === 'kismen' ? 0.5 : 0, g.points, q.points]);
  });
  if (rows.length) {
    const ans = sheet_(TAB.ANSWERS);
    ans.getRange(ans.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows.map(r => r.map(safeText_)));
  }
  const res = sheet_(TAB.RESULTS);
  const minutes = Math.round((Math.min(now, s.deadline) - s.start) / 6000) / 10;
  res.getRange(res.getLastRow() + 1, 1, 1, 13).setValues([[now, exam.id, student.code, safeText_(student.name), 0,
    rows.reduce((a, r) => a + r[9], 0), '', 0, 0, 0, minutes, how, 0]]);
  const ses = sheet_(TAB.SESSIONS);
  ses.getRange(s.row, 6, 1, 3).setValues([[JSON.stringify(answers || {}), 'Tamamlandı', now]]);
  refreshResult_(exam.id, student.code);
  log_('Teslim', student, exam.id, how, false, how === 'Süre doldu');
}

/**
 * Sonuç satırını cevaplardan, teslim edilen dosyalardan ve eğitmen puanlarından yeniden hesaplar.
 * Otomatik puanlanan soruların teslim anındaki puanı değişmez.
 */
function refreshResult_(examId, code) {
  const res = sheet_(TAB.RESULTS);
  const all = res.getDataRange().getValues();
  let r = -1;
  for (let i = all.length - 1; i > 0; i--) if (String(all[i][1]) === examId && normCode_(all[i][2]) === code) { r = i + 1; break; }
  if (r < 0) return;
  const files = latestFiles_(examId, code), grades = gradesOf_(examId, code);
  const ans = sheet_(TAB.ANSWERS);
  let score = 0, right = 0, partial = 0, wrong = 0, blank = 0, pending = 0;
  ans.getDataRange().getValues().forEach((a, i) => {
    if (i === 0 || String(a[1]) !== examId || normCode_(a[2]) !== code) return;
    if (String(a[6]) === FILE_MARK) {
      const f = files[String(a[4])], g = grades[String(a[4])];
      const pts = g ? g.points : 0;
      ans.getRange(i + 1, 6).setValue(f ? f.name : '');
      ans.getRange(i + 1, 9).setValue(pts);
      score += pts;
      if (!g) { if (f) pending++; else blank++; }
      return;
    }
    score += Number(a[8]) || 0;
    if (Number(a[7]) === 1) right++; else if (Number(a[7]) > 0) partial++; else if (String(a[5]).trim() === '') blank++; else wrong++;
  });
  res.getRange(r, 5).setValue(Math.round(score * 100) / 100);
  res.getRange(r, 8, 1, 3).setValues([[right, wrong, blank]]);
  res.getRange(r, 13, 1, 2).setValues([[pending, partial]]);
  res.getRange(r, 7).setFormula('=IFERROR(E' + r + '/F' + r + ')');
}

function gradesOf_(examId, code) {
  const m = {};
  rows_(TAB.GRADES).forEach(r => {
    if (String(r[0]) === examId && normCode_(r[1]) === code) m[String(r[2])] = { points: Number(r[3]) || 0, note: String(r[4] || ''), by: String(r[5] || '') };
  });
  return m;
}

/** Süresi dolmuş ama öğrencinin sayfası kapandığı için açık kalmış oturumları teslim eder. */
function finalizeExpired_() {
  const exams = indexBy_(readExams_(), 'id'), now = Date.now();
  rows_(TAB.SESSIONS).forEach(r => {
    if (String(r[6]).trim() !== 'Devam' || now <= new Date(r[3]).getTime() + GRACE_MS) return;
    const exam = exams[String(r[1]).trim()], code = normCode_(r[0]);
    if (!exam) return;
    let student;
    try { student = findStudent_(code); } catch (e) { student = { code: code, name: code, no: 0 }; }
    const s = findSession_(code, exam.id);
    if (s && s.status === 'Devam') finalize_(s, student, exam, s.saved, 'Süre doldu');
  });
}

function displayAnswer_(q, a) {
  if (a == null || String(a).trim() === '') return '';
  if (q.type === TYPE.MC) {
    const l = letterOf_(a);
    return l ? l + ') ' + plain_(q.options[l]) : String(a);
  }
  if (q.type === TYPE.MULTI) {
    const ls = lettersOf_(a);
    return ls.length ? ls.map(l => l + ') ' + plain_(q.options[l])).join(' | ') : String(a);
  }
  if (q.type === TYPE.TF) return tfOf_(a) === 'D' ? 'Doğru' : tfOf_(a) === 'Y' ? 'Yanlış' : String(a);
  return String(a);
}

function cleanAnswers_(answers, plan) {
  const out = {};
  const ids = {};
  plan.forEach(p => { ids[p.id] = true; });
  Object.keys(answers || {}).forEach(k => {
    if (!ids[k]) return;
    const v = answers[k];
    if (v == null) return;
    const t = String(v).slice(0, MAX_ANSWER_LEN);
    if (t.trim() !== '') out[k] = t;
  });
  return out;
}

/* ------------------------------------------------------------------ */
/* Tablo okuma                                                         */
/* ------------------------------------------------------------------ */

function ss_() {
  return SHEET_ID ? SpreadsheetApp.openById(SHEET_ID) : SpreadsheetApp.getActiveSpreadsheet();
}

function sheet_(name) {
  const sh = ss_().getSheetByName(name);
  if (!sh) throw new Error('"' + name + '" sekmesi bulunamadı.');
  return sh;
}

function rows_(name) {
  const v = sheet_(name).getDataRange().getValues();
  return v.slice(1);
}

function readExams_() {
  return rows_(TAB.EXAMS).filter(r => String(r[0]).trim()).map(r => ({
    id: String(r[0]).trim(),
    title: String(r[1] || r[0]).trim(),
    minutes: Number(r[3]) > 0 ? Number(r[3]) : 30,
    count: Number(r[4]) > 0 ? Math.floor(Number(r[4])) : 0,
    open: isDate_(r[5]) ? r[5] : null,
    close: isDate_(r[6]) ? r[6] : null,
    active: r[7] === true,
    shuffleQ: r[8] === true,
    shuffleO: r[9] === true,
    desc: String(r[10] || ''),
    questions: parseList_(r[11]),
    teachers: splitTabs_(r[12]).map(normCode_),
    rules: String(r[13] || '').trim()
  }));
}

function findExam_(examId) {
  const e = readExams_().filter(x => x.id === String(examId).trim())[0];
  if (!e || !e.active) throw new Error('Sınav bulunamadı ya da aktif değil.');
  return e;
}

function parseList_(v) {
  try { const a = JSON.parse(String(v || '[]')); return Array.isArray(a) ? a.map(String) : []; } catch (e) { return []; }
}

function readQuestions_() {
  return rows_(TAB.QUESTIONS).filter(r => String(r[0]).trim()).map(r => questionFromRow_(r));
}

/** Sınava eklenen sorular, sınavdaki sırasıyla; no: sınavdaki soru numarası. */
function examQuestions_(exam) {
  const m = indexBy_(readQuestions_(), 'id');
  return exam.questions.filter(id => m[id]).map((id, i) => Object.assign({}, m[id], { no: i + 1 }));
}

function examCount_(exam) {
  const n = examQuestions_(exam).filter(q => q.active).length;
  return exam.count ? Math.min(exam.count, n) : n;
}

/** Şık metinleri: ilk beşi kendi sütununda, sonrakiler "Ek Şıklar" sütununda JSON dizisi olarak durur. */
function optionCells_(r) {
  let more = [];
  try { more = JSON.parse(r[17] || '[]'); } catch (e) {}
  return r.slice(4, 9).concat(more).map(v => String(v == null ? '' : v).trim());
}

function questionFromRow_(r) {
  const options = {};
  const letters = [];
  const cells = optionCells_(r);
  LETTERS.forEach((l, k) => {
    const t = cells[k];
    if (t) { options[l] = t; letters.push(l); }
  });
  return {
    id: String(r[0]).trim(),
    type: String(r[1]).trim(),
    text: String(r[2] == null ? '' : r[2]),
    attachment: String(r[3] || '').trim(),
    options: options,
    letters: letters,
    correct: String(r[9] == null ? '' : r[9]).trim(),
    alternatives: String(r[10] == null ? '' : r[10]),
    points: Number(r[11]) > 0 ? Number(r[11]) : 1,
    topic: String(r[12] == null ? '' : r[12]).trim(),
    active: r[13] === true,
    instructions: String(r[14] == null ? '' : r[14]),
    fileTypes: typeList_(r[15]),
    owners: splitTabs_(r[16]).map(normCode_),
    pick: r[18] === true,   // öğrenciye kaç şık seçeceği söylenir
    partial: r[19] === true   // çoklu seçimde kısmi puan
  };
}

function typeList_(v) {
  const l = String(v || '').toLowerCase().split(/[\s,;]+/).map(x => x.replace(/^\*?\./, '')).filter(x => /^[a-z0-9]{1,10}$/.test(x));
  return l.length ? l.filter((x, i) => l.indexOf(x) === i) : DEFAULT_TYPES.split(', ');
}

function findStudent_(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) throw new Error('Giriş kodunu girin.');
  const r = rows_(TAB.STUDENTS).filter(x => String(x[0]).trim().toUpperCase() === c)[0];
  if (!r) throw new Error('Bu giriş kodu bulunamadı. Kodu kontrol edip tekrar deneyin.');
  return { code: c, name: String(r[1] || '').trim() || c, no: Number(r[4]) || 0 };
}

function findSession_(code, examId) {
  const v = rows_(TAB.SESSIONS);
  for (let i = v.length - 1; i >= 0; i--) {
    const r = v[i];
    if (String(r[0]).trim().toUpperCase() === code && String(r[1]).trim() === examId) {
      let plan = [], saved = {};
      try { plan = JSON.parse(r[4] || '[]'); } catch (e) {}
      try { saved = JSON.parse(r[5] || '{}'); } catch (e) {}
      return {
        row: i + 2, start: new Date(r[2]), deadline: new Date(r[3]),
        plan: plan, saved: saved, status: String(r[6]).trim()
      };
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Yönetim                                                             */
/* ------------------------------------------------------------------ */

/** Sonu _ ile biten fonksiyonlar web sayfasından çağrılamaz. */
/* ------------------------------------------------------------------ */
/* Yönetim paneli (Panel.html bu fonksiyonları çağırır)               */
/* ------------------------------------------------------------------ */

function tApiLogin(code) {
  const t = findTeacher_(code);
  return { code: t.code, name: t.name, admin: t.admin };
}

/* ---------- Kişi yönetimi (yalnızca yönetici) ---------- */

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function aApiPeople(code) {
  assertAdmin_(code);
  const students = peopleRows_(TAB.STUDENTS, 5).map(p => ({ code: p.code, name: p.name, email: p.c, note: p.d, no: Number(p.e) || 0 }));
  const exams = readExams_();
  const teachers = peopleRows_(TAB.TEACHERS, 5).map(p => ({ code: p.code, name: p.name, role: p.c || 'Eğitmen', note: p.e,
    exams: exams.filter(x => x.teachers.indexOf(p.code) >= 0).map(x => x.id) }));
  return { students: students, teachers: teachers };
}

/** list: [{name, email, note, code?}] Kod boşsa üretilir. */
function aApiAddStudents(code, list) {
  assertAdmin_(code);
  if (!Array.isArray(list) || !list.length) throw new Error('Eklenecek öğrenci yok.');
  if (list.length > 2000) throw new Error('Tek seferde en fazla 2000 öğrenci eklenebilir.');
  return withLock_(() => {
    const existing = peopleRows_(TAB.STUDENTS, 5);
    const used = {};
    existing.forEach(p => { if (p.code) used[p.code] = true; });
    const staff = {};
    peopleRows_(TAB.TEACHERS, 5).forEach(p => { if (p.code) staff[p.code] = used[p.code] = true; });
    const emails = {};
    existing.forEach(p => { if (p.c) emails[String(p.c).trim().toLowerCase()] = true; });
    const added = [], skipped = [];
    list.forEach((s, i) => {
      const name = String(s.name || '').trim().replace(/\s+/g, ' ');
      const email = String(s.email || '').trim();
      const note = String(s.note || '').trim();
      let c = normCode_(s.code);
      const line = (i + 1) + '. satır' + (name ? ' (' + name + ')' : '') + ': ';
      if (!name) { skipped.push(line + 'ad soyad boş'); return; }
      if (email && emails[email.toLowerCase()]) { skipped.push(line + email + ' zaten kayıtlı'); return; }
      if (c && !/^[A-Z0-9-]{3,20}$/.test(c)) { skipped.push(line + 'kod geçersiz (' + s.code + '). Yalnızca harf, rakam ve - kullanılabilir'); return; }
      if (c && staff[c]) { skipped.push(line + c + ' kodu bir eğitmen ya da yöneticiye ait'); return; }
      if (c && used[c]) { skipped.push(line + c + ' kodu başka bir öğrencide'); return; }
      if (!c) c = uniqueCode_(used, 6);
      used[c] = true;
      if (email) emails[email.toLowerCase()] = true;
      added.push({ code: c, name: name, email: email, note: note });
    });
    if (added.length) {
      const sh = sheet_(TAB.STUDENTS);
      const at = lastPersonRow_(sh, 5) + 1;
      // Kayıt numarası bir kez verilir, öğrenci silinse de başkasına geçmez. Dosya adlarında giriş kodu yerine kullanılır.
      const props = PropertiesService.getScriptProperties();
      let no = existing.reduce((m, p) => Math.max(m, Number(p.e) || 0), Number(props.getProperty('SON_KAYIT_NO')) || 0);
      sh.getRange(at, 1, added.length, 5).setValues(added.map(a => [a.code, safeText_(a.name), safeText_(a.email), safeText_(a.note), a.no = ++no]));
      props.setProperty('SON_KAYIT_NO', String(no));
    }
    return { added: added, skipped: skipped };
  });
}

function aApiUpdateStudent(code, studentCode, s) {
  assertAdmin_(code);
  const name = String(s.name || '').trim();
  if (!name) throw new Error('Ad soyad boş olamaz.');
  return withLock_(() => {
    const sh = sheet_(TAB.STUDENTS);
    const at = personRow_(sh, studentCode, 5);
    sh.getRange(at, 2, 1, 3).setValues([[safeText_(name), safeText_(String(s.email || '').trim()), safeText_(String(s.note || '').trim())]]);
    return { ok: true };
  });
}

function aApiDeleteStudent(code, studentCode) {
  assertAdmin_(code);
  return withLock_(() => {
    const sh = sheet_(TAB.STUDENTS);
    const at = personRow_(sh, studentCode, 5);
    sh.getRange(at, 1, 1, 5).deleteCells(SpreadsheetApp.Dimension.ROWS);
    return { ok: true };
  });
}

function aApiNewStudentCode(code, studentCode) {
  assertAdmin_(code);
  return withLock_(() => {
    const sh = sheet_(TAB.STUDENTS);
    const at = personRow_(sh, studentCode, 5);
    const used = {};
    peopleRows_(TAB.STUDENTS, 5).concat(peopleRows_(TAB.TEACHERS, 5)).forEach(p => { used[p.code] = true; });
    const c = uniqueCode_(used, 6);
    sh.getRange(at, 1).setValue(c);
    return { code: c };
  });
}

function aApiSaveTeacher(code, t, isNew) {
  const me = assertAdmin_(code);
  const name = String(t.name || '').trim();
  if (!name) throw new Error('Ad soyad boş olamaz.');
  const role = t.role === 'Yönetici' ? 'Yönetici' : 'Eğitmen';
  const note = safeText_(String(t.note || '').trim());
  return withLock_(() => {
    const sh = sheet_(TAB.TEACHERS);
    if (isNew) {
      const used = {};
      peopleRows_(TAB.TEACHERS, 5).concat(peopleRows_(TAB.STUDENTS, 5)).forEach(p => { used[p.code] = true; });
      const c = uniqueCode_(used, 8);
      sh.getRange(lastPersonRow_(sh, 5) + 1, 1, 1, 5).setValues([[c, safeText_(name), role, '', note]]);
      return { code: c };
    }
    const tc = normCode_(t.code);
    if (tc === me.code && role !== 'Yönetici') throw new Error('Kendi yönetici yetkinizi kaldıramazsınız.');
    sh.getRange(personRow_(sh, tc, 5), 2, 1, 4).setValues([[safeText_(name), role, '', note]]);
    return { code: tc };
  });
}

function aApiDeleteTeacher(code, teacherCode) {
  const me = assertAdmin_(code);
  const tc = normCode_(teacherCode);
  if (tc === me.code) throw new Error('Kendi hesabınızı silemezsiniz.');
  return withLock_(() => {
    const sh = sheet_(TAB.TEACHERS);
    sh.getRange(personRow_(sh, tc, 5), 1, 1, 5).deleteCells(SpreadsheetApp.Dimension.ROWS);
    return { ok: true };
  });
}

/* ---------- Genel bakış ve notlar (yalnızca yönetici) ---------- */

function aApiOverview(code) {
  assertAdmin_(code);
  finalizeExpired_();
  const exams = readExams_(), known = indexBy_(exams, 'id');
  const results = rows_(TAB.RESULTS).filter(r => String(r[1]).trim() && String(r[2]).trim()).map(r => Object.assign(resultRow_(r), { t: isDate_(r[0]) ? r[0].getTime() : 0 }));
  const people = {}, order = [];
  peopleRows_(TAB.STUDENTS, 5).forEach(p => {
    people[p.code] = { code: p.code, name: p.name, email: p.c, note: p.d, no: Number(p.e) || 0, listed: true, grades: {} }; order.push(p.code);
  });
  results.sort((a, b) => a.t - b.t).forEach(r => {
    let p = people[r.code];
    if (!p) { p = people[r.code] = { code: r.code, name: r.name, email: '', note: '', no: 0, listed: false, grades: {} }; order.push(r.code); }
    if (known[r.exam]) p.grades[r.exam] = { pct: r.pct, score: r.score, total: r.total, pending: r.pending, at: r.at };
  });
  return {
    exams: exams.map(e => ({ id: e.id, title: e.title })),
    students: order.map(c => people[c]),
    results: results.reverse().map(r => { delete r.t; return r; }),
    questions: questionStats_(null)
  };
}

function resultRow_(r) {
  const score = Number(r[4]) || 0, total = Number(r[5]) || 0;
  return { at: isDate_(r[0]) ? fmtDate_(r[0]) : String(r[0]), exam: String(r[1]).trim(), code: normCode_(r[2]), name: String(r[3] || '').trim(),
    score: score, total: total, pct: total ? Math.round(score / total * 1000) / 10 : 0, right: Number(r[7]) || 0, wrong: Number(r[8]) || 0,
    blank: Number(r[9]) || 0, minutes: Number(r[10]) || 0, how: String(r[11] || ''), pending: Number(r[12]) || 0, partial: Number(r[13]) || 0 };
}

/** Otomatik puanlanan soruların başarı oranları. exams: {sınavKodu: ...} ya da null (tümü). */
function questionStats_(exams) {
  const text = {}, stats = {};
  readQuestions_().forEach(q => { if (q.type !== TYPE.FILE) text[q.id] = plain_(q.text); });
  rows_(TAB.ANSWERS).forEach(r => {
    const id = String(r[4]).trim();
    if (!text[id] || (exams && !exams[String(r[1]).trim()])) return;   // silinmiş soruların eski cevapları gösterilmez
    const s = stats[id] || (stats[id] = { id: id, text: text[id], n: 0, right: 0, partial: 0, share: 0 });
    const full = Number(r[7]) === 1, half = !full && Number(r[7]) > 0;
    s.n++; if (full) s.right++; if (half) s.partial++;
    s.share += full ? 1 : half && Number(r[9]) > 0 ? Number(r[8]) / Number(r[9]) : 0;   // başarı: kazanılan puan payı
  });
  return Object.keys(stats).map(k => Object.assign(stats[k], { rate: Math.round(stats[k].share / stats[k].n * 1000) / 10 })).sort((a, b) => a.rate - b.rate || b.n - a.n);
}

function splitTabs_(v) {
  return String(v || '').split(/[,;]/).map(s => s.trim()).filter(Boolean);
}

function assertAdmin_(code) {
  const t = findTeacher_(code);
  if (!t.admin) throw new Error('Bu işlem için yönetici yetkisi gerekiyor.');
  return t;
}

function normCode_(c) {
  return String(c == null ? '' : c).trim().toUpperCase().replace(/\s+/g, '');
}

function uniqueCode_(used, len) {
  let c;
  do {
    c = '';
    for (let k = 0; k < len; k++) c += CODE_CHARS.charAt(Math.floor(Math.random() * CODE_CHARS.length));
  } while (used[c]);
  used[c] = true;
  return c;
}

/** Kişi sekmesindeki dolu satırlar (başlık hariç). Öğrenciler: A-D, Eğitmenler: A-E. */
function peopleRows_(tabName, ncols) {
  ncols = ncols || 4;
  const sh = sheet_(tabName);
  const n = sh.getLastRow();
  if (n < 2) return [];
  return sh.getRange(2, 1, n - 1, ncols).getValues()
    .map((r, i) => ({ row: i + 2, code: normCode_(r[0]), name: String(r[1] || '').trim(),
      c: String(r[2] == null ? '' : r[2]).trim(), d: String(r[3] == null ? '' : r[3]).trim(), e: String(r[4] == null ? '' : r[4]).trim() }))
    .filter(p => p.code || p.name);
}

function lastPersonRow_(sh, ncols) {
  const n = sh.getLastRow();
  if (n < 2) return 1;
  return lastFilledRow_(sh.getRange(1, 1, n, ncols || 4).getValues());
}

function personRow_(sh, c, ncols) {
  const want = normCode_(c);
  const p = peopleRows_(sh.getName(), ncols).filter(x => x.code === want)[0];
  if (!p) throw new Error(want + ' kodlu kişi bulunamadı. Sayfayı yenileyin.');
  return p.row;
}

function safeText_(v) {
  return typeof v === 'string' && /^[=+@]/.test(v) ? "'" + v : v;
}

/* ---------- Sorular ---------- */

/** examId doluysa sınavın soruları sırasıyla, boşsa kişinin görebildiği bütün sorular. */
function tApiQuestions(code, examId) {
  const t = findTeacher_(code);
  const exams = readExams_();
  const list = examId ? examQuestions_(examFor_(t, examId)) : visibleQuestions_(t);
  return list.map(q => ({
    id: q.id, no: q.no || 0, type: q.type, text: q.text, attachment: q.attachment,
    options: LETTERS.slice(0, Math.max(5, LETTERS.indexOf(q.letters[q.letters.length - 1]) + 1)).map(l => q.options[l] || ''), pick: q.pick, partial: q.partial,
    correct: q.correct, alternatives: q.alternatives, points: q.points,
    topic: q.topic, active: q.active, instructions: q.instructions, fileTypes: q.type === TYPE.FILE ? q.fileTypes.join(', ') : '',
    exams: exams.filter(e => e.questions.indexOf(q.id) >= 0).map(e => e.id)
  }));
}

function visibleQuestions_(t) {
  const all = readQuestions_();
  if (t.admin) return all;
  const mine = {};
  readExams_().filter(e => canExam_(t, e)).forEach(e => e.questions.forEach(id => { mine[id] = true; }));
  return all.filter(q => mine[q.id] || q.owners.indexOf(t.code) >= 0);
}

function assertQuestion_(t, id) {
  if (!visibleQuestions_(t).some(q => q.id === String(id).trim())) throw new Error(id + ' kimlikli soru bulunamadı ya da yetkiniz yok.');
}

function questionRow_(q, id, type, correct, active, owners) {
  const opts = (q.options || []).slice(0, LETTERS.length).map(o => String(o == null ? '' : o).trim());
  while (opts.length < 5) opts.push('');
  const file = type === TYPE.FILE, more = hasOptions_(type) ? opts.slice(5) : [];
  while (more.length && !more[more.length - 1]) more.pop();
  return [id, type, String(q.text || '').trim(), String(q.attachment || '').trim()].concat(file ? ['', '', '', '', ''] : opts.slice(0, 5))
    .concat([file ? '' : correct, file ? '' : String(q.alternatives || '').trim(), Number(q.points) > 0 ? Number(q.points) : 1,
      String(q.topic || '').trim(), active, String(q.instructions || '').trim(), file ? typeList_(q.fileTypes).join(', ') : '', owners,
      more.length ? JSON.stringify(more) : '', type === TYPE.MULTI && !!q.pick, type === TYPE.MULTI && !!q.partial]);
}

/** Yeni soru, examId doluysa o sınavın sonuna da eklenir. */
function tApiSaveQuestion(code, examId, q) {
  const t = findTeacher_(code);
  if (examId) examFor_(t, examId);
  return withLock_(() => {
    const sh = sheet_(TAB.QUESTIONS);
    const values = sh.getDataRange().getValues();
    let id = String(q.id || '').trim();
    let at = -1;
    if (id) for (let i = 1; i < values.length; i++) if (String(values[i][0]).trim() === id) { at = i + 1; break; }
    if (at > 0 && q.isNew) throw new Error(id + ' kimlikli bir soru zaten var. Başka bir ID yazın ya da boş bırakın.');
    if (at < 0 && !q.isNew) throw new Error(id + ' kimlikli soru bulunamadı. Sayfayı yenileyin.');
    if (at > 0) assertQuestion_(t, id);
    if (at > 0 && String(values[at - 1][1]).trim() !== String(q.type) && readFiles_().some(f => f.qid === id))
      throw new Error('Bu soruya dosya teslim edilmiş; tipi değiştirilemez.');
    if (!id) id = nextQuestionId_(values.slice(1).map(r => String(r[0]).trim()));
    const owners = at > 0 ? String(values[at - 1][16] || '') : t.code;
    let correct = String(q.correct == null ? '' : q.correct).trim();
    if (q.type === TYPE.MULTI) correct = multiCorrect_(correct, q.options);
    const row = questionRow_(q, id, String(q.type || ''), correct, q.active !== false, owners);
    const problems = validateQuestionRows_(TAB.QUESTIONS, [row]).map(p => p.replace(/^.*?satır \d+: /, ''));
    if (problems.length) throw new Error(problems.join(' '));
    const isNew = at < 0;
    if (isNew) at = lastFilledRow_(values) + 1;
    sh.getRange(at, 1, 1, 20).setValues([row.map(safeText_)]);
    if (isNew && examId) addToExam_(examId, [id]);
    return { id: id };
  });
}

/**
 * Toplu soru içe aktarma. Geçersiz satırlar atlanır ve nedeni döner; ID boşsa otomatik verilir.
 */
function tApiImportQuestions(code, examId, rows) {
  const t = findTeacher_(code);
  if (examId) examFor_(t, examId);
  if (!Array.isArray(rows) || !rows.length) throw new Error('İçe aktarılacak soru yok.');
  if (rows.length > 1000) throw new Error('Tek seferde en fazla 1000 soru aktarılabilir.');
  return withLock_(() => {
    const sh = sheet_(TAB.QUESTIONS);
    const values = sh.getDataRange().getValues();
    const used = {};
    values.slice(1).forEach(r => { if (String(r[0]).trim()) used[String(r[0]).trim()] = true; });
    const out = [], added = [], skipped = [];
    rows.forEach((q, i) => {
      const line = (i + 1) + '. satır: ';
      const type = normType_(q.type);
      if (!type) { skipped.push(line + 'tip anlaşılamadı ("' + (q.type || '') + '")'); return; }
      let id = String(q.id || '').trim();
      if (id && used[id]) { skipped.push(line + id + ' kimlikli soru zaten var'); return; }
      if (!id) id = nextQuestionId_(Object.keys(used));
      let correct = String(q.correct == null ? '' : q.correct).trim();
      if (type === TYPE.MC && correct.length > 1 && !/^[A-Za-z]\W*$/.test(correct)) {
        const k = (q.options || []).findIndex(o => o && normalize_(plain_(o)) === normalize_(plain_(correct)));
        if (k >= 0) correct = LETTERS[k];
      }
      if (type === TYPE.MULTI) {
        correct = multiCorrect_(correct, q.options);
        const n = parseInt(q.pick, 10), k = lettersOf_(correct).length;
        if (n > 0 && k && n !== k) { skipped.push(line + 'seçilecek şık sayısı ' + n + ' ama ' + k + ' doğru şık yazılmış.'); return; }
        q = Object.assign({}, q, { pick: n > 0 || parseBool_(q.pick, false), partial: parseBool_(q.partial, false) });
      }
      if (type === TYPE.TF && tfOf_(correct)) correct = tfOf_(correct);
      const row = questionRow_(q, id, type, correct, parseBool_(q.active, true), t.code);
      const problems = validateQuestionRows_(TAB.QUESTIONS, [row]).map(p => p.replace(/^.*?satır \d+: /, ''));
      if (problems.length) { skipped.push(line + problems.join(' ')); return; }
      used[id] = true;
      out.push(row.map(v => safeText_(v)));
      added.push(id);
    });
    if (out.length) sh.getRange(lastFilledRow_(values) + 1, 1, out.length, 20).setValues(out);
    if (examId) addToExam_(examId, added);
    return { added: added, skipped: skipped };
  });
}

function normType_(t) {
  const n = normalize_(t).replace(/[^a-z]/g, '');
  if (!n) return '';
  if (/^(coklu|cok(dogru|secim)|cds|birdenfazla|multi(select|answer))/.test(n)) return TYPE.MULTI;
  if (/^(cs|coktan|mc|multiple|test)/.test(n)) return TYPE.MC;
  if (/^(dy|dogru|tf|true)/.test(n)) return TYPE.TF;
  if (/^(kisa|kc|short|acik)/.test(n)) return TYPE.SHORT;
  if (/^(dosya|yukle|file)/.test(n)) return TYPE.FILE;
  return '';
}

function parseBool_(v, dflt) {
  if (v === true || v === false) return v;
  const n = normalize_(v);
  if (!n) return dflt;
  if (/^(1|evet|e|true|aktif|var|x)$/.test(n)) return true;
  if (/^(0|hayir|h|false|pasif|yok)$/.test(n)) return false;
  return dflt;
}

function tApiSetActive(code, id, active) {
  assertQuestion_(findTeacher_(code), id);
  return withLock_(() => {
    sheet_(TAB.QUESTIONS).getRange(findRowById_(sheet_(TAB.QUESTIONS), id), 14).setValue(!!active);
    return { ok: true };
  });
}

/** Soruyu bütünüyle siler ve bulunduğu sınavlardan çıkarır. */
function tApiDeleteQuestion(code, id) {
  const t = findTeacher_(code);
  id = String(id).trim();
  assertQuestion_(t, id);
  if (readFiles_().some(f => f.qid === id)) throw new Error('Bu soruya dosya teslim edilmiş; silinemez. Bunun yerine sınavdan çıkarın.');
  const foreign = readExams_().filter(e => e.questions.indexOf(id) >= 0 && !canExam_(t, e));
  if (foreign.length) throw new Error('Bu soru yetkiniz olmayan bir sınavda da kullanılıyor; silinemez.');
  return withLock_(() => {
    readExams_().filter(e => e.questions.indexOf(id) >= 0).forEach(e => setExamQuestions_(e.id, e.questions.filter(x => x !== id)));
    const sh = sheet_(TAB.QUESTIONS);
    sh.deleteRow(findRowById_(sh, id));
    return { ok: true };
  });
}

function tApiUpload(code, name, mime, b64) {
  findTeacher_(code);
  const bytes = Utilities.base64Decode(String(b64 || ''));
  if (!bytes.length) throw new Error('Dosya boş.');
  if (bytes.length > MAX_UPLOAD_BYTES) throw new Error('Dosya 20 MB sınırını aşıyor.');
  const safeName = String(name || 'ek').replace(/[\\/:*?"<>|]/g, '_');
  const file = attachFolder_().createFile(Utilities.newBlob(bytes, mime || 'application/octet-stream', safeName));
  return { url: file.getUrl(), name: safeName };
}

/* ---------- Sınavlar ---------- */

function canExam_(t, e) { return t.admin || e.teachers.indexOf(t.code) >= 0; }

function examFor_(t, id) {
  const e = readExams_().filter(x => x.id === String(id || '').trim())[0];
  if (!e || !canExam_(t, e)) throw new Error('Sınav bulunamadı ya da bu sınavda yetkiniz yok.');
  return e;
}

function examRow_(id) {
  const v = sheet_(TAB.EXAMS).getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (String(v[i][0]).trim() === id) return i + 1;
  return -1;
}

function setExamQuestions_(id, ids) { sheet_(TAB.EXAMS).getRange(examRow_(id), 12).setValue(JSON.stringify(ids)); }

function addToExam_(id, ids) {
  const e = readExams_().filter(x => x.id === id)[0];
  setExamQuestions_(id, e.questions.concat(ids.filter(q => e.questions.indexOf(q) < 0)));
}

function tApiExams(code) {
  const t = findTeacher_(code);
  finalizeExpired_();
  const started = {}, done = {}, pending = {};
  rows_(TAB.SESSIONS).forEach(r => { const id = String(r[1]).trim(); started[id] = (started[id] || 0) + 1; });
  rows_(TAB.RESULTS).forEach(r => { const id = String(r[1]).trim(); done[id] = (done[id] || 0) + 1; pending[id] = (pending[id] || 0) + (Number(r[12]) || 0); });
  const staff = t.admin ? peopleRows_(TAB.TEACHERS, 5).filter(p => p.c !== 'Yönetici').map(p => ({ code: p.code, name: p.name })) : [];
  return { staff: staff, exams: readExams_().filter(e => canExam_(t, e)).map(e => {
    const qs = examQuestions_(e);
    return {
      id: e.id, title: e.title, minutes: e.minutes, count: e.count,
      open: e.open ? fmtInput_(e.open) : '', close: e.close ? fmtInput_(e.close) : '',
      active: e.active, shuffleQ: e.shuffleQ, shuffleO: e.shuffleO, desc: e.desc, rules: e.rules,
      teachers: t.admin ? e.teachers : [], questions: qs.length, activeQuestions: qs.filter(q => q.active).length,
      points: qs.filter(q => q.active).reduce((a, q) => a + q.points, 0), files: qs.filter(q => q.type === TYPE.FILE).length,
      started: started[e.id] || 0, done: done[e.id] || 0, pending: pending[e.id] || 0
    };
  }) };
}

function tApiSaveExam(code, x, isNew) {
  const t = findTeacher_(code);
  let id = String(x.id || '').trim().toUpperCase().replace(/\s+/g, '-');
  if (id && !/^[A-Z0-9ÇĞİÖŞÜ._-]{1,40}$/.test(id)) throw new Error('Sınav kodunda yalnızca harf, rakam, nokta, - ve _ kullanılabilir.');
  if (!String(x.title || '').trim()) throw new Error('Sınav başlığı boş olamaz.');
  const open = parseInput_(x.open), close = parseInput_(x.close);
  if (open && close && open >= close) throw new Error('Açılış zamanı kapanıştan önce olmalı.');
  return withLock_(() => {
    const exams = readExams_();
    if (!id && isNew) {
      // Silinmiş bir sınavın kodu, eski sonuçlar karışmasın diye yeniden verilmez.
      const used = {};
      exams.forEach(e => { used[e.id] = true; });
      [TAB.RESULTS, TAB.SESSIONS].forEach(n => rows_(n).forEach(r => { used[String(r[1]).trim()] = true; }));
      let n = 1;
      while (used['SINAV-' + pad_(n, 2)]) n++;
      id = 'SINAV-' + pad_(n, 2);
    }
    const old = exams.filter(e => e.id === id)[0];
    if (old && isNew) throw new Error(id + ' kodlu bir sınav zaten var. Başka bir kod seçin.');
    if (!isNew && (!old || !canExam_(t, old))) throw new Error('Sınav bulunamadı. Sayfayı yenileyin.');
    if (isNew && rows_(TAB.SESSIONS).some(r => String(r[1]).trim() === id)) throw new Error(id + ' koduyla daha önce sınav yapılmış. Başka bir kod seçin.');
    const sh = sheet_(TAB.EXAMS);
    const at = old ? examRow_(id) : lastFilledRow_(sh.getDataRange().getValues()) + 1;
    let teachers = old ? old.teachers : (t.admin ? [] : [t.code]);
    if (t.admin && Array.isArray(x.teachers)) teachers = x.teachers.map(normCode_);
    sh.getRange(at, 1, 1, 14).setValues([[id, safeText_(String(x.title).trim()), '',
      Number(x.minutes) > 0 ? Number(x.minutes) : 30, Number(x.count) > 0 ? Math.floor(Number(x.count)) : '',
      open || '', close || '', !!x.active, !!x.shuffleQ, !!x.shuffleO, safeText_(String(x.desc || '')),
      JSON.stringify(old ? old.questions : []), teachers.join(', '), safeText_(String(x.rules || '').trim())]]);
    return { id: id };
  });
}

/** Sınavın soru listesini ve sırasını belirler. Sınava başlamış öğrencilerin soruları değişmez. */
function tApiSetExamQuestions(code, examId, ids) {
  const t = findTeacher_(code);
  const e = examFor_(t, examId);
  if (!Array.isArray(ids)) throw new Error('Geçersiz soru listesi.');
  const ok = {};
  visibleQuestions_(t).forEach(q => { ok[q.id] = true; });
  const list = ids.map(String).filter((x, i, a) => a.indexOf(x) === i);
  list.forEach(id => { if (!ok[id]) throw new Error(id + ' kimlikli soru bulunamadı ya da yetkiniz yok.'); });
  return withLock_(() => { setExamQuestions_(e.id, list); return { ok: true, n: list.length }; });
}

function tApiDeleteExam(code, id) {
  const e = examFor_(findTeacher_(code), id);
  if (readFiles_().some(f => f.exam === e.id)) throw new Error('Bu sınava dosya teslim edilmiş; silinemez. Listeden kaldırmak için "Aktif" işaretini kaldırın.');
  if (rows_(TAB.SESSIONS).some(r => String(r[1]).trim() === e.id && String(r[6]).trim() === 'Devam' && Date.now() <= new Date(r[3]).getTime() + GRACE_MS))
    throw new Error('Şu anda bu sınavda olan öğrenciler var; silinemez.');
  return withLock_(() => { sheet_(TAB.EXAMS).deleteRow(examRow_(e.id)); return { ok: true }; });
}

/* ---------- Teslimler ve sonuçlar ---------- */

/** Dosya sorularının öğrenci bazında teslim ve puan durumu. */
function tApiSubmissions(code, examId) {
  const e = examFor_(findTeacher_(code), examId);
  finalizeExpired_();
  const files = readFiles_().filter(f => f.exam === e.id);
  const last = {};
  files.forEach(f => { const k = f.code + '|' + f.qid; if (!last[k] || f.version > last[k].version) last[k] = f; });
  const valid = Object.keys(last).map(k => last[k]);
  const bySha = {};
  valid.forEach(f => { (bySha[f.sha] = bySha[f.sha] || []).push(f); });
  const qmap = indexBy_(readQuestions_(), 'id'), names = {}, order = indexBy_(examQuestions_(e), 'id');
  peopleRows_(TAB.STUDENTS, 5).forEach(p => { names[p.code] = p; });
  const out = [], grades = {}, maxes = {};
  rows_(TAB.GRADES).forEach(r => { if (String(r[0]) === e.id) grades[normCode_(r[1]) + '|' + r[2]] = { points: Number(r[3]) || 0, note: String(r[4] || ''), by: String(r[5] || '') }; });
  rows_(TAB.ANSWERS).forEach(r => { if (String(r[1]) === e.id && Number(r[9]) > 0) maxes[normCode_(r[2]) + '|' + r[4]] = Number(r[9]); });
  rows_(TAB.SESSIONS).filter(r => String(r[1]).trim() === e.id).forEach(r => {
    const c = normCode_(r[0]), open = String(r[6]).trim() === 'Devam';
    let plan = [];
    try { plan = JSON.parse(r[4] || '[]'); } catch (x) {}
    plan.forEach(p => {
      const q = qmap[p.id];
      if (!q || q.type !== TYPE.FILE) return;
      const f = last[c + '|' + p.id], g = grades[c + '|' + p.id];
      out.push({ code: c, name: names[c] ? names[c].name : (f ? f.student : c), no: names[c] ? Number(names[c].e) || 0 : (f ? f.no : 0),
        qid: p.id, qno: p.n || (order[p.id] ? order[p.id].no : 0), max: maxes[c + '|' + p.id] || q.points, text: plain_(q.text), open: open,
        file: f ? Object.assign(publicFile_(f), { id: f.id, sha: f.sha,
          same: bySha[f.sha].filter(x => x.code !== c).map(x => x.student).filter((x, i, a) => a.indexOf(x) === i) }) : null,
        points: g ? g.points : null, note: g ? g.note : '', by: g ? g.by : '' });
    });
  });
  return { exam: { id: e.id, title: e.title }, rows: out, bytes: valid.reduce((a, f) => a + f.size, 0), count: valid.length };
}

/** Sorunun, öğrencinin teslim ettiği andaki tam puanı. */
function maxPoints_(examId, code, q) {
  const r = rows_(TAB.ANSWERS).filter(a => String(a[1]) === examId && normCode_(a[2]) === code && String(a[4]) === q.id)[0];
  return r && Number(r[9]) > 0 ? Number(r[9]) : q.points;
}

/** points boşsa puan geri alınır. */
function tApiGrade(code, examId, studentCode, qid, points, note) {
  const t = findTeacher_(code);
  const e = examFor_(t, examId);
  const c = normCode_(studentCode);
  const s = findSession_(c, e.id);
  if (!s) throw new Error('Öğrencinin bu sınavda oturumu yok.');
  if (s.status === 'Devam') throw new Error('Öğrenci sınavı henüz teslim etmedi.');
  const q = readQuestions_().filter(x => x.id === String(qid))[0];
  if (!q || q.type !== TYPE.FILE || !s.plan.some(p => p.id === q.id)) throw new Error('Soru bulunamadı.');
  const empty = points === null || points === undefined || String(points).trim() === '';
  const p = Number(String(points).replace(',', '.')), max = maxPoints_(e.id, c, q);
  if (!empty && !(p >= 0 && p <= max)) throw new Error('Puan 0 ile ' + max + ' arasında olmalı.');
  return withLock_(() => {
    const sh = sheet_(TAB.GRADES);
    const v = sh.getDataRange().getValues();
    let at = -1;
    for (let i = 1; i < v.length; i++) if (String(v[i][0]) === e.id && normCode_(v[i][1]) === c && String(v[i][2]) === q.id) { at = i + 1; break; }
    if (empty) { if (at > 0) sh.deleteRow(at); }
    else sh.getRange(at > 0 ? at : v.length + 1, 1, 1, 7).setValues([[e.id, c, q.id, p, safeText_(String(note || '').slice(0, 1000)), safeText_(t.name), new Date()]]);
    refreshResult_(e.id, c);
    return { ok: true };
  });
}

function tApiResults(code) {
  const t = findTeacher_(code);
  finalizeExpired_();
  const ids = {};
  readExams_().filter(e => canExam_(t, e)).forEach(e => { ids[e.id] = e.title; });
  return { exams: ids, results: rows_(TAB.RESULTS).filter(r => ids[String(r[1]).trim()]).map(resultRow_).map(addFlags_(sessionFlags_())), questions: questionStats_(ids) };
}

/** Çoklu seçim cevabını parçalarına ayırır: "A) 21 | C) 80" -> ["A) 21", "C) 80"]. Diğer cevaplar tek parçadır. */
function answerParts_(v) { return String(v == null ? '' : v).split(/ \| (?=[A-Z]\) )/).map(x => x.trim()).filter(Boolean); }

/** Teslim anında kaydedilen cevap satırı. Soru sonradan değişse de adayın gördüğü cevaplar gösterilir. */
function answerRow_(r, qmap) {
  const id = String(r[4]).trim(), q = qmap[id], file = String(r[6]) === FILE_MARK, given = String(r[5] == null ? '' : r[5]).trim(), n = Number(r[7]);
  return { exam: String(r[1]).trim(), code: normCode_(r[2]), id: id, type: q ? q.type : '', text: q ? plain_(q.text) : '(silinmiş soru)', file: file,
    given: file ? [given].filter(Boolean) : answerParts_(given), correct: file ? [] : answerParts_(r[6]), points: Number(r[8]) || 0, max: Number(r[9]) || 0,
    status: !given ? 'bos' : file ? 'dosya' : n === 1 ? 'dogru' : n > 0 ? 'kismen' : 'yanlis' };
}

/** Bir adayın teslim ettiği cevaplar, kendi sınavındaki soru sırasıyla. */
function tApiAnswers(code, examId, studentCode) {
  const e = examFor_(findTeacher_(code), examId), c = normCode_(studentCode), qmap = indexBy_(readQuestions_(), 'id'), grades = gradesOf_(e.id, c);
  const s = findSession_(c, e.id), order = {};
  if (s) s.plan.forEach((p, i) => { order[p.id] = i; });
  const at = x => order[x.id] === undefined ? 999 : order[x.id];
  return rows_(TAB.ANSWERS).filter(r => String(r[1]).trim() === e.id && normCode_(r[2]) === c).map(r => answerRow_(r, qmap))
    .map(x => Object.assign(x, { pending: x.file && x.status !== 'bos' && !grades[x.id] })).sort((a, b) => at(a) - at(b));
}

/** Yetkili olunan sınavların (ya da examId verilirse yalnızca onun) kimlikleri. */
function examIds_(t, examId) {
  if (examId) return { [examFor_(t, examId).id]: true };
  const ids = {};
  readExams_().filter(e => canExam_(t, e)).forEach(e => { ids[e.id] = true; });
  return ids;
}

/** Bir soruda her şıkkı (kısa cevapta her cevabı) kaç adayın verdiği. Seçilmeyen şıklar da listelenir. */
function tApiAnswerStats(code, qid, examId) {
  const ids = examIds_(findTeacher_(code), examId), id = String(qid || '').trim(), qmap = indexBy_(readQuestions_(), 'id'), q = qmap[id];
  const m = {}, add = k => m[k] || (m[k] = { text: k, n: 0, right: false });
  let n = 0, blank = 0;
  rows_(TAB.ANSWERS).forEach(r => {
    if (String(r[4]).trim() !== id || !ids[String(r[1]).trim()] || String(r[6]) === FILE_MARK) return;
    const x = answerRow_(r, qmap);
    n++;
    if (!x.given.length) blank++;
    x.given.forEach(g => { const o = add(g); o.n++; if (x.status === 'dogru') o.right = true; });
    x.correct.forEach(g => { add(g).right = true; });
  });
  if (n && q && hasOptions_(q.type)) q.letters.forEach(l => add(displayAnswer_(q, l)));
  return { id: id, text: q ? plain_(q.text) : '', n: n, blank: blank, options: Object.keys(m).map(k => m[k]).sort((a, b) => b.n - a.n || a.text.localeCompare(b.text, 'tr')).slice(0, 60) };
}

/** İndirilecek liste: yetkili olunan sınavlardaki bütün cevaplar. */
function tApiAnswersAll(code, examId) {
  const ids = examIds_(findTeacher_(code), examId), qmap = indexBy_(readQuestions_(), 'id'), names = {};
  rows_(TAB.RESULTS).forEach(r => { names[normCode_(r[2])] = String(r[3] || '').trim(); });
  return rows_(TAB.ANSWERS).filter(r => ids[String(r[1]).trim()]).map(r => {
    const x = answerRow_(r, qmap);
    return [names[x.code] || x.code, x.code, x.exam, x.id, x.text, x.given.join(' | '), x.correct.join(' | '), { bos: 'Boş', dosya: 'Dosya', dogru: 'Doğru', kismen: 'Kısmen', yanlis: 'Yanlış' }[x.status], x.points, x.max, isDate_(r[0]) ? fmtDate_(r[0]) : String(r[0])];
  });
}

/** {'KOD|SINAV': {ips, devices, blocked}}: sınav sürerken görülen farklı ağ ve cihaz sayısı, engellenen ikinci giriş. */
function sessionFlags_() {
  const m = {};
  rows_(TAB.SESSIONS).forEach(r => { m[normCode_(r[0]) + '|' + String(r[1]).trim()] = { ips: parseList_(r[10]).length, devices: devices_(r[9]).length, blocked: Number(r[11]) || 0 }; });
  return m;
}
function addFlags_(m) { return r => { const f = m[r.code + '|' + r.exam] || {}; return Object.assign(r, { ips: f.ips || 0, devices: f.devices || 0, blocked: f.blocked || 0 }); }; }

/** Sınavı süren öğrenciler. */
function tApiLive(code, examId) {
  const e = examFor_(findTeacher_(code), examId);
  finalizeExpired_();
  const names = indexBy_(peopleRows_(TAB.STUDENTS, 5), 'code');
  return rows_(TAB.SESSIONS).filter(r => String(r[1]).trim() === e.id && String(r[6]).trim() === 'Devam').map(r => {
    const c = normCode_(r[0]);
    return { code: c, name: names[c] ? names[c].name : c, start: fmtDate_(new Date(r[2])), end: fmtDate_(new Date(r[3])), saved: r[7] ? fmtDate_(new Date(r[7])) : '',
      ips: parseList_(r[10]), devices: devices_(r[9]).length, blocked: Number(r[11]) || 0, online: !!OPEN[c] && Date.now() - OPEN[c].t < OPEN_MS };
  });
}

/** Cihazı bozulan öğrencinin beklemeden başka cihazdan girebilmesi için açık oturumunu kapatır. */
function tApiCloseSession(code, examId, studentCode) {
  const e = examFor_(findTeacher_(code), examId), c = normCode_(studentCode);
  if (!findSession_(c, e.id)) throw new Error('Öğrencinin bu sınavda oturumu yok.');
  delete OPEN[c];
  return { ok: true };
}

/** server.js indirme bağlantısı üretirken kullanır. Seçilen teslimlerin geçerli dosyaları. */
function downloadList_(code, examId, fileId, qid) {
  const e = examFor_(findTeacher_(code), examId);
  const last = {};
  readFiles_().filter(f => f.exam === e.id).forEach(f => { const k = f.code + '|' + f.qid; if (!last[k] || f.version > last[k].version) last[k] = f; });
  return Object.keys(last).map(k => last[k]).filter(f => (!fileId || f.id === fileId) && (!qid || f.qid === qid))
    .sort((a, b) => a.qno - b.qno || a.name.localeCompare(b.name)).map(f => Object.assign({}, f, { at: fmtDate_(f.at) }));
}

function findTeacher_(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) throw new Error('Giriş kodunu girin.');
  const r = rows_(TAB.TEACHERS).filter(x => String(x[0]).trim().toUpperCase() === c)[0];
  if (!r) throw new Error('Bu giriş kodu bulunamadı.');
  return { code: c, name: String(r[1] || '').trim() || c, admin: String(r[2] || '').trim() === 'Yönetici' };
}

/** Silinmiş soruların kimlikleri, eski cevaplar yeni soruya karışmasın diye yeniden verilmez. */
function nextQuestionId_(ids) {
  let max = 0;
  ids.concat(rows_(TAB.ANSWERS).map(r => String(r[4]).trim())).forEach(id => {
    const m = id.match(/^SR-(\d+)$/);
    if (m) max = Math.max(max, Number(m[1]));
  });
  return 'SR-' + pad_(max + 1, 3);
}

function findRowById_(sh, id) {
  const v = sh.getDataRange().getValues();
  for (let i = 1; i < v.length; i++) if (String(v[i][0]).trim() === String(id).trim()) return i + 1;
  throw new Error(id + ' kimlikli soru bulunamadı. Sayfayı yenileyin.');
}

function lastFilledRow_(values) {
  for (let i = values.length - 1; i >= 0; i--) if (values[i].some(c => String(c).trim() !== '')) return i + 1;
  return 1;
}

function attachFolder_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('ATTACH_FOLDER_ID');
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) {} }
  const f = DriveApp.createFolder(ATTACH_FOLDER);
  props.setProperty('ATTACH_FOLDER_ID', f.getId());
  return f;
}

function fmtInput_(d) {
  return Utilities.formatDate(d, ss_().getSpreadsheetTimeZone(), "yyyy-MM-dd'T'HH:mm");
}

function parseInput_(s) {
  s = String(s || '').trim();
  if (!s) return null;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(s)) throw new Error('Tarih biçimi geçersiz: ' + s);
  return Utilities.parseDate(s, ss_().getSpreadsheetTimeZone(), "yyyy-MM-dd'T'HH:mm");
}

/* ------------------------------------------------------------------ */
/* Yardımcılar                                                         */
/* ------------------------------------------------------------------ */

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) throw new Error('Sistem şu an yoğun. Birkaç saniye sonra tekrar deneyin.');
  try { return fn(); } finally { lock.releaseLock(); }
}

function shuffle_(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

function indexBy_(arr, key) {
  const m = {};
  arr.forEach(x => { m[x[key]] = x; });
  return m;
}

function isDate_(v) {
  return Object.prototype.toString.call(v) === '[object Date]' && !isNaN(v.getTime());
}

function safeUrl_(u) {
  const s = String(u || '').trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

function fmtDate_(d) {
  return Utilities.formatDate(d, ss_().getSpreadsheetTimeZone(), 'dd.MM.yyyy HH:mm');
}
