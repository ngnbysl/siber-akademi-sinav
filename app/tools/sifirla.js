'use strict';
/**
 * Sistemi sıfırlar (önce otomatik yedek alır).
 *   node tools/sifirla.js --admin YONETICIKODU --notlar --onay EVET
 *        Bütün notlar (sonuçlar, cevaplar, oturumlar) ve teslim edilen dosyalar silinir. Öğrenciler, sorular, sınavlar kalır.
 *   node tools/sifirla.js --admin YONETICIKODU --hepsi --onay EVET
 *        İlk kurulum hâli: öğrenciler, eğitmenler, sorular, sınavlar, notlar ve yüklenen dosyalar silinir.
 *        Yönetici kayıtları kalır.
 */
const args = {};
process.argv.slice(2).forEach((a, i, all) => { if (a.startsWith('--')) args[a.slice(2)] = all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : true; });
const URL_ = String(args.url || 'http://localhost:3000').replace(/\/+$/, '');
const mode = args.hepsi ? 'hepsi' : args.notlar ? 'notlar' : '';
if (!args.admin || !mode) {
  console.error('Kullanım:\n  node tools/sifirla.js --admin YONETICIKODU --notlar --onay EVET   (yalnızca notlar)\n  node tools/sifirla.js --admin YONETICIKODU --hepsi --onay EVET    (her şey)');
  process.exit(1);
}
if (args.onay !== 'EVET') {
  console.error(mode === 'hepsi'
    ? 'DİKKAT: Öğrenciler, eğitmenler, sorular, sınavlar, notlar ve yüklenen dosyalar SİLİNECEK.\nEmin iseniz komutun sonuna  --onay EVET  ekleyip tekrar çalıştırın.'
    : 'DİKKAT: Bütün notlar (sonuçlar, cevaplar, oturumlar) ve teslim edilen dosyalar SİLİNECEK.\nEmin iseniz komutun sonuna  --onay EVET  ekleyip tekrar çalıştırın.');
  process.exit(1);
}
(async () => {
  const res = await fetch(URL_ + '/api/sistemiSifirla', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([String(args.admin), mode]) });
  const d = await res.json();
  if (!d.ok) { console.error('Sıfırlama yapılamadı: ' + d.error); process.exit(1); }
  const n = d.r;
  console.log('Önce yedek alındı: data/backups/' + n.yedek);
  console.log('Silinen: ' + n.sonuc + ' sonuç, ' + n.cevap + ' cevap, ' + n.oturum + ' oturum, ' + n.teslim + ' teslim dosyası'
    + (mode === 'hepsi' ? ', ' + n.ogrenci + ' öğrenci, ' + n.egitmen + ' eğitmen, ' + n.soru + ' soru, ' + n.sinav + ' sınav, ' + n.dosya + ' yüklenmiş dosya' : '') + '.');
  console.log(mode === 'hepsi' ? 'Sistem ilk kurulum hâline döndü. Yönetici kodları geçerli.' : 'Notlar sıfırlandı. Öğrenciler, sorular ve sınavlar yerinde.');
  console.log('Panel açıksa sayfayı yenileyin (F5).');
})().catch(e => { console.error('Sunucuya ulaşılamadı: ' + e.message); process.exit(1); });
