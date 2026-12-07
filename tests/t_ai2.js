// MODUL AI-2 — thermohygro jarum & termometer kaca tanpa kalibrasi di menu Catat
const H = require('./h.js'), { T, ev, sleep } = H, path = require('path'), fs = require('fs');
const IMG = n => path.join(__dirname, 'img', n);
const room = (id, no, nm, o) => Object.assign({ id, noRuang: no, name: nm, std: 'pharma', tLo: 2, tHi: 30, tAlert: 29, tAct: 30, rhOn: true, rhAlert: 79, rhAct: 80, hasDp: false }, o);
async function shot(p, f) { const now = new Date(); fs.utimesSync(IMG(f), now, now);
  await p.click('#shot-thermo [data-cam]'); await sleep(600); await p.setInputFiles('#camFile', IMG(f));
  await p.waitForFunction(() => window.__gs.C.phase === 'review' && window.__gs.C.ai && !window.__gs.C.ai.busy, null, { timeout: 180000 }); await sleep(400);
  return ev(p, () => { const C = __gs.C; return { s: C.res && C.res.suhu && C.res.suhu.intValue, h: C.res && C.res.rh && C.res.rh.intValue, use: !document.querySelector('[data-act=use]').disabled, shown: [...document.querySelectorAll('#cam .vals b')].map(x => x.textContent.trim()), msg: (document.querySelector('#cam .hint') || {}).textContent, marks: document.querySelectorAll('#ov line, #ov circle').length, handles: document.querySelectorAll('#boxes .lgh, #boxes .box').length }; }); }
async function open(p, id) { await H.go(p, 'catat'); await sleep(1200); await p.click(`#roomGrid [data-room="${id}"]`); await sleep(800); }
(async () => {
  const b = await H.browser(), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'Asia/Jakarta' });
  await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: false }; window.GS_AI = { base: 'ai/' }; });
  const p = await H.page(b, { ctx }); await H.setupFirst(p, 'Admin Super', 'rahasia1'); await H.login(p, 'Admin Super', 'rahasia1');
  await H.put(p, 'config/rooms', { rooms: [room('q1', 'QC01', 'Ruang Timbang', { tKind: 'dial' }), room('q2', 'QC02', 'Ruang Sampel', { tKind: 'dial', rhOn: false }), room('q3', 'QC03', 'Lemari Pendingin', { tKind: 'lig', rhOn: false })] }); await sleep(900);
  await open(p, 'q1'); let r = await shot(p, 'd_10.jpg');
  T('N01', 'Thermohygro jarum putih (±24 °C / ±64%) tanpa kalibrasi: terbaca 23–25 °C dan 63–66%, garis jarum digambar', r.s >= 23 && r.s <= 25 && r.h >= 63 && r.h <= 66 && r.use && r.marks >= 2 && r.handles === 0, JSON.stringify(r).slice(0, 220));
  await p.click('[data-act=use]'); await sleep(700); await p.fill('#in-note', 'uji jarum'); await p.click('#saveBtn'); await sleep(3000);
  const e1 = Object.values(await H.store(p, 'records')).flatMap(d => d.entries).find(e => e.catatan === 'uji jarum');
  T('N02', 'Catatan tersimpan dengan suhu dan RH dari mesin baru', !!e1 && e1.suhu >= 23 && e1.suhu <= 25 && e1.rh >= 63 && e1.rh <= 66, e1 ? JSON.stringify({ s: e1.suhu, h: e1.rh }) : (await p.textContent('#saveStatus')).trim());
  await open(p, 'q2'); r = await shot(p, 'd_22.jpg');
  T('N03', 'Thermohygro jarum bingkai emas, ruangan hanya suhu (±27 °C): terbaca 26–28 °C, RH tidak diminta', r.s >= 26 && r.s <= 28 && r.use && r.shown.length === 1, JSON.stringify(r).slice(0, 200));
  await p.keyboard.press('Escape'); await sleep(600); r = await shot(p, 'd_21.jpg');
  T('N04', 'Foto silau lampu: tidak ditawarkan, diminta foto ulang atau isi manual', !r.use && r.shown[0] === '—' && r.marks === 0 && /tidak terbaca dengan yakin/.test(r.msg), JSON.stringify(r).slice(0, 200));
  await p.keyboard.press('Escape'); await sleep(600); await open(p, 'q3'); r = await shot(p, 'k_47.jpg');
  T('N05', 'Termometer kaca (cairan di ±10 °C) tanpa kalibrasi: terbaca 9–11 °C, ujung cairan ditandai, tanpa gagang geser', r.s >= 9 && r.s <= 11 && r.use && r.marks >= 1 && r.handles === 0 && /ujung cairan merah/.test(r.msg) && !/Geser titik/.test(r.msg), JSON.stringify(r).slice(0, 220));
  await p.keyboard.press('Escape'); await sleep(600); r = await shot(p, 'k_41.jpg');
  T('N06', 'Termometer kaca dengan angka terpotong: tidak ditebak, diminta foto ulang atau isi manual', !r.use && r.shown[0] === '—' && /tidak terbaca dengan yakin/.test(r.msg), JSON.stringify(r).slice(0, 200));
  T('N99', 'Tidak ada galat skrip', !p.errs.length, p.errs.slice(0, 3).join(' | '));
  H.report('N_jarum_kaca'); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
