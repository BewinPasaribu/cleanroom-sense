// MODUL L2 — controller LED (angka merah menyala, mis. Autonics TK4S): dibaca tanpa kalibrasi, kiri suhu, kanan RH
const H = require('./h.js'), { T, ev, sleep } = H, path = require('path'), fs = require('fs'), seed = require('./seed.js');
const IMG = n => path.join(__dirname, 'img', n);
const recs = async p => { const s = await H.store(p, 'records'); const out = []; for (const [k, v] of Object.entries(s)) for (const e of v.entries || []) out.push({ ...e, _doc: k }); return out; };
async function foto(p, f) { const now = new Date(); fs.utimesSync(IMG(f), now, now); await p.click('#shot-thermo [data-cam]'); await sleep(600); await p.setInputFiles('#camFile', IMG(f)); await sleep(3000);
  return ev(p, () => ({ s: __gs.C.res?.suhu?.intValue ?? null, h: __gs.C.res?.rh?.intValue ?? null, conf: [...document.querySelectorAll('#cam .vals em')].map(x => x.textContent).join('|'), use: !document.querySelector('[data-act=use]').disabled,
    hint: (document.querySelector('#cam .hint:not(.tiltnote)') || {}).textContent || '', boxes: document.querySelectorAll('#boxes .box').length, ov: document.querySelector('#ov').innerHTML.length, latih: __gs.latihInfo ? __gs.latihInfo() : null })); }
