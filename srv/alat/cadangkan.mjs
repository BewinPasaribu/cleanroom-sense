#!/usr/bin/env node
// CleanRoom Sense · cadangkan database dan foto. Aman dijalankan saat server sedang menyala.
//   node cadangkan.mjs --ke /cadangan/gsense            → membuat /cadangan/gsense/<tanggal-jam>/ berisi gsense.db + foto/
//   node cadangkan.mjs --ke /cadangan/gsense --simpan 30  → sekaligus menghapus cadangan yang lebih tua dari 30 hari
//   node cadangkan.mjs --periksa /cadangan/gsense/<tanggal-jam>   → memeriksa isi sebuah cadangan: database + SETIAP foto
//                                                                   dicocokkan dengan sidik SHA-256-nya (v149). Folder data server
//                                                                   (berisi gsense.db + foto/) juga bisa diperiksa dengan cara ini.
//   --simpan minimal 62 hari (v149): pemeriksaan keutuhan foto di server berjalan sebulan sekali; foto yang hilang/berubah harus
//   masih ada di cadangan yang lebih lama saat ketahuan. Angka lebih kecil dinaikkan otomatis ke 62.
//   node cadangkan.mjs --ke /cadangan/gsense --penuh      → salin semua foto (tanpa menautkan ke cadangan sebelumnya)
// Foto bertahap (v144): foto yang sudah ada di cadangan terakhir TIDAK disalin ulang, tetapi ditautkan (hard link) —
//   setiap folder cadangan tetap lengkap dan bisa dipulihkan/dihapus sendiri-sendiri, tetapi ruang disk hanya terpakai untuk foto baru.
//   Bila disk tujuan tidak mendukung hard link (mis. sebagian NAS/berbagi Windows), otomatis disalin biasa.
// Memulihkan: hentikan server, ganti isi folder data dengan isi cadangan (gsense.db dan foto/), nyalakan lagi. Lihat dok/04.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { args, proyek, folderData, sha256 } from './lib.mjs';

const a = args();
function ringkas(dbFile) { const db = new DatabaseSync(dbFile, { readOnly: true }); try { const utuh = db.prepare('PRAGMA integrity_check').get(); const kol = db.prepare('SELECT kol, COUNT(*) AS n FROM dok GROUP BY kol ORDER BY kol').all(); return { utuh: Object.values(utuh)[0] === 'ok', dokumen: Object.fromEntries(kol.map(r => [r.kol, Number(r.n)])), akun: Number(db.prepare('SELECT COUNT(*) AS n FROM akun').get().n), foto: Number(db.prepare('SELECT COUNT(*) AS n FROM foto').get().n) }; } finally { db.close(); } }
const hitungBerkas = d => fs.existsSync(d) ? fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter(x => x.isFile()).length : 0;
/** cocokkan setiap foto yang tercatat di database dengan berkasnya: ada, ukuran sama, dan (bila tercatat) sidik SHA-256 sama */
function periksaFoto(dir) {
  const db = new DatabaseSync(path.join(dir, 'gsense.db'), { readOnly: true }), h = { tercatat: 0, bersidik: 0, tanpaSidik: 0, hilang: [], berubah: [] };
  try { const adaSidik = db.prepare('PRAGMA table_info(foto)').all().some(r => r.name === 'sidik');
    const hal = db.prepare(`SELECT id, ukuran, ${adaSidik ? 'sidik' : 'NULL'} AS sidik FROM foto WHERE id > ? ORDER BY id LIMIT 1000`); // per halaman: memori tetap kecil
    for (let setelah = '', baris; (baris = hal.all(setelah)).length; setelah = baris[baris.length - 1].id) for (const f of baris) { h.tercatat++;
      const [ym, nama] = String(f.id).split('_'), file = path.join(dir, 'foto', ym, nama); let buf = null; try { buf = fs.readFileSync(file); } catch (e) {}
      if (!buf) { h.hilang.push(f.id); continue; } if (buf.length !== Number(f.ukuran) || (f.sidik && sha256(buf) !== f.sidik)) { h.berubah.push(f.id); continue; }
      if (f.sidik) h.bersidik++; else h.tanpaSidik++; } } finally { db.close(); }
  return h;
}

