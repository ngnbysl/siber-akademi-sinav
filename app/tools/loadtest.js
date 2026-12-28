'use strict';
/**
 * Yük testi: N sanal öğrenci aynı anda giriş yapar, sınavı başlatır, cevap verirken otomatik kayıt yapar
 * ve hep birlikte teslim eder. Sonunda her öğrencinin sonucunun doğru kaydedildiğini kontrol eder.
 *
 * Kullanım:  node tools/loadtest.js --url https://sinav.alanadi.com --admin YONETICIKODU --n 200
 *
 * Test, sisteme geçici olarak YUK-TESTI sınavı, YUK-S.. soruları ve YUK-001... öğrencileri ekler;
 * bittiğinde bunları ve sonuç/cevap kayıtlarını kendisi siler. Gerçek verilere dokunmaz.
 * Her öğrenci ayrıca bir dosya yükler. Boyutu --dosya ile KB olarak verilir (varsayılan 500).
 * Ek seçenekler:  --birak   test verilerini silme (incelemek için)
 *                 --temizle yalnızca daha önce kalan test verilerini sil
 * Gerçek bir sınav sürerken çalıştırmayın: sunucuya yük bindirir.
 */
const args = {};
process.argv.slice(2).forEach((a, i, all) => { if (a.startsWith('--')) args[a.slice(2)] = all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true; });
const URL_ = String(args.url || 'http://localhost:3000').replace(/\/+$/, '');
const ADMIN = String(args.admin || '');
const N = Number(args.n || 200);
const QCOUNT = 10, FILE_KB = Number(args.dosya || 500);
const THINK_MS = Number(args.dusunme || 1500);   // öğrencinin iki cevap arası ortalama süresi (test için kısaltılmış)
if (!ADMIN) { console.error('Kullanım: node tools/loadtest.js --url https://alan.adi --admin YONETICIKODU --n 200'); process.exit(1); }

