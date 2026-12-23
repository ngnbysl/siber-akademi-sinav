/**
 * Siber Güvenlik Akademisi - Sınav Sistemi
 * Soru bankası ve sonuçlar: Google Sheets
 * Öğrenci arayüzü: Index.html (web uygulaması)
 */

// Soru bankası dosyasının kimliği. Script bu dosyanın içinden açıldıysa boş bırakılabilir.
const SHEET_ID = '1F8946jacIDSZN4MAybA1vXSBbnB9U8n3ugm4SOaOULU';

const TAB = {
  EXAMS: 'Sınavlar',
  STUDENTS: 'Öğrenciler',
  RESULTS: 'Sonuçlar',
  ANSWERS: 'Cevaplar',
  SESSIONS: 'Oturumlar',
  TEACHERS: 'Eğitmenler'
};
const Q_HEADER = 'Soru ID';
const ATTACH_FOLDER = 'Sınav Ekleri';
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

const TYPE = { MC: 'Çoktan seçmeli', TF: 'Doğru/Yanlış', SHORT: 'Kısa cevap' };
const LETTERS = ['A', 'B', 'C', 'D', 'E'];
const GRACE_MS = 60 * 1000;      // Ağ gecikmesi için süre bitiminden sonra tanınan pay
const MAX_ANSWER_LEN = 500;

/* ------------------------------------------------------------------ */
/* Web uygulaması ve menü                                              */
/* ------------------------------------------------------------------ */

function doGet(e) {
  const p = e && e.parameter && e.parameter.p;
  const panel = p === 'panel' || p === 'hoca';
  return HtmlService.createHtmlOutputFromFile(panel ? 'Panel' : 'Index')
    .setTitle(panel ? 'Siber Güvenlik Akademisi - Yönetim Paneli' : 'Siber Güvenlik Akademisi - Sınav')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    // Google Sites gibi başka bir sayfanın içine yerleştirilebilmesi için
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Sınav Sistemi')
    .addItem('Soru sekmelerini kontrol et', 'menuValidate')
    .addItem('Boş öğrenci kodlarını üret', 'menuGenerateCodes')
    .addItem('Boş eğitmen kodlarını üret', 'menuGenerateTeacherCodes')
    .addItem('Sınav sitesinin ve yönetim panelinin adresini göster', 'menuShowUrl')
    .addToUi();
}

function menuShowUrl() {
  const ui = SpreadsheetApp.getUi();
  const url = ScriptApp.getService().getUrl();
  ui.alert(url
    ? 'Öğrencilerle paylaşacağınız adres:\n' + url + '\n\nYönetim paneli (yönetici ve eğitmenler):\n' + url + '?p=panel'
    : 'Web uygulaması henüz dağıtılmamış. Dağıt > Yeni dağıtım > Web uygulaması adımlarını izleyin.');
}

// Menü fonksiyonları önce getUi() çağırır: web sayfasından tetiklenirlerse hiçbir şey yapmadan hata verirler.
function menuGenerateTeacherCodes() {
  const ui = SpreadsheetApp.getUi();
  const n = generateCodes_(TAB.TEACHERS, 8);
  ui.alert(n ? n + ' eğitmene yeni kod verildi.' : 'Kodu boş olan eğitmen bulunamadı.');
}

function menuGenerateCodes() {
  const ui = SpreadsheetApp.getUi();
  const n = generateCodes_();
  ui.alert(n ? n + ' öğrenciye yeni kod verildi.' : 'Kodu boş olan öğrenci bulunamadı.');
}

function menuValidate() {
  const ui = SpreadsheetApp.getUi();
  const problems = validateAll_();
  ui.alert(problems.length
    ? 'Düzeltilmesi gerekenler:\n\n' + problems.slice(0, 40).join('\n') + (problems.length > 40 ? '\n…' : '')
    : 'Sorun bulunamadı. Tüm sınavlar ve soru sekmeleri kullanıma hazır.');
}

/* ------------------------------------------------------------------ */
/* Öğrenci arayüzünün çağırdığı fonksiyonlar                           */
/* ------------------------------------------------------------------ */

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
  const now = new Date();
  const exams = readExams_().filter(e => e.active);
  const list = exams.map(e => {
    let s = findSession_(student.code, e.id);
    if (s && s.status === 'Devam' && now.getTime() > s.deadline.getTime() + GRACE_MS) {
      withLock_(() => {
        s = findSession_(student.code, e.id);
        if (s && s.status === 'Devam') finalize_(s, student, e, s.saved, 'Süre doldu');
      });
      s = findSession_(student.code, e.id);
    }
    let status = 'acik', info = '';
    if (s && s.status === 'Tamamlandı') status = 'tamamlandi';
    else if (s && s.status === 'Devam') status = 'devam';
    else if (e.open && now < e.open) { status = 'kapali'; info = 'Açılış: ' + fmtDate_(e.open); }
    else if (e.close && now > e.close) { status = 'kapali'; info = 'Sınav kapandı'; }
    return {
      id: e.id, title: e.title, minutes: e.minutes, desc: e.desc,
      count: e.count || countActive_(e.tab), status: status, info: info
    };
  });
  return { code: student.code, name: student.name, exams: list };
}

