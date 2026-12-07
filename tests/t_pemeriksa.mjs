// MODUL AIP — AI pemeriksa: pengumpulan bahan latihan, latihan, ujian gerbang (tanpa browser, data TIRUAN)
//   node --disable-warning=ExperimentalWarning t_pemeriksa.mjs     (±1–2 menit)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), PROYEK = process.env.PROYEK || path.join(HERE, '..', 'proyek');
const { bukaPenyimpanan } = await import(path.join(PROYEK, 'server', 'penyimpanan.mjs'));
const { kumpulkan, latihSaluran, maju, keSimpan, dariSimpan, ciri, waktunyaLatih, rencanaBawa, BAWAAN, SALURAN, ringkasBulan } = await import(path.join(PROYEK, 'server', 'ai-pemeriksa.mjs'));
const { tiruanG } = await import(path.join(HERE, 'data_tiruan.mjs'));
const R = { ok: 0, bad: 0, rows: [] };
const T = (id, name, c, info = '') => { c ? R.ok++ : R.bad++; R.rows.push({ id, name, pass: !!c, info }); console.log(`${c ? 'LULUS' : 'GAGAL'}  ${id}  ${name}${info ? '  — ' + info : ''}`); };

// ---- 1. pengumpulan dari database: hanya catatan yang formulirnya sudah ditandatangani SPV ----
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-aip-')), P = bukaPenyimpanan(dir), contoh = tiruanG(6, { benih: 11 });
const ent = (i, c, bulan) => ({ id: 'e' + i, type: 'catat', roomId: i % 2 ? 'r1' : 'r2', waktu: `${bulan}-0${1 + (i % 8)}T12:00:00+07:00`, suhu: 24, rh: 55, dpOpen: c.nilai, dpClosed: c.nilai,
  latih: { gOpen: { alat: 'g', ch: { g: { kotak: [0, 0, 1, 1], sumber: 'mesin', mesin: c.mesin, yakin: c.yakin, m: Buffer.from(c.x).toString('base64') } } } } });