const stats = {};
async function api(fn, ...a) {
  const t0 = Date.now();
  let ok = false, err = '';
  try {
    const res = await fetch(URL_ + '/api/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Cihaz': 'yuk-' + a[0] }, body: JSON.stringify(a) });
    const d = await res.json();
    if (!d.ok) { err = d.error; throw new Error(fn + ': ' + d.error); }
    ok = true;
    return d.r;
  } catch (e) { if (!err) err = e.message; throw e; } finally {
    const s = stats[fn] || (stats[fn] = { t: [], err: 0, msgs: {} });
    s.t.push(Date.now() - t0);
    if (!ok) { s.err++; s.msgs[err] = (s.msgs[err] || 0) + 1; }
  }
}
const crypto = require('crypto');
async function upload(code, q) {
  const t0 = Date.now(), s = stats.yukle || (stats.yukle = { t: [], err: 0, msgs: {} });
  try {
    const res = await fetch(URL_ + '/yukle', { method: 'POST', headers: { 'X-Giris-Kodu': code, 'X-Sinav': 'YUK-TESTI', 'X-Soru': q, 'X-Dosya-Adi': 'deneme.pcap', 'X-Cihaz': 'yuk-' + code, 'Content-Type': 'application/octet-stream' }, body: crypto.randomBytes(FILE_KB * 1024) });
    const d = await res.json();
    if (!d.ok) throw new Error('yukle: ' + d.error);
  } catch (e) { s.err++; s.msgs[e.message] = (s.msgs[e.message] || 0) + 1; throw e; } finally { s.t.push(Date.now() - t0); }
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const pct = (arr, p) => { const a = arr.slice().sort((x, y) => x - y); return a.length ? a[Math.min(a.length - 1, Math.floor(a.length * p))] : 0; };

async function cleanup() {
  const n = await api('yukTestiTemizle', ADMIN);
  console.log('Test verileri silindi: ' + n.ogrenci + ' öğrenci, ' + n.sonuc + ' sonuç, ' + n.cevap + ' cevap, ' + n.oturum + ' oturum, '
    + n.sinav + ' sınav, ' + n.soru + ' soru, ' + n.teslim + ' dosya.');
}

(async () => {
  if (args.temizle) { await cleanup(); process.exit(0); }
  await cleanup();   // önceki testten kalan varsa temiz başla
  console.log('Hazırlık: ' + URL_ + ' üzerinde test sınavı, ' + (QCOUNT + 1) + ' soru ve ' + N + ' öğrenci oluşturuluyor...');
  const login = await api('tApiLogin', ADMIN);
  if (!login.admin) throw new Error('Bu kod yönetici kodu değil.');
  await api('tApiSaveExam', ADMIN, { id: 'YUK-TESTI', title: 'Yük Testi', minutes: 60, count: '', open: '', close: '', active: true, shuffleQ: true, shuffleO: true, desc: '', rules: '' }, true);
  for (let i = 0; i <= QCOUNT; i++) {
    const k = i % 3;
    const q = i === QCOUNT ? { type: 'Dosya yükleme', text: 'Dosya yükleyin.', fileTypes: 'pcap' }
      : k === 0 ? { type: 'Çoktan seçmeli', text: 'Soru ' + (i + 1) + ': doğru şık hangisi?', options: ['Yanlış 1', 'Doğru', 'Yanlış 2', 'Yanlış 3'], correct: 'B' }
        : k === 1 ? { type: 'Doğru/Yanlış', text: 'Soru ' + (i + 1) + ': bu ifade doğrudur.', correct: 'D' }
          : { type: 'Kısa cevap', text: 'Soru ' + (i + 1) + ': 6 x 7 kaçtır?', correct: '42' };
    await api('tApiSaveQuestion', ADMIN, 'YUK-TESTI', Object.assign({ isNew: true, id: 'YUK-S' + (i + 1), points: 10, active: true }, q));
  }
  const people = await api('aApiPeople', ADMIN);
  const have = new Set(people.students.map(s => s.code));
  const codes = Array.from({ length: N }, (_, i) => 'YUK-' + String(i + 1).padStart(3, '0'));
  const missing = codes.filter(c => !have.has(c)).map(c => ({ name: 'Yük Testi ' + c.slice(4), code: c }));
  if (missing.length) await api('aApiAddStudents', ADMIN, missing);
  for (const k of Object.keys(stats)) delete stats[k];

  console.log('Başlıyor: ' + N + ' öğrenci aynı anda giriş yapıp sınavı başlatıyor...');
  const t0 = Date.now();
  const outcome = await Promise.all(codes.map(async code => {
    try {
      await sleep(Math.random() * 1000);                     // 1 saniye içinde hepsi giriş yapar
      await api('apiLogin', code);
      const ex = await api('apiStart', code, 'YUK-TESTI');
      const answers = {};
      const file = ex.questions.find(q => q.type === 'Dosya yükleme');
      for (const q of ex.questions) {
        if (q === file) continue;
        await sleep(THINK_MS * (0.5 + Math.random()));
        answers[q.key] = q.type === 'Kısa cevap' ? '42' : q.type === 'Doğru/Yanlış' ? 'D' : 'B';
        await api('apiSave', code, 'YUK-TESTI', answers);     // gerçek sayfa her cevaptan sonra kaydeder
      }
      return { code, answers, file: file.key };
    } catch (e) { return { code, error: e.message }; }
  }));
  console.log('Herkes aynı anda dosyasını yükleyip teslim ediyor...');
  await Promise.all(outcome.filter(o => !o.error).map(async o => {
    try { await sleep(Math.random() * 300); await upload(o.code, o.file); await api('apiSubmit', o.code, 'YUK-TESTI', o.answers, false); }
    catch (e) { o.error = e.message; }
  }));
  const secs = (Date.now() - t0) / 1000;

  // Doğrulama: her öğrencinin sonucu tam puan olmalı
  const ov = await api('aApiOverview', ADMIN);
  const res = ov.results.filter(r => r.exam === 'YUK-TESTI');
  const latest = {};
  res.forEach(r => { if (!latest[r.code]) latest[r.code] = r; });
  const full = codes.filter(c => latest[c] && latest[c].score === QCOUNT * 10 && latest[c].total === QCOUNT * 10 + 10 && latest[c].pending === 1).length;

  console.log('\n=== Sonuç (' + N + ' öğrenci, ' + secs.toFixed(1) + ' sn) ===');
  console.log('İşlem         adet   hata   ortanca   %95     en yavaş  (ms)');
  for (const fn of ['apiLogin', 'apiStart', 'apiSave', 'yukle', 'apiSubmit']) {
    const s = stats[fn]; if (!s) continue;
    console.log(fn.padEnd(12), String(s.t.length).padStart(6), String(s.err).padStart(6), String(pct(s.t, 0.5)).padStart(9), String(pct(s.t, 0.95)).padStart(7), String(Math.max.apply(null, s.t)).padStart(9));
    Object.keys(s.msgs).forEach(m => console.log('   hata: ' + m + ' (' + s.msgs[m] + ')'));
  }
  const failed = outcome.filter(o => o.error);
  console.log('\nCevapları ve dosyası eksiksiz kaydedilen öğrenci: ' + full + ' / ' + N);
  if (failed.length) console.log('Sorun yaşayan öğrenci: ' + failed.length + ' (ör. ' + failed[0].code + ': ' + failed[0].error + ')');
  console.log(full === N && !failed.length ? '\nBAŞARILI: Tüm öğrencilerin sınavı eksiksiz kaydedildi.' : '\nUYARI: Bazı öğrencilerin sınavı eksik kaldı.');
  if (args.birak) console.log('\nTest verileri bırakıldı (--birak). Silmek için aynı komutu --temizle ile çalıştırın.');
  else { console.log(''); await cleanup(); }
  process.exit(full === N && !failed.length ? 0 : 2);
})().catch(e => { console.error('Test durdu: ' + e.message); process.exit(1); });
