// MODUL SIMPAN (v149) — masa simpan & keutuhan foto bukti, kapasitas selama masa simpan, hitungan foto latihan AI pemeriksa
// per bulan, dan latihan AI pemeriksa yang terputus karena server berhenti. Server sungguhan, folder data sementara.
//   node --disable-warning=ExperimentalWarning t_simpan.mjs      (proyek: ../proyek, atau PROYEK=<folder>)
import { createRequire } from 'node:module';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process'; import { DatabaseSync } from 'node:sqlite'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), { mulaiServer, PROYEK } = require('./mulai-server.js'), DI = path.dirname(fileURLToPath(import.meta.url));
const { bukaPenyimpanan } = await import(path.join(PROYEK, 'server', 'penyimpanan.mjs'));
const ALAT = [path.join(PROYEK, '..', 'alat', 'cadangkan.mjs'), path.join(PROYEK, 'alat', 'cadangkan.mjs'), path.join(DI, '..', 'alat', 'cadangkan.mjs')].find(f => fs.existsSync(f));
const R = { ok: 0, bad: 0, rows: [] };
const T = (id, name, c, info = '') => { c ? R.ok++ : R.bad++; R.rows.push({ id, name, pass: !!c, info: String(info) }); console.log(`${c ? 'LULUS' : 'GAGAL'}  ${id}  ${name}${info !== '' ? '  — ' + info : ''}`); };
const tunggu = ms => new Promise(r => setTimeout(r, ms)), sha = b => crypto.createHash('sha256').update(b).digest('hex');
const D = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-simpan-')), KONF = path.join(D, '..', path.basename(D) + '-konfig.json');
const db = f => { const d = new DatabaseSync(path.join(D, 'gsense.db')); try { return f(d); } finally { d.close(); } };
const audit = act => db(d => d.prepare("SELECT data FROM dok WHERE kol = 'audit'").all().map(r => JSON.parse(r.data)).filter(e => e.act === act));
const meta = k => db(d => (d.prepare('SELECT v FROM meta WHERE k = ?').get(k) || {}).v);
function pelaku(U) { let kuki = ''; const x = async (m, jalur, isi, opsi = {}) => { const h = {}; if (kuki) h.Cookie = kuki; let body;
    if (isi !== undefined) { if (opsi.mentah) { body = isi; h['Content-Type'] = opsi.mentah; } else { body = JSON.stringify(isi); h['Content-Type'] = 'application/json'; } }
    const r = await fetch(U + 'api/' + jalur, { method: m, headers: h, body }), sc = r.headers.get('set-cookie'); if (sc && /gs_sesi=([^;]*)/.test(sc)) kuki = 'gs_sesi=' + /gs_sesi=([^;]*)/.exec(sc)[1];
    let o = null; try { o = await r.json(); } catch (e) {} return { s: r.status, o }; };
  x.masuk = (op, pw) => x('POST', 'masuk', { op, pw }); return x; }
