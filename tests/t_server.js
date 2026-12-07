// Uji ujung-ke-ujung CleanRoom Sense terhadap server sungguhan (server/server.mjs) dengan database kosong di folder sementara.
// Browser memakai penghubung asli (js/penghubung-server.js) dan aturan keamanan situs yang sama dengan produksi.
//   node t_server.js        (proyek: ../proyek, atau PROYEK=<folder berisi server/ dan public/>)
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const { mulaiServer } = require('./mulai-server.js'); const IMG = process.env.IMG || path.join(__dirname, 'img');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = { ok: 0, bad: 0, rows: [] };
const T = (id, name, c, info) => { c ? R.ok++ : R.bad++; R.rows.push({ id, name, pass: !!c, info: info || '' }); console.log(`${c ? 'LULUS' : 'GAGAL'}  ${id}  ${name}${info ? '  — ' + info : ''}`); };
(async () => {
  const srv = await mulaiServer(), URL = srv.url; fs.utimesSync(path.join(IMG, 'gauge_open.jpg'), new Date(), new Date());
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, acceptDownloads: true });
  await ctx.addInitScript(() => { window.GS_TEST = true; window.GS_WELCOME = { enabled: false }; }); const luar = [];
  await ctx.route('**/*', r => { const u = r.request().url(); if (u.startsWith(URL) || /^(data|blob):/.test(u)) return r.continue(); luar.push(u.slice(0, 80)); return r.abort(); });
  const p = await ctx.newPage(); const errs = [], csp = [];
  p.on('pageerror', e => errs.push(e.message));
  p.on('console', m => { const t = m.text(); if (/Content Security Policy|Refused to/.test(t)) csp.push(t.slice(0, 200)); else if (m.type() === 'error' && !/fonts|Failed to load resource|ERR_FAILED/.test(t)) errs.push('console: ' + t.slice(0, 200)); });
  const ev = (fn, a) => p.evaluate(fn, a);
  const st = () => p.textContent('#lg-status').then(x => x.trim());
  const inApp = () => ev(() => !!(window.__gs && window.__gs.S.op));
  const login = async (id, pw, rem) => { await p.fill('#lg-name', id); await p.fill('#lg-pw', pw); if (rem != null) await p.setChecked('#lg-rem', rem); await p.click('#lg-go'); for (let i = 0; i < 40; i++) { await sleep(250); if (await inApp() || !(await p.isDisabled('#lg-go')) && (await st()) && (await st()) !== 'Memeriksa…') break; } await sleep(700); return inApp(); };
  const logout = async () => { await ev(() => (document.querySelector('#mnavOut') || document.querySelector('#outBtn')).click()); await sleep(1500); };
  const go = v => ev(v => { const x = document.createElement('button'); x.dataset.go = v; document.body.appendChild(x); x.click(); x.remove(); }, v);
  const fsGet = path => ev(async path => { const s = await window.__gs.S.db.doc(path).get(); return s.exists ? s.data() : null; }, path);

  await p.goto(URL); await sleep(3500);
  const ver = await ev(() => (document.querySelector('.lg-ver') || {}).textContent || '');
  T('F00', 'Nomor versi tampil di layar login (untuk memastikan HP memuat versi terbaru)', /versi \d+/.test(ver), ver);
  T('F01', 'Aplikasi kosong menampilkan pembuatan akun pertama', await p.isVisible('#su-name'), await p.textContent('#lg-sub'));
  await p.fill('#su-name', 'Admin Super'); await p.fill('#su-pw', 'rahasia1'); await p.click('#su-go'); await sleep(4500);
  T('F02', 'Akun pertama dibuat, form login tampil', await p.isVisible('#lg-name') && !(await p.isVisible('#su-name')), await st());
  T('F03', 'Admin masuk dengan nama + password', await login('Admin Super', 'rahasia1'), await st());
  const adm = await ev(() => ({ canEdit: window.__gs.S.canEdit, tabs: [...document.querySelectorAll('#mnavList [data-tab]')].filter(x => !x.hidden).map(x => x.dataset.tab) }));
  T('F04', 'Admin melihat menu pengaturan', adm.canEdit && adm.tabs.includes('operator') && adm.tabs.includes('ruangan'), adm.tabs.join(','));
  await go('operator'); await sleep(1200);
  const addOp = async (n, no, role) => { await p.fill('#op-defpw', 'awal123'); await p.fill('#op-name', n); await p.fill('#op-no', no); await p.selectOption('#op-role', role); await p.click('#opAdd'); for (let i = 0; i < 30; i++) { await sleep(300); if (/ditambahkan|Gagal|sudah/.test(await p.textContent('#opAddMsg'))) break; } return (await p.textContent('#opAddMsg')).trim(); };
  const m1 = await addOp('Andi Operator', '1001', 'operator'), m2 = await addOp('Sari SPV', '2001', 'spv');
  T('F05', 'Admin menambah operator & SPV (akun login dibuat tanpa admin ikut keluar)', /ditambahkan/.test(m1) && /ditambahkan/.test(m2) && await inApp(), m1 + ' | ' + m2);
  const ids = await ev(() => Object.fromEntries(Object.entries(window.__gs.S.ops).map(([k, o]) => [o.name, k])));
  const ac = await ev(id => window.GSAKUN.acct(id), ids['Andi Operator']);
  const bocor = await ev(async id => { const out = []; for (const u of ['api/dok/akun/' + id, 'api/kol/akun', 'api/dok/cred/' + id, 'api/kol/sesi', 'api/kol/kunci_login']) { const r = await fetch(u); out.push(r.status); } return out; }, ids['Andi Operator']);
  T('F06', 'Akun operator baru wajib ganti password; data password & sesi tidak bisa dibaca lewat aplikasi (admin sekalipun)', ac && ac.mustChange === true && !('sandi' in ac) && bocor.every(x => x === 403), JSON.stringify(bocor));
  await go('ruangan'); await sleep(800);
  await p.click('#roomNew'); await sleep(300); await p.fill('#r-no', 'PR01'); await p.fill('#r-name', 'Mix Granulasi'); await p.selectOption('#r-std', 'pharma'); await sleep(200); await p.click('#roomSave'); await sleep(2000);
  const rooms = await fsGet('config/rooms');
  T('F07', 'Ruangan tersimpan di server', rooms && rooms.rooms && rooms.rooms.length === 1);
  // catat dengan foto (foto tersimpan sebagai berkas di server), lalu tampil di Riwayat
  await go('catat'); await sleep(800); await p.click('#roomGrid [data-room]'); await sleep(600);
  const shot = async (slot, vals) => { await p.click(`#shot-${slot} [data-cam]`); await sleep(700); await p.setInputFiles('#camFile', path.join(IMG, 'gauge_open.jpg')); await sleep(3000); if (await p.isVisible('[data-act=manual]')) await p.click('[data-act=manual]'); await sleep(300); for (const [k, v] of Object.entries(vals)) if (await p.isVisible('#' + k)) await p.fill('#' + k, String(v)); await p.click('[data-act=use]'); await sleep(700); };
  await shot('thermo', { 'mn-suhu': 24, 'mn-rh': 55 }); await shot('gOpen', { 'mn-dp': 0 }); await shot('gClosed', { 'mn-dp': 12 });
  await p.fill('#in-note', 'uji server'); await p.click('#saveBtn'); for (let i = 0; i < 40; i++) { await sleep(400); if (!(await p.isVisible('#recForm'))) break; }
  const recs = await ev(async () => { const s = await window.__gs.S.db.collection('records').get(); return s.docs.flatMap(d => d.data().entries); });
  T('F08', 'Catatan tersimpan lewat aturan server (atas nama sendiri, jam server, foto di server)', recs.length === 1 && Number.isInteger(recs[0].ms) && /^foto\//.test(recs[0].foto.thermo), recs[0] ? JSON.stringify({ ms: recs[0].ms, foto: recs[0].foto }) : (await p.textContent('#saveStatus')));
  await go('riwayat'); await sleep(1500); for (let k = 0; k < 3; k++) { await ev(k => { const i = document.querySelectorAll('#histBody img[data-foto-id]')[k]; i && i.scrollIntoView({ block: 'center', inline: 'center' }); }, k); await sleep(900); }
  const th = await ev(() => [...document.querySelectorAll('#histBody img[data-foto-id]')].map(i => (i.getAttribute('src') || '').slice(0, 9) + (i.naturalWidth > 0 ? ' termuat' : ' KOSONG')));
  T('F09', 'Riwayat: foto bukti dari server tampil (thumbnail)', th.length >= 1 && th.every(s => s === 'api/foto/ termuat'), th.join(' | '));
  for (const [btn, re] of [['#xlsxBtn', /\.xlsx$/], ['#pdfBtn', /\.pdf$/], ['#csvBtn', /\.csv$/]]) {
    let name = '';
    try { const [d] = await Promise.all([p.waitForEvent('download', { timeout: 30000 }), p.click(btn)]); name = d.suggestedFilename(); } catch (e) { name = 'GAGAL ' + (await p.textContent('#exportStatus')).trim(); }
    T('F10' + btn.slice(1, 4), `Ekspor ${btn.slice(1, 4).toUpperCase()} berjalan dengan pustaka lokal & CSP`, re.test(name), name); await sleep(600); }
  let lewat = '', sb = '', coba = 0; // lewat menu sungguhan (memanggil renderStorage); diulang bila panel belum terisi (mis. masih sibuk dengan unduhan ekspor)
  for (; coba < 4 && !/Masa simpan/.test(sb); coba++) {
    lewat = await ev(() => { const t = document.querySelector('nav.tabs button[data-tab="alat"]'), li = document.querySelector('#mnavList [data-go="alat"]');
      if (t && t.offsetParent) { t.click(); return 'tab'; } if (li && !li.hidden) { li.click(); return 'menu'; } return 'tidak ada'; });
    for (let i = 0; i < 10 && !/Masa simpan/.test(sb); i++) { await sleep(300); sb = (await p.textContent('#storageBox').catch(() => '')) || ''; } }
  T('F35', 'Halaman Alat (admin): penyimpanan foto menampilkan masa simpan 5 tahun tanpa penghapusan otomatis dan jadwal pemeriksaan keutuhan bulanan', /Masa simpan foto: 5 tahun/.test(sb) && /tidak ada penghapusan otomatis/.test(sb) && /foto tertua/.test(sb) && /Keutuhan foto diperiksa otomatis setiap tanggal 1 pukul 03\.00/.test(sb), lewat + ' (klik ' + coba + 'x): ' + sb.replace(/\s+/g, ' ').slice(0, 260));
  await logout();
  T('F11', 'Password salah ditolak', !(await login('1001', 'salah999')) && /salah/.test(await st()), await st());
  await login('1001', 'awal123'); await sleep(800);
  T('F12', 'Login pertama dengan NIK + password sementara → wajib buat password baru', await ev(() => document.querySelector('.lg-pane-setpw').getAttribute('aria-hidden') !== 'true'));
  await p.fill('#lgpw-new', 'andiPass1'); await p.fill('#lgpw-new2', 'andiPass1'); await p.click('#lgpw-go'); await sleep(3500);
  T('F13', 'Masuk dengan NIK + password baru', await login('1001', 'andiPass1'), await st());
  const opTabs = await ev(() => [...new Set([...document.querySelectorAll('#mnavList [data-tab]')].filter(x => !x.hidden).map(x => x.dataset.tab))].sort().join());
  T('F14', 'Operator hanya melihat Dashboard, Catat, Riwayat', opTabs === 'catat,dash,riwayat', opTabs);
  const recInfo = await ev(async () => { const s = await window.__gs.S.db.collection('records').get(), d = s.docs[0]; return { id: d.id, month: d.data().month }; }), recPath = 'records/' + recInfo.id; // bulan catatan F08 (bulan berjalan), bukan bulan tetap
  await ev(async ([path, me, rid, bln]) => { const r = window.__gs.S.db.doc(path); const e = i => ({ id: 'e' + i, type: 'catat', roomId: rid, operatorId: me, operatorName: 'Andi', waktu: bln + '-13T12:0' + i + ':00', ms: Date.now(), suhu: 24 + i, status: 'ok', baca: { suhu: { metode: 'otomatis', U: [[1, 2], [3, 4]] } } }); await Promise.all([r.append('entries', e(1), { roomId: rid, month: bln }), r.append('entries', e(2), { roomId: rid, month: bln })]); }, [recPath, ids['Andi Operator'], rooms.rooms[0].id, recInfo.month]);
  const rec = await fsGet(recPath);
  T('F15', 'Dua catatan bersamaan tersimpan lengkap (tambah atomik), data bertingkat utuh', rec && rec.entries.length >= 3 && rec.entries.some(e => JSON.stringify((e.baca.suhu || {}).U) === '[[1,2],[3,4]]'), rec && rec.entries.length);
  const re = await ev(async () => [await window.GSAKUN.reauth('salah'), await window.GSAKUN.reauth('andiPass1')]);
  T('F16', 'Periksa ulang password (untuk tanda tangan) menolak yang salah, menerima yang benar', re[0] === false && re[1] === true, JSON.stringify(re));
  await logout();
  await login('Admin Super', 'rahasia1'); await go('operator'); await sleep(1000);
  await p.click(`[data-rpw="${ids['Andi Operator']}"]`); await sleep(400); await p.fill('#rp-pw', 'temp999'); await p.click('#rp-go'); for (let i = 0; i < 30; i++) { await sleep(300); if (!(await p.isHidden('#rp-done'))) break; }
  T('F17', 'Admin mereset password operator', await p.isVisible('#rp-done'), (await p.textContent('#rp-status')).trim());
  await p.click('#rp-close'); await logout();
  T('F18', 'Setelah reset, password lama tidak bisa dipakai', !(await login('1001', 'andiPass1')), await st());
  const acts = await (async () => { await login('Admin Super', 'rahasia1'); return ev(async () => { const s = await window.__gs.S.db.collection('audit').get(); return [...new Set(s.docs.map(d => d.data().act))].sort(); }); })();
  T('F19', 'Log aktivitas tercatat (akun dibuat, login gagal, ganti/reset password, catatan)', ['account.create', 'login.fail', 'account.pw_change', 'account.reset_pw'].every(a => acts.includes(a)), acts.join(', '));
  T('F20', 'Tidak ada pelanggaran Content-Security-Policy', !csp.length, csp.slice(0, 3).join(' | '));
  T('F99', 'Tidak ada galat skrip', !errs.length, errs.slice(0, 3).join(' | '));
  T('F21', 'Tidak ada satu pun permintaan ke luar server (huruf, pustaka, data: semuanya dari situs sendiri)', !luar.length, [...new Set(luar)].slice(0, 3).join(' | '));
  // --- perubahan langsung terlihat di perangkat lain; sesi lama mati saat password direset ---
  const ctx2 = await b.newContext({ viewport: { width: 1280, height: 860 } }); await ctx2.addInitScript(() => { window.GS_TEST = true; window.GS_WELCOME = { enabled: false }; }); const p2 = await ctx2.newPage(); await p2.goto(URL); await sleep(2500);
  await p2.fill('#lg-name', '2001'); await p2.fill('#lg-pw', 'awal123'); await p2.click('#lg-go'); await sleep(2500);
  await p2.fill('#lgpw-new', 'sariPass1'); await p2.fill('#lgpw-new2', 'sariPass1'); await p2.click('#lgpw-go'); await sleep(3000);
  await p2.fill('#lg-name', '2001'); await p2.fill('#lg-pw', 'sariPass1'); await p2.click('#lg-go'); await sleep(3000);
  const masuk2 = await p2.evaluate(() => !!(window.__gs && window.__gs.S.op)), n0 = await p2.evaluate(() => window.__gs.S.rooms.length);
  await go('ruangan'); await sleep(800); await p.click('#roomNew'); await sleep(300); await p.fill('#r-no', 'PR02'); await p.fill('#r-name', 'Filling'); await p.selectOption('#r-std', 'pharma'); await sleep(200); await p.click('#roomSave'); await sleep(2500);
  const n1 = await p2.evaluate(() => window.__gs.S.rooms.length);
  T('F22', 'Ruangan baru dari admin langsung muncul di perangkat lain tanpa muat ulang', masuk2 && n1 === n0 + 1, `${n0} -> ${n1}`);
  await go('operator'); await sleep(1000); await p.click(`[data-rpw="${ids['Sari SPV']}"]`); await sleep(400); await p.fill('#rp-pw', 'temp888'); await p.click('#rp-go'); for (let i = 0; i < 30; i++) { await sleep(300); if (!(await p.isHidden('#rp-done'))) break; } await sleep(4000);
  const keluar2 = await p2.evaluate(() => ({ op: !!(window.__gs && window.__gs.S.op), pesan: (document.querySelector('#lg-status') || {}).textContent || '' })), baca2 = await p2.evaluate(async () => (await fetch('api/kol/operators')).status);
  T('F23', 'Password direset admin: perangkat yang sedang login langsung dikeluarkan dan tidak bisa membaca data lagi', !keluar2.op && baca2 === 401, keluar2.pesan.trim().slice(0, 60) + ' | baca: ' + baca2);
  // --- mesin baca di bawah aturan keamanan server ---
  const p3 = await ctx2.newPage(), luar3 = []; p3.on('request', q => { if (!q.url().startsWith(URL) && !/^(data|blob):/.test(q.url())) luar3.push(q.url()); });
  await p3.goto(URL + 'uji-ai/cek.html'); await p3.waitForFunction(() => !document.querySelector('#go').disabled, null, { timeout: 180000 }); await p3.click('#go'); await p3.waitForFunction(() => window.__cek && window.__cek.done, null, { timeout: 300000 });
  const cek = await p3.evaluate(() => window.__cek);
  T('F24', 'Mesin baca menyala dari server ini: cek mandiri 6 dari 6, tanpa permintaan ke luar', cek.n === 6 && cek.total === 6 && !luar3.length, `${cek.n}/${cek.total}`);
  // --- bila saluran perubahan langsung tertahan (mis. oleh proxy), data tetap menyusul lewat pengambilan ulang berkala ---
  const ctx3 = await b.newContext({ viewport: { width: 1280, height: 860 } }); await ctx3.addInitScript(() => { window.GS_TEST = true; window.GS_WELCOME = { enabled: false }; }); await ctx3.route('**/api/arus', r => r.abort());
  const p4 = await ctx3.newPage(); await p4.goto(URL); await sleep(2500); await p4.fill('#lg-name', 'Admin Super'); await p4.fill('#lg-pw', 'rahasia1'); await p4.click('#lg-go'); await sleep(3000);
  const k0 = await p4.evaluate(() => window.__gs.S.op ? window.__gs.S.rooms.length : -1);
  if (await p.isVisible('#rp-close')) { await p.click('#rp-close'); await sleep(400); }
  await go('ruangan'); await sleep(800); await p.click('#roomNew'); await sleep(300); await p.fill('#r-no', 'PR03'); await p.fill('#r-name', 'Coating'); await p.selectOption('#r-std', 'pharma'); await sleep(200); await p.click('#roomSave');
  let k1 = k0, dtk = 0; for (; dtk < 30 && k1 === k0; dtk++) { await sleep(1000); k1 = await p4.evaluate(() => window.__gs.S.rooms.length); }
  T('F25', 'Saluran perubahan langsung diblokir: perubahan tetap muncul di perangkat lain lewat pengambilan ulang berkala (≤30 detik)', k0 >= 0 && k1 === k0 + 1, `${k0} -> ${k1} setelah ±${dtk} detik`);
  // --- mesin baca tanpa kalibrasi di menu Catat, dengan semua berkas dari server ini ---
  const p5 = await ctx3.newPage(); await p5.goto(URL); await sleep(2500);
  if (!(await p5.evaluate(() => !!(window.__gs && window.__gs.S.op)))) { await p5.fill('#lg-name', 'Admin Super'); await p5.fill('#lg-pw', 'rahasia1'); await p5.click('#lg-go'); await sleep(3000); }
  await p5.evaluate(() => { const x = document.createElement('button'); x.dataset.go = 'catat'; document.body.appendChild(x); x.click(); x.remove(); }); await sleep(1200); await p5.click('#roomGrid [data-room]'); await sleep(800);
  const ai = [];
  for (const [slot, f, lo, hi] of [['gOpen', 'g_33.jpg', 0, 1], ['gClosed', 'g_45.jpg', 11, 13]]) { fs.utimesSync(path.join(IMG, f), new Date(), new Date());
    await p5.click(`#shot-${slot} [data-cam]`); await sleep(600); await p5.setInputFiles('#camFile', path.join(IMG, f));
    await p5.waitForFunction(() => window.__gs.C.phase === 'review' && window.__gs.C.ai && !window.__gs.C.ai.busy, null, { timeout: 180000 }).catch(() => {}); await sleep(400);
    const r = await p5.evaluate(() => { const C = __gs.C; return { v: C.res && C.res.value, ok: !!(C.ai && C.ai.r && C.ai.r.ok), sure: !!(C.ai && C.ai.r && C.ai.r.sure), shown: (document.querySelector('#cam .vals b') || {}).textContent }; });
    ai.push({ f, ...r, pas: r.ok && r.v >= lo && r.v <= hi }); await p5.click('[data-act=use]').catch(() => {}); await sleep(700); }
  T('F26', 'Menu Catat: Magnehelic dibaca otomatis tanpa kalibrasi oleh mesin baca dari server ini (±0 Pa dan ±12 Pa)', ai.every(x => x.pas), ai.map(x => `${x.f}: ${x.shown}`).join(' | '));
  // --- belajar dari koreksi tersimpan lewat aturan server ---
  const bk = await p5.evaluate(async () => { const rid = window.__gs.S.rooms[0].id; let r = null; for (let i = 0; i < 10; i++) r = await window.__gs.learnAI('g', rid, 11.9 + (i % 3 - 1) * 0.1, 14, 1, 0); const id = window.__gs.aikId('g', rid), m = await (await fetch('api/dok/models/' + encodeURIComponent(id))).json(); return { use: r && r.useModel, n: r && r.n, simpan: m.ada && m.data.kind === 'aikor' && m.data.useModel }; });
  T('F27', 'Belajar dari koreksi: contoh dari catatan Catat + 10 koreksi tersimpan di server lewat aturan keamanan, model koreksi aktif', bk.use && bk.n >= 10 && bk.simpan, JSON.stringify(bk));
  // --- foto latihan: catatan menyimpan kotak area alat; foto contoh bisa diambil kembali dari server untuk diekspor ---
  { fs.utimesSync(path.join(IMG, 'th_30.jpg'), new Date(), new Date()); await p5.click('#shot-thermo [data-cam]'); await sleep(600); await p5.setInputFiles('#camFile', path.join(IMG, 'th_30.jpg')); await sleep(5000);
    if (await p5.isVisible('[data-act=manual]')) await p5.click('[data-act=manual]'); await p5.fill('#mn-suhu', '24'); if (await p5.isVisible('#mn-rh')) await p5.fill('#mn-rh', '55'); await p5.click('[data-act=use]'); await sleep(700);
    await p5.fill('#in-note', 'uji bank latih server'); await p5.click('#saveBtn'); await sleep(5000); }
  const lt = await p5.evaluate(async () => { const ym = new Date().toISOString().slice(0, 7), rows = (await window.__gs.ltCollect(ym, ym)).filter(x => x.ch === 'g' && x.sumber === 'mesin');
    let jpg = false; if (rows[0]) { const b = await window.__gs.ltPhotoBytes(rows[0].foto); jpg = ((b[0] === 0xFF && b[1] === 0xD8) || (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57)) && b.length > 2000; } return { n: rows.length, kotak: rows.every(x => Array.isArray(x.kotak) && x.kotak.length === 4), jpg, st: (document.querySelector('#saveStatus') || {}).textContent }; });
  T('F28', 'Foto latihan di server: catatan menyimpan kotak area alat, dan foto contoh dapat diambil kembali dari server untuk diekspor', lt.n >= 2 && lt.kotak && lt.jpg, JSON.stringify(lt));
  // --- AI pemeriksa: latihan & ujian otomatis di server, dipakai setelah disetujui admin dengan password ---
  { const { bukaPenyimpanan } = await import(path.join(require('./mulai-server.js').PROYEK, 'server', 'penyimpanan.mjs')), { tiruanG } = await import(path.join(__dirname, 'data_tiruan.mjs'));
    const D = bukaPenyimpanan(srv.data), rid = await p5.evaluate(() => window.__gs.S.rooms[0].id), con = tiruanG(1200, { benih: 21 }); // ±10 bulan pemakaian (data TIRUAN, dimasukkan langsung ke database)
    const perBulan = {}; con.forEach((c, i) => { const bl = `2026-${String(1 + (i % 10)).padStart(2, '0')}`; (perBulan[bl] = perBulan[bl] || []).push({ id: 'aip' + i, type: 'catat', roomId: rid, operatorId: 'x', waktu: `${bl}-${String(1 + (i % 27)).padStart(2, '0')}T12:${String(i % 60).padStart(2, '0')}:00+07:00`, suhu: 24, rh: 55, dpOpen: c.nilai, dpClosed: c.nilai,
      latih: { gOpen: { alat: 'g', ch: { g: { kotak: [0, 0, 1, 1], sumber: 'mesin', mesin: c.mesin, yakin: c.yakin, m: Buffer.from(c.x).toString('base64') } } } } }); });
    for (const [bl, en] of Object.entries(perBulan)) { D.tulis('records', `${rid}_${bl.replace('-', '')}`, { roomId: rid, month: bl, entries: en }); D.tulis('signoffs', bl, { month: bl, spv: { opId: 'x', name: 'SPV', parafV: 1 } }); } D.tutup(); }
  const api = (u, o) => p5.evaluate(async ([u, o]) => { const r = await fetch('api/ai-pemeriksa/' + u, o ? { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(o) } : { credentials: 'same-origin' }); let j = {}; try { j = await r.json(); } catch (e) {} return { s: r.status, j }; }, [u, o]);
  const goA = () => p5.evaluate(() => { const x = document.createElement('button'); x.dataset.go = 'alat'; document.body.appendChild(x); x.click(); x.remove(); });
  await goA(); await sleep(2500);
  const awal = await p5.evaluate(() => document.querySelector('#aipBox').innerText);
  const tanpaTombol = !(await p5.$('[data-aip="latih"]')); const minta = await api('latih', {}); let stt = null; // tidak ada tombol Latih sekarang: latihan dipicu lewat server (jadwal / API untuk tim IT)
  for (let i = 0; i < 120; i++) { await sleep(1000); stt = (await api('status')).j; if (!stt.berjalan) break; }
  const v0 = stt.versi && stt.versi[0]; await sleep(1500); await goA(); await sleep(3000); // admin membuka (ulang) halaman Alat setelah latihan selesai
  const box = await p5.evaluate(() => document.querySelector('#aipBox').innerText);
  T('F29', 'AI pemeriksa: server berlatih dari foto latihan terverifikasi SPV lalu menguji (tanpa tombol Latih sekarang di aplikasi); hasil lulus MENUNGGU persetujuan, belum dipakai', tanpaTombol && minta.s === 200 && /Belum ada AI pemeriksa yang dipakai/.test(awal) && v0 && v0.status === 'menunggu' && v0.lulus.includes('g') && !stt.aktif && /menunggu persetujuan/i.test(box) && /Diuji dengan \d+ foto/.test(box), JSON.stringify({ st: v0 && v0.status, lulus: v0 && v0.lulus, m: v0 && v0.saluran.g.metrik }).slice(0, 260));
  const tanpa = await api('aktif');
  await p5.fill('#aip-pw', 'salah123'); await p5.evaluate(() => document.querySelector('[data-aip="setujui"]').click()); await sleep(2500);
  const salahPw = { st: (await api('status')).j.versi[0].status, pesan: await p5.textContent('#aipStatus') };
  T('F30', 'Belum disetujui: aplikasi tidak menerima model; menyetujui dengan password salah ditolak', tanpa.j.versi === null && salahPw.st === 'menunggu' && /Password salah/.test(salahPw.pesan), JSON.stringify(salahPw));
  await p5.fill('#aip-pw', 'rahasia1'); await p5.evaluate(() => document.querySelector('[data-aip="setujui"]').click()); await sleep(3500);
  const akt = await api('aktif'), st2 = (await api('status')).j, box2 = await p5.evaluate(() => document.querySelector('#aipBox').innerText);
  const au = await p5.evaluate(async () => { const r = await fetch('api/kol/audit', { credentials: 'same-origin' }); const d = (await r.json()).docs.map(x => x.data).filter(e => /^ai\./.test(e.act)); const ok = []; for (const e of d) ok.push((await window.__gs.evHash(e)) === e.h); return { acts: d.map(e => e.act), segel: ok.every(Boolean), by: d.map(e => e.by.name) }; });
  T('F31', 'Disetujui admin dengan password: versi itu dipakai; aplikasi menerima model; log mencatat latihan & persetujuan (segel log sah)', akt.j.versi === v0.versi && akt.j.saluran.g && akt.j.saluran.g.lapis.length === 3 && st2.aktif === v0.versi && /Sedang dipakai|disetujui Admin Super/.test(box2) && au.acts.includes('ai.latih') && au.acts.includes('ai.setujui') && au.segel, JSON.stringify(au));
  await p5.evaluate(() => { const x = document.createElement('button'); x.dataset.go = 'catat'; document.body.appendChild(x); x.click(); x.remove(); }); await sleep(1200); await p5.click('#roomGrid [data-room]'); await sleep(800);
  fs.utimesSync(path.join(IMG, 'g_45.jpg'), new Date(), new Date()); await p5.click('#shot-gClosed [data-cam]'); await sleep(600); await p5.setInputFiles('#camFile', path.join(IMG, 'g_45.jpg'));
  await p5.waitForFunction(() => window.__gs.C.phase === 'review' && window.__gs.C.ai && !window.__gs.C.ai.busy, null, { timeout: 180000 }).catch(() => {}); await sleep(3000);
  const pbv = await p5.evaluate(() => { const C = window.__gs.C; return { pb: C.pb && C.pb.v, utama: C.res && C.res.value }; }); await p5.keyboard.press('Escape'); await sleep(500);
  T('F32', 'Setelah disetujui, AI pemeriksa ikut memeriksa foto Magnehelic di menu Catat (angka utama tetap dari AI utama)', pbv.pb && typeof pbv.pb.g === 'number' && pbv.utama != null, JSON.stringify(pbv));
  const bukaModel = await p5.evaluate(async () => { const out = []; for (const [u, m, b] of [['api/kol/aipemeriksa', 'GET'], ['api/kol/aipemeriksabobot', 'GET'], ['api/dok/aipemeriksabobot/palsu_g', 'PUT', '{"lapis":[]}'], ['api/dok/aipemeriksa/palsu', 'PUT', '{"status":"aktif"}']]) { const r = await fetch(u, { method: m, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: b }); out.push(r.status); } return out; });
  const ctx4 = await b.newContext(); const p6 = await ctx4.newPage(); await p6.goto(URL); await sleep(800); const anon = await p6.evaluate(async () => [(await fetch('api/ai-pemeriksa/status')).status, (await fetch('api/ai-pemeriksa/latih', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status]); await ctx4.close();
  T('F33', 'Model & riwayat AI pemeriksa tidak bisa dibaca/diubah lewat jalur data biasa (admin sekalipun); tanpa login ditolak', bukaModel.every(s => s === 403) && anon.every(s => s === 401), JSON.stringify({ bukaModel, anon }));
  await goA(); await sleep(2500); await p5.fill('#aip-pw', 'rahasia1'); await p5.evaluate(() => { window.confirm = () => true; document.querySelector('[data-aip="kembalikan"]').click(); }); await sleep(800);
  await p5.evaluate(() => { const y = [...document.querySelectorAll('dialog[open] button, .modal button')].find(b => /^(Ya|OK|Lanjut|Hentikan)/i.test(b.textContent.trim())); y && y.click(); }); await sleep(3000);
  const kb = await api('aktif'), st3 = (await api('status')).j;
  T('F34', 'Kembalikan (admin + password): AI pemeriksa berhenti dipakai, tercatat di log', kb.j.versi === null && !st3.aktif && st3.versi[0].status === 'dikembalikan', JSON.stringify({ aktif: kb.j.versi, st: st3.versi[0].status }));
  console.log(`\n== Server sendiri (ujung ke ujung, aturan keamanan aktif): ${R.ok} lulus, ${R.bad} gagal`);
  fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true }); fs.writeFileSync(path.join(__dirname, 'out', 'server_e2e.json'), JSON.stringify(R.rows, null, 1));
  await b.close(); await srv.henti(); process.exit(R.bad ? 1 : 0);
})().catch(e => { console.error('ERR', e); process.exit(2); });
