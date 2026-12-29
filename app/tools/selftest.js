'use strict';
// Otomatik test. Geçici bir veritabanında ve kapıda gerçek sunucuyu çalıştırır: node tools/selftest.js
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert'), crypto = require('crypto');
const { DatabaseSync } = require('node:sqlite');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sinav-test-'));

/* ---------- Eski (modüllü) sürümden kalma veritabanı ---------- */
{
  const db = new DatabaseSync(path.join(dir, 'sinav.db'));
  db.exec('CREATE TABLE sheets (name TEXT PRIMARY KEY, ord INTEGER NOT NULL); CREATE TABLE rows (sheet TEXT NOT NULL, idx INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (sheet, idx)); CREATE TABLE props (k TEXT PRIMARY KEY, v TEXT);');
  const now = Date.now(), d = t => ({ $d: t });
  const mc = (id, text) => [id, 'Çoktan seçmeli', text, '', 'x', 'y', '', '', '', 'B', '', 10, '', true];
  const S = {
    'Sınavlar': [['Sınav Kodu'], ['M01-F', 'Eski 1', 'M01 Temel', 30, '', '', '', true, false, false, ''], ['M02-F', 'Eski 2', 'M02 Ağ', 30, '', '', '', true, false, false, '']],
    'Öğrenciler': [['Öğrenci Kodu'], ['ESKI01', 'Şule Işık', 's@x.com', 'A']],
    'Eğitmenler': [['Giriş Kodu'], ['YONETICI', 'Yön', 'Yönetici', '', ''], ['EGITMEN2', 'Zeynep', 'Eğitmen', 'M02 Ağ', '']],
    'M01 Temel': [['Soru ID'], mc('S-1', 'Birinci')], 'M02 Ağ': [['Soru ID'], mc('S-1', 'Aynı kimlik'), mc('M02-02', 'İkinci')],
    'Sonuçlar': [['Teslim Zamanı'], [d(now), 'M01-F', 'ESKI01', 'Şule Işık', 10, 10, 1, 1, 0, 0, 3, 'Öğrenci teslim etti']],
    'Cevaplar': [['Teslim Zamanı'], [d(now), 'M01-F', 'ESKI01', 'M01 Temel', 'S-1', 'B) y', 'B) y', 1, 10]],
    'Oturumlar': [['Öğrenci Kodu'], ['ESKI01', 'M01-F', d(now), d(now), '[{"id":"S-1","o":["A","B"]}]', '{"S-1":"B"}', 'Tamamlandı', d(now)],
      ['ESKI01', 'M02-F', d(now), d(now + 1800000), '[{"id":"S-1","o":["A","B"]},{"id":"M02-02","o":["A","B"]}]', '{"S-1":"B"}', 'Devam', d(now)]]
  };
  Object.keys(S).forEach((n, i) => { db.prepare('INSERT INTO sheets VALUES (?,?)').run(n, i); S[n].forEach((r, k) => db.prepare('INSERT INTO rows VALUES (?,?,?)').run(n, k, JSON.stringify(r))); });
  db.close();
}

process.env.DATA_DIR = dir; process.env.PORT = process.env.TEST_PORT || '39127'; process.env.BASE_URL = 'https://ornek.test';
const { server, book, rt } = require('../server');
const URL_ = 'http://127.0.0.1:' + process.env.PORT;
const C = (n, ...a) => rt.call(n, a);
const post = async (fn, ...a) => (await fetch(URL_ + '/api/' + fn, { method: 'POST', body: JSON.stringify(a) })).json();
const yukle = async (code, exam, q, name, body) => (await fetch(URL_ + '/yukle', { method: 'POST', headers: { 'X-Giris-Kodu': code, 'X-Sinav': exam, 'X-Soru': q, 'X-Dosya-Adi': encodeURIComponent(name) }, body })).json();
const setDeadline = (code, exam, ms) => { const s = book.getSheetByName('Oturumlar'); s.data.forEach((r, i) => { if (r[0] === code && r[1] === exam) { r[3] = new Date(Date.now() + ms); s.dirty.add(i); } }); };
const A = 'YONETICI';