(async () => {
  const b = await H.browser();
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'Asia/Jakarta' });
  await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: false }; });
  const p = await H.page(b, { ctx }); await H.setupFirst(p, 'Admin Super', 'rahasia1'); await seed(p);
  const rr = (await H.store(p, 'config/rooms'))['config/rooms']; rr.rooms[3].tKind = 'led'; rr.rooms[4].tKind = 'led'; await H.put(p, 'config/rooms', rr);
  await H.login(p, 'Admin Super', 'rahasia1'); await sleep(800);
  await H.go(p, 'ruangan'); await sleep(900);
  const f = await ev(p, () => ({ opt: !!document.querySelector('input[name=tkind][value=led]'), lbl: (document.querySelector('input[name=tkind][value=led]')?.closest('label')?.textContent || ''), chip: [...document.querySelectorAll('.rmc-chip')].some(x => x.textContent.trim() === 'LED') }));
  T('L01', 'Ruangan: jenis alat "Controller LED" tersedia, kartu ruangan menampilkan LED', f.opt && /Controller LED/.test(f.lbl) && f.chip, JSON.stringify(f));
  await H.go(p, 'catat'); await sleep(900); await p.click('#roomGrid [data-room="a4"]'); await sleep(800);
  const lbl = await ev(p, () => (document.querySelector('#t-thermo-lbl') || {}).textContent || '');
  let r = await foto(p, 'led_a.jpg');
  T('L02', 'Foto controller LED (layar 22,8 °C / 54,7 %): terbaca suhu 22 dan RH 54 tanpa kalibrasi', r.s === 22 && r.h === 54 && r.use, JSON.stringify({ s: r.s, h: r.h, use: r.use, lbl }));
  T('L03', 'Pengaman: keyakinan paling tinggi "sedang" dan operator wajib mencocokkan dengan layar di foto', !/tinggi/.test(r.conf) && /sedang/.test(r.conf) && /Wajib cocokkan/.test(r.hint), r.conf + ' | ' + r.hint.slice(0, 80));
  T('L04', 'Operator tidak melihat kotak baca di foto', r.boxes === 0, `kotak: ${r.boxes}`);
  const li = r.latih && r.latih.ch;
  T('L05', 'Foto latihan AI pemeriksa: saluran "Suhu · controller LED" & "RH · controller LED" berisi kotak baris angka dan ringkasan gambar', li && li.ls && li.lh && li.ls.sumber === 'mesin' && li.ls.m && li.ls.m.length === 1368 && li.lh.mesin != null && Math.floor(li.lh.mesin) === 54, li ? JSON.stringify({ ls: { k: li.ls && li.ls.kotak, s: li.ls && li.ls.sumber, mesin: li.ls && li.ls.mesin }, lh: { mesin: li.lh && li.lh.mesin } }) : 'tidak ada');
  await p.click('[data-act=use]'); await sleep(700); await p.click('#saveBtn'); await sleep(2000);
  const e = (await recs(p)).filter(x => x.roomId === 'a4' && x.type === 'catat').sort((a, b) => String(b.dibuat || b.waktu).localeCompare(String(a.dibuat || a.waktu)))[0];
  const L = e && e.latih && e.latih.thermo;
  T('L06', 'Tersimpan: suhu 22, RH 54, bahan latihan saluran ls/lh ikut tersimpan', e && e.suhu === 22 && e.rh === 54 && L && L.alat === 'led' && L.ch && L.ch.ls && L.ch.lh, e ? JSON.stringify({ suhu: e.suhu, rh: e.rh, alat: L && L.alat, ch: L && Object.keys(L.ch || {}) }) : 'tidak ada');
  const lt = await ev(p, async () => { const d = new Date(), ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; const rows = await __gs.ltCollect(ym, ym); return rows.filter(x => x.ch === 'ls' || x.ch === 'lh').map(x => x.ch + ':' + x.nilai); });
  T('L07', 'Bank foto latihan mengumpulkan catatan controller LED (saluran ls & lh)', lt.includes('ls:22') && lt.includes('lh:54'), lt.join(','));
  await H.go(p, 'catat'); await sleep(700); await p.click('#roomGrid [data-room="a5"]'); await sleep(800);
  r = await foto(p, 'th_30.jpg');
  T('L08', 'Foto alat lain di ruangan LED: tidak menebak, operator diarahkan foto ulang atau isi manual', r.s == null && r.h == null && !r.use && /tidak terbaca/.test(r.hint), r.hint.slice(0, 120));
  await p.keyboard.press('Escape'); await sleep(600);
  r = await foto(p, 'led_b.jpg');
  T('L09', 'Foto kedua (layar 22,8 / 54,6, sudut berbeda): terbaca 22 dan 54', r.s === 22 && r.h === 54, JSON.stringify({ s: r.s, h: r.h }));
  // v151: foto pabrik dua controller + bingkai kamera aplikasi yang terlalu terang (angka tampak kuning)
  await p.keyboard.press('Escape'); await sleep(600);
  r = await foto(p, 'led_c.jpg');
  T('L10', 'Foto pabrik dua controller (layar 22,8 °C / 54,6 %, alat testo & label kalibrasi ikut terfoto): terbaca 22 dan 54', r.s === 22 && r.h === 54 && r.use, JSON.stringify({ s: r.s, h: r.h, use: r.use }));
  await p.keyboard.press('Escape'); await sleep(600);
  r = await foto(p, 'led_app1.jpg');
  T('L11', 'Kamera aplikasi, angka terlalu terang & controller RH terpotong: angka merah tetap dikenali, tidak menebak, operator diminta mundur sampai kedua controller masuk', r.s == null && r.h == null && !r.use && /Hanya satu angka merah/.test(r.hint) && /kedua controller/.test(r.hint), r.hint.slice(0, 160));
  await p.keyboard.press('Escape'); await sleep(600);
  r = await foto(p, 'led_app2.jpg');
  T('L12', 'Dua controller dari bingkai kamera aplikasi yang terlalu terang (angka tampak kuning): terbaca 23 dan 23', r.s === 23 && r.h === 23, JSON.stringify({ s: r.s, h: r.h }));
  T('L99', 'Tidak ada galat skrip', !p.errs.length, p.errs.slice(0, 2).join(' | '));
  H.report('L_led'); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
