// MODUL B2 — kejujuran bacaan AI: tidak menebak tanpa kalibrasi, tidak menawarkan bacaan yang tidak yakin
const H = require('./h.js'), { T, ev, sleep } = H, path = require('path'), fs = require('fs'), seed = require('./seed.js');
const IMG = n => path.join(__dirname, 'img', n);
process.env.TAPS = '[[0.193,0.274],[0.512,0.196],[0.833,0.281]]'; process.env.MAXV = '60';
process.env.BOX = '{"suhu":{"x":0.23,"y":0.25,"w":0.36,"h":0.17,"dec":1},"rh":{"x":0.40,"y":0.445,"w":0.25,"h":0.13,"dec":0}}';
const DEV = require('./calib.js');
async function setup(b, dev) {
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'Asia/Jakarta' });
  await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: false }; });
  const p = await H.page(b, { ctx }); await H.setupFirst(p, 'Admin Super', 'rahasia1'); await seed(p); if (dev) await H.put(p, 'config/devices', dev);
  await H.login(p, 'Admin Super', 'rahasia1'); await H.go(p, 'catat'); await sleep(1500); await p.click('#roomGrid [data-room="a1"]'); await sleep(800); return { ctx, p };
}
async function read(p, slot, f) { const now = new Date(); fs.utimesSync(IMG(f), now, now);
  await p.click(`#shot-${slot} [data-cam]`); await sleep(600); await p.setInputFiles('#camFile', IMG(f)); await sleep(7000);
  const r = await ev(p, () => { const r = __gs.C.res || {}; return { s: r.suhu && r.suhu.intValue, h: r.rh && r.rh.intValue, v: r.value, use: !document.querySelector('[data-act=use]').disabled, shown: [...document.querySelectorAll('#cam .vals b')].map(x => x.textContent.trim()), msg: (document.querySelector('#cam .hint') || {}).textContent }; });
  await p.keyboard.press('Escape'); await sleep(800); return r; }
(async () => {
  const b = await H.browser();
  let { ctx, p } = await setup(b, null);
  let r = await read(p, 'thermo', 'u_th_b.jpg');
  T('R01', 'Thermohygro belum dikalibrasi: AI tidak menebak, operator diarahkan isi manual', r.s == null && !r.use && r.shown.every(x => x === '—') && /belum dikalibrasi/.test(r.msg), JSON.stringify(r).slice(0, 160));
  await ctx.close(); ({ ctx, p } = await setup(b, DEV));
  r = await read(p, 'thermo', 'th_30.jpg');
  T('R02', 'Thermohygro terkalibrasi (foto pabrik, layar 29,7 °C / 45%): terbaca 29 dan 45', r.s === 29 && r.h === 45 && r.use, JSON.stringify(r).slice(0, 120));
  { const lab = await ev(p, () => 0); r = await read(p, 'thermo', 'th_30.jpg'); const em = await ev(p, () => 0);
    const q = await (async () => { const now = new Date(); fs.utimesSync(IMG('th_30.jpg'), now, now); await p.click('#shot-thermo [data-cam]'); await sleep(600); await p.setInputFiles('#camFile', IMG('th_30.jpg')); await sleep(7000);
      const o = await ev(p, () => ({ c: [__gs.C.res?.suhu?.intConf, __gs.C.res?.rh?.intConf], w: [...document.querySelectorAll('#cam .vals em')].map(x => x.textContent).join('|'), hint: (document.querySelector('#cam .hint') || {}).textContent || '' })); await p.keyboard.press('Escape'); await sleep(800); return o; })();
    T('R05', 'Thermohygro digital: angka AI tidak pernah "keyakinan tinggi" dan operator diminta mencocokkan dengan layar', q.c.every(v => v == null || v <= 0.69) && !/tinggi/.test(q.w) && /Wajib cocokkan/.test(q.hint), JSON.stringify(q).slice(0, 200)); }
  r = await read(p, 'gOpen', 'u_g_pa.jpg');
  T('R03', 'Magnehelic terkalibrasi, foto tegak (jarum ±37 Pa): terbaca 36–38', r.v >= 36 && r.v <= 38 && r.use, JSON.stringify(r).slice(0, 120));
  r = await read(p, 'gOpen', 'g_7.jpg');
  T('R04', 'Magnehelic foto miring/terpotong: bacaan tidak yakin tidak ditawarkan, tombol Pakai hasil mati', !r.use && r.shown[0] === '—' && /tidak terbaca dengan yakin/.test(r.msg), JSON.stringify(r).slice(0, 160));
  T('R99', 'Tidak ada galat skrip', !p.errs.length, p.errs.slice(0, 2).join(' | '));
  H.report('R_bacaan'); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
