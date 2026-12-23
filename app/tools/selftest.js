'use strict';
// Depolama katmanı ve sunucu mantığı için otomatik test. Geçici bir veritabanında çalışır: node app/tools/selftest.js
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { Book } = require('../store');
const { createRuntime } = require('../gas');
const { ensureInitialData } = require('../init');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sinav-test-'));
const open = () => {
  const b = new Book(path.join(dir, 't.db'), 'Europe/Istanbul'); ensureInitialData(b, dir);
  return { b, rt: createRuntime({ book: b, codeFile: path.join(__dirname, '..', 'Code.gs'), uploadDir: path.join(dir, 'up'), baseUrl: () => 'https://ornek.test' }) };
};
let { b, rt } = open();
let C = (n, ...a) => rt.call(n, a);
const reopen = () => { b.close(); ({ b, rt } = open()); C = (n, ...a) => rt.call(n, a); };
const admin = fs.readFileSync(path.join(dir, 'ILK-YONETICI-KODU.txt'), 'utf8').match(/: ([A-Z0-9]+)/)[1];
const M02 = 'M02 Ağ Temelleri ve Güvenliği';

// Kişiler
const added = C('aApiAddStudents', admin, [{ name: 'Ayşe Yılmaz', email: 'a@x.com' }, { name: 'Can Tan', code: 'can-01' }, { name: 'Tekrar', email: 'A@x.com' }]);
assert.strictEqual(added.added.length, 2); assert.strictEqual(added.skipped.length, 1);
const ayse = added.added[0].code; assert.match(ayse, /^[A-Z2-9]{6}$/);
const egt = C('aApiSaveTeacher', admin, { name: 'Zeynep', role: 'Eğitmen', tabs: [M02] }, true).code;
assert.deepStrictEqual(C('tApiLogin', egt).tabs, [M02]);
C('aApiDeleteStudent', admin, 'CAN-01');
assert.deepStrictEqual(C('aApiPeople', admin).students.map(s => s.name), ['Ayşe Yılmaz']);
assert.throws(() => C('aApiPeople', egt), /yönetici/);

// Sorular ve formül enjeksiyonu
C('tApiSaveQuestion', egt, M02, { isNew: true, type: 'Kısa cevap', text: '=HYPERLINK("x")', correct: '62', points: 10, active: true });
C('tApiSaveQuestion', egt, M02, { isNew: true, type: 'Çoktan seçmeli', text: 'OSI 3?', options: ['Veri', 'Ağ', 'Taşıma'], correct: 'B', points: 10, active: true });
C('tApiSaveQuestion', egt, M02, { isNew: true, type: 'Doğru/Yanlış', text: 'UDP bağlantısızdır.', correct: 'D', points: 5, active: true });
const qs = C('tApiQuestions', egt, M02);
assert.strictEqual(qs.length, 3); assert.strictEqual(qs[0].text, '=HYPERLINK("x")');
C('tApiDeleteQuestion', egt, M02, 'M02-03');
assert.strictEqual(C('tApiQuestions', egt, M02).length, 2);
C('tApiSaveQuestion', egt, M02, { isNew: true, type: 'Doğru/Yanlış', text: 'UDP bağlantısızdır.', correct: 'D', points: 5, active: true });

// Sınav: tarih alanları İstanbul saatine göre
C('tApiSaveExam', egt, M02, { id: 'M02-FINAL', title: 'Modül 02', minutes: 30, count: 2, open: '2026-01-01T09:00', close: '', active: true, shuffleQ: true, shuffleO: true, desc: '' }, true);
const ex = C('tApiExams', egt, M02).exams[0];
assert.strictEqual(ex.open, '2026-01-01T09:00');

// Yeniden açınca veri aynen gelmeli
reopen();
assert.strictEqual(C('tApiQuestions', admin, M02).length, 3);
assert.strictEqual(C('tApiExams', admin, M02).exams[0].open, '2026-01-01T09:00');