if (typeof a.periksa === 'string') {
  const d = path.resolve(a.periksa), r = ringkas(path.join(d, 'gsense.db')), nf = hitungBerkas(path.join(d, 'foto')), pf = periksaFoto(d);
  console.log(`Folder   : ${d}\nDatabase : ${r.utuh ? 'utuh' : 'RUSAK'} · ${r.akun} akun · dokumen per koleksi: ${JSON.stringify(r.dokumen)}\nFoto     : ${nf} berkas (tercatat di database: ${r.foto})`
    + `\nKeutuhan : ${pf.bersidik} foto cocok dengan sidik SHA-256${pf.tanpaSidik ? `, ${pf.tanpaSidik} foto lama belum bersidik (ukuran cocok)` : ''}${pf.hilang.length ? `\nHILANG   : ${pf.hilang.length} foto — ${pf.hilang.slice(0, 10).join(', ')}` : ''}${pf.berubah.length ? `\nBERUBAH  : ${pf.berubah.length} foto — ${pf.berubah.slice(0, 10).join(', ')}` : ''}`);
  process.exit(r.utuh && nf >= r.foto && !pf.hilang.length && !pf.berubah.length ? 0 : 1);
}
if (typeof a.ke !== 'string') { console.error('Pakai: node cadangkan.mjs --ke <folder cadangan> [--simpan <hari>] [--proyek <folder>] [--data <folder data>]'); process.exit(2); }
const data = folderData(a, proyek(a)), sumber = path.join(data, 'gsense.db');
if (!fs.existsSync(sumber)) { console.error('Database tidak ditemukan: ' + sumber); process.exit(1); }
const t = new Date(), cap = `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}_${String(t.getHours()).padStart(2, '0')}${String(t.getMinutes()).padStart(2, '0')}${String(t.getSeconds()).padStart(2, '0')}`;
const tujuan = path.join(path.resolve(a.ke), cap); fs.mkdirSync(tujuan, { recursive: true });
// 1. database: salinan konsisten walau server sedang menulis
const db = new DatabaseSync(sumber); db.exec('PRAGMA busy_timeout = 10000'); db.exec(`VACUUM INTO '${path.join(tujuan, 'gsense.db').replace(/'/g, "''")}'`); db.close();
// 2. foto: berkas hanya pernah bertambah (tidak pernah diubah), jadi foto yang sudah ada di cadangan terakhir cukup ditautkan
const pola = /^\d{4}-\d{2}-\d{2}_\d{6}$/, induk = path.resolve(a.ke);
const sebelumnya = a.penuh ? null : fs.readdirSync(induk).filter(d => pola.test(d) && d < cap && fs.existsSync(path.join(induk, d, 'foto'))).sort().pop();
const hit = { tautan: 0, salin: 0 }; let bisaTaut = true;
function fotoBertahap(dari, ke, lama) {
  fs.mkdirSync(ke, { recursive: true });
  for (const e of fs.readdirSync(dari, { withFileTypes: true })) { const s = path.join(dari, e.name), t = path.join(ke, e.name), l = lama && path.join(lama, e.name);
    if (e.isDirectory()) { fotoBertahap(s, t, l && fs.existsSync(l) ? l : null); continue; } if (!e.isFile()) continue;
    if (bisaTaut && l) { try { const sl = fs.statSync(l); if (sl.isFile() && sl.size === fs.statSync(s).size) { fs.linkSync(l, t); hit.tautan++; continue; } } catch (err) { if (err.code === 'EXDEV' || err.code === 'EPERM' || err.code === 'ENOTSUP' || err.code === 'EMLINK') bisaTaut = false; } }
    fs.copyFileSync(s, t); hit.salin++; } }
if (fs.existsSync(path.join(data, 'foto'))) fotoBertahap(path.join(data, 'foto'), path.join(tujuan, 'foto'), sebelumnya ? path.join(induk, sebelumnya, 'foto') : null);
const r = ringkas(path.join(tujuan, 'gsense.db')), nf = hitungBerkas(path.join(tujuan, 'foto'));
fs.writeFileSync(path.join(tujuan, 'ringkasan.json'), JSON.stringify({ dibuat: t.toISOString(), sumber: data, ...r, berkasFoto: nf, fotoDisalin: hit.salin, fotoDitautkan: hit.tautan, tautanDari: sebelumnya || null }, null, 2));
console.log(`Cadangan dibuat: ${tujuan}\nDatabase ${r.utuh ? 'utuh' : 'RUSAK'} · ${r.akun} akun · ${Object.values(r.dokumen).reduce((x, y) => x + y, 0)} dokumen · ${nf} foto (${hit.salin} disalin baru, ${hit.tautan} ditautkan dari cadangan ${sebelumnya || '-'})`);
if (a.simpan && +a.simpan > 0) { const hari = Math.max(62, +a.simpan); if (hari !== +a.simpan) console.log(`--simpan ${a.simpan} dinaikkan ke ${hari} hari (minimal 62: foto yang hilang/berubah harus masih ada di cadangan saat pemeriksaan bulanan menemukannya)`);
  const batas = Date.now() - hari * 86400000; for (const d of fs.readdirSync(path.resolve(a.ke))) { const p = path.join(path.resolve(a.ke), d); if (pola.test(d) && d !== cap && fs.statSync(p).mtimeMs < batas) { fs.rmSync(p, { recursive: true, force: true }); console.log('Dihapus (lebih tua dari ' + a.simpan + ' hari): ' + d); } } }
process.exit(r.utuh && nf >= r.foto ? 0 : 1);
