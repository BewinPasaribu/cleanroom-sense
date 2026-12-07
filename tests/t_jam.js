// E07–E10 — jam perangkat vs jam server saat menyimpan (aplikasi disajikan lewat HTTP agar header Date server tersedia)
const H = require('./h.js'), { T, sleep } = H, path = require('path'), http = require('http'), fs = require('fs');
const srv = http.createServer((q, r) => H.handle(q, r, { Date: new Date().toUTCString() }));
async function run(b, offsetMs) {
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: 'Asia/Jakarta' });
  await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: false }; });
  await ctx.route('**/*', r => { const u = r.request().url(); return u.startsWith('http://127.0.0.1') ? r.continue() : r.abort(); });
  const p = await ctx.newPage(); p.errs = []; p.on('pageerror', e => p.errs.push(e.message));
  if (offsetMs) { await p.clock.install({ time: new Date(Date.now() + offsetMs) }); await p.clock.resume(); }
  await p.goto(`http://127.0.0.1:${srv.address().port}/`); await sleep(1500);
  await H.setupFirst(p, 'Admin Super', 'rahasia1'); await H.login(p, 'Admin Super', 'rahasia1');
  await H.put(p, 'config/rooms', { rooms: [{ id: 'pr01', noRuang: 'PR01', name: 'Mix', std: 'pharma', tLo: 20, tHi: 27, tAlert: 26, tAct: 27, rhOn: true, rhAlert: 69, rhAct: 70, hasDp: false, tKind: 'thermo' }] }); await sleep(800);
  await H.go(p, 'catat'); await sleep(600); await p.click('#roomGrid [data-room="pr01"]'); await sleep(500);
  await p.click('#shot-thermo [data-cam]'); await sleep(500); await p.setInputFiles('#camFile', path.join(__dirname, 'img', 'gauge_open.jpg')); await sleep(2500);
  if (await p.isVisible('[data-act=manual]')) await p.click('[data-act=manual]'); await p.fill('#mn-suhu', '24'); await p.fill('#mn-rh', '55'); await p.click('[data-act=use]'); await sleep(600);
  await p.fill('#in-note', 'uji jam'); await p.click('#saveBtn'); await sleep(2500);
  const st = (await p.textContent('#saveStatus')).trim(), e = Object.values(await H.store(p, 'records')).flatMap(d => d.entries)[0] || null;
  const au = Object.values(await H.store(p, 'audit')).filter(x => x.act === 'record.clock_reject');
  if (await p.isVisible('#in-note')) { await p.fill('#in-note', 'uji libur'); await p.click('#liburBtn'); await sleep(1500); if (await p.isVisible('#cfYes')) await p.click('#cfYes'); await sleep(1200); }
  const lib = Object.values(await H.store(p, 'records')).flatMap(d => d.entries).find(x => x.type === 'libur');
  await ctx.close(); return { st, e, au, lib, errs: p.errs };
}
(async () => { await new Promise(r => srv.listen(0, '127.0.0.1', r)); const b = await H.browser();
  const bad = await run(b, -2 * 864e5);
  T('E07', 'Jam HP dimundurkan 2 hari: catatan ditolak, diminta memperbaiki jam, tercatat di log', !bad.e && /Jam perangkat berbeda/.test(bad.st) && bad.au.length >= 1, bad.st);
  T('E08', 'Jam HP salah: tandai libur juga ditolak', !bad.lib);
  const fwd = await run(b, 20 * 60 * 1000);
  T('E09', 'Jam HP maju 20 menit: catatan ditolak', !fwd.e && /Jam perangkat berbeda/.test(fwd.st), fwd.st);
  const ok = await run(b, 0);
  T('E10', 'Jam HP tepat: catatan tersimpan, sumber jam "server" & ms tercatat', ok.e && ok.e.jam && ok.e.jam.src === 'server' && Number.isInteger(ok.e.ms), ok.e && JSON.stringify({ jam: ok.e.jam, ms: ok.e.ms }));
  T('E99', 'Tidak ada galat skrip', ![...bad.errs, ...fwd.errs, ...ok.errs].length, [...bad.errs, ...fwd.errs, ...ok.errs].slice(0, 2).join(' | '));
  H.report('E_jam'); await b.close(); srv.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