function apiStart(code, examId) {
  const student = findStudent_(code);
  const exam = findExam_(examId);
  return withLock_(() => {
    const now = new Date();
    let s = findSession_(student.code, exam.id);
    if (s && s.status === 'Tamamlandı') throw new Error('Bu sınavı zaten tamamladınız.');
    if (s && now.getTime() > s.deadline.getTime() + GRACE_MS) {
      finalize_(s, student, exam, s.saved, 'Süre doldu');
      throw new Error('Bu sınavın süresi doldu. Cevaplarınız teslim edildi.');
    }
    if (!s) {
      if (exam.open && now < exam.open) throw new Error('Sınav henüz açılmadı. Açılış: ' + fmtDate_(exam.open));
      if (exam.close && now > exam.close) throw new Error('Sınav kapandı.');
      const pool = readQuestions_(exam.tab).filter(q => q.active);
      if (!pool.length) throw new Error('Bu sınavda henüz soru yok. Eğitmeninize bildirin.');
      let picked = exam.shuffleQ ? shuffle_(pool) : pool.slice();
      if (exam.count && exam.count < picked.length) picked = picked.slice(0, exam.count);
      const plan = picked.map(q => ({
        id: q.id,
        o: q.type === TYPE.MC ? (exam.shuffleO ? shuffle_(q.letters) : q.letters) : []
      }));
      let deadline = new Date(now.getTime() + exam.minutes * 60000);
      if (exam.close && exam.close < deadline) deadline = exam.close;
      sheet_(TAB.SESSIONS).appendRow([student.code, exam.id, now, deadline, JSON.stringify(plan), '{}', 'Devam', now]);
      s = findSession_(student.code, exam.id);
    }
    const qmap = indexBy_(readQuestions_(exam.tab), 'id');
    const questions = s.plan.map((p, i) => {
      const q = qmap[p.id];
      if (!q) return { key: p.id, no: i + 1, type: TYPE.SHORT, text: '(Bu soru soru bankasından silinmiş.)', attachment: '', options: [] };
      return {
        key: q.id, no: i + 1, type: q.type, text: q.text, attachment: safeUrl_(q.attachment),
        options: q.type === TYPE.MC ? p.o.filter(l => q.options[l]).map(l => ({ k: l, t: q.options[l] })) : []
      };
    });
    return {
      examId: exam.id, title: exam.title, desc: exam.desc,
      deadline: s.deadline.getTime(), serverNow: Date.now(),
      questions: questions, saved: s.saved
    };
  });
}

function apiSave(code, examId, answers) {
  const student = findStudent_(code);
  return withLock_(() => {
    const s = findSession_(student.code, String(examId));
    if (!s || s.status !== 'Devam') throw new Error('Aktif bir sınav oturumu bulunamadı.');
    if (Date.now() > s.deadline.getTime() + GRACE_MS) throw new Error('Süre doldu.');
    const clean = cleanAnswers_(answers, s.plan);
    const sh = sheet_(TAB.SESSIONS);
    sh.getRange(s.row, 6).setValue(JSON.stringify(clean));
    sh.getRange(s.row, 8).setValue(new Date());
    return { ok: true, savedAt: Date.now() };
  });
}