P.tulis('config', 'rooms', { rooms: [{ id: 'r1', name: 'A' }, { id: 'r2', name: 'B' }] }); P.tulis('config', 'rooms_qc', { rooms: [{ id: 'q1', name: 'Q', div: 'mikro' }] });
P.tulis('records', 'r1_202701', { roomId: 'r1', month: '2027-01', entries: [ent(1, contoh[0], '2027-01'), ent(3, contoh[1], '2027-01')] });
P.tulis('records', 'r2_202702', { roomId: 'r2', month: '2027-02', entries: [ent(2, contoh[2], '2027-02'), { id: 'x', type: 'catat', roomId: 'r2', waktu: '2027-02-02T12:00', dpOpen: 5 }] });
P.tulis('records_qc', 'q1_202701', { roomId: 'q1', month: '2027-01', entries: [{ ...ent(4, contoh[3], '2027-01'), roomId: 'q1' }, { ...ent(5, contoh[4], '2027-01'), roomId: 'q1' }] });
P.tulis('signoffs', '2027-01', { month: '2027-01', spv: { opId: 's' } });                  // Pharma Januari: sudah SPV
P.tulis('signoffs_qc', '2027-01__mikro', { month: '2027-01', spv: { opId: 's' } });        // QC divisi mikro Januari: sudah SPV
const kp = kumpulkan(P);
T('AIP01', 'Bahan latihan dikumpulkan dari semua departemen; hanya formulir yang sudah ditandatangani SPV yang dipakai (per divisi untuk QC)', kp.ringkas.g.total === 5 && kp.ringkas.g.terverifikasi === 4 && kp.data.g.length === 4 && kp.data.g.every(c => c.x.length === 1024), JSON.stringify(kp.ringkas.g));
T('AIP02', 'Catatan tanpa ringkasan gambar (sebelum fitur ini) dilewati tanpa galat', kp.data.g.every(c => typeof c.nilai === 'number'));
const kmaks = kumpulkan(P, { maks: 2 }), kh = kumpulkan(P, { hitung: true });
T('AIP09', 'Batas memori: hanya contoh TERBARU yang dipakai latihan (maks per jenis alat; bawaan 3.000), disimpan ringkas (Uint8Array)', BAWAAN.maksContoh === 3000 && kmaks.data.g.length === 2 && kmaks.data.g.every(c => c.x instanceof Uint8Array && c.x.length === kp.data.g[0].x.length) && kmaks.ringkas.g.terverifikasi === 4 && kmaks.ringkas.g.dipakai === 2 && kmaks.data.g.map(c => c.waktu.slice(0, 10)).join() === '2027-01-05,2027-01-06', JSON.stringify(kmaks.ringkas.g));
T('AIP10', 'Hitungan status (layar admin) tidak membongkar gambar: hanya jumlah, tanpa data', kh.ringkas.g.total === 5 && kh.ringkas.g.terverifikasi === 4 && !kh.data, JSON.stringify(kh.ringkas.g));
P.tutup(); fs.rmSync(dir, { recursive: true, force: true });
{ // controller LED (angka merah menyala): dua saluran baru, ls (suhu) dan lh (RH)
  const { SALURAN } = await import(path.join(PROYEK, 'server', 'ai-pemeriksa.mjs'));
  const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-aip-led-')), P2 = bukaPenyimpanan(d2), m = Buffer.from(new Uint8Array(1024).fill(90)).toString('base64');
  const eL = (i, s, h) => ({ id: 'L' + i, type: 'catat', roomId: 'w1', waktu: `2027-01-0${i}T12:00:00+07:00`, suhu: s, rh: h, latih: { thermo: { alat: 'led', ch: { ls: { kotak: [0.1, 0.3, 0.4, 0.5], sumber: 'mesin', mesin: s + 0.8, yakin: true, m }, lh: { kotak: [0.6, 0.3, 0.9, 0.5], sumber: 'mesin', mesin: h + 0.6, yakin: true, m } } } } });
  P2.tulis('config', 'rooms_wh', { rooms: [{ id: 'w1', name: 'Gudang' }] }); P2.tulis('records_wh', 'w1_202701', { roomId: 'w1', month: '2027-01', entries: [eL(1, 22, 54), eL(2, 23, 55), eL(3, 21, 60)] }); P2.tulis('signoffs_wh', '2027-01', { month: '2027-01', spv: { opId: 's' } });
  const kl = kumpulkan(P2); P2.tutup(); fs.rmSync(d2, { recursive: true, force: true });
  T('AIP13', 'Controller LED ikut dipelajari AI pemeriksa: saluran "Suhu · controller LED" & "RH · controller LED" dikumpulkan dari formulir yang sudah ditandatangani SPV', !!SALURAN.ls && !!SALURAN.lh && SALURAN.ls.kunci === 'suhu' && SALURAN.lh.kunci === 'rh' && kl.ringkas.ls.terverifikasi === 3 && kl.ringkas.lh.terverifikasi === 3 && kl.data.ls.map(c => c.nilai).join() === '22,23,21' && kl.data.lh.map(c => c.nilai).join() === '54,55,60', JSON.stringify({ ls: kl.ringkas.ls, lh: kl.ringkas.lh }));
}
const J = { tanggal: 1, jam: 2 };
T('AIP11', 'Jadwal bulanan tidak terlewat: tgl 1 jam 02 jalan; server mati di tgl 1 → menyusul tgl 2+; tidak dua kali sebulan', waktunyaLatih('2027-03-01T02:05', J, '2027-02') && !waktunyaLatih('2027-03-01T01:59', J, '2027-02') && waktunyaLatih('2027-03-02T03:00', J, '2027-02') && waktunyaLatih('2027-03-15T10:00', J, null) && !waktunyaLatih('2027-03-15T10:00', J, '2027-03') && !waktunyaLatih('2027-03-02T01:00', J, '2027-02'));
const lap = { lulus: { putusan: 'lulus', bobot: [1] }, gagal: { putusan: 'tidak lulus' } }, akt = { versi: 'V1', status: 'aktif', lulus: ['g', 'dt'], dibawaDari: { dt: 'V0' } };
const rb = rencanaBawa({ kt: lap.lulus, g: lap.gagal }, akt), rb0 = rencanaBawa({ g: lap.gagal }, akt), rb1 = rencanaBawa({ kt: lap.lulus, g: lap.lulus }, akt), rb2 = rencanaBawa({ kt: lap.lulus }, { ...akt, status: 'diganti' });
T('AIP12', 'Versi baru tidak menghilangkan jenis alat yang sudah dipakai: yang tidak lulus kali ini dibawa dari versi aktif (asal tercatat)', JSON.stringify(rb.dibawa) === JSON.stringify([{ ch: 'g', dari: 'V1' }, { ch: 'dt', dari: 'V0' }]) && rb0.dibawa.length === 0 && JSON.stringify(rb1.dibawa) === JSON.stringify([{ ch: 'dt', dari: 'V0' }]) && rb2.dibawa.length === 0, JSON.stringify({ rb, rb0, rb1 }));

