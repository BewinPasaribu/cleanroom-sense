// MODUL LATIH — foto latihan AI (foto + angka akhir + ringkasan gambar) dan AI pemeriksa yang dipakai setelah lulus ujian & disetujui
const H = require('./h.js'), { T, ev, sleep } = H, path = require('path'), fs = require('fs'), seed = require('./seed.js');
const IMG = n => path.join(__dirname, 'img', n), DATA = n => path.join(__dirname, 'data', n);
function unzip(buf) { // pembaca ZIP sederhana (tanpa kompresi) untuk memeriksa hasil ekspor
  const out = {}; let eocd = buf.length - 22; while (eocd >= 0 && buf.readUInt32LE(eocd) !== 0x06054b50) eocd--; if (eocd < 0) throw new Error('bukan ZIP');
  const n = buf.readUInt16LE(eocd + 10); let p = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < n; i++) { if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('direktori rusak'); const size = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42), name = buf.slice(p + 46, p + 46 + nl).toString();
    const lnl = buf.readUInt16LE(off + 26), lel = buf.readUInt16LE(off + 28); out[name] = buf.slice(off + 30 + lnl + lel, off + 30 + lnl + lel + size); p += 46 + nl + el + cl; }
  return out; }
async function shot(p, slot, f) { const now = new Date(); fs.utimesSync(IMG(f), now, now);
  await p.click(`#shot-${slot} [data-cam]`); await sleep(600); await p.setInputFiles('#camFile', IMG(f));
  await p.waitForFunction(() => window.__gs.C.phase === 'review' && window.__gs.C.ai && !window.__gs.C.ai.busy, null, { timeout: 120000 }); await sleep(1500);
  return ev(p, () => { const C = __gs.C; return { v: C.res && C.res.value, conf: C.res && C.res.conf, r: C.ai.r && C.ai.r.ok, pb: C.pb, hint: [...document.querySelectorAll('#cam .hint')].map(e => e.textContent).join(' | ') }; }); }