// Öğrenci akışı
const st = C('apiStart', ayse, 'M02-FINAL');
assert.strictEqual(st.questions.length, 2);
const ans = {};
st.questions.forEach(q => { ans[q.key] = q.type === 'Kısa cevap' ? ' 62 ' : q.type === 'Çoktan seçmeli' ? 'B' : 'D'; });
C('apiSave', ayse, 'M02-FINAL', ans);
reopen();
assert.deepStrictEqual(C('apiStart', ayse, 'M02-FINAL').saved, Object.fromEntries(Object.entries(ans).map(([k, v]) => [k, v])));
C('apiSubmit', ayse, 'M02-FINAL', ans, false);
assert.strictEqual(C('apiLogin', ayse).exams[0].status, 'tamamlandi');
const ov = C('aApiOverview', admin);
assert.strictEqual(ov.students[0].grades[M02].pct, 100);
assert.strictEqual(ov.results.length, 1);

// Modüller: ekle, yeniden adlandır (bağlantılar güncellenir), sil
assert.strictEqual(C('aApiAddModule', admin, 7, 'Bulut Güvenliği').tab, 'M07 Bulut Güvenliği');
assert.throws(() => C('aApiAddModule', admin, 7, 'Başka'), /zaten var/);
C('aApiRenameModule', admin, M02, 2, 'Ağ Güvenliği');
reopen();
const tabs = C('tApiLogin', admin).tabs;
assert.ok(tabs.indexOf('M02 Ağ Güvenliği') >= 0 && tabs.indexOf(M02) < 0);
assert.deepStrictEqual(C('tApiLogin', egt).tabs, ['M02 Ağ Güvenliği']);
assert.strictEqual(C('tApiExams', admin, 'M02 Ağ Güvenliği').exams.length, 1);
assert.strictEqual(C('aApiOverview', admin).students[0].grades['M02 Ağ Güvenliği'].pct, 100);
assert.deepStrictEqual(tabs.slice(-1), ['M07 Bulut Güvenliği']);
C('aApiDeleteModule', admin, 'M07 Bulut Güvenliği');
reopen();
assert.ok(C('tApiLogin', admin).tabs.indexOf('M07 Bulut Güvenliği') < 0);
assert.throws(() => C('aApiDeleteModule', admin, 'M02 Ağ Güvenliği'), /soru var/);

// Dosya yükleme
const up = C('tApiUpload', egt, 'M02 Ağ Güvenliği', 'trafik.pcap', 'application/octet-stream', Buffer.from('pcapdata').toString('base64'));
assert.match(up.url, /^https:\/\/ornek\.test\/dosya\/[a-f0-9]{24}\/M02%20-%20trafik\.pcap$/);
const id = up.url.split('/')[4];
assert.strictEqual(fs.readFileSync(path.join(dir, 'up', id, 'M02 - trafik.pcap'), 'utf8'), 'pcapdata');

// Dışarıya kapalı fonksiyonlar
assert.throws(() => C('generateCodes_'), /Bilinmeyen/);
assert.throws(() => C('menuGenerateCodes'), /Bilinmeyen/);
assert.throws(() => C('finalize_'), /Bilinmeyen/);

// Silinen soru: istatistikte görünmez, kimliği yeniden verilmez
{
  const T2 = 'M02 Ağ Güvenliği';
  const before = C('tApiQuestions', admin, T2).map(q => q.id);
  const answered = C('tApiResults', admin, T2).questions.map(q => q.id);
  assert.ok(answered.length > 0);
  answered.forEach(id => C('tApiDeleteQuestion', admin, T2, id));
  const left = C('tApiQuestions', admin, T2).map(q => q.id);
  left.forEach(id => C('tApiDeleteQuestion', admin, T2, id));
  assert.deepStrictEqual(C('tApiResults', admin, T2).questions, []);
  assert.ok(C('aApiOverview', admin).questions.every(q => q.text !== '(silinmiş soru)' && q.tab !== T2));
  const nid = C('tApiSaveQuestion', admin, T2, { isNew: true, type: 'Kısa cevap', text: 'Yeni', correct: '1', points: 5, active: true }).id;
  assert.ok(answered.indexOf(nid) < 0, 'cevaplanmış silinen kimlik yeniden verildi: ' + nid);
  assert.deepStrictEqual(C('tApiResults', admin, T2).questions, []);
}

b.close(); fs.rmSync(dir, { recursive: true, force: true });
console.log('Sunucu testleri geçti.');