// ---- 2. latihan & ujian gerbang ----
const wajar = latihSaluran('g', tiruanG(1500));
T('AIP03', 'Data wajar (1.500 foto tiruan): AI pemeriksa lulus ujian pada foto yang tidak ikut latihan', wajar.putusan === 'lulus' && wajar.uji === 300 && !!wajar.model, JSON.stringify({ ...wajar, model: undefined }).slice(0, 300));
T('AIP04', 'Ujian membuktikan gunanya: angka salah yang "yakin" tertangkap ≥ 50%, angka benar yang salah ditandai ≤ 10%', wajar.metrik && wajar.metrik.salahTertangkap >= 0.5 && wajar.metrik.alarmPalsu <= 0.10, JSON.stringify(wajar.metrik));
const acak = latihSaluran('g', tiruanG(800, { labelAcak: true, benih: 3 }));
T('AIP05', 'Label diacak (AI tidak bisa belajar apa-apa): TIDAK lulus, tidak ada model untuk dipakai', acak.putusan === 'tidak lulus' && !acak.model, acak.alasan);
const sedikit = latihSaluran('g', tiruanG(150, { benih: 5 }));
T('AIP06', 'Foto latihan kurang dari 200: dilewati, tidak dilatih', sedikit.putusan === 'dilewati' && /minimal 200/.test(sedikit.alasan), sedikit.alasan);
if (!wajar.model) { console.log('ERR model tidak ada'); process.exit(1); }
const uji = tiruanG(40, { benih: 99 }).map(c => ciri(Float32Array.from(c.x, v => v / 255), 'polar')), L2 = dariSimpan(JSON.parse(JSON.stringify(keSimpan(wajar.model))));
T('AIP07', 'Model yang disimpan lalu dimuat ulang memberi angka yang persis sama', uji.every(x => maju(wajar.model, x) === maju(L2, x)));
const lagi = latihSaluran('g', tiruanG(1500));
T('AIP08', 'Latihan dapat diulang: data sama memberi hasil sama (dapat diaudit)', lagi.metrik && lagi.metrik.galatPemeriksa === wajar.metrik.galatPemeriksa && lagi.tol === wajar.tol);
// bahan uji kesamaan hitungan di aplikasi (t_latih.js L14): model tiruan + masukan + keluaran yang diharapkan
if (process.env.TULIS_PARITAS) fs.writeFileSync(path.join(HERE, 'data', 'aip_tiruan.json'), JSON.stringify({ min: 0, max: 60, lapis: keSimpan(wajar.model), x: tiruanG(5, { benih: 77 }).map(c => Buffer.from(c.x).toString('base64')), olah: 'polar', y: tiruanG(5, { benih: 77 }).map(c => maju(wajar.model, ciri(Float32Array.from(c.x, v => v / 255), 'polar'))) }));

