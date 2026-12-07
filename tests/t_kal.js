// MODUL G — kalibrasi: saat membidik tidak ada kotak / lingkaran, hanya bingkai sudut
const H = require('./h.js'), { ev, sleep, T } = H, { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, permissions: ['camera'], hasTouch: true });
  await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: false }; });
  const p = await H.page(b, { ctx }); await H.setupFirst(p, 'Admin Super', 'rahasia1'); await H.login(p, 'Admin Super', 'rahasia1');
  await H.go(p, 'alat'); await sleep(1200);
  let i = 0;
  for (const [k, re] of [['thermo', /posisi angka diatur setelah foto/], ['gauge', /titik skala diketuk setelah foto/], ['lig', /skala diatur setelah foto/]]) {
    await ev(p, k => document.querySelector(`[data-cal="${k}"]`).click(), k); await sleep(2500);
    const r = await ev(p, () => ({ open: !document.querySelector('#cam').hidden, phase: __gs.C.phase, mode: __gs.C.mode, boxes: document.querySelectorAll('#boxes .box').length, ov: document.querySelector('#ov').innerHTML }));
    T('G0' + (++i), `Kalibrasi ${k}: saat membidik tanpa kotak/lingkaran, hanya bingkai sudut`, r.open && r.phase === 'live' && r.boxes === 0 && !/g-dial|<circle/.test(r.ov) && re.test(r.ov), JSON.stringify({ ...r, ov: r.ov.length }));
    if (k === 'thermo') { await p.click('[data-act="shoot"]'); await sleep(2500); const q = await ev(p, () => ({ phase: __gs.C.phase, boxes: document.querySelectorAll('#boxes .box.ed').length })); T('G0' + (++i), 'Kalibrasi thermo: setelah foto, kotak posisi angka tetap bisa diatur admin', q.phase === 'review' && q.boxes >= 1, JSON.stringify(q)); }
    await p.screenshot({ path: `shots/kal_${k}.png` });
    await ev(p, () => { const c = document.querySelector('#cam [data-act="cancel"]') || document.querySelector('#cam [data-act="close"]'); c && c.click(); }); await p.keyboard.press('Escape'); await sleep(900);
  }
  T('G99', 'Tidak ada galat skrip', !p.errs.length, p.errs.slice(0, 2).join(' | '));
  H.report('G_kalibrasi'); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
