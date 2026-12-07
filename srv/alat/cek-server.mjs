#!/usr/bin/env node
// CleanRoom Sense · periksa pemasangan: berkas mesin baca utuh, dan server menyajikan semuanya dengan benar.
//   node cek-server.mjs                               periksa folder proyek di komputer ini
//   node cek-server.mjs --url https://alamat-aplikasi   periksa server yang sudah menyala (berkas, tipe isi, aturan keamanan, API)
//   node cek-server.mjs --buat                        tulis ulang sidik-ai.json (hanya bila berkas ai/ sengaja diganti)
import fs from 'node:fs';
import path from 'node:path';
import { args, proyek, sha256, HERE } from './lib.mjs';

const a = args(), MAN = path.join(HERE, 'sidik-ai.json');
let gagal = 0, peringatan = 0;
const ok = (c, teks, bila_gagal = '', bila_lulus = '') => { const info = c ? bila_lulus : bila_gagal; console.log(`${c ? 'LULUS' : 'GAGAL'}  ${teks}${info ? '  — ' + info : ''}`); if (!c) gagal++; };
const warn = (c, teks, info = '') => { if (c) console.log(`LULUS  ${teks}`); else { console.log(`PERHATIKAN  ${teks}${info ? '  — ' + info : ''}`); peringatan++; } };

if (a.buat) {
  const dir = path.join(proyek(a), 'public', 'ai'), o = {};
  for (const f of fs.readdirSync(dir).sort()) { if (!fs.statSync(path.join(dir, f)).isFile()) continue; const b = fs.readFileSync(path.join(dir, f)); o[f] = { bytes: b.length, sha256: sha256(b) }; }
  fs.writeFileSync(MAN, JSON.stringify(o, null, 2) + '\n'); console.log('Ditulis: ' + MAN + ' (' + Object.keys(o).length + ' berkas)'); process.exit(0);
}
const man = JSON.parse(fs.readFileSync(MAN, 'utf8'));