// ---- 3. data bertahun-tahun (v149): dibaca sebulan demi sebulan, hasil sama persis dengan cara lama ----
// Acuan = cara v148 (seluruh catatan dibaca sekaligus). Disalin di sini hanya sebagai pembanding.
function kumpulkanAcuan(P, opsi = {}) {
  const maks = opsi.maks > 0 ? opsi.maks : BAWAAN.maksContoh, out = {}, ringkas = {};
  for (const ch of Object.keys(SALURAN)) { out[ch] = []; ringkas[ch] = { total: 0, terverifikasi: 0 }; }
  for (const kol of P.koleksiAwalan('records')) {
    const suf = kol === 'records' ? '' : kol.slice('records'.length), dept = suf ? suf.slice(1) : 'prod', rooms = ((P.ambil('config', 'rooms' + suf) || {}).rooms) || [], divOf = id => (rooms.find(r => r.id === id) || {}).div || '';
    const so = new Map(), tanda = (bulan, div) => { const k = bulan + '|' + div; if (!so.has(k)) { const a = div ? P.ambil('signoffs' + suf, bulan + '__' + div) : null, b = P.ambil('signoffs' + suf, bulan); so.set(k, !!((a && a.spv) || (b && b.spv))); } return so.get(k); };
    for (const { data: d } of P.daftar(kol)) for (const e of (d && d.entries) || []) {
      if (!e || e.type !== 'catat' || !e.latih) continue; const ok = tanda(String(e.waktu || '').slice(0, 7), divOf(e.roomId));
      for (const [slot, info] of Object.entries(e.latih)) for (const [ch, it] of Object.entries((info && info.ch) || {})) {
        if (!SALURAN[ch] || !it || typeof it.m !== 'string' || it.m.length < 1300 || it.m.length > 1400) continue;
        const nilai = slot === 'gOpen' ? e.dpOpen : slot === 'gClosed' ? e.dpClosed : SALURAN[ch].kunci === 'rh' ? e.rh : e.suhu; if (typeof nilai !== 'number' || !isFinite(nilai)) continue;
        ringkas[ch].total++; if (!ok) continue; ringkas[ch].terverifikasi++; out[ch].push({ m: it.m, nilai, mesin: typeof it.mesin === 'number' ? it.mesin : null, yakin: !!it.yakin, waktu: e.waktu || '', dept }); } } }
  for (const ch of Object.keys(out)) { const a = out[ch].sort((p, q) => (p.waktu < q.waktu ? -1 : p.waktu > q.waktu ? 1 : 0)); out[ch] = (a.length > maks ? a.slice(a.length - maks) : a).map(({ m, ...c }) => ({ ...c, x: Buffer.from(m, 'base64').toString('hex').slice(0, 16) })); ringkas[ch].dipakai = out[ch].length; }
  return { data: out, ringkas };
}
{ const d2 = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-aip-setara-')), Q = bukaPenyimpanan(d2); let s = 4242; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const m = () => Buffer.from(Uint8Array.from({ length: 1024 }, () => Math.floor(r() * 256))).toString('base64'); let n = 0;
  for (const [kol, suf] of [['records', ''], ['records_qc', '_qc'], ['records_wh', '_wh']]) {
    Q.tulis('config', 'rooms' + suf, { rooms: [{ id: 'a', div: suf === '_qc' ? 'mikro' : '' }, { id: 'b', div: suf === '_qc' ? 'kimia' : '' }, { id: 'c' }] });
    for (let mo = 1; mo <= 14; mo++) { const bl = `${2027 + Math.floor((mo - 1) / 12)}-${String((mo - 1) % 12 + 1).padStart(2, '0')}`;
      if (r() < 0.7) Q.tulis('signoffs' + suf, bl, { month: bl, spv: { opId: 's' } }); if (suf === '_qc' && r() < 0.5) Q.tulis('signoffs' + suf, bl + '__mikro', { spv: { opId: 's' } });
      for (const room of ['a', 'b', 'c']) { const entries = [];
        for (let i = 0, k = Math.floor(r() * 25); i < k; i++) { n++; const t = r(), w = `${bl}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}T${String(Math.floor(r() * 24)).padStart(2, '0')}:${String(Math.floor(r() * 60)).padStart(2, '0')}:00`;
          const latih = t < 0.4 ? { gOpen: { ch: { g: { m: m(), mesin: r() < 0.2 ? null : +(r() * 60).toFixed(1), yakin: r() < 0.7 } } }, gClosed: { ch: { g: { m: m(), mesin: 5, yakin: true } } } } : t < 0.8 ? { th: { ch: { dt: { m: m(), mesin: 23, yakin: r() < 0.5 }, dr: { m: m(), mesin: 50, yakin: true } } } } : { led: { ch: { ls: { m: m() }, lh: { m: 'pendek' } } } };
          entries.push({ id: 'e' + n, type: r() < 0.95 ? 'catat' : 'libur', roomId: room, waktu: w, dpOpen: +(r() * 60).toFixed(1), dpClosed: r() < 0.9 ? 7 : null, suhu: +(20 + r() * 5).toFixed(1), rh: r() < 0.95 ? Math.round(40 + r() * 20) : undefined, latih }); }
        if (entries.length) Q.tulis(kol, `${room}_${bl.replace('-', '')}`, { roomId: room, month: bl, entries }); } } }
  Q.tulis('records', 'x_lama', { roomId: 'a', entries: [{ id: 'tb', type: 'catat', roomId: 'a', waktu: '2027-03-05T10:00:00', dpOpen: 12, latih: { gOpen: { ch: { g: { m: m(), mesin: 12, yakin: true } } } } }] }); // dokumen tanpa medan month
  const ringkasX = o => JSON.stringify(o), ciriData = d => Object.fromEntries(Object.entries(d).map(([ch, a]) => [ch, a.map(c => c.waktu + '|' + c.nilai + '|' + c.dept + '|' + (typeof c.x === 'string' ? c.x : Buffer.from(c.x).toString('hex').slice(0, 16))).join(',')]));
  const tanpaPakai = o => Object.fromEntries(Object.entries(o).map(([ch, r]) => [ch, { total: r.total, terverifikasi: r.terverifikasi }]));
  let sama = ringkasX(tanpaPakai(kumpulkanAcuan(Q, {}).ringkas)) === ringkasX(kumpulkan(Q, { hitung: true }).ringkas), beda = sama ? '' : 'hitungan ';
  for (const maks of [7, 50, 3000]) { const A = kumpulkanAcuan(Q, { maks }), B = kumpulkan(Q, { maks }); for (const ch of Object.keys(SALURAN)) if (ciriData(A.data)[ch] !== ciriData(B.data)[ch] || ringkasX(A.ringkas[ch]) !== ringkasX(B.ringkas[ch])) { sama = false; beda += `${maks}:${ch} `; } }
  const tb = kumpulkan(Q, { maks: 3000 }).data.g.some(c => c.waktu === '2027-03-05T10:00:00');
  T('AIP14', `Pengumpulan sebulan demi sebulan memberi hasil PERSIS sama dengan cara lama (${n} catatan acak, 3 departemen, 14 bulan, tanda tangan per divisi; batas 7/50/3.000)`, sama, beda || 'sama');
  T('AIP15', 'Catatan lama tanpa medan bulan tetap ikut dihitung dan dipakai', tb);
  Q.tutup(); fs.rmSync(d2, { recursive: true, force: true }); }
{ // 2 tahun pemakaian penuh: 45 ruangan × 2 catatan/hari; cara lama memakan ±500 MB memori dan menahan server ±1 detik
  const d3 = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-aip-skala-')), Q = bukaPenyimpanan(d3), m = Buffer.alloc(1024, 7).toString('base64'); let n = 0;
  for (let y = 0; y < 2; y++) for (let mo = 1; mo <= 12; mo++) { const bl = `${2027 + y}-${String(mo).padStart(2, '0')}`; Q.tulis('signoffs', bl, { month: bl, spv: { opId: 's' } });
    Q.transaksi(() => { for (let r = 0; r < 45; r++) { const g = r % 2 === 0, entries = [];
      for (let dd = 1; dd <= 30; dd++) for (const jam of ['08', '14']) { n++; const w = `${bl}-${String(dd).padStart(2, '0')}T${jam}:00`;
        entries.push(g ? { id: 'e' + n, type: 'catat', roomId: 'r' + r, waktu: w, dpOpen: 12, dpClosed: 10, latih: { gOpen: { ch: { g: { mesin: 12, yakin: true, m } } }, gClosed: { ch: { g: { mesin: 10, yakin: true, m } } } } }
          : { id: 'e' + n, type: 'catat', roomId: 'r' + r, waktu: w, suhu: 23, rh: 50, latih: { th: { ch: { dt: { mesin: 23, yakin: true, m }, dr: { mesin: 50, yakin: true, m } } } } }); }
      Q.tulis('records', `r${r}_${bl.replace('-', '')}`, { roomId: 'r' + r, month: bl, entries }); } }); }
  const rss0 = process.memoryUsage().rss; let t0 = performance.now(); const h = kumpulkan(Q, { hitung: true }).ringkas; const tH = performance.now() - t0;
  t0 = performance.now(); const sb = ringkasBulan(Q, '2028-06'); const tB = performance.now() - t0;
  t0 = performance.now(); const k = kumpulkan(Q, { maks: 3000 }); const tL = performance.now() - t0, naik = Math.round((process.memoryUsage().rss - rss0) / 1048576);
  T('AIP16', `2 tahun data (${n.toLocaleString('id-ID')} catatan): memori naik ${naik} MB (cara lama ±500 MB); menghitung satu bulan ${Math.round(tB)} ms; hasil lengkap`, naik < 250 && tB < 500 && h.g.total === 23 * 60 * 2 * 24 && h.g.terverifikasi === h.g.total && h.dt.total === 22 * 60 * 24 && sb.g.total === 23 * 60 * 2 && k.data.g.length === 3000 && k.data.dt.length === 3000 && k.data.g[2999].waktu === '2028-12-30T14:00', JSON.stringify({ hitungMs: Math.round(tH), bulanMs: Math.round(tB), latihMs: Math.round(tL), naik }));
  Q.tutup(); fs.rmSync(d3, { recursive: true, force: true }); }

console.log(`\n== AI pemeriksa (latihan & ujian otomatis): ${R.ok} lulus, ${R.bad} gagal`);
fs.mkdirSync(path.join(HERE, 'out'), { recursive: true }); fs.writeFileSync(path.join(HERE, 'out', 'ai_pemeriksa.json'), JSON.stringify(R.rows, null, 1)); process.exit(R.bad ? 1 : 0);
