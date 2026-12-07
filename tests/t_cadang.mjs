// MODUL CADANG — alat/cadangkan.mjs: cadangan database + foto bertahap (foto lama ditautkan, bukan disalin ulang)
//   node --disable-warning=ExperimentalWarning t_cadang.mjs      (proyek: ../proyek, atau PROYEK=<folder>)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), PROYEK = process.env.PROYEK || path.join(HERE, '..', 'proyek');
const ALAT = [path.join(PROYEK, '..', 'alat', 'cadangkan.mjs'), path.join(PROYEK, 'alat', 'cadangkan.mjs'), path.join(HERE, '..', 'alat', 'cadangkan.mjs')].find(f => fs.existsSync(f));
const { bukaPenyimpanan } = await import(path.join(PROYEK, 'server', 'penyimpanan.mjs'));
const R = { ok: 0, bad: 0, rows: [] };
const T = (id, name, c, info = '') => { c ? R.ok++ : R.bad++; R.rows.push({ id, name, pass: !!c, info: String(info) }); console.log(`${c ? 'LULUS' : 'GAGAL'}  ${id}  ${name}${info !== '' ? '  — ' + info : ''}`); };
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'gs-cadang-')), data = path.join(tmp, 'data'), ke = path.join(tmp, 'cadangan'); fs.mkdirSync(data);
const jalan = (...a) => spawnSync(process.execPath, ['--no-warnings', ALAT, ...a, ...(a[0] === '--ke' ? ['--proyek', PROYEK] : [])], { encoding: 'utf8' });
const foto = (P, n) => { for (let i = 0; i < n; i++) P.fotoBaru(`202611_f${Date.now().toString(36)}${i}${Math.random().toString(36).slice(2, 6)}.webp`, 'image/webp', Buffer.alloc(15000 + i, i), 'uji'); };
const tunggu = () => new Promise(r => setTimeout(r, 1100)); // nama folder cadangan per detik
const daftar = () => fs.readdirSync(ke).filter(d => /^\d{4}-\d{2}-\d{2}_\d{6}$/.test(d)).sort();
const berkas = d => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter(x => x.isFile()).map(x => path.join(x.parentPath || x.path, x.name));
const pakaiDisk = d => berkas(d).reduce((s, f) => s + fs.statSync(f).blocks * 512, 0);
try {
  let P = bukaPenyimpanan(data); P.tulis('config', 'rooms', { rooms: [{ id: 'r1', name: 'A' }] }); foto(P, 30); P.tutup();
  const c1 = jalan('--ke', ke, '--data', data), d1 = daftar()[0], r1 = d1 && JSON.parse(fs.readFileSync(path.join(ke, d1, 'ringkasan.json'), 'utf8'));
  T('C01', 'Cadangan pertama: database utuh + 30 foto disalin; isi diperiksa ulang lewat --periksa', c1.status === 0 && r1 && r1.utuh && r1.berkasFoto === 30 && r1.fotoDisalin === 30 && r1.fotoDitautkan === 0 && jalan('--periksa', path.join(ke, d1)).status === 0, (c1.stdout + c1.stderr).trim().split('\n').pop());
  P = bukaPenyimpanan(data); foto(P, 5); P.tutup(); await tunggu();
  const c2 = jalan('--ke', ke, '--data', data), d2 = daftar()[1], r2 = d2 && JSON.parse(fs.readFileSync(path.join(ke, d2, 'ringkasan.json'), 'utf8'));
  const f1 = berkas(path.join(ke, d1, 'foto')).sort(), f2 = berkas(path.join(ke, d2, 'foto')).sort(), sama = f2.filter(f => { const l = path.join(ke, d1, path.relative(path.join(ke, d2), f)); return fs.existsSync(l) && fs.statSync(l).ino === fs.statSync(f).ino; });
  T('C02', 'Cadangan berikutnya bertahap: hanya 5 foto baru yang disalin, 30 foto lama ditautkan (tidak memakan ruang disk lagi)', c2.status === 0 && r2 && r2.berkasFoto === 35 && r2.fotoDisalin === 5 && r2.fotoDitautkan === 30 && r2.tautanDari === d1 && sama.length === 30 && f1.length === 30, JSON.stringify({ disalin: r2 && r2.fotoDisalin, ditautkan: r2 && r2.fotoDitautkan, inodeSama: sama.length }));
  fs.rmSync(path.join(ke, d1), { recursive: true, force: true });
  const c2p = jalan('--periksa', path.join(ke, d2)), isiSama = f2.every(f => fs.readFileSync(f).length >= 15000);
  T('C03', 'Cadangan lama dihapus: cadangan baru tetap lengkap (35 foto terbaca, --periksa lulus) — tiap cadangan berdiri sendiri', c2p.status === 0 && berkas(path.join(ke, d2, 'foto')).length === 35 && isiSama, c2p.stdout.trim().split('\n').pop());
  await tunggu(); const c3 = jalan('--ke', ke, '--data', data, '--penuh'), d3 = daftar().pop(), r3 = JSON.parse(fs.readFileSync(path.join(ke, d3, 'ringkasan.json'), 'utf8'));
  T('C04', 'Pilihan --penuh: semua foto disalin ulang (untuk cadangan ke media lain)', c3.status === 0 && r3.fotoDisalin === 35 && r3.fotoDitautkan === 0, JSON.stringify({ disalin: r3.fotoDisalin }));
  const db = path.join(ke, d3, 'gsense.db'); fs.writeFileSync(db, Buffer.alloc(4096, 1));
  T('C05', 'Database cadangan rusak terdeteksi oleh --periksa (kode keluar bukan 0)', jalan('--periksa', path.join(ke, d3)).status !== 0);
  // v149: --periksa mencocokkan SETIAP foto dengan sidik SHA-256 yang tercatat saat diunggah
  const fd = berkas(path.join(ke, d2, 'foto')).sort(), ubah = fd[0], hilang = fd[1], asli = fs.readFileSync(ubah), cacat = Buffer.from(asli); cacat[10] ^= 0xff;
  fs.writeFileSync(ubah + '.tmp', cacat); fs.renameSync(ubah + '.tmp', ubah); fs.renameSync(hilang, hilang + '.x'); const p6 = jalan('--periksa', path.join(ke, d2));
  T('C06', 'Foto cadangan yang berubah isinya (ukuran sama) atau hilang terdeteksi oleh --periksa lewat sidik SHA-256 (kode keluar 1)', p6.status === 1 && /BERUBAH  : 1 foto/.test(p6.stdout) && /HILANG   : 1 foto/.test(p6.stdout), p6.stdout.trim().split('\n').slice(-2).join(' | '));
  await tunggu(); const c7 = jalan('--ke', ke, '--data', data, '--simpan', '30');
  T('C07', '--simpan di bawah 62 hari dinaikkan ke 62 (foto yang hilang harus masih ada di cadangan saat pemeriksaan bulanan menemukannya)', c7.status === 0 && /dinaikkan ke 62 hari/.test(c7.stdout) && daftar().length >= 3, c7.stdout.trim().split('\n').pop());
} catch (e) { console.log('ERR', e && e.stack || e); R.bad++; }
finally { fs.rmSync(tmp, { recursive: true, force: true }); }
console.log(`\n== Cadangan bertahap: ${R.ok} lulus, ${R.bad} gagal`);
fs.mkdirSync(path.join(HERE, 'out'), { recursive: true }); fs.writeFileSync(path.join(HERE, 'out', 'cadangan.json'), JSON.stringify(R.rows, null, 1)); process.exit(R.bad ? 1 : 0);