(async () => {
  /* Eski veriden geçiş */
  assert.deepStrictEqual(C('tApiQuestions', A, '').map(q => q.id), ['S-1', 'S-1-2', 'M02-02']);
  assert.deepStrictEqual(C('tApiQuestions', A, 'M02-F').map(q => [q.no, q.id]), [[1, 'S-1-2'], [2, 'M02-02']]);
  assert.deepStrictEqual(C('tApiExams', 'EGITMEN2').exams.map(e => e.id), ['M02-F']);
  assert.throws(() => C('tApiQuestions', 'EGITMEN2', 'M01-F'), /yetkiniz/);
  const eski = C('apiStart', 'ESKI01', 'M02-F');
  assert.deepStrictEqual(eski.saved, { 'S-1-2': 'B' });
  C('apiSubmit', 'ESKI01', 'M02-F', { 'S-1-2': 'B', 'M02-02': 'A' }, false);
  assert.strictEqual(C('tApiResults', 'EGITMEN2').results[0].score, 10);
  assert.strictEqual(C('aApiOverview', A).students[0].grades['M01-F'].pct, 100);
  assert.strictEqual(fs.readdirSync(path.join(dir, 'backups')).filter(f => /^guncelleme-oncesi/.test(f)).length, 1);

  /* Sınav oluştur, soru ekle, havuzdan seç, sırala */
  const T = C('aApiSaveTeacher', A, { name: 'Ali Hoca', role: 'Eğitmen' }, true).code;
  const E = C('tApiSaveExam', T, { title: 'Uygulama', minutes: 60, active: true, rules: 'Kopya yasak' }, true).id;
  assert.strictEqual(E, 'SINAV-01');
  assert.throws(() => C('tApiSaveExam', 'EGITMEN2', { id: E, title: 'x', minutes: 1 }, false), /bulunamadı/);
  const q1 = C('tApiSaveQuestion', T, E, { isNew: true, type: 'Dosya yükleme', text: 'Pcap analizi', instructions: 'Rapor yükleyin', fileTypes: '.PDF; pcap', points: 30 }).id;
  const q2 = C('tApiSaveQuestion', T, E, { isNew: true, type: 'Kısa cevap', text: '=1+1', correct: '2', points: 10 }).id;
  const q3 = C('tApiSaveQuestion', T, '', { isNew: true, type: 'Dosya yükleme', text: 'Topoloji', fileTypes: 'pdf', points: 20 }).id;
  assert.throws(() => C('tApiSaveQuestion', T, E, { isNew: true, type: 'Kısa cevap', text: 'x' }), /Doğru cevap/);
  assert.throws(() => C('tApiSetExamQuestions', T, E, [q1, 'M02-02']), /yetkiniz/);
  C('tApiSetExamQuestions', T, E, [q3, q1, q2]);
  assert.deepStrictEqual(C('tApiQuestions', T, E).map(q => [q.no, q.id]), [[1, q3], [2, q1], [3, q2]]);
  const imp = C('tApiImportQuestions', T, E, [{ type: 'Dosya', text: 'İçe aktarılan', fileTypes: 'zip' }, { type: 'kısa', text: 'cevapsız' }]);
  assert.deepStrictEqual([imp.added.length, imp.skipped.length], [1, 1]);
  C('tApiSetExamQuestions', T, E, [q3, q1, q2]);

  /* Öğrenci: kayıt no, kurallar, sıra, talimat */
  const st = C('aApiAddStudents', A, [{ name: 'Ayşe Çağla Yılmaz' }, { name: 'Can Tan' }]).added;
  const [ayse, can] = st.map(s => s.code);
  assert.deepStrictEqual(C('aApiPeople', A).students.map(s => s.no), [1, 2, 3]);
  C('aApiDeleteStudent', A, can);
  const can2 = C('aApiAddStudents', A, [{ name: 'Can Tan' }]).added[0].code;
  assert.strictEqual(C('aApiPeople', A).students[2].no, 4, 'silinen kayıt numarası yeniden verilmemeli');
  assert.ok(C('apiLogin', ayse).exams.some(e => e.id === E && e.rules === 'Kopya yasak'));
  assert.throws(() => C('apiStart', ayse, E), /kabul/);
  const s = C('apiStart', ayse, E, true);
  assert.deepStrictEqual(s.questions.map(q => q.key), [q3, q1, q2]);
  assert.strictEqual(s.questions[1].instructions, 'Rapor yükleyin');
  assert.ok(!JSON.stringify(s).includes('"correct"'));
  C('apiStart', can2, E, true);

  /* Yükleme: ad, sürüm, ilişki, reddedilenler */
  const pdf = crypto.randomBytes(300000);
  assert.match((await yukle(ayse, E, q1, 'virus.exe', pdf)).error, /türü/);
  assert.match((await yukle(ayse, E, q2, 'a.pdf', pdf)).error, /yüklenmez/);
  assert.match((await yukle('YOKYOK', E, q1, 'a.pdf', pdf)).error, /bulunamadı/);
  assert.match((await yukle(ayse, E, q1, 'bos.pdf', Buffer.alloc(0))).error, /boş/);
  assert.match((await yukle(ayse, E, q1, 'buyuk.pdf', Buffer.alloc(20 * 1024 * 1024 + 1))).error, /20 MB/);
  let up = await yukle(ayse, E, q1, '../../ödevim (son).PDF', pdf);
  assert.strictEqual(up.r.name, 'S02_Ayse-Cagla-Yilmaz_K0002_v1.pdf');
  up = await yukle(ayse, E, q1, 'yeni.pcap', pdf);
  assert.strictEqual(up.r.name, 'S02_Ayse-Cagla-Yilmaz_K0002_v2.pcap');
  await yukle(can2, E, q1, 'kopya.pcap', pdf);
  assert.strictEqual(C('apiStart', ayse, E).questions[1].file.orig, 'yeni.pcap');
  await new Promise(r => setTimeout(r, 200));
  assert.strictEqual(fs.readdirSync(path.join(dir, 'teslimler')).length, 2, 'eski sürüm silinmeli');
  assert.strictEqual(fs.readdirSync(path.join(dir, 'gecici')).length, 0);

  /* Teslim, bekleyen puan, puanlama */
  assert.throws(() => C('tApiGrade', T, E, ayse, q1, 10, ''), /henüz/);
  C('apiSubmit', ayse, E, { [q2]: '2' }, false);
  assert.match((await yukle(ayse, E, q1, 'gec.pcap', pdf)).error, /oturumu bulunamadı/);
  const res = () => C('tApiResults', T).results.filter(r => r.code === ayse)[0];
  assert.deepStrictEqual([res().score, res().total, res().pending, res().right, res().blank], [10, 60, 1, 1, 1]);
  assert.throws(() => C('tApiGrade', T, E, ayse, q1, 31, ''), /0 ile 30/);
  assert.throws(() => C('tApiGrade', 'EGITMEN2', E, ayse, q1, 5, ''), /yetkiniz/);
  C('tApiGrade', T, E, ayse, q1, '25,5', 'İyi');
  assert.deepStrictEqual([res().score, res().pending], [35.5, 0]);
  C('tApiGrade', T, E, ayse, q1, 20, 'Düzeltme');
  assert.strictEqual(res().score, 30);
  C('tApiGrade', T, E, ayse, q1, '', '');
  assert.deepStrictEqual([res().score, res().pending], [10, 1]);
  const sub = C('tApiSubmissions', T, E);
  assert.strictEqual(sub.rows.length, 4);
  assert.deepStrictEqual(sub.rows.find(r => r.code === ayse && r.qid === q1).file.same, ['Can Tan']);

  /* Sayfası kapanan öğrencinin sınavı süre bitince teslim edilir */
  setDeadline(can2, E, -120000);
  assert.strictEqual(C('tApiResults', T).results.find(r => r.code === can2).how, 'Süre doldu');
  /* Süre bitmeden başlayan yükleme, oturum kapansa da kabul edilir ve sonuca yansır */
  {
    const id = 'f'.repeat(24);
    const f = { id, size: 1, sha: 'x', orig: 'a.pdf', startedAt: Date.now() - 130000 };
    rt.ctx.uploadCommit_(can2, E, q3, f, n => { fs.mkdirSync(path.join(dir, 'teslimler', id)); fs.writeFileSync(path.join(dir, 'teslimler', id, n), 'a'); });
    assert.strictEqual(C('tApiResults', T).results.find(r => r.code === can2).pending, 2);
    assert.throws(() => rt.ctx.uploadCommit_(can2, E, q3, Object.assign({}, f, { startedAt: Date.now() }), () => {}), /Süre doldu/);
  }

  /* İndirme: yalnızca yetkili, tek kullanımlık */
  assert.match((await post('tApiDownload', 'EGITMEN2', { exam: E })).error, /yetkiniz/);
  assert.match((await post('tApiDownload', ayse, { exam: E })).error, /bulunamadı/);
  const fid = sub.rows.find(r => r.code === ayse && r.qid === q1).file.id;
  const link = (await post('tApiDownload', T, { exam: E, file: fid })).r.url;
  const got = Buffer.from(await (await fetch(URL_ + link)).arrayBuffer());
  assert.ok(got.equals(pdf));
  assert.strictEqual((await fetch(URL_ + link)).status, 404);
  assert.strictEqual((await fetch(URL_ + '/dosya/' + fid + '/' + up.r.name)).status, 404);
  const zip = Buffer.from(await (await fetch(URL_ + (await post('tApiDownload', T, { exam: E })).r.url)).arrayBuffer());
  if (process.env.ZIP_CIKTI) fs.writeFileSync(process.env.ZIP_CIKTI, zip);
  assert.ok(zip.includes('SINAV-01/S02/' + up.r.name) && zip.includes('teslim-listesi.csv'));

  /* Çoklu seçim ve rastgele şık sırası */
  {
    const X = C('tApiSaveExam', T, { title: 'Çoklu', minutes: 30, active: true, shuffleO: false }, true).id;
    const o = ['TCP', 'ARP', 'UDP', 'IP', 'ICMP'], yeni = d => C('tApiSaveQuestion', T, X, Object.assign({ isNew: true, text: 's', options: o, points: 10 }, d)).id;
    const m = yeni({ type: 'Çoklu seçim', correct: 'C,A' }), tek = yeni({ type: 'Çoktan seçmeli', correct: 'B' });
    assert.strictEqual(C('tApiQuestions', T, X)[0].correct, 'A,C');
    assert.throws(() => yeni({ type: 'Çoklu seçim', correct: '' }), /Doğru cevap boş/);
    assert.throws(() => yeni({ type: 'Çoklu seçim', correct: 'A,C', options: ['x', 'y'] }), /dolu şık/);
    assert.throws(() => yeni({ type: 'Çoktan seçmeli', correct: 'A,C' }), /Çoklu seçim/);
    const kod = C('aApiAddStudents', A, Array.from({ length: 40 }, (_, i) => ({ name: 'Aday ' + i }))).added.map(s => s.code);
    const sira = kod.map(k => { const s = C('apiStart', k, X); assert.ok(!JSON.stringify(s).includes('"correct"')); return s.questions.map(q => q.options.map(v => v.k).join('')); });
    [0, 1].forEach(i => assert.ok(new Set(sira.map(s => s[i])).size > 10, 'şık sırası adaydan adaya değişmeli'));
    sira.forEach(s => s.forEach(v => assert.strictEqual(v.split('').sort().join(''), 'ABCDE')));
    assert.deepStrictEqual(C('apiStart', kod[0], X).questions.map(q => q.options.map(v => v.k).join('')), sira[0], 'yenileyince sıra değişmemeli');
    [['A,C', 10], ['C,A', 10], ['A', 0], ['A,B,C', 0], ['A,B', 0], ['', 0]].forEach(([v, p], i) => {
      C('apiSubmit', kod[i], X, { [m]: v }, false);
      const r = C('tApiResults', T).results.find(r => r.code === kod[i] && r.exam === X);
      assert.deepStrictEqual([r.score, r.blank], [p, v ? 1 : 2], v);
    });
    C('apiSubmit', kod[6], X, { [m]: 'A,C', [tek]: 'B' }, false);
    assert.strictEqual(C('tApiResults', T).results.find(r => r.code === kod[6]).score, 20);
    const im = C('tApiImportQuestions', T, X, [{ type: 'Çoklu', text: 'i', options: o, correct: 'a ve c' }, { type: 'Çoklu seçim', text: 'i', options: o, correct: 'AE' }, { type: 'ÇS', text: 'i', options: o, correct: 'A,C' }, { type: 'ÇS', text: 'i', options: o, correct: 'UDP' }]);
    assert.deepStrictEqual([im.added.length, im.skipped.length], [3, 1]);
    assert.deepStrictEqual(C('tApiQuestions', T, X).slice(2).map(q => q.correct), ['A,C', 'A,E', 'C']);
  }

  /* 5'ten fazla şık ve seçilecek şık sayısı */
  {
    const X = C('tApiSaveExam', T, { title: 'Portlar', minutes: 30, active: true }, true).id;
    const o = ['11', '12', '13', '14', '15', '16', '17', '18'], satir = d => Object.assign({ type: 'Çoklu seçim', text: 'p', options: o, points: 25 }, d);
    const im = C('tApiImportQuestions', T, X, [satir({ correct: '12\n16\n18', pick: '3' }), satir({ correct: '12, 18' }), satir({ correct: '12|16', pick: 3 }), satir({ correct: '12|99' }),
      { type: 'ÇS', text: 'p', options: o, correct: 'H' }]);
    assert.deepStrictEqual([im.added.length, im.skipped.length], [3, 2]);
    const qs = C('tApiQuestions', T, X);
    assert.deepStrictEqual(qs.map(q => [q.correct, q.pick, q.options.length]), [['B,F,H', true, 8], ['B,H', false, 8], ['H', false, 8]]);
    C('tApiSaveQuestion', T, X, Object.assign({}, qs[0], { isNew: false }));
    assert.deepStrictEqual(C('tApiQuestions', T, X)[0], qs[0]);
    const k = C('aApiAddStudents', A, [{ name: 'Port Aday' }]).added[0].code, s = C('apiStart', k, X);
    assert.deepStrictEqual(s.questions.map(q => [q.options.length, q.pick]), [[8, 3], [8, 0], [8, 0]]);
    C('apiSubmit', k, X, { [qs[0].id]: 'H,B,F', [qs[1].id]: 'B', [qs[2].id]: 'H' }, false);
    assert.strictEqual(C('tApiResults', T).results.find(r => r.code === k).score, 25 + qs[2].points);
  }

  /* Tek oturum, farklı cihaz ve IP işareti, kayıtlar */
  {
    const { kayit } = require('../server');
    const X = C('tApiSaveExam', T, { title: 'Oturum', minutes: 30, active: true }, true).id;
    const yeni = d => C('tApiSaveQuestion', T, X, Object.assign({ isNew: true, type: 'Çoktan seçmeli', text: 'c', options: ['x', 'y'], correct: 'B', points: 10 }, d)).id;
    const q = yeni({}), q2 = yeni({}), f = yeni({ type: 'Dosya yükleme', fileTypes: 'pdf' });
    const k = C('aApiAddStudents', A, [{ name: 'Tek Oturum' }]).added[0].code;
    const is = (cihaz, ip) => async (fn, ...a) => (await fetch(URL_ + '/api/' + fn, { method: 'POST', headers: { 'X-Cihaz': cihaz, 'X-Forwarded-For': ip }, body: JSON.stringify(a) })).json();
    const pc = is('cihaz-1', '10.0.0.5'), pcYeniIp = is('cihaz-1', '88.1.2.3'), tel = is('cihaz-2', '10.0.0.5');
    const tamam = async p => { const d = await p; assert.ok(d.ok, d.error); return d.r; }, ret = async p => { const d = await p; assert.strictEqual(d.ok, false); assert.match(d.error, /açık bir oturum/); };
    const canli = () => C('tApiLive', T, X)[0];
    await tamam(pc('apiLogin', k)); await ret(tel('apiLogin', k));   // sınavdan önce de tek oturum
    await tamam(pc('apiStart', k, X, true));
    await ret(tel('apiLogin', k)); await ret(tel('apiLogin', k)); await ret(tel('apiStart', k, X, true)); await ret(tel('apiSave', k, X, { [q]: 'A' })); await ret(tel('apiSubmit', k, X, {}, false)); await ret(post('apiLogin', k));
    await ret((await fetch(URL_ + '/yukle', { method: 'POST', headers: { 'X-Giris-Kodu': k, 'X-Sinav': X, 'X-Soru': f, 'X-Dosya-Adi': 'a.pdf', 'X-Cihaz': 'cihaz-2' }, body: 'x' })).json());
    await tamam(pc('apiSave', k, X, { [q]: 'A' }, true));
    await tamam(pcYeniIp('apiSave', k, X, { [q]: 'B' }, true));   // farklı IP engellenmez
    assert.deepStrictEqual([canli().ips, canli().devices, canli().online], [['10.0.0.5', '88.1.2.3'], 1, true]);
    assert.ok(canli().blocked > 0 && !JSON.stringify(canli()).includes('cihaz-1'));
    await post('apiLogout', k, 'cihaz-2'); await ret(tel('apiPing', k));   // başka cihaz oturumu kapatamaz
    await post('apiLogout', k, 'cihaz-1');
    assert.strictEqual(canli().online, false);
    await tamam(tel('apiLogin', k));   // çıkıştan sonra başka cihaz girer
    assert.deepStrictEqual((await tamam(tel('apiStart', k, X))).saved, { [q]: 'B' });
    await ret(pc('apiPing', k)); await ret(pc('apiSave', k, X, { [q]: 'A' }, true));
    rt.ctx.OPEN[k].t -= 151000; await tamam(pc('apiPing', k)); await ret(tel('apiPing', k));   // sessiz kalan cihazın oturumu düşer
    assert.throws(() => C('tApiCloseSession', 'EGITMEN2', X, k), /yetkiniz/);
    await tamam(post('tApiCloseSession', T, X, k)); await tamam(tel('apiSave', k, X, { [q2]: 'B' }, true));
    await tamam(tel('apiSubmit', k, X, {}, true, true));   // iki cihazın cevapları birleşir
    const r = C('tApiResults', T).results.find(r => r.code === k);
    assert.deepStrictEqual([r.score, r.ips, r.devices], [20, 2, 2]);
    await post('apiLogin', 'GIZLIKOD9');
    await post('tApiSaveQuestion', T, X, { id: q, isNew: false, type: 'Çoktan seçmeli', text: 'c', options: ['x', 'y'], correct: 'A', points: 5 });
    await post('tApiGrade', T, E, ayse, q1, 7, '');
    const oku = async o => (await post('aApiKayitlar', A, o)).r;
    assert.ok((await oku({ tur: 'İkinci giriş engellendi', uyari: true })).total >= 5);
    assert.strictEqual((await oku({ tur: 'Farklı cihaz' })).total, 1);
    assert.strictEqual((await oku({ tur: 'Farklı IP', uyari: true, sinav: X })).total, 1);
    assert.deepStrictEqual((await oku({ tur: 'Cevap', sinav: X })).rows.map(x => x.detay.split(': ')[1]).reverse(), ['(boş) → A) x', 'A) x → B) y', '(boş) → B) y']);
    assert.match((await oku({ tur: 'Hatalı giriş' })).rows[0].detay, /GI\*{7}/);
    assert.ok(!JSON.stringify(await oku({ hepsi: true })).includes('GIZLIKOD9'));
    assert.match((await oku({ tur: 'Soru', ara: q })).rows[0].detay, /Doğru cevap: B → A · Puan: 10 → 5/);
    assert.match((await oku({ tur: 'Puanlama' })).rows[0].detay, /Ayşe Çağla Yılmaz.*\(yok\) → 7/);
    assert.match((await post('aApiKayitlar', T, {})).error, /yönetici/);
    book.db.prepare('UPDATE kayitlar SET t = ? WHERE tur = ?').run(Date.now() - 91 * 86400000, 'Farklı IP');
    assert.strictEqual(kayit.purge(), 1);
    C('tApiGrade', T, E, ayse, q1, '', '');
  }

  /* Koruma kuralları ve dışarıya kapalı fonksiyonlar */
  assert.throws(() => C('tApiDeleteQuestion', T, q1), /teslim edilmiş/);
  assert.throws(() => C('tApiDeleteExam', T, E), /teslim edilmiş/);
  assert.throws(() => C('uploadCommit_'), /Bilinmeyen/);
  assert.throws(() => C('finalize_'), /Bilinmeyen/);
  C('tApiDeleteQuestion', A, 'M02-02');
  assert.deepStrictEqual(C('tApiQuestions', A, 'M02-F').map(q => q.id), ['S-1-2']);
  const att = C('tApiUpload', T, 'trafik.pcap', '', Buffer.from('pcap').toString('base64')).url;
  assert.strictEqual(await (await fetch(URL_ + new URL(att).pathname)).text(), 'pcap');

  /* Kalın yazı işaretleri sonuçlara ve karşılaştırmaya karışmaz */
  {
    const p = rt.ctx.plain_;
    assert.deepStrictEqual(['a **b c** d', '**x**', "**ituctf.com.tr**'de", '**a** **b**', '2 ** 3 ** 4', '2**3**2', 'ls /**/a/**', '** x **'].map(p),
      ['a b c d', 'x', "ituctf.com.tr'de", 'a b', '2 ** 3 ** 4', '2**3**2', 'ls /**/a/**', '** x **']);
    const X = C('tApiSaveExam', T, { title: 'Kalın', minutes: 30, active: true, rules: '**Kural**' }, true).id;
    const r = C('tApiImportQuestions', T, X, [{ type: 'Çoklu', text: 'Açık **5** port', options: ['**21**', '22', '80'], correct: '21 | 80', points: 5 }, { type: 'ÇS', text: 't', options: ['**TCP** protokolü', 'ARP'], correct: 'TCP protokolü', points: 5 }]);
    assert.strictEqual(r.added.length, 2);
    const k = C('aApiAddStudents', A, [{ name: 'Kalın Aday' }]).added[0].code, s = C('apiStart', k, X, true);
    assert.strictEqual(s.questions[0].text, 'Açık **5** port');
    C('apiSubmit', k, X, { [r.added[0]]: 'A,C', [r.added[1]]: 'A' }, false);
    assert.strictEqual(C('tApiResults', T).results.find(x => x.code === k).score, 10);
    assert.ok(book.getSheetByName('Cevaplar').data.some(d => d[4] === r.added[0] && d[5] === 'A) 21 | C) 80'));
  }

  /* Kısmi puan */
  {
    const g = (q, a) => { const r = rt.ctx.grade_(Object.assign({ type: 'Çoklu seçim', correct: 'A,B,C,D,E', points: 25, partial: true, pick: true }, q), a); return [r.status, r.points]; };
    assert.deepStrictEqual([g({}, 'A,B,C,D,E'), g({}, 'A,B,C,D,F'), g({}, 'A,B,C,D'), g({}, 'A,B,C,F,G'), g({}, 'F,G,H,I,J'), g({}, '')],
      [['dogru', 25], ['kismen', 20], ['kismen', 20], ['kismen', 15], ['yanlis', 0], ['bos', 0]]);
    assert.deepStrictEqual(g({}, 'ABCDEFGHIJKLM'.split('').join()), ['yanlis', 0], 'sınırı aşan istek bütün şıkları işaretleyerek puan alamaz');
    assert.deepStrictEqual([g({ pick: false }, 'A,B,C,D,F'), g({ pick: false }, 'A,B,F,G'), g({ partial: false }, 'A,B,C,D')], [['kismen', 15], ['yanlis', 0], ['yanlis', 0]]);
    assert.deepStrictEqual(g({ correct: 'A,B,C', points: 10 }, 'A'), ['kismen', 3.33]);
    const X = C('tApiSaveExam', T, { title: 'Kısmi', minutes: 30, active: true }, true).id, o = ['1', '2', '3', '4'];
    const ids = C('tApiImportQuestions', T, X, [{ type: 'Çoklu', text: 'k', options: o, correct: '1|2', points: 10, pick: 2, partial: 'Evet' }, { type: 'Çoklu', text: 't', options: o, correct: '1|2', points: 10, pick: 2 }]).added;
    const qs = C('tApiQuestions', T, X);
    assert.deepStrictEqual(qs.map(q => q.partial), [true, false]);
    C('tApiSaveQuestion', T, X, Object.assign({}, qs[0], { isNew: false }));
    assert.deepStrictEqual(C('tApiQuestions', T, X)[0], qs[0]);
    const k = C('aApiAddStudents', A, [{ name: 'Kısmi Aday' }]).added[0].code;
    assert.deepStrictEqual(C('apiStart', k, X).questions.map(q => q.partial), [true, false]);
    C('apiSubmit', k, X, { [ids[0]]: 'A,C', [ids[1]]: 'A,C' }, false);
    const R = C('tApiResults', T), r = R.results.find(x => x.code === k), st = R.questions.find(q => q.id === ids[0]);
    assert.deepStrictEqual([r.score, r.right, r.partial, r.wrong, r.blank], [5, 0, 1, 1, 0]);
    assert.deepStrictEqual([st.right, st.partial, st.rate], [0, 1, 50]);
    // Aday cevapları, dağılım ve indirme
    const a = C('tApiAnswers', T, X, k);
    assert.deepStrictEqual(a.map(x => [x.id, x.given, x.correct, x.status, x.points, x.max]), [[ids[0], ['A) 1', 'C) 3'], ['A) 1', 'B) 2'], 'kismen', 5, 10], [ids[1], ['A) 1', 'C) 3'], ['A) 1', 'B) 2'], 'yanlis', 0, 10]]);
    const ds = C('tApiAnswerStats', T, ids[0], X);
    assert.deepStrictEqual([ds.n, ds.blank, ds.options.map(o => [o.text, o.n, o.right])], [1, 0, [['A) 1', 1, true], ['C) 3', 1, false], ['B) 2', 0, true], ['D) 4', 0, false]]]);
    assert.strictEqual(C('tApiAnswersAll', T, X).length, 2);
    ['tApiAnswers', 'tApiAnswersAll'].forEach(f => assert.throws(() => C(f, 'EGITMEN2', X, k), /yetkiniz/));
    assert.throws(() => C('tApiAnswerStats', 'EGITMEN2', ids[0], X), /yetkiniz/);
    assert.strictEqual(C('tApiAnswerStats', 'EGITMEN2', ids[0], '').n, 0, 'yetkisiz sınavın cevapları sayılmaz');
    assert.ok(C('tApiAnswersAll', 'EGITMEN2', '').every(r => r[2] !== X));
    [['tApiAnswers', k, X, k], ['tApiAnswerStats', k, ids[0], ''], ['tApiAnswersAll', k, '']].forEach(([f, ...z]) => assert.throws(() => C(f, ...z), /bulunamadı/), 'öğrenci göremez');
  }

  /* Açılışı bekleyen sınavda kalan süre bildirilir */
  {
    const p = n => (n < 10 ? '0' : '') + n, d = new Date(Date.now() + 5 * 3600000);   // 2 saat sonrası, UTC+3
    const open = d.getUTCFullYear() + '-' + p(d.getUTCMonth() + 1) + '-' + p(d.getUTCDate()) + 'T' + p(d.getUTCHours()) + ':' + p(d.getUTCMinutes());
    const X = C('tApiSaveExam', T, { title: 'Bekleyen', minutes: 30, active: true, open }, true).id, k = C('aApiAddStudents', A, [{ name: 'Bekleyen Aday' }]).added[0].code;
    const x = C('apiLogin', k).exams.find(x => x.id === X);
    assert.strictEqual(x.status, 'kapali');
    assert.ok(x.openIn > 118 * 60000 && x.openIn <= 120 * 60000);
    assert.throws(() => C('apiStart', k, X), /henüz açılmadı/);
  }

  /* Sayfalarda aynı kimlik iki kez kullanılmamalı */
  ['index.html', 'panel.html'].forEach(f => {
    const ids = [...fs.readFileSync(path.join(__dirname, '../public', f), 'utf8').matchAll(/ id="([^"]+)"/g)].map(m => m[1]);
    assert.deepStrictEqual(ids.filter((x, i) => ids.indexOf(x) !== i), [], f + ' içinde yinelenen kimlik');
  });

  /* Kalıcılık: veritabanı yeniden açılınca aynı sonuç */
  {
    const { Book } = require('../store');
    const b2 = new Book(path.join(dir, 'sinav.db'), 'Europe/Istanbul');
    ['Sorular', 'Teslimler', 'Sonuçlar', 'Sınavlar'].forEach(n => assert.deepStrictEqual(JSON.stringify(b2.getSheetByName(n).data), JSON.stringify(book.getSheetByName(n).data), n));
    b2.close();
  }

  /* Sıfırlama: teslimler silinir, yedekte kopyası kalır */
  const z = await post('sistemiSifirla', A, 'notlar');
  assert.ok(z.ok, z.error);
  assert.strictEqual(fs.readdirSync(path.join(dir, 'teslimler')).length, 0);
  assert.ok(fs.existsSync(path.join(dir, 'backups', 'teslimler', fid, up.r.name)));
  assert.strictEqual(C('tApiQuestions', T, E).length, 3);
  assert.ok((await post('sistemiSifirla', A, 'hepsi')).ok);
  assert.strictEqual(C('tApiExams', A).exams.length, 0);

  server.close(); server.closeAllConnections();
  fs.rmSync(dir, { recursive: true, force: true });
  console.log('Bütün testler geçti.');
  process.exit(0);
})().catch(e => { console.error('TEST BAŞARISIZ\n', e); process.exit(1); });
