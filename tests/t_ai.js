// MODUL AI — mesin baca Magnehelic tanpa kalibrasi di menu Catat (aplikasi disajikan lewat http dengan folder ai/)
const H = require('./h.js'), { T, ev, sleep } = H, path = require('path'), fs = require('fs'), seed = require('./seed.js');
const IMG = n => path.join(__dirname, 'img', n);
async function shot(p, slot, f) { const now = new Date(); fs.utimesSync(IMG(f), now, now);
  await p.click(`#shot-${slot} [data-cam]`); await sleep(600); await p.setInputFiles('#camFile', IMG(f));
  await p.waitForFunction(() => window.__gs.C.phase === 'review' && window.__gs.C.ai && !window.__gs.C.ai.busy, null, { timeout: 120000 }); await sleep(400);
  return ev(p, () => { const C = __gs.C; return { v: C.res && C.res.value, ai: !!(C.res && C.res.ai), ok: !!(C.ai.r && C.ai.r.ok), sure: !!(C.ai.r && C.ai.r.sure), use: !document.querySelector('[data-act=use]').disabled, shown: document.querySelector('#cam .vals b').textContent.trim(), msg: (document.querySelector('#cam .hint') || {}).textContent, lines: document.querySelectorAll('#ov line').length, manual: !!document.querySelector('[data-act=manual]') }; }); }
(async () => {
  const b = await H.browser(), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'Asia/Jakarta' });
  await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: false }; window.GS_AI = { base: 'ai/' }; });
  const p = await H.page(b, { ctx }); await H.setupFirst(p, 'Admin Super', 'rahasia1'); await seed(p);
  await H.login(p, 'Admin Super', 'rahasia1'); await H.go(p, 'catat'); await sleep(1500); await p.click('#roomGrid [data-room="a6"]'); await sleep(800);
  const dev = await ev(p, () => __gs.S.devices.gauge.length);
  let r = await shot(p, 'gOpen', 'g_33.jpg');
  T('M01', 'Tanpa kalibrasi: foto Magnehelic (jarum ±0 Pa) terbaca 0–1 Pa, garis jarum digambar, Pakai hasil aktif', dev === 0 && r.ai && r.ok && r.v >= 0 && r.v <= 1 && r.use && r.lines >= 8, JSON.stringify(r).slice(0, 200));
  await p.click('[data-act=use]'); await sleep(700);
  r = await shot(p, 'gClosed', 'g_45.jpg');
  T('M02', 'Foto Magnehelic kedua (jarum ±12 Pa) terbaca 11–13 Pa', r.ok && r.v >= 11 && r.v <= 13 && r.use, JSON.stringify(r).slice(0, 160));
  const fr = await p.locator('#frame').boundingBox(); const g = await ev(p, () => { const C = __gs.C, q = C.ai.r.geom, k = q.k, a = (40 - 30) * k * Math.PI / 180 + q.rot; return { x: (q.cx + q.R * 0.9 * Math.sin(a)) / C.raw.width, y: (q.cy - q.R * 0.9 * Math.cos(a)) / C.raw.height }; });
  await p.mouse.click(fr.x + g.x * fr.width, fr.y + g.y * fr.height); await sleep(500);
  const tp = await ev(p, () => ({ v: __gs.C.res.value, t: !!__gs.C.res.tapped }));
  T('M03', 'Ketuk pada garis 40 Pa di foto: nilai menjadi ±40 (koreksi operator)', tp.t && Math.abs(tp.v - 40) <= 1.5, JSON.stringify(tp));
  await p.click('[data-act=retake]').catch(() => {}); await sleep(500); await p.keyboard.press('Escape'); await sleep(600);
  r = await shot(p, 'gClosed', 'g_45.jpg'); await p.click('[data-act=use]'); await sleep(700);
  await p.click('#shot-thermo [data-cam]'); await sleep(600); { const now = new Date(); fs.utimesSync(IMG('th_30.jpg'), now, now); } await p.setInputFiles('#camFile', IMG('th_30.jpg')); await sleep(5000);
  if (await p.isVisible('[data-act=manual]')) await p.click('[data-act=manual]'); await p.fill('#mn-suhu', '24'); await p.fill('#mn-rh', '55'); await p.click('[data-act=use]'); await sleep(700);
  await p.fill('#in-note', 'uji mesin baru'); await p.click('#saveBtn'); await sleep(3000);
  const ent = Object.values(await H.store(p, 'records')).flatMap(d => d.entries).filter(e => e.catatan === 'uji mesin baru')[0];
  T('M04', 'Catatan tersimpan dengan tekanan dari mesin baru (terbuka 0–1, tertutup 11–13 Pa)', !!ent && ent.dpOpen >= 0 && ent.dpOpen <= 1 && ent.dpClosed >= 11 && ent.dpClosed <= 13, ent ? JSON.stringify({ o: ent.dpOpen, c: ent.dpClosed, st: ent.status }) : (await p.textContent('#saveStatus')).trim());
  await H.go(p, 'catat'); await sleep(1200); await p.click('#roomGrid [data-room="a1"]'); await sleep(800);
  r = await shot(p, 'gOpen', 'g_19.jpg');
  T('M05', 'Foto terlalu jauh: tidak ditebak, operator diminta foto ulang lebih dekat atau isi manual', !r.ok && !r.use && r.shown === '—' && /tidak terlihat jelas/.test(r.msg) && r.manual, JSON.stringify(r).slice(0, 200));
  T('M99', 'Tidak ada galat skrip', !p.errs.length, p.errs.slice(0, 3).join(' | '));
  H.report('M_mesin_baru'); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
