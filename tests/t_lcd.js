// MODUL L — thermohygro digital (LCD) v150: profil + pembaca tulisan (ai/gslcd.js), aplikasi dengan folder ai/
const H = require('./h.js'), { T, ev, sleep } = H, path = require('path'), fs = require('fs'), seed = require('./seed.js');
const IMG = n => path.join(__dirname, 'img', n);
process.env.TAPS = '[[0.193,0.274],[0.512,0.196],[0.833,0.281]]'; process.env.MAXV = '60';
process.env.BOX = '{"suhu":{"x":0.23,"y":0.25,"w":0.36,"h":0.17,"dec":1},"rh":{"x":0.40,"y":0.445,"w":0.25,"h":0.13,"dec":0}}';
const DEV = require('./calib.js');
async function setup(b, opt = {}) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'Asia/Jakarta' });
  await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: false }; window.GS_AI = { base: 'ai/' }; });
  const p = await H.page(b, { ctx });
  if (opt.noLcd) await ctx.route('**/ai/gslcd.js*', r => r.fulfill({ status: 404, body: '' })); // folder ai/ versi lama (tanpa pembaca layar); dipasang sesudah rute bawaan agar didahulukan
  await H.setupFirst(p, 'Admin Super', 'rahasia1'); await seed(p); await H.put(p, 'config/devices', DEV);
  await H.login(p, 'Admin Super', 'rahasia1'); await H.go(p, 'catat'); await sleep(1500); await p.click('#roomGrid [data-room="a1"]'); await sleep(800); return { ctx, p };
}
async function read(p, f, keep) { const now = new Date(); fs.utimesSync(IMG(f), now, now);
  await p.click('#shot-thermo [data-cam]'); await sleep(600); await p.setInputFiles('#camFile', IMG(f));
  await p.waitForFunction(() => window.__gs.C.phase === 'review' && (!window.__gs.C.ai || !window.__gs.C.ai.busy), null, { timeout: 180000 }); await sleep(500);
  const r = await ev(p, () => { const C = __gs.C, s = C.res && C.res.suhu, h = C.res && C.res.rh; return { s: s && s.intValue, h: h && h.intValue, cs: s && s.intConf, ch: h && h.intConf, ocr: !!(s && s.ocr), sama: !!(s && s.sama && h && h.sama), kind: C.ai && C.ai.kind, fail: !!(C.ai && C.ai.fail),
    use: !document.querySelector('[data-act=use]').disabled, shown: [...document.querySelectorAll('#cam .vals b')].map(x => x.textContent.trim()), em: [...document.querySelectorAll('#cam .vals em')].map(x => x.textContent).join('|'), msg: (document.querySelector('#cam .hint') || {}).textContent }; });
  if (!keep) { await p.keyboard.press('Escape'); await sleep(800); } return r; }
(async () => {
  const b = await H.browser();
  let { ctx, p } = await setup(b);
  let r = await read(p, 'th_30.jpg');
  T('L01', 'Foto kalibrasi (29,7 °C / 45%): pembaca tulisan ikut membaca, hasil 29 dan 45, keyakinan paling tinggi "sedang", wajib dicocokkan', r.ocr && r.s === 29 && r.h === 45 && r.use && r.cs <= 0.69 && r.ch <= 0.69 && !/tinggi/.test(r.em) && /Wajib cocokkan/.test(r.msg), JSON.stringify(r).slice(0, 220));
  r = await read(p, 'th_30_dekat.jpg');
  T('L02', 'Foto lebih dekat & bergeser dari foto kalibrasi: suhu tetap terbaca 29; angka yang ditawarkan tidak ada yang salah', r.s === 29 && r.cs >= 0.4 && (r.ch == null || r.ch < 0.4 || r.h === 45), JSON.stringify(r).slice(0, 220));
  r = await read(p, 'th_30_jauh.jpg');
  T('L03', 'Foto lebih jauh dari foto kalibrasi: bila ditawarkan, angkanya benar (29 dan 45); bila tidak yakin, tidak ditawarkan', r.use ? (r.s === 29 && r.h === 45) : (r.shown.every(x => x === '—') || /tidak terbaca/.test(r.msg)), JSON.stringify(r).slice(0, 220));
  r = await read(p, 'g_33.jpg');
  T('L04', 'Foto alat lain (Magnehelic) di kolom thermohygro: tidak ada angka yang ditawarkan, tombol Pakai hasil mati', !r.use && r.shown.every(x => x === '—'), JSON.stringify(r).slice(0, 220));
  r = await read(p, 'th_30.jpg', true); await p.click('[data-act=use]'); await sleep(700);
  const ex = await ev(p, () => ({ v: __gs.S.vals.suhu, rh: __gs.S.vals.rh, aiEx: __gs.S.aiEx && __gs.S.aiEx.thermo, th: !!(__gs.S.thTH && __gs.S.thTH.TH && __gs.S.thTH.TH.suhu && __gs.S.thTH.TH.suhu.feats) }));
  T('L05', 'Dipakai: nilai 29/45 masuk isian; contoh latihan digit (belajar dari koreksi) tetap diambil dari kotak profil; tidak tercampur ke saluran termometer kaca', ex.v && ex.v.v === 29 && ex.rh && ex.rh.v === 45 && ex.th && ex.aiEx == null, JSON.stringify(ex).slice(0, 220));
  T('L98', 'Tidak ada galat skrip', !p.errs.length, p.errs.slice(0, 2).join(' | '));
  await ctx.close(); ({ ctx, p } = await setup(b, { noLcd: true }));
  r = await read(p, 'th_30.jpg');
  T('L06', 'Folder ai/ tanpa gslcd.js (versi lama): alur lama tetap jalan — 29 dan 45, keyakinan paling tinggi "sedang"', !r.ocr && r.s === 29 && r.h === 45 && r.use && r.cs <= 0.69 && /Wajib cocokkan/.test(r.msg), JSON.stringify(r).slice(0, 220));
  T('L99', 'Tidak ada galat skrip (tanpa gslcd.js)', !p.errs.length, p.errs.slice(0, 2).join(' | '));
  H.report('L_lcd'); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