const bln = (t = new Date()) => `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}`, kini = bln(), lalu = bln(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 15));
const ym = s => s.replace('-', '');
const m64 = n => Buffer.alloc(1024, n).toString('base64');
const entri = (op, n, e = {}) => ({ id: 'e' + crypto.randomBytes(4).toString('hex'), type: 'catat', roomId: 'r1', operatorId: op, operatorName: 'x', waktu: `${kini}-0${1 + n % 5}T10:0${n % 10}:00+07:00`, ms: Date.now(), dpOpen: 10 + n, suhu: 24, status: 'ok', latih: { gOpen: { alat: 'g', ch: { g: { kotak: [0, 0, 1, 1], mesin: 10 + n, yakin: true, m: m64(n) } } } }, ...e });
let srv = null;
try {
  // bulan ini sudah ditandatangani SPV (ditulis langsung sebelum server menyala), bulan lalu belum
  { const P = bukaPenyimpanan(D); P.tulis('signoffs', kini, { month: kini, spv: { opId: 'x', name: 'SPV', parafV: 1 } }); P.tutup(); }
  srv = await mulaiServer({ GS_DATA: D }); const A = pelaku(srv.url), O = pelaku(srv.url), tamu = pelaku(srv.url), idA = 'oadmin0001', idO = 'ooper00001';
  await tamu('POST', 'awal', { opId: idA, opDoc: { name: 'Admin Satu', dkey: 'prod', super: true }, pw: 'rahasia1', keys: ['n:admin satu'] }); await A.masuk(idA, 'rahasia1');
  await A('POST', 'akun', { op: idO, pw: 'awal123', mustChange: true }); await A('PUT', 'dok/operators/' + idO, { name: 'Andi Oper', empNo: '1001', active: true, parafV: 0, dkey: 'prod', role: 'operator', createdAt: new Date().toISOString() });
  await O.masuk(idO, 'awal123'); await O('POST', 'ganti-password', { baru: 'andiPass1' }); await O.masuk(idO, 'andiPass1');

  // ---------- foto: sidik SHA-256 saat diunggah; tidak ada jalur hapus ----------
  const isi = i => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), crypto.randomBytes(3000 + i)]), fotoIsi = [isi(1), isi(2), isi(3)], ids = [];
  for (const b of fotoIsi) { const r = await O('POST', 'foto', b, { mentah: 'image/jpeg' }); ids.push(r.o && r.o.id && r.o.id.slice(5)); }
  const baris = db(d => ids.map(id => d.prepare('SELECT sidik, ukuran FROM foto WHERE id = ?').get(id)));
  T('S01', 'Foto yang diunggah langsung dicatat sidik SHA-256-nya (bukti keutuhan selama masa simpan)', ids.every(Boolean) && baris.every((r, i) => r && r.sidik === sha(fotoIsi[i]) && r.ukuran === fotoIsi[i].length), JSON.stringify(baris.map(r => r && r.sidik && r.sidik.slice(0, 8))));
  const hapus = await A('DELETE', 'foto/' + ids[0]), hapus2 = await A('DELETE', 'dok/foto/' + ids[0]), timpa = await A('PUT', 'dok/foto/' + ids[0], { x: 1 }), masihAda = fs.existsSync(path.join(D, 'foto', ids[0].slice(0, 6), ids[0].slice(7)));
  T('S02', 'Tidak ada jalur untuk menghapus atau menimpa foto, admin sekalipun (masa simpan dijamin)', ![hapus.s, hapus2.s, timpa.s].includes(200) && masihAda, JSON.stringify([hapus.s, hapus2.s, timpa.s]));
  const rk = (await A('GET', 'foto-ringkas')).o || {}, sp = rk.simpan || {};
  T('S03', 'Ringkasan foto memuat masa simpan 5 tahun, foto tertua, jadwal pemeriksaan keutuhan (tanggal 1 pukul 03.00)', sp.tahun === 5 && sp.tertua === ym(kini) && sp.periksa === null && sp.jadwal && sp.jadwal.tanggal === 1 && sp.jadwal.jam === 3, JSON.stringify(sp));

  // ---------- pemeriksaan keutuhan ----------
  const periksa = async who => { const r = await who('POST', 'foto-periksa', {}); let s = null; for (let i = 0; i < 100; i++) { await tunggu(150); s = ((await A('GET', 'foto-ringkas')).o || {}).simpan; if (s && s.periksaBerjalan == null && s.periksa && s.periksa.selesai > mulai) break; } return { r, s: s && s.periksa }; };
  let mulai = new Date().toISOString();
  const opCoba = await O('POST', 'foto-periksa', {}), tamuCoba = await tamu('POST', 'foto-periksa', {});
  T('S04', 'Pemeriksaan keutuhan di luar jadwal hanya untuk super admin (operator 403, belum login 401)', opCoba.s === 403 && tamuCoba.s === 401, opCoba.s + ' / ' + tamuCoba.s);
  db(d => d.prepare('UPDATE foto SET sidik = NULL WHERE id = ?').run(ids[2])); // seperti foto dari sebelum v149
  const p1 = await periksa(A), sid2 = db(d => d.prepare('SELECT sidik FROM foto WHERE id = ?').get(ids[2]).sidik), log1 = audit('foto.periksa');
  T('S05', 'Pemeriksaan: semua foto ada dan cocok; foto lama tanpa sidik diberi sidik yang benar; tercatat di Log (foto.periksa, bersegel)', p1.r.s === 200 && p1.s && p1.s.ok === true && p1.s.diperiksa === 3 && sid2 === sha(fotoIsi[2]) && log1.length === 1 && /utuh: 3 foto/.test(log1[0].det.hasil) && /1 foto lama/.test(log1[0].det.sidikBaru) && typeof log1[0].h === 'string', JSON.stringify(p1.s));
  const f0 = path.join(D, 'foto', ids[0].slice(0, 6), ids[0].slice(7)), f1 = path.join(D, 'foto', ids[1].slice(0, 6), ids[1].slice(7)), rusak = Buffer.from(fotoIsi[0]); rusak[100] ^= 0xff;
  fs.writeFileSync(f0, rusak); fs.renameSync(f1, f1 + '.pindah'); mulai = new Date().toISOString();
  const p2 = await periksa(A), log2 = audit('foto.bermasalah'), sid0 = db(d => d.prepare('SELECT sidik FROM foto WHERE id = ?').get(ids[0]).sidik), rk2 = ((await A('GET', 'foto-ringkas')).o || {}).simpan || {};
  T('S06', 'Foto yang diubah (ukuran sama) dan foto yang hilang ketahuan; dilaporkan di Log (foto.bermasalah) dan halaman Alat; sidik asli tidak ditimpa', p2.s && p2.s.ok === false && p2.s.nBerubah === 1 && p2.s.nHilang === 1 && log2.length === 1 && log2[0].det.berubah === ids[0] && log2[0].det.hilang === ids[1] && sid0 === sha(fotoIsi[0]) && rk2.periksa && rk2.periksa.ok === false, JSON.stringify(p2.s));
  const cek = () => spawnSync(process.execPath, ['--no-warnings', ALAT, '--periksa', D], { encoding: 'utf8' }), c1 = cek();
  fs.writeFileSync(f0, fotoIsi[0]); fs.renameSync(f1 + '.pindah', f1); const c2 = cek();
  T('S07', 'Alat cadangkan.mjs --periksa memeriksa folder data server: foto berubah/hilang → kode keluar 1; setelah dipulihkan → 0', c1.status === 1 && /HILANG/.test(c1.stdout) && /BERUBAH/.test(c1.stdout) && c2.status === 0 && /3 foto cocok dengan sidik/.test(c2.stdout), (c2.stdout + c2.stderr).trim().split('\n').pop());

  // ---------- hitungan foto latihan AI pemeriksa: per bulan, langsung diperbarui ----------
  const jml = async () => (((await A('GET', 'ai-pemeriksa/status')).o || {}).jumlah || {}).g || {};
  const j0 = await jml(); await O('POST', `dok/records/r1_${ym(kini)}/tambah`, { medan: 'entries', item: entri(idO, 1), dasar: { roomId: 'r1', month: kini } }); const j1 = await jml();
  await O('POST', `dok/records/r1_${ym(kini)}/tambah`, { medan: 'entries', item: entri(idO, 2), dasar: { roomId: 'r1', month: kini } }); const j2 = await jml();
  await O('POST', `dok/records/r2_${ym(lalu)}/tambah`, { medan: 'entries', item: entri(idO, 3, { roomId: 'r2', waktu: `${lalu}-20T10:00:00+07:00` }), dasar: { roomId: 'r2', month: lalu } }); const j3 = await jml();
  T('S08', 'Jumlah foto latihan AI pemeriksa langsung bertambah setelah catatan baru (dihitung per bulan; hanya bulan yang berubah dihitung ulang)', j0.total === 0 && j1.total === 1 && j1.terverifikasi === 1 && j2.total === 2 && j2.terverifikasi === 2 && j3.total === 3 && j3.terverifikasi === 2, JSON.stringify([j0, j1, j2, j3]));
  await srv.henti(); srv = null;

  // ---------- masa simpan minimal 5 tahun & kecukupan kuota ----------
  fs.writeFileSync(KONF, JSON.stringify({ retensiFoto: { tahun: 3 }, aiPemeriksa: { mati: true } }));
  const tambahBulan = (n, bytes) => db(d => { for (let i = 1; i <= n; i++) { const t = new Date(new Date().getFullYear(), new Date().getMonth() - i, 10), k = `${t.getFullYear()}${String(t.getMonth() + 1).padStart(2, '0')}`; d.prepare("INSERT INTO foto (id, tipe, ukuran, pada, oleh) VALUES (?, 'image/webp', ?, '2026-01-01', 'uji')").run(`${k}_kap${i}.webp`, bytes); } });
  tambahBulan(3, 100 * 1024 ** 2);
  srv = await mulaiServer({ GS_DATA: D, GS_KONFIG: KONF }); const A2 = pelaku(srv.url); await A2.masuk(idA, 'rahasia1');
  const s1 = ((await A2('GET', 'foto-ringkas')).o || {}).simpan || {};
  T('S09', 'Masa simpan di konfig.json kurang dari 5 tahun diabaikan (tetap 5) dan diberi peringatan di log server', s1.tahun === 5 && /minimal 5 tahun/.test(srv.log()), JSON.stringify({ tahun: s1.tahun }));
  T('S10', 'Perkiraan kapasitas: laju ±100 MB/bulan → butuh ±5,9 GB untuk 5 tahun → kuota 20 GB dinyatakan cukup', s1.perBulan === 100 * 1024 ** 2 && s1.butuh === 100 * 1024 ** 2 * 60 && s1.cukup === true && s1.sisaBulan > 100, JSON.stringify({ perBulan: s1.perBulan, butuh: s1.butuh, cukup: s1.cukup, sisa: s1.sisaBulan }));
  db(d => d.prepare("UPDATE foto SET ukuran = ? WHERE id LIKE '%_kap%'").run(1024 ** 3));
  const s2 = ((await A2('GET', 'foto-ringkas')).o || {}).simpan || {};
  T('S11', 'Laju ±1 GB/bulan → butuh 60 GB untuk 5 tahun → kuota 20 GB dinyatakan TIDAK cukup (peringatan ke admin, sisa bulan dihitung)', s2.cukup === false && s2.butuh === 60 * 1024 ** 3 && s2.sisaBulan >= 16 && s2.sisaBulan <= 17, JSON.stringify({ cukup: s2.cukup, sisa: s2.sisaBulan }));
  await srv.henti(); srv = null; db(d => d.prepare("DELETE FROM foto WHERE id LIKE '%_kap%'").run());

  // ---------- latihan AI pemeriksa yang terputus ----------
  const jalan = (sumber, b) => db(d => { const set = (k, v) => d.prepare('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v').run(k, v);
    set('aip_jalan', JSON.stringify({ id: '20261201-0200', sumber, bulan: b, mulai: '2026-12-01T02:00:00.000Z', oleh: null })); set('aip_bulan', b); });
  jalan('jadwal', '2026-12'); srv = await mulaiServer({ GS_DATA: D, GS_KONFIG: KONF }); await tunggu(300);
  const t1 = audit('ai.latih').filter(e => /terputus/.test(e.det.hasil));
  T('S12', 'Server menyala lagi setelah berhenti di tengah latihan: tercatat di Log ("terputus", bersegel) dan latihan terjadwal diulang sekali', t1.length === 1 && /diulang otomatis/.test(t1[0].det.hasil) && meta('aip_bulan') === '' && meta('aip_jalan') === '' && meta('aip_putus_2026-12') === '1', JSON.stringify({ hasil: t1[0] && t1[0].det.hasil, bulan: meta('aip_bulan') }));
  await srv.henti(); srv = null; jalan('jadwal', '2026-12'); srv = await mulaiServer({ GS_DATA: D, GS_KONFIG: KONF }); await tunggu(300);
  const t2 = audit('ai.latih').filter(e => /terputus/.test(e.det.hasil));
  T('S13', 'Terputus untuk kedua kalinya di bulan yang sama: dicatat, tetapi TIDAK diulang otomatis (tidak berulang tanpa henti)', t2.length === 2 && /tidak diulang otomatis/.test(t2[1].det.hasil) && meta('aip_bulan') === '2026-12', JSON.stringify({ hasil: t2[1] && t2[1].det.hasil, bulan: meta('aip_bulan') }));
} catch (e) { T('S99', 'uji berjalan sampai selesai', false, e && e.stack); }
finally { if (srv) await srv.henti(); fs.rmSync(D, { recursive: true, force: true }); try { fs.rmSync(KONF); } catch (e) {} }
console.log(`\n== Masa simpan & keutuhan foto: ${R.ok} lulus, ${R.bad} gagal`);
fs.mkdirSync(path.join(DI, 'out'), { recursive: true }); fs.writeFileSync(path.join(DI, 'out', 'simpan.json'), JSON.stringify(R.rows, null, 1));
process.exit(R.bad ? 1 : 0);