(async () => {
  let AKTIF = null; // jawaban api/ai-pemeriksa/aktif tiruan (null = belum ada versi yang disetujui / tidak ada server)
  const f32 = a => Buffer.from(new Float32Array(a).buffer).toString('base64');
  const tetap = (nilai, olah) => ({ versi: 'uji', saluran: { g: { min: 0, max: 60, tol: 2, mode: 'cek', olah, lapis: [{ nIn: olah === 'polar' ? 128 : 1024, nOut: 1, w: f32(new Array(olah === 'polar' ? 128 : 1024).fill(0)), b: f32([nilai / 60]) }] } } });
  const b = await H.browser(), ctx = await b.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, timezoneId: 'Asia/Jakarta' });
  await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: false }; window.GS_AI = { base: 'ai/' }; });
  const p = await H.page(b, { ctx });
  // rute uji didaftarkan SESUDAH H.page agar didahulukan dari rute umum h.js
  await ctx.route('**/_blob/*', r => r.fulfill({ path: IMG('g_45.jpg'), contentType: 'image/jpeg' }));
  await ctx.route('**/api/ai-pemeriksa/aktif*', r => AKTIF ? r.fulfill({ body: JSON.stringify(AKTIF), contentType: 'application/json' }) : r.fulfill({ status: 404, body: '{}' }));
  await H.setupFirst(p, 'Admin Super', 'rahasia1'); await seed(p);
  await H.login(p, 'Admin Super', 'rahasia1');

  // ---- 1. setiap catatan menyimpan kotak area alat + angka mesin baca ----
  await H.go(p, 'catat'); await sleep(1500); await p.click('#roomGrid [data-room="a1"]'); await sleep(800);
  let r = await shot(p, 'gClosed', 'g_45.jpg'); await p.click('[data-act=use]'); await sleep(700);
  const li = await ev(p, () => __gs.S.latih && __gs.S.latih.gClosed); const liTxt = JSON.stringify({ ...li, ch: { g: { ...(li && li.ch.g), m: li && li.ch.g.m ? li.ch.g.m.length + ' karakter' : null } } });
  const k = li && li.ch && li.ch.g && li.ch.g.kotak;
  T('L01', 'Foto Magnehelic: kotak area alat diambil dari hasil mesin baca, beserta angka mesin, status yakin, dan ringkasan gambar 1024 angka', !!k && li.ch.g.sumber === 'mesin' && Buffer.from(li.ch.g.m || '', 'base64').length === 1024 && k.every(x => x >= 0 && x <= 1) && k[2] > k[0] && k[3] > k[1] && Math.abs(li.ch.g.mesin - 12) < 1.5, liTxt);
  T('L02', 'Belum ada AI pemeriksa yang disetujui: bacaan tidak berubah (tidak ada catatan AI pemeriksa)', r.pb == null && r.r, JSON.stringify({ v: r.v, pb: r.pb }));
  await shot(p, 'gOpen', 'g_33.jpg'); await p.click('[data-act=use]'); await sleep(700);
  await p.click('#shot-thermo [data-cam]'); await sleep(600); { const now = new Date(); fs.utimesSync(IMG('th_30.jpg'), now, now); } await p.setInputFiles('#camFile', IMG('th_30.jpg')); await sleep(5000);
  if (await p.isVisible('[data-act=manual]')) await p.click('[data-act=manual]'); await p.fill('#mn-suhu', '24'); await p.fill('#mn-rh', '55'); await p.click('[data-act=use]'); await sleep(700);
  await p.fill('#in-note', 'uji bank latih'); await p.click('#saveBtn'); await sleep(4000);
  const ent = Object.values(await H.store(p, 'records')).flatMap(d => d.entries).filter(e => e.catatan === 'uji bank latih')[0];
  T('L03', 'Catatan tersimpan dengan foto latihan untuk pintu terbuka & tertutup (kotak, angka mesin, ringkasan gambar)', !!ent && ent.latih && ent.latih.gClosed && ent.latih.gOpen && ent.latih.gClosed.ch.g.kotak.length === 4 && ent.latih.gOpen.ch.g.m && ent.foto.gClosed, ent ? JSON.stringify(Object.keys(ent.latih)) : (await p.textContent('#saveStatus')).trim());

  // ---- 2. foto latihan: hitung & status verifikasi SPV ----
  const ym = ent.waktu.slice(0, 7);
  let c = await ev(p, async ym => { const rows = await __gs.ltCollect(ym, ym); return rows.filter(x => x.ch === 'g' && x.roomId === 'a1').map(x => ({ nilai: x.nilai, mesin: x.mesin, ver: x.terverifikasi, sumber: x.sumber, kotak: x.kotak })); }, ym);
  T('L04', 'Foto latihan: 2 contoh tekanan dari catatan tadi, nilai = angka akhir operator, belum terverifikasi SPV', c.length === 2 && c.every(x => x.ver === false && x.sumber === 'mesin' && Array.isArray(x.kotak)) && c.some(x => x.nilai === ent.dpClosed), JSON.stringify(c));
  await H.put(p, `signoffs/${ym}`, { month: ym, spv: { opId: 'ospv', name: 'SPV Uji', parafV: 1, at: new Date().toISOString() } });
  c = await ev(p, async ym => (await __gs.ltCollect(ym, ym)).filter(x => x.roomId === 'a1' && x.ch === 'g').map(x => x.terverifikasi), ym);
  T('L05', 'Setelah formulir bulan itu ditandatangani SPV, contoh ditandai terverifikasi', c.length === 2 && c.every(Boolean), JSON.stringify(c));

  // ---- 3. ekspor ZIP dari halaman Alat ----
  await H.go(p, 'alat'); await sleep(1200);
  const vis = await ev(p, () => !document.querySelector('#ltSec').hidden && !!document.querySelector('#ltEkspor'));
  await p.click('.lt-unduh summary'); await sleep(300); await p.fill('#lt-dari', ym); await p.fill('#lt-sampai', ym); await ev(p, () => document.querySelector('#ltHitung').click()); await sleep(1500);
  const list = await p.textContent('#ltList');
  T('L06', 'Halaman Alat (admin): bagian AI pemeriksa tampil, dan kumpulan foto latihan dihitung per jenis bacaan', vis && /Tekanan · Magnehelic/.test(list) && /terverifikasi SPV/.test(list), list.slice(0, 160));
  await ev(p, () => document.querySelector('#ltEkspor').click()); await sleep(3000);
  const dl = await ev(p, () => window.__downloads.filter(d => /gsense-data-latih/.test(d.filename)).pop());
  let z = null, man = [], info = null; try { z = unzip(Buffer.from(dl.b64, 'base64')); man = z['manifest.jsonl'].toString().trim().split('\n').map(JSON.parse); info = JSON.parse(z['info.json'].toString()); } catch (e) {}
  const fotoOk = z && man.length && man.every(x => z[x.foto] && ((z[x.foto][0] === 0xFF && z[x.foto][1] === 0xD8 && /\.jpg$/.test(x.foto)) || (z[x.foto][0] === 0x52 && /\.webp$/.test(x.foto))));
  T('L07', 'Ekspor ZIP berisi info.json, manifest.jsonl (satu baris per contoh) dan foto yang dirujuk (ekstensi sesuai isi: JPEG/WebP)', !!z && man.length >= 2 && fotoOk && info && info.ukuranMasukan === 32 && info.jumlah.g && info.jumlah.g.n === man.filter(x => x.ch === 'g').length, dl ? `${dl.filename} · ${man.length} contoh · ${z ? Object.keys(z).length : 0} berkas` : 'tidak ada unduhan');
  const au = Object.values(await H.store(p, 'audit')).find(a => a.act === 'ai.export');
  T('L08', 'Ekspor tercatat di log aktivitas (siapa, kapan, rentang, jumlah contoh)', !!au && au.det && au.det.contoh === man.length && /s\.d\./.test(au.det.rentang), au ? JSON.stringify(au.det) : 'tidak ada');

  // ---- 4. AI pemeriksa (versi yang lulus ujian & disetujui) ----
  const ui = await ev(p, () => document.querySelector('#aipBox').textContent);
  T('L09', 'Tanpa server perusahaan (versi uji/demo): halaman Alat menjelaskan AI pemeriksa baru tersedia setelah dipasang di server', /setelah aplikasi dipasang di sana/.test(ui), ui.trim().slice(0, 120));
  { // tombol AI pemeriksa hanya untuk super admin (server yang menentukan lewat "kelola"); admin departemen hanya melihat
    const stat = kelola => ({ tersedia: true, berjalan: false, aktif: null, jadwal: { tanggal: 1, jam: 2 }, minLatih: 200, kelola, jumlah: { g: { total: 10, terverifikasi: 5 } },
      versi: [{ versi: '20261101-0200', status: 'menunggu', sumber: 'jadwal', lulus: ['g'], saluran: { g: { putusan: 'lulus', uji: 240, mode: 'cek', metrik: { pemeriksaBenar: 0.35, galatPemeriksa: 1.7, salahTertangkap: 1, alarmPalsu: 0.03 } } } }] });
    let KEL = false; const rute = r => r.fulfill({ body: JSON.stringify(stat(KEL)), contentType: 'application/json' }); await ctx.route('**/api/ai-pemeriksa/status*', rute);
    const lihat = () => ev(p, async () => { await __gs.aipRender(); const box = document.querySelector('#aipBox'); return { tombol: [...box.querySelectorAll('[data-aip]')].map(b => b.dataset.aip), pw: !!box.querySelector('#aip-pw'), teks: box.textContent, canEdit: __gs.S.canEdit }; });
    const dept = await lihat(); KEL = true; const sup = await lihat(); await ctx.unroute('**/api/ai-pemeriksa/status*', rute); await ev(p, () => __gs.aipRender());
    T('L15', 'AI pemeriksa berlaku di semua departemen: admin yang bukan super admin hanya melihat hasil ujian, tanpa tombol Latih/Setujui/Tolak/Kembalikan dan tanpa kolom password', dept.canEdit && dept.tombol.length === 0 && !dept.pw && /hanya bisa dilakukan super admin/.test(dept.teks) && /Hanya super admin yang dapat menyetujui/.test(dept.teks) && /Diuji dengan 240 foto/.test(dept.teks), JSON.stringify({ tombol: dept.tombol, pw: dept.pw }));
    T('L16', 'Super admin melihat tombol Setujui & pakai dan Tolak beserta kolom password; tombol Latih sekarang tidak ada (latihan berjalan otomatis di server)', ['setujui', 'tolak'].every(x => sup.tombol.includes(x)) && !sup.tombol.includes('latih') && !/Latih sekarang/.test(sup.teks) && sup.pw && !/hanya bisa dilakukan super admin/.test(sup.teks), JSON.stringify({ tombol: sup.tombol, pw: sup.pw })); }
  { // PERAGAAN (hosting uji coba): data contoh, tombol bisa dicoba, tidak ada yang dikirim/disimpan, bacaan tidak berubah
    const kirim = []; const catat = r => { if (/api\/ai-pemeriksa\//.test(r.url()) && r.method() === 'POST') kirim.push(r.url()); }; p.on('request', catat);
    const cfg0 = await ev(p, () => JSON.stringify(__gs.AIP.cfg || null));
    const lihat = () => ev(p, () => { const box = document.querySelector('#aipBox'); return { tombol: [...box.querySelectorAll('[data-aip]')].map(b => b.dataset.aip), teks: box.textContent, status: (document.querySelector('#aipStatus') || {}).textContent || '' }; });
    const ya = async () => { await sleep(500); await ev(p, () => { const y = [...document.querySelectorAll('dialog[open] button, .modal button')].find(b => /^(Ya|OK|Lanjut|Hentikan)/i.test(b.textContent.trim())); y && y.click(); }); await sleep(900); };
    await ev(p, async () => { window.GS_AIP_DEMO = true; __gs.AIP_DEMO.st = null; await __gs.aipRender(); }); const d0 = await lihat();
    await ev(p, () => document.querySelector('[data-aip="setujui"]').click()); await sleep(500); const d1 = await lihat();
    await p.fill('#aip-pw', 'apa saja'); await ev(p, () => document.querySelector('[data-aip="setujui"]').click()); await sleep(800); const d2 = await lihat();
    await p.fill('#aip-pw', 'x'); await ev(p, () => document.querySelector('[data-aip="kembalikan"]').click()); await ya(); const d3 = await lihat();
    await ev(p, async () => { __gs.AIP_DEMO.st = null; await __gs.aipRender(); }); await p.fill('#aip-pw', 'x'); await ev(p, () => document.querySelector('[data-aip="tolak"]').click()); await sleep(800); const d4 = await lihat();
    const cfg1 = await ev(p, () => JSON.stringify(__gs.AIP.cfg || null));
    await ev(p, async () => { window.GS_AIP_DEMO = false; __gs.AIP_DEMO.st = null; await __gs.aipRender(); }); const d6 = await lihat(); p.off('request', catat);
    T('L17', 'Peragaan di hosting uji coba: label "Peragaan · data contoh", tombol Setujui & pakai dan Tolak tampil untuk super admin (tanpa tombol Latih sekarang), password tetap diminta', /Peragaan · data contoh/.test(d0.teks) && ['setujui', 'tolak'].every(x => d0.tombol.includes(x)) && !d0.tombol.includes('latih') && !/Latih sekarang/.test(d0.teks) && /Masukkan password/.test(d1.status) && /menunggu persetujuan/i.test(d1.teks), JSON.stringify({ t0: d0.tombol, s1: d1.status }));
    T('L18', 'Peragaan: Setujui → "sedang dipakai" + tombol Kembalikan; Kembalikan → dihentikan; Tolak → ditolak; semuanya tanpa kiriman ke server dan tanpa mengubah bacaan', /disetujui Admin Super/.test(d2.teks) && d2.tombol.includes('kembalikan') && /Dihentikan \(dikembalikan\)/.test(d3.teks) && /Belum ada AI pemeriksa yang dipakai/.test(d3.teks) && /Ditolak super admin/.test(d4.teks) && kirim.length === 0 && cfg0 === cfg1, JSON.stringify({ kirim, cfgSama: cfg0 === cfg1, s3: d3.status, s4: d4.status }));
    T('L19', 'Bukan hosting uji coba (server/uji lokal): peragaan tidak tampil, kembali ke keterangan biasa', !/Peragaan/.test(d6.teks) && /setelah aplikasi dipasang di sana/.test(d6.teks) && d6.tombol.length === 0, d6.teks.trim().slice(0, 100)); }
  AKTIF = tetap(30, 'polar');
  await p.reload(); await sleep(2500); await H.login(p, 'Admin Super', 'rahasia1').catch(() => {}); await H.go(p, 'catat'); await sleep(1500); await p.click('#roomGrid [data-room="a2"]'); await sleep(800);
  r = await shot(p, 'gClosed', 'g_45.jpg');
  T('L10', 'Mode "cek": AI pemeriksa membaca 30 Pa, berbeda dari AI utama ±12 Pa → angka ditandai ragu dan operator diminta memastikan', r.pb && Math.abs(r.pb.v.g - 30) < 0.2 && r.conf <= 0.3 && /AI pemeriksa/.test(r.hint) && /Pastikan angka sesuai foto/.test(r.hint) && Math.abs(r.v - 12) < 1.5, JSON.stringify({ v: r.v, conf: r.conf, pb: r.pb && r.pb.v, hint: r.hint.slice(0, 120) }));
  await p.click('[data-act=retake]').catch(() => {}); await sleep(400); await p.keyboard.press('Escape'); await sleep(500);
  AKTIF = { ...tetap(12, 'polar') }; AKTIF.saluran.g.mode = 'isi';
  await p.reload(); await sleep(2500); await H.login(p, 'Admin Super', 'rahasia1').catch(() => {}); await H.go(p, 'catat'); await sleep(1500); await p.click('#roomGrid [data-room="a2"]'); await sleep(800);
  r = await shot(p, 'gClosed', 'g_45.jpg');
  T('L11', 'AI pemeriksa sepakat dengan AI utama (12 Pa): tidak ada peringatan, keyakinan tidak diubah', r.pb && Math.abs(r.pb.v.g - 12) < 0.2 && r.pb.note.length === 0 && r.conf >= 0.5, JSON.stringify({ v: r.v, conf: r.conf, pb: r.pb }));
  await p.click('[data-act=retake]').catch(() => {}); await sleep(400); await p.keyboard.press('Escape'); await sleep(500);
  r = await shot(p, 'gClosed', 'th_30.jpg');
  T('L12', 'Mode "isi": AI utama gagal/ragu → AI pemeriksa mengusulkan angka, tetap berstatus ragu dan harus dipastikan operator', r.pb && r.v === 12 && r.conf <= 0.3 && /diusulkan AI pemeriksa/.test(r.hint), JSON.stringify({ v: r.v, conf: r.conf, r: r.r, hint: r.hint.slice(0, 140) }));
  await p.click('[data-act=retake]').catch(() => {}); await sleep(400); await p.keyboard.press('Escape'); await sleep(500);
  const inp = await ev(p, () => { const c = document.createElement('canvas'); c.width = 40; c.height = 20; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 40, 20); x.fillStyle = '#000'; x.fillRect(0, 0, 20, 20); const a = __gs.pbInput(x.getImageData(0, 0, 40, 20), [0, 0, 1, 1]); return { n: a.length, kiri: a[16 * 32 + 2], kanan: a[16 * 32 + 29] }; });
  T('L13', 'Ringkasan gambar: potongan kotak diubah ke 32×32 sel abu-abu 0..1', inp.n === 1024 && inp.kiri < 0.05 && inp.kanan > 0.95, JSON.stringify(inp));
  // model sungguhan hasil latihan di server (uji/t_pemeriksa.mjs, data tiruan): hitungan di aplikasi harus sama persis dengan di server
  const PAR = JSON.parse(fs.readFileSync(DATA('aip_tiruan.json'), 'utf8'));
  const par = await ev(p, P => { const dec = b => { const s = atob(b), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };
    const L = P.lapis.map(l => ({ nIn: l.nIn, nOut: l.nOut, w: new Float32Array(dec(l.w).buffer), b: new Float32Array(dec(l.b).buffer) }));
    return P.x.map((b, i) => { const u = dec(b), x = new Float32Array(u.length); for (let k = 0; k < u.length; k++) x[k] = u[k] / 255; return { server: P.y[i], aplikasi: __gs.aipMaju(L, __gs.aipCiri(x, P.olah)) }; }); }, PAR);
  T('L14', 'Model hasil latihan di server memberi angka yang sama persis di aplikasi (5 contoh)', par.every(x => Math.abs(x.server - x.aplikasi) < 1e-6), JSON.stringify(par.map(x => [+(x.server * 60).toFixed(3), +(x.aplikasi * 60).toFixed(3)])));
  T('L99', 'Tidak ada galat skrip', !p.errs.length, p.errs.slice(0, 2).join(' | '));
  H.report('L_foto_latihan'); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