function apiSubmit(code, examId, answers, auto) {
  const student = findStudent_(code);
  const exam = findExam_(examId);
  return withLock_(() => {
    const s = findSession_(student.code, exam.id);
    if (!s) throw new Error('Sınav oturumu bulunamadı.');
    if (s.status === 'Tamamlandı') return { ok: true };
    const late = Date.now() > s.deadline.getTime() + GRACE_MS;
    const final = late ? s.saved : cleanAnswers_(answers, s.plan);
    finalize_(s, student, exam, final, late || auto ? 'Süre doldu' : 'Öğrenci teslim etti');
    return { ok: true };
  });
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

function letterOf_(v) {
  const m = String(v == null ? '' : v).trim().toUpperCase().match(/^[A-E]/);
  return m ? m[0] : '';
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

/** q: {type, correct, alternatives, points}. Dönen: {status: 'dogru'|'yanlis'|'bos', points} */
function grade_(q, answer) {
  const empty = answer == null || String(answer).trim() === '';
  if (empty) return { status: 'bos', points: 0 };
  let ok = false;
  if (q.type === TYPE.MC) ok = letterOf_(answer) !== '' && letterOf_(answer) === letterOf_(q.correct);
  else if (q.type === TYPE.TF) ok = tfOf_(answer) !== '' && tfOf_(answer) === tfOf_(q.correct);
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
    if ([TYPE.MC, TYPE.TF, TYPE.SHORT].indexOf(type) < 0) problems.push(line + 'Tip geçersiz: "' + type + '".');
    if (!text) problems.push(line + 'Soru metni boş.');
    const correct = String(r[9] == null ? '' : r[9]).trim();
    if (!correct) problems.push(line + 'Doğru cevap boş.');
    if (type === TYPE.MC) {
      const filled = LETTERS.filter((l, k) => String(r[4 + k] || '').trim());
      if (filled.length < 2) problems.push(line + 'Çoktan seçmeli soruda en az 2 şık olmalı.');
      if (correct && filled.indexOf(letterOf_(correct)) < 0) problems.push(line + 'Doğru cevap "' + correct + '" dolu bir şıkkın harfi değil.');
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
  const qmap = indexBy_(readQuestions_(exam.tab), 'id');
  let score = 0, total = 0, right = 0, wrong = 0, blank = 0;
  const rows = [];
  s.plan.forEach(p => {
    const q = qmap[p.id];
    if (!q) return;
    const a = answers[p.id];
    const g = grade_(q, a);
    total += q.points; score += g.points;
    if (g.status === 'dogru') right++; else if (g.status === 'yanlis') wrong++; else blank++;
    rows.push([now, exam.id, student.code, exam.tab, q.id, displayAnswer_(q, a), displayAnswer_(q, q.correct),
      g.status === 'dogru' ? 1 : 0, g.points]);
  });
  if (rows.length) {
    const ans = sheet_(TAB.ANSWERS);
    ans.getRange(ans.getLastRow() + 1, 1, rows.length, rows[0].length).setValues(rows);
  }
  const res = sheet_(TAB.RESULTS);
  const r = res.getLastRow() + 1;
  const minutes = Math.round((Math.min(now, s.deadline) - s.start) / 6000) / 10;
  res.getRange(r, 1, 1, 12).setValues([[now, exam.id, student.code, student.name, score, total,
    '', right, wrong, blank, minutes, how]]);
  // Ayırıcı içermeyen formül: dosya Türkçe (;) ya da İngilizce (,) ayarlı olsa da çalışır.
  res.getRange(r, 7).setFormula('=IFERROR(E' + r + '/F' + r + ')');
  const ses = sheet_(TAB.SESSIONS);
  ses.getRange(s.row, 6, 1, 3).setValues([[JSON.stringify(answers || {}), 'Tamamlandı', now]]);
}

function displayAnswer_(q, a) {
  if (a == null || String(a).trim() === '') return '';
  if (q.type === TYPE.MC) {
    const l = letterOf_(a);
    return l ? l + ') ' + (q.options[l] || '') : String(a);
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
    tab: String(r[2]).trim(),
    minutes: Number(r[3]) > 0 ? Number(r[3]) : 30,
    count: Number(r[4]) > 0 ? Math.floor(Number(r[4])) : 0,
    open: isDate_(r[5]) ? r[5] : null,
    close: isDate_(r[6]) ? r[6] : null,
    active: r[7] === true,
    shuffleQ: r[8] === true,
    shuffleO: r[9] === true,
    desc: String(r[10] || '')
  }));
}

function findExam_(examId) {
  const e = readExams_().filter(x => x.id === String(examId).trim())[0];
  if (!e || !e.active) throw new Error('Sınav bulunamadı ya da aktif değil.');
  return e;
}

function readQuestions_(tab) {
  return rows_(tab).filter(r => String(r[0]).trim()).map(r => questionFromRow_(r));
}

function questionFromRow_(r) {
  const options = {};
  const letters = [];
  LETTERS.forEach((l, k) => {
    const t = String(r[4 + k] == null ? '' : r[4 + k]).trim();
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
    active: r[13] === true
  };
}

function countActive_(tab) {
  try { return readQuestions_(tab).filter(q => q.active).length; } catch (e) { return 0; }
}

function findStudent_(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) throw new Error('Giriş kodunu girin.');
  const r = rows_(TAB.STUDENTS).filter(x => String(x[0]).trim().toUpperCase() === c)[0];
  if (!r) throw new Error('Bu giriş kodu bulunamadı. Kodu kontrol edip tekrar deneyin.');
  return { code: c, name: String(r[1] || '').trim() || c };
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
function generateCodes_(tabName, len) {
  const sh = sheet_(tabName || TAB.STUDENTS);
  len = len || 6;
  const v = sh.getDataRange().getValues();
  const used = {};
  v.slice(1).forEach(r => { if (String(r[0]).trim()) used[String(r[0]).trim().toUpperCase()] = true; });
  const chars = CODE_CHARS;
  let n = 0;
  for (let i = 1; i < v.length; i++) {
    if (String(v[i][0]).trim() || !String(v[i][1]).trim()) continue;
    let code;
    do {
      code = '';
      for (let k = 0; k < len; k++) code += chars.charAt(Math.floor(Math.random() * chars.length));
    } while (used[code]);
    used[code] = true;
    sh.getRange(i + 1, 1).setValue(code);
    n++;
  }
  return n;
}

function validateAll_() {
  const problems = [];
  const book = ss_();
  const exams = readExams_();
  const seen = {};
  exams.forEach((e, i) => {
    const line = TAB.EXAMS + ' satır ' + (i + 2) + ' (' + e.id + '): ';
    if (seen[e.id]) problems.push(line + 'Sınav kodu tekrar ediyor.');
    seen[e.id] = true;
    if (!book.getSheetByName(e.tab)) { problems.push(line + '"' + e.tab + '" adında bir soru sekmesi yok.'); return; }
    const active = readQuestions_(e.tab).filter(q => q.active).length;
    if (!active) problems.push(line + 'Soru sekmesinde aktif soru yok.');
    if (e.count && e.count > active) problems.push(line + 'Soru sayısı (' + e.count + ') aktif soru sayısından (' + active + ') fazla. Tüm aktif sorular sorulacak.');
    if (e.open && e.close && e.open >= e.close) problems.push(line + 'Açılış zamanı kapanıştan sonra.');
  });
  const tabs = {};
  exams.forEach(e => { tabs[e.tab] = true; });
  Object.keys(tabs).forEach(t => {
    const sh = book.getSheetByName(t);
    if (sh) problems.push.apply(problems, validateQuestionRows_(t, sh.getDataRange().getValues().slice(1)));
  });
  return problems;
}

/* ------------------------------------------------------------------ */
/* Yönetim paneli (Panel.html bu fonksiyonları çağırır)               */
/* ------------------------------------------------------------------ */

function tApiLogin(code) {
  const t = findTeacher_(code);
  return { code: t.code, name: t.name, tabs: t.tabs, admin: t.admin };
}

/* ---------- Kişi yönetimi (yalnızca yönetici) ---------- */

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function aApiPeople(code) {
  assertAdmin_(code);
  const students = peopleRows_(TAB.STUDENTS).map(p => ({ code: p.code, name: p.name, email: p.c, note: p.d }));
  const teachers = peopleRows_(TAB.TEACHERS, 5).map(p => ({ code: p.code, name: p.name, role: p.c || 'Eğitmen', tabs: p.d, note: p.e }));
  return { students: students, teachers: teachers, tabs: questionTabs_() };
}

/** list: [{name, email, note, code?}] Kod boşsa üretilir. */
function aApiAddStudents(code, list) {
  assertAdmin_(code);
  if (!Array.isArray(list) || !list.length) throw new Error('Eklenecek öğrenci yok.');
  if (list.length > 2000) throw new Error('Tek seferde en fazla 2000 öğrenci eklenebilir.');
  return withLock_(() => {
    const existing = peopleRows_(TAB.STUDENTS);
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
      const at = lastPersonRow_(sh) + 1;
      sh.getRange(at, 1, added.length, 4).setValues(added.map(a => [a.code, a.name, safeText_(a.email), safeText_(a.note)]));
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
    const at = personRow_(sh, studentCode);
    sh.getRange(at, 2, 1, 3).setValues([[name, safeText_(String(s.email || '').trim()), safeText_(String(s.note || '').trim())]]);
    return { ok: true };
  });
}

function aApiDeleteStudent(code, studentCode) {
  assertAdmin_(code);
  return withLock_(() => {
    const sh = sheet_(TAB.STUDENTS);
    const at = personRow_(sh, studentCode);
    sh.getRange(at, 1, 1, 4).deleteCells(SpreadsheetApp.Dimension.ROWS);
    return { ok: true };
  });
}

function aApiNewStudentCode(code, studentCode) {
  assertAdmin_(code);
  return withLock_(() => {
    const sh = sheet_(TAB.STUDENTS);
    const at = personRow_(sh, studentCode);
    const used = {};
    peopleRows_(TAB.STUDENTS).concat(peopleRows_(TAB.TEACHERS, 5)).forEach(p => { used[p.code] = true; });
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
  const all = questionTabs_();
  const tabs = role === 'Yönetici' ? '' : (t.tabs || []).filter(x => all.indexOf(x) >= 0).join(', ');
  if (role === 'Eğitmen' && !tabs) throw new Error('Eğitmen için en az bir modül seçin.');
  const note = safeText_(String(t.note || '').trim());
  return withLock_(() => {
    const sh = sheet_(TAB.TEACHERS);
    if (isNew) {
      const used = {};
      peopleRows_(TAB.TEACHERS, 5).concat(peopleRows_(TAB.STUDENTS)).forEach(p => { used[p.code] = true; });
      const c = uniqueCode_(used, 8);
      sh.getRange(lastPersonRow_(sh, 5) + 1, 1, 1, 5).setValues([[c, name, role, tabs, note]]);
      return { code: c };
    }
    const tc = normCode_(t.code);
    if (tc === me.code && role !== 'Yönetici') throw new Error('Kendi yönetici yetkinizi kaldıramazsınız.');
    sh.getRange(personRow_(sh, tc, 5), 2, 1, 4).setValues([[name, role, tabs, note]]);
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

/**
 * Tüm modüllerin sonuçları. Bir öğrencinin modül notu, o modüldeki sınavlardan
 * en son teslim ettiğinin yüzdesidir.
 */
function aApiOverview(code) {
  assertAdmin_(code);
  const tabs = questionTabs_();
  const exams = readExams_();
  const examTab = {};
  exams.forEach(e => { examTab[e.id] = e.tab; });
  const results = rows_(TAB.RESULTS).filter(r => String(r[1]).trim() && String(r[2]).trim()).map(r => {
    const score = Number(r[4]) || 0, total = Number(r[5]) || 0, exam = String(r[1]).trim();
    return { t: isDate_(r[0]) ? r[0].getTime() : 0, at: isDate_(r[0]) ? fmtDate_(r[0]) : String(r[0]), exam: exam,
      tab: examTab[exam] || '', code: normCode_(r[2]), name: String(r[3] || '').trim(), score: score, total: total,
      pct: total ? Math.round(score / total * 1000) / 10 : 0, right: Number(r[7]) || 0, wrong: Number(r[8]) || 0,
      blank: Number(r[9]) || 0, minutes: Number(r[10]) || 0, how: String(r[11] || '') };
  });
  const people = {}, order = [];
  peopleRows_(TAB.STUDENTS).forEach(p => {
    people[p.code] = { code: p.code, name: p.name, email: p.c, note: p.d, listed: true, grades: {} }; order.push(p.code);
  });
  results.slice().sort((a, b) => a.t - b.t).forEach(r => {
    let p = people[r.code];
    if (!p) { p = people[r.code] = { code: r.code, name: r.name, email: '', note: '', listed: false, grades: {} }; order.push(r.code); }
    if (!r.tab) return;
    const prev = p.grades[r.tab];
    p.grades[r.tab] = { pct: r.pct, score: r.score, total: r.total, exam: r.exam, at: r.at, attempts: (prev ? prev.attempts : 0) + 1 };
  });
  const qtext = {};
  tabs.forEach(tab => { try { readQuestions_(tab).forEach(q => { qtext[tab + '|' + q.id] = q.text; }); } catch (e) {} });
  const stats = {};
  rows_(TAB.ANSWERS).forEach(r => {
    const tab = String(r[3]).trim(), id = String(r[4]).trim();
    if (!id) return;
    const k = tab + '|' + id;
    if (!qtext[k]) return;   // silinmiş soruların eski cevapları istatistikte gösterilmez
    const s = stats[k] || (stats[k] = { tab: tab, id: id, text: qtext[k], n: 0, right: 0 });
    s.n++; s.right += Number(r[7]) === 1 ? 1 : 0;
  });
  return {
    tabs: tabs,
    exams: exams.map(e => ({ id: e.id, title: e.title, tab: e.tab })),
    students: order.map(c => people[c]),
    results: results.sort((a, b) => b.t - a.t).map(r => { delete r.t; return r; }),
    questions: Object.keys(stats).map(k => stats[k]).sort((a, b) => a.right / a.n - b.right / b.n || b.n - a.n)
  };
}

/* ---------- Modül yönetimi (yalnızca yönetici) ---------- */

const MODULE_RE = /^M(\d{1,2})\s+(.+)$/;

function aApiModules(code) {
  assertAdmin_(code);
  const exams = readExams_();
  const teachers = peopleRows_(TAB.TEACHERS, 5).filter(p => (p.c || 'Eğitmen') !== 'Yönetici');
  return questionTabs_().map(tab => {
    const m = tab.match(MODULE_RE);
    const qs = rows_(tab).filter(r => String(r[0]).trim());
    return {
      tab: tab, no: m ? Number(m[1]) : null, name: m ? m[2].trim() : tab,
      questions: qs.length, active: qs.filter(r => r[13] !== false).length,
      exams: exams.filter(e => e.tab === tab).map(e => e.id),
      teachers: teachers.filter(p => splitTabs_(p.d).indexOf(tab) >= 0).map(p => p.name)
    };
  });
}

function aApiAddModule(code, no, name) {
  assertAdmin_(code);
  const tab = moduleTabName_(no, name);
  return withLock_(() => {
    const ss = ss_();
    assertFreeModule_(tab, null);
    const all = questionTabs_();
    let sh;
    if (all.length) {
      sh = ss.getSheetByName(all[0]).copyTo(ss);
      sh.setName(tab);
      const nr = sh.getMaxRows(), nc = sh.getMaxColumns();
      if (nr > 1) sh.getRange(2, 1, nr - 1, nc).clearContent();
    } else {
      sh = ss.insertSheet(tab);
      sh.getRange(1, 1, 1, 14).setValues([[Q_HEADER, 'Tip', 'Soru Metni', 'Ek Dosya', 'Şık A', 'Şık B', 'Şık C', 'Şık D', 'Şık E',
        'Doğru Cevap', 'Diğer Kabul Edilen', 'Puan', 'Konu', 'Aktif']]);
    }
    placeModule_(sh, tab);
    return { tab: tab };
  });
}

function aApiRenameModule(code, oldTab, no, name) {
  assertAdmin_(code);
  oldTab = String(oldTab || '').trim();
  if (questionTabs_().indexOf(oldTab) < 0) throw new Error('Modül bulunamadı. Sayfayı yenileyin.');
  const tab = moduleTabName_(no, name);
  if (tab === oldTab) return { tab: tab };
  return withLock_(() => {
    assertFreeModule_(tab, oldTab);
    const sh = sheet_(oldTab);
    sh.setName(tab);
    replaceInColumn_(TAB.EXAMS, 3, v => v.trim() === oldTab ? tab : null);
    replaceInColumn_(TAB.ANSWERS, 4, v => v.trim() === oldTab ? tab : null);
    replaceInColumn_(TAB.TEACHERS, 4, v => {
      const list = splitTabs_(v);
      return list.indexOf(oldTab) < 0 ? null : list.map(x => x === oldTab ? tab : x).join(', ');
    });
    placeModule_(sh, tab);
    return { tab: tab };
  });
}

function aApiDeleteModule(code, tab) {
  assertAdmin_(code);
  tab = String(tab || '').trim();
  if (questionTabs_().indexOf(tab) < 0) throw new Error('Modül bulunamadı. Sayfayı yenileyin.');
  return withLock_(() => {
    const n = rows_(tab).filter(r => String(r[0]).trim()).length;
    if (n) throw new Error('Bu modülde ' + n + ' soru var. Önce soruları silin ya da modülü silmek yerine adını değiştirin.');
    const ex = readExams_().filter(e => e.tab === tab).map(e => e.id);
    if (ex.length) throw new Error('Bu modüle bağlı sınav var: ' + ex.join(', ') + '. Önce sınavı silin.');
    replaceInColumn_(TAB.TEACHERS, 4, v => {
      const list = splitTabs_(v);
      return list.indexOf(tab) < 0 ? null : list.filter(x => x !== tab).join(', ');
    });
    ss_().deleteSheet(sheet_(tab));
    return { ok: true };
  });
}

function moduleTabName_(no, name) {
  const n = Number(no);
  if (!(n >= 1 && n <= 99 && Math.floor(n) === n)) throw new Error('Modül numarası 1 ile 99 arasında bir tam sayı olmalı.');
  name = String(name || '').replace(/\s+/g, ' ').trim();
  if (!name) throw new Error('Modül adı boş olamaz.');
  if (/[\[\]*?\/\\:';,]/.test(name)) throw new Error('Modül adında şu karakterler kullanılamaz: [ ] * ? / \\ : \' ; ,');
  if (name.length > 80) throw new Error('Modül adı en fazla 80 karakter olabilir.');
  return 'M' + (n < 10 ? '0' + n : String(n)) + ' ' + name;
}

function assertFreeModule_(tab, exceptTab) {
  const no = tab.match(MODULE_RE)[1];
  ss_().getSheets().forEach(sh => {
    const nm = sh.getName();
    if (nm === exceptTab) return;
    if (nm.toLowerCase() === tab.toLowerCase()) throw new Error('"' + tab + '" adında bir sekme zaten var.');
    const m = nm.match(MODULE_RE);
    if (m && Number(m[1]) === Number(no) && String(sh.getRange(1, 1).getValue()).trim() === Q_HEADER)
      throw new Error(Number(no) + ' numaralı modül zaten var: ' + nm);
  });
}

/** Modül sekmesini numarasına göre diğer modül sekmelerinin arasına taşır. */
function placeModule_(sh, tab) {
  const ss = ss_();
  const no = Number(tab.match(MODULE_RE)[1]);
  const names = ss.getSheets().map(s => s.getName());
  const others = ss.getSheets().filter(s => s.getName() !== tab && String(s.getRange(1, 1).getValue()).trim() === Q_HEADER);
  if (!others.length) return;
  const next = others.filter(s => { const m = s.getName().match(MODULE_RE); return m && Number(m[1]) > no; })[0];
  let pos = next ? names.indexOf(next.getName()) : names.indexOf(others[others.length - 1].getName()) + 1;  // 0 tabanlı hedef
  if (names.indexOf(tab) < pos) pos--;
  ss.setActiveSheet(sh);
  ss.moveActiveSheet(pos + 1);
}

function splitTabs_(v) {
  return String(v || '').split(/[,;]/).map(s => s.trim()).filter(Boolean);
}

/** fn(değer) null dışında bir şey döndürürse hücre güncellenir. */
function replaceInColumn_(tabName, col, fn) {
  const sh = sheet_(tabName);
  const n = sh.getLastRow() - 1;
  if (n < 1) return 0;
  const rg = sh.getRange(2, col, n, 1);
  const v = rg.getValues();
  let changed = 0;
  const out = v.map(r => {
    const x = fn(String(r[0] == null ? '' : r[0]));
    if (x === null || x === undefined) return [r[0]];
    changed++; return [x];
  });
  if (changed) rg.setValues(out);
  return changed;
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

function tApiQuestions(code, tab) {
  assertTab_(findTeacher_(code), tab);
  return readQuestions_(tab).map(q => ({
    id: q.id, type: q.type, text: q.text, attachment: q.attachment,
    options: LETTERS.map(l => q.options[l] || ''),
    correct: q.correct, alternatives: q.alternatives, points: q.points,
    topic: q.topic, active: q.active
  }));
}

function tApiSaveQuestion(code, tab, q) {
  assertTab_(findTeacher_(code), tab);
  return withLock_(() => {
    const sh = sheet_(tab);
    const values = sh.getDataRange().getValues();
    let id = String(q.id || '').trim();
    if (!id) id = nextQuestionId_(tab, values.slice(1).map(r => String(r[0]).trim()));
    const opts = (q.options || []).slice(0, 5);
    while (opts.length < 5) opts.push('');
    const row = [id, String(q.type || ''), String(q.text || ''), String(q.attachment || '').trim()]
      .concat(opts.map(o => String(o || '').trim()))
      .concat([String(q.correct == null ? '' : q.correct).trim(), String(q.alternatives || '').trim(),
        Number(q.points) > 0 ? Number(q.points) : 1, String(q.topic || '').trim(), q.active !== false]);
    const problems = validateQuestionRows_(tab, [row]).map(p => p.replace(/^.*?satır \d+: /, ''));
    if (problems.length) throw new Error(problems.join(' '));
    const safe = row.map(v => typeof v === 'string' && /^[=+@]/.test(v) ? "'" + v : v);
    let at = -1;
    for (let i = 1; i < values.length; i++) if (String(values[i][0]).trim() === id) { at = i + 1; break; }
    if (at > 0 && q.isNew) throw new Error(id + ' kimlikli bir soru zaten var. Başka bir ID yazın ya da boş bırakın.');
    if (at < 0 && !q.isNew) throw new Error(id + ' kimlikli soru bulunamadı. Sayfayı yenileyin.');
    if (at < 0) at = lastFilledRow_(values) + 1;
    sh.getRange(at, 1, 1, 14).setValues([safe]);
    return { id: id };
  });
}

/**
 * Toplu soru içe aktarma. rows: [{id, type, text, attachment, options[5], correct, alternatives, points, topic, active}]
 * Geçersiz satırlar atlanır ve nedeni döner; ID boşsa otomatik verilir.
 */
function tApiImportQuestions(code, tab, rows) {
  assertTab_(findTeacher_(code), tab);
  if (!Array.isArray(rows) || !rows.length) throw new Error('İçe aktarılacak soru yok.');
  if (rows.length > 1000) throw new Error('Tek seferde en fazla 1000 soru aktarılabilir.');
  return withLock_(() => {
    const sh = sheet_(tab);
    const values = sh.getDataRange().getValues();
    const ids = values.slice(1).map(r => String(r[0]).trim()).filter(Boolean);
    const used = {};
    ids.forEach(i => { used[i] = true; });
    const out = [], added = [], skipped = [];
    rows.forEach((q, i) => {
      const line = (i + 1) + '. satır: ';
      const type = normType_(q.type);
      if (!type) { skipped.push(line + 'tip anlaşılamadı ("' + (q.type || '') + '")'); return; }
      let id = String(q.id || '').trim();
      if (id && used[id]) { skipped.push(line + id + ' kimlikli soru zaten var'); return; }
      if (!id) id = nextQuestionId_(tab, Object.keys(used));
      const opts = (q.options || []).slice(0, 5).map(o => String(o == null ? '' : o).trim());
      while (opts.length < 5) opts.push('');
      let correct = String(q.correct == null ? '' : q.correct).trim();
      if (type === TYPE.MC && correct.length > 1 && !/^[A-Ea-e]\W*$/.test(correct)) {
        const k = opts.findIndex(o => o && normalize_(o) === normalize_(correct));
        if (k >= 0) correct = LETTERS[k];
      }
      if (type === TYPE.TF && tfOf_(correct)) correct = tfOf_(correct);
      const row = [id, type, String(q.text || '').trim(), String(q.attachment || '').trim()].concat(opts)
        .concat([correct, String(q.alternatives || '').trim(), Number(q.points) > 0 ? Number(q.points) : 1,
          String(q.topic || '').trim(), parseBool_(q.active, true)]);
      const problems = validateQuestionRows_(tab, [row]).map(p => p.replace(/^.*?satır \d+: /, ''));
      if (problems.length) { skipped.push(line + problems.join(' ')); return; }
      used[id] = true;
      out.push(row.map(v => safeText_(v)));
      added.push(id);
    });
    if (out.length) sh.getRange(lastFilledRow_(values) + 1, 1, out.length, 14).setValues(out);
    return { added: added, skipped: skipped };
  });
}

function normType_(t) {
  const n = normalize_(t).replace(/[^a-z]/g, '');
  if (!n) return '';
  if (/^(cs|coktan|mc|multiple|test)/.test(n)) return TYPE.MC;
  if (/^(dy|dogru|tf|true)/.test(n)) return TYPE.TF;
  if (/^(kisa|kc|short|acik)/.test(n)) return TYPE.SHORT;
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

function tApiSetActive(code, tab, id, active) {
  assertTab_(findTeacher_(code), tab);
  return withLock_(() => {
    const at = findRowById_(sheet_(tab), id);
    sheet_(tab).getRange(at, 14).setValue(!!active);
    return { ok: true };
  });
}

function tApiDeleteQuestion(code, tab, id) {
  assertTab_(findTeacher_(code), tab);
  return withLock_(() => {
    const sh = sheet_(tab);
    sh.deleteRow(findRowById_(sh, id));
    return { ok: true };
  });
}

function tApiUpload(code, tab, name, mime, b64) {
  assertTab_(findTeacher_(code), tab);
  const bytes = Utilities.base64Decode(String(b64 || ''));
  if (!bytes.length) throw new Error('Dosya boş.');
  if (bytes.length > MAX_UPLOAD_BYTES) throw new Error('Dosya 20 MB sınırını aşıyor.');
  const safeName = tab.split(' ')[0] + ' - ' + String(name || 'ek').replace(/[\\/:*?"<>|]/g, '_');
  const file = attachFolder_().createFile(Utilities.newBlob(bytes, mime || 'application/octet-stream', safeName));
  file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { url: file.getUrl(), name: safeName };
}

function tApiExams(code, tab) {
  assertTab_(findTeacher_(code), tab);
  const active = readQuestions_(tab).filter(q => q.active).length;
  const exams = readExams_().filter(e => e.tab === tab).map(e => ({
    id: e.id, title: e.title, minutes: e.minutes, count: e.count,
    open: e.open ? fmtInput_(e.open) : '', close: e.close ? fmtInput_(e.close) : '',
    active: e.active, shuffleQ: e.shuffleQ, shuffleO: e.shuffleO, desc: e.desc
  }));
  return { exams: exams, activeQuestions: active };
}

function tApiSaveExam(code, tab, x, isNew) {
  assertTab_(findTeacher_(code), tab);
  const id = String(x.id || '').trim().toUpperCase().replace(/\s+/g, '-');
  if (!id) throw new Error('Sınav kodu boş olamaz.');
  if (!String(x.title || '').trim()) throw new Error('Sınav başlığı boş olamaz.');
  const open = parseInput_(x.open), close = parseInput_(x.close);
  if (open && close && open >= close) throw new Error('Açılış zamanı kapanıştan önce olmalı.');
  return withLock_(() => {
    const sh = sheet_(TAB.EXAMS);
    const values = sh.getDataRange().getValues();
    let at = -1;
    for (let i = 1; i < values.length; i++) if (String(values[i][0]).trim() === id) { at = i + 1; break; }
    if (at > 0 && isNew) throw new Error(id + ' kodlu bir sınav zaten var. Başka bir kod seçin.');
    if (at > 0 && String(values[at - 1][2]).trim() !== tab) throw new Error(id + ' kodu başka bir modülün sınavı.');
    if (at < 0 && !isNew) throw new Error('Sınav bulunamadı. Sayfayı yenileyin.');
    if (at < 0) at = lastFilledRow_(values) + 1;
    sh.getRange(at, 1, 1, 11).setValues([[id, String(x.title).trim(), tab,
      Number(x.minutes) > 0 ? Number(x.minutes) : 30, Number(x.count) > 0 ? Math.floor(Number(x.count)) : '',
      open || '', close || '', !!x.active, !!x.shuffleQ, !!x.shuffleO, String(x.desc || '')]]);
    return { id: id };
  });
}

function tApiDeleteExam(code, tab, id) {
  assertTab_(findTeacher_(code), tab);
  return withLock_(() => {
    const sh = sheet_(TAB.EXAMS);
    const v = sh.getDataRange().getValues();
    for (let i = 1; i < v.length; i++) {
      if (String(v[i][0]).trim() === String(id).trim()) {
        if (String(v[i][2]).trim() !== tab) throw new Error('Bu sınav başka bir modüle ait.');
        sh.deleteRow(i + 1);
        return { ok: true };
      }
    }
    throw new Error('Sınav bulunamadı.');
  });
}

function tApiResults(code, tab) {
  assertTab_(findTeacher_(code), tab);
  const ids = {};
  readExams_().filter(e => e.tab === tab).forEach(e => { ids[e.id] = e.title; });
  const results = rows_(TAB.RESULTS).filter(r => ids[String(r[1]).trim()]).map(r => ({
    at: isDate_(r[0]) ? fmtDate_(r[0]) : String(r[0]), exam: String(r[1]), code: String(r[2]), name: String(r[3]),
    score: Number(r[4]) || 0, total: Number(r[5]) || 0, right: Number(r[7]) || 0, wrong: Number(r[8]) || 0,
    blank: Number(r[9]) || 0, minutes: Number(r[10]) || 0, how: String(r[11])
  }));
  const qtext = {};
  readQuestions_(tab).forEach(q => { qtext[q.id] = q.text; });
  const stats = {};
  rows_(TAB.ANSWERS).filter(r => String(r[3]).trim() === tab).forEach(r => {
    const id = String(r[4]).trim();
    if (!qtext[id]) return;   // silinmiş soruların eski cevapları istatistikte gösterilmez
    const s = stats[id] || (stats[id] = { id: id, text: qtext[id], n: 0, right: 0 });
    s.n++; s.right += Number(r[7]) === 1 ? 1 : 0;
  });
  const qstats = Object.keys(stats).map(k => stats[k]).sort((a, b) => a.right / a.n - b.right / b.n);
  return { exams: ids, results: results, questions: qstats };
}

function findTeacher_(code) {
  const c = String(code || '').trim().toUpperCase();
  if (!c) throw new Error('Giriş kodunu girin.');
  let r;
  try { r = rows_(TAB.TEACHERS).filter(x => String(x[0]).trim().toUpperCase() === c)[0]; }
  catch (e) { throw new Error('Eğitmenler sekmesi bulunamadı.'); }
  if (!r) throw new Error('Bu giriş kodu bulunamadı.');
  const all = questionTabs_();
  const admin = String(r[2] || '').trim() === 'Yönetici';
  const tabs = admin ? all : String(r[3] || '').split(/[,;]/).map(s => s.trim()).filter(s => all.indexOf(s) >= 0);
  return { code: c, name: String(r[1] || '').trim() || c, tabs: tabs, admin: admin };
}

function assertTab_(t, tab) {
  if (t.tabs.indexOf(String(tab)) < 0) throw new Error('Bu modül sekmesinde yetkiniz yok.');
}

function questionTabs_() {
  const key = n => { const m = n.match(MODULE_RE); return m ? Number(m[1]) : 1000; };
  return ss_().getSheets()
    .filter(sh => String(sh.getRange(1, 1).getValue()).trim() === Q_HEADER)
    .map((sh, i) => ({ n: sh.getName(), i: i }))
    .sort((a, b) => key(a.n) - key(b.n) || a.i - b.i)
    .map(x => x.n);
}

function nextQuestionId_(tab, ids) {
  let prefix = '', max = 0;
  // Silinmiş soruların kimlikleri, eski cevaplar yeni soruya karışmasın diye yeniden verilmez.
  try {
    rows_(TAB.ANSWERS).forEach(r => { if (String(r[3]).trim() === tab) ids = ids.concat([String(r[4]).trim()]); });
  } catch (e) {}
  ids.forEach(id => {
    const m = id.match(/^(.*?)(\d+)$/);
    if (m && Number(m[2]) >= max) { max = Number(m[2]); prefix = m[1]; }
  });
  if (!prefix) prefix = tab.split(' ')[0].toUpperCase() + '-';
  const n = max + 1;
  return prefix + (n < 10 ? '0' + n : String(n));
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