if (typeof a.url !== 'string') {
  const dir = proyek(a); console.log('Memeriksa folder: ' + dir + '\n');
  for (const [f, m] of Object.entries(man)) { const p = path.join(dir, 'public', 'ai', f); if (!fs.existsSync(p)) { ok(false, 'ai/' + f, 'berkas tidak ada'); continue; } const b = fs.readFileSync(p); ok(b.length === m.bytes && sha256(b) === m.sha256, 'ai/' + f, b.length === m.bytes ? 'isi berbeda' : `ukuran ${b.length}, seharusnya ${m.bytes}`, `${b.length} byte`); }
  ok(fs.existsSync(path.join(dir, 'server', 'ai-pemeriksa.mjs')) && fs.existsSync(path.join(dir, 'server', 'ai-pemeriksa-pekerja.mjs')), 'server/ai-pemeriksa*.mjs ada (latihan AI pemeriksa)');
  for (const f of ['server/server.mjs', 'server/aturan.mjs', 'server/penyimpanan.mjs', 'public/index.html', 'public/js/penghubung-server.js', 'public/assets/fonts/huruf.css']) ok(fs.existsSync(path.join(dir, f)), f + ' ada');
  const v = process.versions.node.split('.').map(Number); ok(v[0] > 22 || (v[0] === 22 && v[1] >= 13), 'Node.js ' + process.versions.node + ' (butuh 22.13 atau lebih baru)', 'pasang Node.js 22 LTS terbaru atau 24 LTS');
} else {
  const base = a.url.replace(/\/+$/, '') + '/'; console.log('Memeriksa server: ' + base + '\n');
  const lokal = /^http:\/\/(localhost|127\.0\.0\.1)/.test(base);
  ok(/^https:\/\//.test(base) || lokal, 'Alamat memakai HTTPS (atau localhost untuk uji)', 'kamera HP hanya bisa dibuka di HTTPS');
  let r; try { r = await fetch(base, { redirect: 'follow' }); } catch (e) { ok(false, 'Halaman utama bisa dibuka', String(e.cause && e.cause.code || e.message)); process.exit(1); }
  ok(r.ok, 'Halaman utama bisa dibuka', 'status ' + r.status);
  const html = await r.text(), ver = (html.match(/<meta name="gsense-version" content="([^"]*)"/) || [])[1];
  ok(!!ver, 'Nomor versi aplikasi terbaca', 'meta gsense-version tidak ada', ver);
  const csp = r.headers.get('content-security-policy') || '';
  ok(/script-src[^;]*'wasm-unsafe-eval'/.test(csp), "Aturan keamanan (CSP) ada dan mengizinkan mesin baca ('wasm-unsafe-eval')", csp ? "script-src tidak memuat 'wasm-unsafe-eval' → mesin baca tidak akan menyala" : 'tidak ada header Content-Security-Policy (proxy di depan server membuangnya?)');
  ok(!/https?:\/\//.test(csp) && !/'unsafe-eval'/.test(csp.replace(/'wasm-unsafe-eval'/g, '')) && !/script-src[^;]*'unsafe-inline'/.test(csp), 'CSP hanya mengizinkan situs sendiri (tanpa alamat luar, tanpa unsafe-inline/unsafe-eval untuk skrip)', csp);
  ok(!/https?:\/\/(?!www\.w3\.org)/.test(html.replace(/xmlns(:\w+)?="[^"]*"/g, '')), 'Halaman tidak memuat apa pun dari internet');
  const cc = r.headers.get('cache-control') || '';
  warn(/no-cache|max-age=0|must-revalidate/.test(cc), 'Halaman tidak disimpan lama oleh browser (Cache-Control: no-cache)', `Cache-Control: "${cc}" → HP bisa memakai versi lama setelah pembaruan`);
  warn((r.headers.get('x-content-type-options') || '').toLowerCase() === 'nosniff', 'X-Content-Type-Options: nosniff');
  warn(lokal || !!r.headers.get('strict-transport-security'), 'Strict-Transport-Security dipasang oleh proxy/terminasi HTTPS', 'disarankan: max-age=31536000');
  ok(!/camera=\(\)/.test(r.headers.get('permissions-policy') || ''), 'Permissions-Policy tidak memblokir kamera', r.headers.get('permissions-policy') || '');
  try { const s = await (await fetch(base + 'api/status')).json(); ok(typeof s.boot === 'boolean' && Math.abs(s.waktu - Date.now()) < 120000, 'API server menjawab dan jam server cocok dengan komputer ini (±2 menit)', 'selisih jam ' + Math.round((s.waktu - Date.now()) / 1000) + ' detik → samakan jam server (NTP)', s.boot ? 'akun pertama sudah dibuat' : 'BELUM ada akun: segera buat akun pertama'); } catch (e) { ok(false, 'API server menjawab', 'api/status tidak bisa dibuka (proxy belum meneruskan /api/?)'); }
  try { const q = await fetch(base + 'api/kol/operators'); ok(q.status === 401, 'Data tidak bisa dibaca tanpa login', 'status ' + q.status); } catch (e) { ok(false, 'Data tidak bisa dibaca tanpa login', 'galat'); }
  try { const q = await fetch(base + 'api/arus'); ok(q.status === 401, 'Saluran perubahan langsung menolak tanpa login', 'status ' + q.status); q.body && q.body.cancel(); } catch (e) {}
  for (const [f, m] of Object.entries(man)) {
    let q; try { q = await fetch(base + 'ai/' + f); } catch (e) { ok(false, 'ai/' + f, 'tidak bisa diunduh'); continue; }
    if (!q.ok) { ok(false, 'ai/' + f, 'status ' + q.status); continue; }
    const b = Buffer.from(await q.arrayBuffer()), ct = (q.headers.get('content-type') || '').split(';')[0];
    ok(b.length === m.bytes && sha256(b) === m.sha256, 'ai/' + f + ' utuh', b.length === m.bytes ? 'isi berbeda' : `ukuran ${b.length}, seharusnya ${m.bytes} (proxy mengubah/memotong berkas?)`, `${b.length} byte, ${ct}`);
    if (f.endsWith('.wasm')) ok(ct === 'application/wasm', 'ai/' + f + ' disajikan sebagai application/wasm', 'Content-Type: ' + ct);
  }
  for (const f of ['uji-ai/cek.html', 'uji-ai/contoh/g_45.jpg', 'js/penghubung-server.js', 'assets/fonts/huruf.css', 'assets/fonts/sora-latin-400-normal.woff2']) { let q; try { q = await fetch(base + f); } catch (e) { q = { ok: false, status: 'galat' }; } ok(q.ok, f + ' tersedia', 'status ' + q.status); }
  for (const f of ['server/server.mjs', 'data/gsense.db', 'konfig.json', '.git/config']) { let q; try { q = await fetch(base + f); } catch (e) { q = { status: 0 }; } ok(q.status === 404, f + ' TIDAK bisa diunduh', 'status ' + q.status + ' → berkas server terbuka ke luar!'); }
  console.log(`\nVersi aplikasi di server: ${ver || '?'}`);
}
console.log(`\n${gagal ? gagal + ' GAGAL' : 'Semua pemeriksaan wajib LULUS'}${peringatan ? ', ' + peringatan + ' perlu diperhatikan' : ''}.` + (typeof a.url === 'string' && !gagal ? '\nLangkah terakhir (wajib, di HP operator): buka ' + a.url.replace(/\/+$/, '') + '/uji-ai/cek.html → harus "6 dari 6".' : ''));
process.exit(gagal ? 1 : 0);
