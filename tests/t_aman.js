// MODUL S — AI terkendali: model belajar yang dilatih dari data ngawur tidak dipakai, dan setiap perubahan model tercatat di log
const H = require('./h.js'), { T, ev, sleep } = H, fs = require('fs'), path = require('path');
(async () => {
  const b = await H.browser(), p = await H.page(b); await H.setupFirst(p, 'Admin Super', 'rahasia1'); await H.login(p, 'Admin Super', 'rahasia1');
  await H.put(p, 'config/devices', { thermo: [{ id: 'th1', kind: 'thermo', name: 'Thermohygro uji', boxes: { suhu: { x: .2, y: .2, w: .3, h: .1, dec: 1 }, rh: { x: .4, y: .4, w: .2, h: .1, dec: 0 } }, slant: 0 }], gauge: [] }); await sleep(900);
  // 200 contoh "beracun": ciri acak, label acak, sedangkan cara dasar (r) benar
  const res = await ev(p, async () => { const rnd = () => Math.random(); for (let s = 0; s < 5; s++) { const ex = []; for (let i = 0; i < 8; i++) { const d = []; for (let k = 0; k < 5; k++) { const y = Math.floor(rnd() * 10); d.push({ f: Array.from({ length: 36 }, rnd), y, r: String(y) }); } ex.push({ d, t: new Date().toISOString() }); } await __db.doc('train/th_th1_' + s).set({ profId: 'th_th1', ex }); }
    const prof = __gs.S.devices.thermo.find(x => x.id === 'th1'); await __gs.trainThermo(prof, true); await new Promise(r => setTimeout(r, 1500)); const m = (await __db.doc('models/th_th1').get()); const md = m.data ? m.data() : m; return { n: md && md.n, akurasi: md && md.akurasi, dasar: md && md.akurasiDasar, pakai: md && md.useModel, aktif: !!__gs.thModelFor(prof) }; });
  T('S01', 'Model dilatih dari 200 contoh ngawur: ketepatannya rendah, sehingga TIDAK dipakai (tetap cara dasar)', res.n === 200 && res.pakai === false && res.aktif === false && res.akurasi < 0.5, JSON.stringify(res));
  await sleep(800); const au = Object.values(await H.store(p, 'audit')).filter(e => e.act === 'model.update');
  T('S02', 'Perubahan model tercatat di log aktivitas (jejak audit)', au.length >= 1 && au[0].det && au[0].det.contoh === 200, au.length ? JSON.stringify(au[0].det) : 'tidak ada');
  const off = await ev(p, async () => { const dev = JSON.parse(JSON.stringify(__gs.S.devices)); dev.thermo[0].modelOff = true; await __db.doc('config/devices').set(dev); await new Promise(r => setTimeout(r, 900)); await __db.doc('models/th_th1').set({ kind: 'thermo', W: Array.from({ length: 10 }, () => Array(37).fill(0)), n: 300, akurasi: 0.99, akurasiDasar: 0.9, useModel: true, trainedAt: new Date().toISOString() }); await new Promise(r => setTimeout(r, 900)); return !!__gs.thModelFor(__gs.S.devices.thermo[0]); });
  T('S03', 'Admin menonaktifkan model: model tidak dipakai walaupun berstatus aktif di database', off === false, String(off));
  T('S99', 'Tidak ada galat skrip', !p.errs.length, p.errs.slice(0, 2).join(' | '));
  H.report('S_ai_terkendali'); fs.writeFileSync(path.join(__dirname, 'out', 'aman_model.json'), JSON.stringify({ res, audit: au[0] && au[0].det, off })); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
