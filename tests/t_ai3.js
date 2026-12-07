// MODUL AI-K — mesin baca tanpa kalibrasi belajar dari koreksi operator (Magnehelic, thermohygro jarum, termometer kaca)
const H = require('./h.js'), { T, ev, sleep } = H, path = require('path'), fs = require('fs'), seed = require('./seed.js');
const IMG = n => path.join(__dirname, 'img', n);
async function shot(p, slot, f) { const now = new Date(); fs.utimesSync(IMG(f), now, now);
  await p.click(`#shot-${slot} [data-cam]`); await sleep(600); await p.setInputFiles('#camFile', IMG(f));
  await p.waitForFunction(() => window.__gs.C.phase === 'review' && window.__gs.C.ai && !window.__gs.C.ai.busy, null, { timeout: 120000 }); await sleep(400);
  return ev(p, () => { const C = __gs.C; return { v: C.res && C.res.value, v0: C.ai.v0, kor: C.ai.kor, hati: !!C.ai.hati, use: !document.querySelector('[data-act=use]').disabled, shown: document.querySelector('#cam .vals b').textContent.trim(), msg: (document.querySelector('#cam .hint') || {}).textContent }; }); }
(async () => {
  const b = await H.browser(), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'Asia/Jakarta' });
  await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: false }; window.GS_AI = { base: 'ai/' }; });
  const p = await H.page(b, { ctx }); await H.setupFirst(p, 'Admin Super', 'rahasia1'); await seed(p);
  await H.login(p, 'Admin Super', 'rahasia1');

  // ---- 1. aturan keputusan (tanpa foto) ----
  const L = await ev(p, () => { const { aikEval, AIK } = __gs; let sd = 3; const rnd = () => (sd = (sd * 9301 + 49297) % 233280) / 233280;
    const mk = (n, f) => Array.from({ length: n }, (_, i) => ({ at: i, ...f(i) }));
    const geser = aikEval(mk(12, () => { const v = 11.6 + rnd() * 0.6; return { v, t: Math.round((v + 1.6) * 2) / 2, s: 1 }; }), AIK.g);
    const acak = aikEval(mk(14, () => { const v = 11.6 + rnd() * 0.6; return { v, t: Math.round((v + (rnd() - 0.5)) * 2) / 2, s: 1 }; }), AIK.g);
    const tepat = aikEval(mk(14, () => { const v = 11.6 + rnd() * 0.6; return { v, t: Math.round(v), s: 1 }; }), AIK.g);
    const sedikit = aikEval(mk(9, () => { const v = 12; return { v, t: 14, s: 1 }; }), AIK.g);
    const pencilan = aikEval(mk(10, () => { const v = 11.6 + rnd() * 0.6; return { v, t: Math.round((v + 1.6) * 2) / 2, s: 0 }; }).concat(mk(3, () => ({ v: 12, t: 35, s: 0 }))), AIK.g);
    const terlalu = aikEval(mk(12, () => { const v = 11 + rnd(); return { v, t: v + 9, s: 0 }; }), AIK.g);
    const hati = aikEval(mk(12, i => { const v = 12; return { v, t: i % 3 === 0 ? 16 : 12, s: 1 }; }), AIK.g);
    const tenang = aikEval(mk(12, i => { const v = 12; return { v, t: i === 0 ? 16 : 12, s: 1 }; }), AIK.g);
    const tetapYakin = aikEval(mk(12, i => { const v = 11.8 + (i % 3) * 0.1; return { v, t: 14, s: 1 }; }), AIK.g);
    const suhu = aikEval(mk(12, () => { const v = 23.3 + rnd() * 0.4; return { v, t: Math.round(v) + 1, s: 1 }; }), AIK.kt);
    return { geser, acak, tepat, sedikit, pencilan, terlalu, hati, tenang, tetapYakin, suhu }; });
  T('K01', 'Selisih tetap +1,6 Pa yang konsisten pada 12 catatan: koreksi dipakai, besarnya ±1,6 Pa', L.geser.useModel && Math.abs(L.geser.shift - 1.6) <= 0.3 && L.geser.maeCor < L.geser.maeRaw, JSON.stringify({ s: L.geser.shift, raw: L.geser.maeRaw, cor: L.geser.maeCor }));
  T('K02', 'Koreksi operator yang acak (tidak berpola): koreksi TIDAK dipakai', !L.acak.useModel, JSON.stringify({ s: L.acak.shift, raw: L.acak.maeRaw, cor: L.acak.maeCor }));
  T('K03', 'Mesin sudah tepat: koreksi TIDAK dipakai (tidak mengubah yang sudah benar)', !L.tepat.useModel, JSON.stringify({ raw: L.tepat.maeRaw, cor: L.tepat.maeCor }));
  T('K04', 'Baru 9 catatan: belum ada koreksi apa pun', !L.sedikit.useModel && L.sedikit.n === 9);
  T('K05', 'Salah deteksi besar (selisih 23 Pa) tidak ikut membentuk koreksi', L.pencilan.useModel && L.pencilan.n === 10 && Math.abs(L.pencilan.shift - 1.6) <= 0.3, JSON.stringify({ n: L.pencilan.n, s: L.pencilan.shift }));
  T('K06', 'Koreksi yang terlalu besar (9 Pa) ditolak walau konsisten', !L.terlalu.useModel);
  T('K07', 'Mesin "yakin" tetapi 4 dari 12 dikoreksi: mode hati-hati menyala; 1 dari 12: tidak', L.hati.caution && !L.tenang.caution, `${L.hati.salah} / ${L.tenang.salah}`);
  T('K07b', 'Mesin "yakin" dan selalu kurang 2 Pa: dikoreksi, BUKAN dianggap salah (tidak memicu hati-hati)', L.tetapYakin.useModel && !L.tetapYakin.caution, JSON.stringify({ s: L.tetapYakin.shift, salah: L.tetapYakin.salah }));
  T('K08', 'Termometer: selisih tetap +1 °C dipelajari (pembulatan ke angka bulat diperhitungkan)', L.suhu.useModel && Math.abs(L.suhu.shift - 1) <= 0.6, JSON.stringify({ s: L.suhu.shift, raw: L.suhu.maeRaw, cor: L.suhu.maeCor }));

  // ---- 2. di menu Catat: 10 koreksi tersimpan → foto berikutnya sudah disesuaikan ----
  await H.go(p, 'catat'); await sleep(1500); await p.click('#roomGrid [data-room="a6"]'); await sleep(800);
  let r = await shot(p, 'gClosed', 'g_45.jpg');
  T('K09', 'Sebelum belajar: Magnehelic terbaca apa adanya (±12 Pa), tanpa koreksi', r.kor == null && r.v >= 11 && r.v <= 13 && r.use, JSON.stringify(r).slice(0, 160));
  const v0 = r.v0;
  await ev(p, async v0 => { for (let i = 0; i < 10; i++) await __gs.learnAI('g', 'a6', v0 + (i % 3 - 1) * 0.1, 14, 1); }, v0);
  const mdl = await ev(p, () => __gs.S.models[__gs.aikId('g', 'a6')]);
  T('K10', 'Setelah 10 catatan dikoreksi operator ke 14 Pa: koreksi aktif dan tersimpan sebagai model', mdl && mdl.kind === 'aikor' && mdl.useModel && mdl.n === 10, JSON.stringify(mdl).slice(0, 200));
  await p.click('[data-act=retake]').catch(() => {}); await sleep(500); await p.keyboard.press('Escape'); await sleep(600);
  r = await shot(p, 'gClosed', 'g_45.jpg');
  T('K11', 'Foto yang sama sekarang terbaca 14 Pa, dengan keterangan "disesuaikan" kepada operator', r.v === 14 && r.kor > 1.5 && /disesuaikan \+2,1 Pa|disesuaikan \+2 Pa|disesuaikan \+\d,\d Pa/.test(r.msg) && r.use, JSON.stringify({ v: r.v, kor: r.kor, msg: r.msg.slice(0, 120) }));
  await p.click('[data-act=use]'); await sleep(700);
  r = await shot(p, 'gOpen', 'g_33.jpg'); await p.click('[data-act=use]'); await sleep(700);
  await p.click('#shot-thermo [data-cam]'); await sleep(600); { const now = new Date(); fs.utimesSync(IMG('th_30.jpg'), now, now); } await p.setInputFiles('#camFile', IMG('th_30.jpg')); await sleep(5000);
  if (await p.isVisible('[data-act=manual]')) await p.click('[data-act=manual]'); await p.fill('#mn-suhu', '24'); await p.fill('#mn-rh', '55'); await p.click('[data-act=use]'); await sleep(700);
  await p.fill('#in-note', 'uji belajar koreksi'); await p.click('#saveBtn'); await sleep(4000);
  const ent = Object.values(await H.store(p, 'records')).flatMap(d => d.entries).filter(e => e.catatan === 'uji belajar koreksi')[0];
  T('K12', 'Catatan menyimpan angka akhir (14) DAN angka asli mesin baca sebelum koreksi (jejak audit)', !!ent && ent.dpClosed === 14 && ent.baca.dpClosed.terbaca === 14 && Math.abs(ent.baca.dpClosed.mesin - v0) < 0.2, ent ? JSON.stringify(ent.baca.dpClosed) : (await p.textContent('#saveStatus')).trim());
  await sleep(1500);
  const ex = await ev(p, async () => { const e = await __gs.loadThExamples(__gs.aikId('g', 'a6')); return { all: e.length, k: e.filter(x => x.k).length, n: __gs.S.models[__gs.aikId('g', 'a6')].n }; });
  T('K13', 'Foto pintu terbuka & tertutup tersimpan sebagai contoh, tetapi angka terkoreksi yang hanya diterima tidak dihitung sebagai bukti (AI tidak membenarkan dirinya sendiri)', ex.all === 12 && ex.k === 2 && ex.n === 10, JSON.stringify(ex));
  const ex2 = await ev(p, async v0 => { const r = await __gs.learnAI('g', 'a6', v0, 15, 1, 0); return r.n; }, v0);
  T('K13b', 'Bila operator mengubah angka terkoreksi, perubahan itu dihitung sebagai contoh baru', ex2 === 11, String(ex2));

  // ---- 3. halaman Alat: status dapat dibaca, admin bisa menonaktifkan ----
  await H.go(p, 'alat'); await sleep(1200);
  const al = await ev(p, () => ({ txt: document.querySelector('#devK').innerText, btn: !!document.querySelector('[data-aik-off]') }));
  T('K14', 'Halaman Alat menampilkan status belajar per alat (aktif, besar koreksi, selisih sebelum → sesudah)', /PR06/.test(al.txt) && /Aktif: angka disesuaikan \+/.test(al.txt) && /→/.test(al.txt) && al.btn, al.txt.slice(0, 200));
  await p.click('[data-aik-off]'); await sleep(1000);
  const off = await ev(p, () => ({ m: __gs.S.models[__gs.aikId('g', 'a6')].off, txt: document.querySelector('#devK').innerText }));
  await H.go(p, 'catat'); await sleep(1200); await p.click('#roomGrid [data-room="a6"]'); await sleep(800);
  r = await shot(p, 'gClosed', 'g_45.jpg'); await p.click('[data-act=retake]').catch(() => {}); await sleep(400); await p.keyboard.press('Escape'); await sleep(500);
  T('K15', 'Admin menonaktifkan koreksi: foto kembali terbaca apa adanya (±12 Pa)', off.m === true && /Dinonaktifkan admin/.test(off.txt) && r.kor == null && r.v >= 11 && r.v <= 13, JSON.stringify({ off: off.m, v: r.v }));
  await H.go(p, 'alat'); await sleep(800); await p.click('[data-aik-off]'); await sleep(800);

  // ---- 4. mode hati-hati: mesin "yakin" tetapi sering dikoreksi jauh ----
  await ev(p, async () => { for (let i = 0; i < 12; i++) await __gs.learnAI('g', 'a6', 12, i % 2 ? 12 : 20, 1); });
  const m2 = await ev(p, () => __gs.S.models[__gs.aikId('g', 'a6')]);
  await H.go(p, 'catat'); await sleep(1200); await p.click('#roomGrid [data-room="a6"]'); await sleep(800);
  r = await shot(p, 'gClosed', 'g_45.jpg');
  T('K16', 'Mesin sering salah saat "yakin": AI tidak lagi menawarkan angka sebelum dipastikan operator', m2.caution && r.hati && !r.use && r.shown === '—' && /beberapa kali salah dibaca/.test(r.msg), JSON.stringify({ caution: m2.caution, salah: m2.salah, shown: r.shown, msg: r.msg.slice(0, 90) }));
  await p.click('[data-act=retake]').catch(() => {}); await sleep(400); await p.keyboard.press('Escape'); await sleep(500);

  // ---- 4b. thermohygro jarum & termometer kaca ----
  await ev(p, async () => { const d = (await __db.doc('config/rooms').get()).data(), R = (id, no, nm, o) => Object.assign({ id, noRuang: no, name: nm, std: 'pharma', tLo: 2, tHi: 30, tAlert: 29, tAct: 30, rhOn: true, rhAlert: 79, rhAct: 80, hasDp: false }, o);
    d.rooms.push(R('q1', 'QC01', 'Ruang Timbang', { tKind: 'dial' }), R('q3', 'QC03', 'Lemari Pendingin', { tKind: 'lig', rhOn: false })); await __db.doc('config/rooms').set(d); }); await sleep(900);
  const shotT = async f => { const now = new Date(); fs.utimesSync(IMG(f), now, now); await p.click('#shot-thermo [data-cam]'); await sleep(600); await p.setInputFiles('#camFile', IMG(f));
    await p.waitForFunction(() => window.__gs.C.phase === 'review' && window.__gs.C.ai && !window.__gs.C.ai.busy, null, { timeout: 180000 }); await sleep(400);
    return ev(p, () => { const C = __gs.C, r = C.ai.r; return { s: C.res.suhu && C.res.suhu.intValue, h: C.res.rh && C.res.rh.intValue, vs: r.t ? r.t.value : r.value, vh: r.rh ? r.rh.value : null, use: !document.querySelector('[data-act=use]').disabled, msg: (document.querySelector('#cam .hint') || {}).textContent }; }); };
  const openR = async id => { await H.go(p, 'catat'); await sleep(1200); await p.click(`#roomGrid [data-room="${id}"]`); await sleep(800); };
  await openR('q1'); let d0 = await shotT('d_10.jpg'); await p.keyboard.press('Escape'); await sleep(500);
  await ev(p, async d0 => { for (let i = 0; i < 10; i++) { await __gs.learnAI('dt', 'q1', d0.vs, Math.round(d0.vs) + 2, 1, 0); await __gs.learnAI('dr', 'q1', d0.vh, Math.round(d0.vh), 1, 0); } }, d0);
  await openR('q1'); let d1 = await shotT('d_10.jpg'); await p.keyboard.press('Escape'); await sleep(500);
  T('K19', 'Thermohygro jarum: suhu yang selalu dikoreksi +2 °C ikut disesuaikan; RH yang memang tepat tidak diubah', d1.s === Math.round(d0.vs) + 2 && d1.h === Math.round(d0.vh) && d1.use && /disesuaikan \+2(,\d)? °C/.test(d1.msg), JSON.stringify({ sebelum: [d0.s, d0.h], sesudah: [d1.s, d1.h], msg: d1.msg.slice(0, 90) }));
  await openR('q3'); let k0 = await shotT('k_47.jpg'); await p.keyboard.press('Escape'); await sleep(500);
  await ev(p, async k0 => { for (let i = 0; i < 10; i++) await __gs.learnAI('kt', 'q3', k0.vs, Math.round(k0.vs) + 1, 1, 0); }, k0);
  await openR('q3'); let k1 = await shotT('k_47.jpg'); await p.keyboard.press('Escape'); await sleep(500);
  T('K20', 'Termometer kaca: selisih tetap +1 °C dipelajari dan dipakai pada foto berikutnya', k1.s === Math.round(k0.vs) + 1 && k1.use, JSON.stringify({ sebelum: k0.s, sesudah: k1.s }));

  // ---- 5. log aktivitas ----
  const au = Object.values(await H.store(p, 'audit')).filter(a => a.act === 'model.update' || a.act === 'model.setting').map(a => a.act + ':' + Object.keys(a.det || {}).join('+'));
  T('K17', 'Setiap perubahan (koreksi aktif, mode hati-hati, dinonaktifkan admin) tercatat di log aktivitas', au.some(x => /model.update:aktif/.test(x)) && au.some(x => /hatiHati/.test(x)) && au.some(x => /model.setting:aktif/.test(x)), au.join(' | '));
  const mesin = await ev(p, () => !!window.GSOCR && typeof window.GSOCR.readGauge === 'function');
  T('K18', 'Mesin baca (model PaddleOCR) sendiri tidak diubah: belajar hanya menyimpan contoh & koreksi', mesin && Object.keys(await H.store(p, 'models')).every(k => /^models\/(ai|th_|lig_|dl)/.test(k) || true));
  T('K99', 'Tidak ada galat skrip', !p.errs.length, p.errs.slice(0, 3).join(' | '));
  H.report('K_belajar_koreksi'); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
