"""Google sürümündeki Index.html / Panel.html dosyalarını kendi sunucu sürümüne çevirir."""
import re, sys, pathlib
src = pathlib.Path(sys.argv[1]); out = pathlib.Path(sys.argv[2])
LOGO = 'https://lh3.googleusercontent.com/d/1ntAsvgTKO0aKrSSuwMeuYIzPOfDO9LrM'
BANNER = 'https://lh3.googleusercontent.com/d/17YedO-z-2gwcEbK0fwfL1lXeDTU__VKM'
FETCH_CALL = r'''function call(fn) {
  const args = Array.prototype.slice.call(arguments, 1);
  return callApi(fn, args, 0);
}
async function callApi(fn, args, attempt) {
  let res, data;
  try {
    res = await fetch('/api/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(args), cache: 'no-store' });
    data = await res.json();
  } catch (e) {
    // Ağ kesintisi: kısa aralıklarla birkaç kez yeniden dener.
    if (attempt < 3) { await new Promise(r => setTimeout(r, 800 * (attempt + 1) + Math.random() * 600)); return callApi(fn, args, attempt + 1); }
    throw new Error('Sunucuya ulaşılamadı. İnternet bağlantınızı kontrol edip tekrar deneyin.');
  }
  if (res.status >= 500 && attempt < 3) { await new Promise(r => setTimeout(r, 800 * (attempt + 1) + Math.random() * 600)); return callApi(fn, args, attempt + 1); }
  if (!data || !data.ok) throw new Error((data && data.error) || 'Beklenmeyen bir hata oluştu.');
  return data.r;
}
'''
for name, dest in [('Index.html', 'index.html'), ('Panel.html', 'panel.html')]:
    s = (src / name).read_text(encoding='utf-8')
    s = s.replace(LOGO, '/img/logo.png').replace(BANNER, '/img/banner.webp')
    s = s.replace('https://cdn.jsdelivr.net/npm/exceljs@4.4.0/dist/exceljs.min.js', '/vendor/exceljs.min.js')
    s = s.replace('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js', '/vendor/xlsx.full.min.js')
    # call() fonksiyonunu fetch tabanlı sürümle değiştir
    m = re.search(r'function call\(fn\) \{\n.*?\n\}\n', s, re.S)
    assert m, name + ': call() bulunamadı'
    s = s[:m.start()] + FETCH_CALL + s[m.end():]
    # Önizleme için sahte sunucu bloğunu kaldır
    m = re.search(r'<script>\n/\* Önizleme için sahte sunucu.*?</script>\n', s, re.S)
    assert m, name + ': MockApi bloğu bulunamadı'
    s = s[:m.start()] + s[m.end():]
    assert 'lh3.google' not in s and 'cdn.jsdelivr' not in s and 'google.script' not in s and 'MockApi' not in s, name
    (out / dest).write_text(s, encoding='utf-8')
    print(dest, len(s))
