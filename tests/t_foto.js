// MODUL F — integritas foto & zona waktu: foto lama dari galeri ditolak, HP di zona waktu lain ditolak
const H = require('./h.js'), { T, ev, sleep } = H, path = require('path'), fs = require('fs');
const IMG = n => path.join(__dirname, 'img', n);
async function setup(b, tz) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true, timezoneId: tz });
  await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: false }; });
  const p = await H.page(b, { ctx }); await ctx.addInitScript(() => {});
  await H.setupFirst(p, 'Admin Super', 'rahasia1'); await H.login(p, 'Admin Super', 'rahasia1');
  await H.put(p, 'config/rooms', { rooms: [{ id: 'pr01', noRuang: 'PR01', name: 'Mix', std: 'pharma', tLo: 20, tHi: 27, tAlert: 26, tAct: 27, rhOn: true, rhAlert: 69, rhAct: 70, hasDp: false, tKind: 'thermo' }] }); await sleep(800);
  await H.go(p, 'catat'); await sleep(600); await p.click('#roomGrid [data-room="pr01"]'); await sleep(500);
  return { ctx, p };
}
const pick = async (p, f) => { await p.click('#shot-thermo [data-cam]'); await sleep(500); await p.setInputFiles('#camFile', IMG(f)); await sleep(2500); };
(async () => {
  require('child_process').execFileSync('python3', [path.join(__dirname, 'mkexif.py'), IMG('gauge_open.jpg'), path.join(__dirname, 'img')]); // EXIF dibuat saat uji: 'baru' = sekarang, 'lama' = 2 hari lalu
  const now = new Date(); for (const f of ['gauge_open.jpg', 'foto_baru.jpg']) fs.utimesSync(IMG(f), now, now);
  const b = await H.browser();
  let { ctx, p } = await setup(b, 'Asia/Jakarta');
  await pick(p, 'foto_lama.jpg');
  const lamaReview = await p.isVisible('[data-act=use]').catch(() => false);
  const au = Object.values(await H.store(p, 'audit')).filter(x => x.act === 'record.old_photo');
  const body = await ev(p, () => document.body.innerText);
  T('F01', 'Foto lama dari galeri (EXIF 2 hari lalu) ditolak, diminta foto baru, tercatat di log', !lamaReview && au.length === 1 && /ambil foto baru/i.test(body), `review:${lamaReview} log:${au.length} umur:${au[0] && JSON.stringify(au[0].det)}`);
  await sleep(500); if (await p.isVisible('#cam')) await p.keyboard.press('Escape'); await sleep(400);
  await pick(p, 'foto_baru.jpg');
  const baruReview = await p.isVisible('[data-act=use]').catch(() => false);
  T('F02', 'Foto baru (EXIF sekarang) diterima dan masuk ke layar baca', baruReview);
  if (await p.isVisible('[data-act=manual]')) await p.click('[data-act=manual]'); await p.fill('#mn-suhu', '24'); await p.fill('#mn-rh', '55'); await p.click('[data-act=use]'); await sleep(600);
  await p.fill('#in-note', 'uji foto'); await p.click('#saveBtn'); await sleep(2500);
  const e1 = Object.values(await H.store(p, 'records')).flatMap(d => d.entries);
  T('F03', 'Zona waktu WIB: catatan dengan foto baru tersimpan', e1.length === 1, (await p.textContent('#saveStatus')).trim());
  const as = await ev(p, () => window.__assets.map(x => ({ size: x.size, type: x.type })));
  T('F05', 'Foto arsip dikompres kecil (v144): ≤ 24 KB per foto, format WebP/JPEG; catatan mencatat ukurannya', as.length >= 1 && as.every(x => x.size <= 24 * 1024 && /image\/(webp|jpeg)/.test(x.type)) && e1[0] && e1[0].fotoKB && e1[0].fotoKB.thermo <= 24, JSON.stringify({ as, kb: e1[0] && e1[0].fotoKB }));
  T('F98', 'Tidak ada galat skrip (WIB)', !p.errs.length, p.errs.slice(0, 3).join(' | ')); await ctx.close();
  ({ ctx, p } = await setup(b, 'Asia/Tokyo'));
  await pick(p, 'gauge_open.jpg');
  if (await p.isVisible('[data-act=manual]')) await p.click('[data-act=manual]'); await p.fill('#mn-suhu', '24'); await p.fill('#mn-rh', '55'); await p.click('[data-act=use]'); await sleep(600);
  await p.fill('#in-note', 'uji zona'); await p.click('#saveBtn'); await sleep(2500);
  const st = (await p.textContent('#saveStatus')).trim(), e2 = Object.values(await H.store(p, 'records')).flatMap(d => d.entries);
  const au2 = Object.values(await H.store(p, 'audit')).filter(x => x.act === 'record.tz_reject');
  T('F04', 'HP di zona waktu lain (UTC+9): catatan ditolak, diminta atur zona waktu, tercatat di log', !e2.length && /Zona waktu HP bukan WIB/.test(st) && au2.length >= 1, st);
  T('F99', 'Tidak ada galat skrip (zona lain)', !p.errs.length, p.errs.slice(0, 3).join(' | '));
  H.report('F_foto'); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
