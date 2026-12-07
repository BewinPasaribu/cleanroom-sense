#!/usr/bin/env node
// CleanRoom Sense · server aplikasi. Satu program Node.js tanpa pustaka pihak ketiga:
//   menyajikan berkas aplikasi (public/), login & sesi, data, foto, dan pemberitahuan perubahan langsung (SSE).
// Jalankan:  node server/server.mjs        (pengaturan: konfig.json di folder proyek, atau variabel lingkungan GS_*)
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { bukaPenyimpanan, sidikIsi } from './penyimpanan.mjs';
import { boleh, bolehKelola, bolehFoto, baruSaja, sah, admin, superAdmin } from './aturan.mjs';
import { Worker } from 'node:worker_threads';
import { SALURAN, BAWAAN, waktunyaLatih, rencanaBawa, ringkasBulan, daftarBulan } from './ai-pemeriksa.mjs';

const AKAR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const berkasKonfig = process.env.GS_KONFIG || path.join(AKAR, 'konfig.json');
const K = { port: 8080, host: '0.0.0.0', data: './data', publik: './public', tls: null, proxy: false, kuotaFotoGB: 20, cadanganDiskMB: 1024, ...(fs.existsSync(berkasKonfig) ? JSON.parse(fs.readFileSync(berkasKonfig, 'utf8')) : {}) };
if (process.env.GS_PORT) K.port = +process.env.GS_PORT; if (process.env.GS_HOST) K.host = process.env.GS_HOST; if (process.env.GS_DATA) K.data = process.env.GS_DATA; if (process.env.GS_PROXY) K.proxy = process.env.GS_PROXY === '1';
const PUBLIK = path.resolve(AKAR, K.publik), P = bukaPenyimpanan(path.resolve(AKAR, K.data));
// Masa simpan foto bukti (keputusan pertemuan Dept Head; CPOB 2024 butir 10.11): minimal 5 tahun, boleh lebih lama bila SOP QA menetapkan
// (konfig.json → "retensiFoto": { "tahun": 5 }). Tidak ada penghapusan otomatis maupun jalur hapus foto di server.
const RETENSI = (() => { const t = Math.floor(+((K.retensiFoto || {}).tahun) || 5); if (t < 5) console.warn('konfig retensiFoto.tahun = ' + t + ' diabaikan: masa simpan foto minimal 5 tahun'); return Math.max(5, t); })();
// Pemeriksaan keutuhan foto bulanan (konfig.json → "periksaFoto": { "jadwal": { "tanggal": 1, "jam": 3 }, "mati": false })
const PERIKSA = { mati: false, ...(K.periksaFoto || {}), jadwal: { tanggal: 1, jam: 3, ...((K.periksaFoto || {}).jadwal || {}) } };
const VERSI = (() => { try { return (fs.readFileSync(path.join(PUBLIK, 'index.html'), 'utf8').match(/<meta name="gsense-version" content="([^"]*)"/) || [])[1] || '?'; } catch (e) { return '?'; } })();
// kunci acak milik pemasangan ini (untuk id samaran pada pencarian login); dibuat sekali
let RAHASIA = P.meta('rahasia'); if (!RAHASIA) { RAHASIA = crypto.randomBytes(32).toString('hex'); P.metaTulis('rahasia', RAHASIA); }

/* ---------- header keamanan untuk semua jawaban ---------- */
const CSP = "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; media-src 'self' blob: mediastream:; connect-src 'self'; worker-src 'self' blob:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
const AMAN = { 'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), accelerometer=(self), gyroscope=(self), microphone=(), geolocation=(), payment=(), usb=()' };
const TIPE = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', css: 'text/css; charset=utf-8', json: 'application/json', txt: 'text/plain; charset=utf-8', svg: 'image/svg+xml',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', ico: 'image/x-icon', wasm: 'application/wasm', onnx: 'application/octet-stream', woff2: 'font/woff2', pdf: 'application/pdf',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
const MAMPAT = new Set(['html', 'js', 'mjs', 'css', 'json', 'txt', 'svg', 'wasm']);

/* ---------- bantuan ---------- */
const sha = s => crypto.createHash('sha256').update(s).digest('hex');
const acak = n => crypto.randomBytes(n).toString('base64url');
const hashSandi = (pw, garam) => crypto.scryptSync(String(pw), garam, 64, { N: 16384, r: 8, p: 1 });
const GARAM_SEMU = crypto.randomBytes(16);
class Galat extends Error { constructor(status, code, pesan) { super(pesan || code); this.status = status; this.code = code; } }
const tolak = () => new Galat(403, 'permission-denied', 'tidak diizinkan');
const salah = t => new Galat(400, 'invalid-argument', t);
const ID_OK = /^[A-Za-z0-9_.-]{1,120}$/, KOL_OK = /^[a-z]+(_[a-z0-9]+)?$/;
const https_ = q => !!q.socket.encrypted || (K.proxy && String(q.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https');
const ipDari = q => (K.proxy && String(q.headers['x-forwarded-for'] || '').split(',')[0].trim()) || q.socket.remoteAddress || '?';
function kirim(res, status, obj, extra) { // jawaban JSON; yang besar dikirim termampat (gzip)
  let b = Buffer.from(JSON.stringify(obj)); const h = { ...AMAN, 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...(extra || {}) };
  if (b.length > 1024 && /\bgzip\b/.test((res.req && res.req.headers['accept-encoding']) || '')) { b = zlib.gzipSync(b, { level: 6 }); h['Content-Encoding'] = 'gzip'; h.Vary = 'Accept-Encoding'; }
  res.writeHead(status, { ...h, 'Content-Length': b.length }); res.end(b); }
function badan(q, maks) { // kiriman yang melebihi batas ditolak 413; sisanya dibuang tanpa disimpan, dan sambungan diputus bila terus mengalir
  return new Promise((ok, no) => { const c = []; let n = 0, lebih = false; q.on('data', d => { n += d.length; if (lebih) { if (n > maks * 8) q.destroy(); return; } if (n > maks) { lebih = true; c.length = 0; no(new Galat(413, 'invalid-argument', 'terlalu besar')); } else c.push(d); }); q.on('end', () => { if (!lebih) ok(Buffer.concat(c)); }); q.on('error', no); }); }
async function badanJson(q) { if (!/^application\/json/.test(q.headers['content-type'] || '')) throw salah('harus JSON'); const b = await badan(q, 2 * 1024 * 1024); try { const o = JSON.parse(b.toString('utf8') || '{}'); if (!o || typeof o !== 'object') throw 0; return o; } catch (e) { throw salah('JSON tidak sah'); } }

/* ---------- pembatas laju & kunci setelah gagal berulang ---------- */
const laju = new Map(); // ip -> [jumlah, mulai]
function batasi(q, maks = 60) { const ip = ipDari(q), n = Date.now(), r = laju.get(ip); if (!r || n - r[1] > 60000) { laju.set(ip, [1, n]); return; } if (++r[0] > maks) throw new Galat(429, 'too-many-requests', 'terlalu banyak permintaan'); }
const gagal = new Map(); // id akun -> { n, sampai }
const terkunci = id => { const f = gagal.get(id); return !!f && f.sampai > Date.now(); };
function catatGagal(id) { const f = gagal.get(id) || { n: 0, sampai: 0 }; f.n++; if (f.n >= 5) f.sampai = Date.now() + Math.min(300, 30 * 2 ** (f.n - 5)) * 1000; gagal.set(id, f); }
setInterval(() => { const n = Date.now(); for (const [k, v] of laju) if (n - v[1] > 60000) laju.delete(k); for (const [k, v] of gagal) if (v.sampai < n - 3600000 && v.n < 5 || v.sampai < n - 86400000) gagal.delete(k); P.sesiBersih(n - 12 * 3600000, n - 30 * 86400000); }, 60000).unref();

/* ---------- sesi (kuki HttpOnly; yang disimpan hanya sidik token) ---------- */
const KUKI = 'gs_sesi';
const tokenDari = q => { const m = new RegExp('(?:^|;\\s*)' + KUKI + '=([A-Za-z0-9_-]{20,})').exec(q.headers.cookie || ''); return m ? m[1] : null; };
const kuki = (q, token, ingat) => `${KUKI}=${token}; Path=/; HttpOnly; SameSite=Strict${https_(q) ? '; Secure' : ''}${token ? (ingat ? '; Max-Age=2592000' : '') : '; Max-Age=0'}`;
/** konteks permintaan: null bila tidak login / sesi tidak berlaku (password direset, akun nonaktif, kedaluwarsa) */
function konteks(q) {
  const t = tokenDari(q); if (!t) return null; const th = sha(t), s = P.sesi(th); if (!s) return null;
  const n = Date.now(), a = P.akun(s.op);
  if (!a || a.gen !== s.gen || (s.ingat ? n - s.sandi_pada > 30 * 86400000 : n - s.terakhir > 12 * 3600000)) { P.sesiHapus(th); return null; }
  if (n - s.terakhir > 60000) P.sesiSentuh(th);
  return { th, op: s.op, saya: P.ambil('operators', s.op), wajibGanti: !!a.wajib_ganti, sandiPada: s.sandi_pada, uid: s.op + '.' + a.gen };
}
const asalSah = q => { const o = q.headers.origin; if (!o) return true; try { return new URL(o).host === q.headers.host; } catch (e) { return false; } }; // tolak kiriman dari situs lain

/* ---------- pemberitahuan perubahan (Server-Sent Events): hanya nama koleksi & id, bukan isi ---------- */
const arus = new Set();
function siar(kol, id) { const s = `data: ${JSON.stringify({ k: kol, i: id })}\n\n`; for (const a of arus) a.res.write(s); }
function putusArus(op) { for (const a of [...arus]) if (a.op === op) { a.res.end(); arus.delete(a); } }
setInterval(() => { for (const a of arus) a.res.write('event: hidup\ndata: 1\n\n'); }, 20000).unref(); // denyut: tanda saluran masih mengalir (dipakai browser untuk mendeteksi proxy yang menahan)

/* ---------- data ---------- */
function tulisDok(k, kol, id, susun) { // susun(lama) -> isi baru; aturan diperiksa terhadap isi baru & lama
  if (!KOL_OK.test(kol) || !ID_OK.test(id)) throw salah('nama tidak sah');
  return P.transaksi(() => { const lama = P.ambil(kol, id), baru = susun(lama); if (!baru || typeof baru !== 'object' || Array.isArray(baru)) throw salah('isi tidak sah');
    if (!boleh(k, P, lama ? 'ubah' : 'buat', kol, id, baru, lama)) throw tolak(); P.tulis(kol, id, baru); return baru; });
}
/** tandai bulan yang jumlah foto latihannya perlu dihitung ulang ('*' = semua bulan) */
function aipKotor(kol, id, data) {
  if (/^records(_|$)/.test(kol)) { const b = data && typeof data.month === 'string' ? data.month : null, d = /_(\d{4})(\d{2})$/.exec(id); aip.bulanKotor.add(b || (d ? d[1] + '-' + d[2] : '*')); }
  else if (/^signoffs(_|$)/.test(kol)) aip.bulanKotor.add(/^\d{4}-\d{2}/.test(id) ? String(id).slice(0, 7) : '*');
  else if (kol === 'config' && /^rooms/.test(id)) aip.bulanKotor.add('*');
}
function setelahTulis(kol, id, baru) { siar(kol, id); aipKotor(kol, id, baru); if (kol === 'operators' && baru && baru.active === false) { P.sesiHapusOp(id); putusArus(id); } }

/* ---------- AI pemeriksa: latihan & ujian otomatis, dipakai setelah disetujui admin ---------- */
const AIP = { jadwal: { tanggal: 1, jam: 2 }, minLatih: BAWAAN.minLatih, minUji: BAWAAN.minUji, maksContoh: BAWAAN.maksContoh, mati: false, ...(K.aiPemeriksa || {}) };
const aip = { berjalan: false, mulai: null, kemajuan: [], bulan: new Map(), bulanKotor: new Set(['*']), bulanPada: 0, hitung: null };
const wib = (t = Date.now()) => new Date(t + 7 * 3600000).toISOString(); // jam Indonesia Barat untuk nama versi & log
const kanon = v => v === null || v === undefined ? 'null' : typeof v !== 'object' ? JSON.stringify(v) : Array.isArray(v) ? '[' + v.map(kanon).join(',') + ']' : '{' + Object.keys(v).sort().map(x => JSON.stringify(x) + ':' + kanon(v[x])).join(',') + '}';
function logServer(depts, by, act, obj, det) { // jejak audit dari server; segel (h) sama dengan cara aplikasi, sehingga lolos pemeriksaan segel
  const d = new Date(), w = wib(d.getTime()); for (const dept of new Set(depts)) { const ev = { id: d.toISOString().replace(/\D/g, '') + '_' + crypto.randomBytes(2).toString('hex'), t: d.toISOString(), day: w.slice(0, 10), month: w.slice(0, 7), by, act, obj, det };
    ev.h = sha(kanon([ev.t, ev.by, ev.act, ev.obj, ev.det])); const kol = dept === 'prod' ? 'audit' : 'audit_' + dept; P.tulis(kol, ev.id, ev); siar(kol, ev.id); } }
/* batas ruang foto: kuota (konfig kuotaFotoGB) dan sisa disk minimal (cadanganDiskMB). Bila penuh, unggah ditolak dengan pesan jelas — data catatan tetap bisa disimpan. */
let fotoTotal = null; // total ukuran foto (dihitung ulang dari basis data tiap 10 menit, ditambah tiap unggahan)
const diskBebas = () => { try { const st = fs.statfsSync(K.data); return Number(st.bavail) * Number(st.bsize); } catch { return null; } };
function cekRuangFoto(n) {
  if (!fotoTotal || Date.now() - fotoTotal.pada > 10 * 60000) fotoTotal = { bytes: P.fotoRingkas().bytes, pada: Date.now() };
  if (fotoTotal.bytes + n > K.kuotaFotoGB * 1024 ** 3) throw new Galat(507, 'kuota-penuh', 'ruang foto di server sudah penuh (kuota ' + K.kuotaFotoGB + ' GB) — hubungi admin/IT');
  const d = diskBebas(); if (d != null && d - n < K.cadanganDiskMB * 1024 ** 2) throw new Galat(507, 'disk-penuh', 'disk server hampir penuh — hubungi admin/IT');
}
const SISTEM = { id: 'sistem', name: 'Sistem (otomatis)', role: null };
const deptSemua = () => P.koleksiAwalan('records').map(k => k === 'records' ? 'prod' : k.slice(8));
const aipVersi = () => P.daftar('aipemeriksa').map(r => r.data).sort((a, b) => (a.versi < b.versi ? 1 : -1));
/** jumlah foto latihan semua departemen (untuk halaman Alat). Sejak v149 dihitung PER BULAN dan disimpan di memori: yang
    dihitung ulang hanya bulan yang catatan/tanda tangannya berubah (semua bulan paling lambat tiap 6 jam). Penghitungan berjalan
    sebulan demi sebulan dan memberi giliran ke permintaan lain di antaranya, jadi server tidak tertahan walau data sudah bertahun-tahun. */
async function aipRingkas() {
  if (aip.hitung) return aip.hitung;
  aip.hitung = (async () => {
    await null; // jalan setelah aip.hitung terisi (agar 'finally' di bawah benar-benar mengosongkannya)
    try {
      if (Date.now() - aip.bulanPada > 6 * 3600000) aip.bulanKotor.add('*');
      const kotor = aip.bulanKotor; aip.bulanKotor = new Set(); if (kotor.has('*')) { aip.bulan.clear(); aip.bulanPada = Date.now(); } else for (const b of kotor) aip.bulan.delete(b);
      const ada = daftarBulan(P); for (const b of [...aip.bulan.keys()]) if (!ada.includes(b)) aip.bulan.delete(b);
      for (const b of ada) if (!aip.bulan.has(b)) { aip.bulan.set(b, ringkasBulan(P, b)); await new Promise(r => setImmediate(r)); }
      const t = Object.fromEntries(Object.keys(SALURAN).map(ch => [ch, { total: 0, terverifikasi: 0 }]));
      for (const r of aip.bulan.values()) for (const ch in r) if (t[ch]) { t[ch].total += r[ch].total; t[ch].terverifikasi += r[ch].terverifikasi; }
      return t;
    } catch (e) { aip.bulanKotor.add('*'); throw e; } finally { aip.hitung = null; }
  })();
  return aip.hitung;
}
function aipLatih(sumber, oleh) { // jalankan latihan di thread terpisah; hasilnya disimpan sebagai versi baru
  if (aip.berjalan) return false; aip.berjalan = true; aip.mulai = Date.now(); aip.kemajuan = [];
  const versi = wib().slice(0, 16).replace(/[-:]/g, '').replace('T', '-'), id = P.ambil('aipemeriksa', versi) ? versi + '-' + crypto.randomBytes(2).toString('hex') : versi;
  // penanda "latihan sedang berjalan": bila server berhenti di tengah latihan, saat menyala lagi hal ini dicatat di Log aktivitas
  P.metaTulis('aip_jalan', JSON.stringify({ id, sumber, bulan: wib().slice(0, 7), mulai: new Date().toISOString(), oleh: oleh || null }));
  // v149: thread latihan mengumpulkan foto latihan sendiri (hanya-baca, sebulan demi sebulan) → thread utama tidak tertahan;
  // memorinya dibatasi (aiPemeriksa.memoriMB, bawaan 768) dan dilepas lagi setelah selesai
  let tuntas = false;
  const w = new Worker(new URL('./ai-pemeriksa-pekerja.mjs', import.meta.url), { workerData: { dir: P.dir, opsi: { minLatih: AIP.minLatih, minUji: AIP.minUji, maksContoh: AIP.maksContoh } }, resourceLimits: { maxOldGenerationSizeMb: Math.max(256, +AIP.memoriMB || 768) } });
  const gagal = alasan => { aip.berjalan = false; P.metaTulis('aip_jalan', ''); console.error(new Date().toISOString(), 'latihan AI pemeriksa gagal', alasan); logServer(deptSemua().concat('prod'), oleh || SISTEM, 'ai.latih', { k: 'ai', id, label: 'AI pemeriksa ' + id }, { sumber, hasil: 'gagal: ' + String(alasan).slice(0, 200) }); };
  const selesai = hasil => { tuntas = true; aip.berjalan = false; P.metaTulis('aip_jalan', '');
    const sal = {}, lulus = []; for (const [ch, r] of Object.entries(hasil)) { const { bobot, ...ringkas } = r; sal[ch] = ringkas; if (r.putusan === 'lulus' && bobot) { P.tulis('aipemeriksabobot', id + '_' + ch, { versi: id, ch, lapis: bobot }); lulus.push(ch); } }
    // jenis alat yang dipakai versi aktif tetapi tidak lulus kali ini: model versi aktif ikut dibawa (tidak hilang saat versi baru disetujui)
    const aktifId = P.meta('aip_aktif'), aktif = aktifId && P.ambil('aipemeriksa', aktifId), dibawaDari = {};
    for (const { ch, dari } of rencanaBawa(hasil, aktif).dibawa) { const bt = P.ambil('aipemeriksabobot', aktif.versi + '_' + ch); if (!bt || !aktif.saluran || !aktif.saluran[ch]) continue;
      P.tulis('aipemeriksabobot', id + '_' + ch, { versi: id, ch, lapis: bt.lapis, dibawaDari: dari }); sal[ch] = { ...aktif.saluran[ch], dibawa: dari, hasilKiniPutusan: hasil[ch] ? hasil[ch].putusan : 'dilewati', hasilKiniAlasan: hasil[ch] ? hasil[ch].alasan || '' : 'tidak ada foto latihan' }; lulus.push(ch); dibawaDari[ch] = dari; }
    if (lulus.length) for (const v of aipVersi()) if (v.status === 'menunggu') P.tulis('aipemeriksa', v.versi, { ...v, status: 'kedaluwarsa', catatan: 'digantikan hasil latihan ' + id });
    const doc = { versi: id, dibuat: new Date().toISOString(), sumber, oleh: oleh || null, status: lulus.length ? 'menunggu' : 'tidak lulus', lulus, ...(Object.keys(dibawaDari).length ? { dibawaDari } : {}), saluran: sal, detik: Math.round((Date.now() - aip.mulai) / 1000) };
    P.tulis('aipemeriksa', id, doc); siar('aipemeriksa', id);
    logServer(deptSemua().concat('prod'), oleh || SISTEM, 'ai.latih', { k: 'ai', id, label: 'AI pemeriksa ' + id }, { sumber, hasil: lulus.length ? 'lulus ujian: ' + lulus.map(c => SALURAN[c].label).join(', ') + ' (menunggu persetujuan)' : 'tidak ada yang lulus ujian',
      ...Object.fromEntries(Object.entries(sal).map(([ch, r]) => [ch, r.putusan + (r.metrik ? ` · benar ${Math.round(r.metrik.pemeriksaBenar * 100)}% · ${r.uji} foto ujian` : '') + ` · ${r.alasan}`])) }); };
  w.on('message', m => { if (m.jenis === 'kemajuan') aip.kemajuan.push(m.ch); else if (m.jenis === 'selesai') selesai(m.hasil); });
  w.on('error', e => { if (aip.berjalan) gagal(e && e.code === 'ERR_WORKER_OUT_OF_MEMORY' ? 'memori latihan melebihi batas (aiPemeriksa.memoriMB)' : (e && e.message) || e); });
  w.on('exit', code => { if (aip.berjalan && !tuntas) gagal('thread latihan berhenti tanpa hasil (kode ' + code + ')'); });
  return true;
}
// Latihan yang terputus karena server berhenti (listrik padam, dinyalakan ulang): dicatat di Log aktivitas. Latihan terjadwal
// diulang SEKALI pada pengecekan jadwal berikutnya; bila terputus lagi, tidak diulang otomatis (agar tidak berulang tanpa henti).
(() => {
  let j = null; try { j = JSON.parse(P.meta('aip_jalan') || 'null'); } catch (e) {} if (!j || !j.id) return;
  P.metaTulis('aip_jalan', ''); const n = +(P.meta('aip_putus_' + j.bulan) || 0) + 1; P.metaTulis('aip_putus_' + j.bulan, n);
  const ulang = j.sumber === 'jadwal' && n <= 1; if (ulang && P.meta('aip_bulan') === j.bulan) P.metaTulis('aip_bulan', '');
  logServer(deptSemua().concat('prod'), j.oleh || SISTEM, 'ai.latih', { k: 'ai', id: j.id, label: 'AI pemeriksa ' + j.id }, { sumber: j.sumber,
    hasil: 'terputus: server berhenti saat latihan berjalan (mulai ' + j.mulai + ')' + (ulang ? '; diulang otomatis pada pengecekan jadwal berikutnya' : '; tidak diulang otomatis, super admin/IT dapat memanggil POST api/ai-pemeriksa/latih') });
})();
// jadwal: setiap bulan pada tanggal & jam (WIB) di konfig.json → aiPemeriksa.jadwal; sekali per bulan
if (!AIP.mati) setInterval(() => { const w = wib(), bln = w.slice(0, 7);
  if (waktunyaLatih(w, AIP.jadwal, P.meta('aip_bulan')) && !aip.berjalan) { /* bila server mati di tanggal jadwal, menyusul hari berikutnya */ P.metaTulis('aip_bulan', bln); try { aipLatih('jadwal'); } catch (e) { console.error('latihan terjadwal gagal dimulai', e); } } }, 5 * 60000).unref();

/* ---------- foto bukti: keutuhan & kapasitas selama masa simpan (v149) ---------- */
// Setiap foto punya sidik SHA-256 (dicatat saat diunggah). Sebulan sekali server membaca ulang SEMUA foto dan mencocokkannya:
// foto yang hilang atau berubah dilaporkan di Log aktivitas dan di halaman Alat. Foto dari sebelum v149 diberi sidik pada pemeriksaan
// pertama (ukurannya tetap dicocokkan). Pemeriksaan hanya membaca berkas; tidak ada foto yang diubah atau dihapus.
const fotoCek = { berjalan: false, kemajuan: 0, mulai: null };
async function periksaFoto(sumber, oleh) {
  if (fotoCek.berjalan) return null; fotoCek.berjalan = true; fotoCek.kemajuan = 0; fotoCek.mulai = new Date().toISOString();
  const h = { diperiksa: 0, utuh: 0, sidikBaru: 0, nHilang: 0, nBerubah: 0, hilang: [], berubah: [] };
  try {
    for (let setelah = ''; ;) { const hal = P.fotoHalaman(setelah, 200); if (!hal.length) break;
      for (const f of hal) { setelah = f.id; h.diperiksa++; fotoCek.kemajuan = h.diperiksa; let buf = null;
        try { buf = await fs.promises.readFile(P.fotoBerkas(f.id)); } catch (e) {}
        if (!buf) { h.nHilang++; if (h.hilang.length < 50) h.hilang.push(f.id); continue; }
        const s = sidikIsi(buf), cocok = buf.length === f.ukuran && (!f.sidik || f.sidik === s);
        if (!cocok) { h.nBerubah++; if (h.berubah.length < 50) h.berubah.push(f.id); continue; }
        if (!f.sidik) { P.fotoSidikTulis(f.id, s); h.sidikBaru++; } h.utuh++; }
      await new Promise(r => setImmediate(r)); }
    const hasil = { ...h, ok: !h.nHilang && !h.nBerubah, sumber, mulai: fotoCek.mulai, selesai: new Date().toISOString() };
    P.metaTulis('foto_periksa', JSON.stringify(hasil));
    logServer(deptSemua().concat('prod'), oleh || SISTEM, hasil.ok ? 'foto.periksa' : 'foto.bermasalah', { k: 'foto', id: hasil.selesai.slice(0, 10), label: 'Keutuhan foto bukti' }, { sumber,
      hasil: hasil.ok ? `utuh: ${h.diperiksa} foto diperiksa, semuanya ada dan cocok dengan sidiknya` : `BERMASALAH: ${h.nHilang} foto hilang, ${h.nBerubah} foto berubah, dari ${h.diperiksa} foto — pulihkan dari cadangan (dok/04)`,
      ...(h.sidikBaru ? { sidikBaru: `${h.sidikBaru} foto lama diberi sidik` } : {}), ...(h.nHilang ? { hilang: h.hilang.slice(0, 10).join(', ') } : {}), ...(h.nBerubah ? { berubah: h.berubah.slice(0, 10).join(', ') } : {}) });
    if (!hasil.ok) console.error(new Date().toISOString(), 'PEMERIKSAAN FOTO: ada foto hilang/berubah', JSON.stringify({ hilang: h.hilang, berubah: h.berubah }));
    return hasil;
  } catch (e) { console.error(new Date().toISOString(), 'pemeriksaan keutuhan foto gagal', e); return null; } finally { fotoCek.berjalan = false; }
}
if (!PERIKSA.mati) {
  setInterval(() => { const w = wib(); if (waktunyaLatih(w, PERIKSA.jadwal, P.meta('foto_bulan')) && !fotoCek.berjalan) { P.metaTulis('foto_bulan', w.slice(0, 7)); periksaFoto('jadwal'); } }, 5 * 60000).unref();
  // pemasangan/pembaruan pertama: foto lama segera diberi sidik (10 menit setelah server menyala), tidak menunggu jadwal bulanan
  if (!P.meta('foto_periksa') && P.fotoRingkas().files) setTimeout(() => { if (!P.meta('foto_periksa')) periksaFoto('awal'); }, 10 * 60000).unref();
}
/** ringkasan masa simpan untuk halaman Alat: masa simpan, foto tertua, laju pertambahan, cukup-tidaknya kuota, hasil pemeriksaan terakhir */
function ringkasSimpan(bytes) {
  const pb = P.fotoPerBulan(), d = new Date(), kini = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`, maks = K.kuotaFotoGB * 1024 ** 3;
  const lengkap = pb.filter(x => x.ym < kini).slice(-3), perBulan = lengkap.length ? Math.round(lengkap.reduce((s, x) => s + x.bytes, 0) / lengkap.length) : null;
  const butuh = perBulan != null ? perBulan * 12 * RETENSI : null, sisaBulan = perBulan ? Math.floor((maks - bytes) / perBulan) : null;
  let periksa = null; try { periksa = JSON.parse(P.meta('foto_periksa') || 'null'); } catch (e) {}
  return { tahun: RETENSI, tertua: pb.length ? pb[0].ym : null, perBulan, butuh, cukup: butuh != null ? butuh <= maks : null, sisaBulan,
    periksa: periksa ? { ok: periksa.ok, selesai: periksa.selesai, diperiksa: periksa.diperiksa, nHilang: periksa.nHilang, nBerubah: periksa.nBerubah } : null, periksaBerjalan: fotoCek.berjalan ? fotoCek.kemajuan : null,
    jadwal: PERIKSA.mati ? null : PERIKSA.jadwal };
}

/* ---------- rute API ---------- */
async function api(q, res, url) {
  const bagian = url.pathname.split('/').slice(2).map(decodeURIComponent), [a, b, c, d] = bagian, m = q.method;
  if (m !== 'GET' && m !== 'HEAD' && !asalSah(q)) throw tolak();
  const k = konteks(q);

  if (a === 'status' && m === 'GET') return kirim(res, 200, { boot: P.meta('boot') === '1', waktu: Date.now(), versi: VERSI });

  // --- akun ---
  if (a === 'awal' && m === 'POST') { // akun pertama (menjadi admin), hanya selama aplikasi masih kosong
    batasi(q, 20); const o = await badanJson(q);
    if (!/^o[A-Za-z0-9]{6,30}$/.test(o.opId || '') || typeof o.pw !== 'string' || o.pw.length < 6 || !o.opDoc || typeof o.opDoc.name !== 'string' || !o.opDoc.name.trim() || o.opDoc.name.length > 80) throw salah('data akun tidak lengkap');
    const kunci = (Array.isArray(o.keys) ? o.keys : []).filter(x => typeof x === 'string' && /^[nk]:.{1,100}$/.test(x));
    P.transaksi(() => { if (P.meta('boot') === '1') throw tolak(); const g = crypto.randomBytes(16);
      P.tulis('operators', o.opId, { name: o.opDoc.name.trim(), empNo: '', dkey: typeof o.opDoc.dkey === 'string' ? o.opDoc.dkey : 'prod', active: true, parafV: 0, admin: true, createdAt: new Date().toISOString() });
      P.akunTulis(o.opId, g, hashSandi(o.pw, g), acak(6), false); for (const x of kunci) P.kunciTulis(x, o.opId); P.metaTulis('boot', '1'); });
    siar('operators', o.opId); return kirim(res, 200, { ok: true });
  }
  if (a === 'cari' && m === 'POST') { // nama/NIK -> id akun. Kunci yang tidak dikenal mendapat id samaran yang tetap, supaya dari luar tidak bisa dibedakan
    batasi(q); const o = await badanJson(q), keys = (Array.isArray(o.keys) ? o.keys : []).filter(x => typeof x === 'string' && x.length < 120 && !/^[nk]:$/.test(x)).slice(0, 4);
    for (const x of keys) { const op = P.kunci(x); if (op) return kirim(res, 200, { op }); }
    return kirim(res, 200, keys.length ? { op: 'o' + BigInt('0x' + crypto.createHmac('sha256', RAHASIA).update(keys[0]).digest('hex').slice(0, 16)).toString(36).padStart(8, '0').slice(0, 8) } : { op: null });
  }
  if (a === 'masuk' && m === 'POST') {
    batasi(q); const o = await badanJson(q), op = String(o.op || '');
    if (terkunci(op)) throw new Galat(429, 'too-many-requests');
    const ak = P.akun(op), od = ak && P.ambil('operators', op), hit = hashSandi(o.pw || '', ak ? ak.garam : GARAM_SEMU);
    if (!ak || !od || od.active === false || !crypto.timingSafeEqual(hit, Buffer.from(ak.sandi))) { catatGagal(op); throw new Galat(401, 'wrong-password'); }
    gagal.delete(op); const t = acak(32); P.sesiBaru(sha(t), op, ak.gen, !!o.ingat);
    return kirim(res, 200, { ok: true, op, uid: op + '.' + ak.gen, mustChange: !!ak.wajib_ganti, authAt: Date.now() }, { 'Set-Cookie': kuki(q, t, !!o.ingat) });
  }
  if (a === 'keluar' && m === 'POST') { if (k) P.sesiHapus(k.th); return kirim(res, 200, { ok: true }, { 'Set-Cookie': kuki(q, '', false) }); }
  if (a === 'saya' && m === 'GET') return kirim(res, 200, k ? { op: k.op, uid: k.uid, mustChange: k.wajibGanti, authAt: k.sandiPada } : { op: null });
  if (a === 'ulang' && m === 'POST') { // periksa password lagi (tanda tangan, ganti password)
    if (!k) throw new Galat(401, 'unauthenticated'); const o = await badanJson(q); if (terkunci(k.op)) throw new Galat(429, 'too-many-requests');
    const ak = P.akun(k.op); if (!crypto.timingSafeEqual(hashSandi(o.pw || '', ak.garam), Buffer.from(ak.sandi))) { catatGagal(k.op); return kirim(res, 200, { ok: false }); }
    gagal.delete(k.op); P.sesiSandi(k.th); return kirim(res, 200, { ok: true });
  }
  if (a === 'ganti-password' && m === 'POST') { // pengguna sendiri; password baru saja dimasukkan (login atau /ulang)
    if (!k || !sah(k)) throw new Galat(401, 'unauthenticated'); if (!baruSaja(k)) throw new Galat(403, 'requires-recent-login');
    const o = await badanJson(q); if (typeof o.baru !== 'string' || o.baru.length < 6 || o.baru.length > 200) throw salah('password minimal 6 karakter');
    const ak = P.akun(k.op), g = crypto.randomBytes(16); P.akunTulis(k.op, g, hashSandi(o.baru, g), ak.gen, false); P.sesiHapusOp(k.op, k.th); return kirim(res, 200, { ok: true });
  }
  if (a === 'akun' && m === 'POST') { // admin: buat/reset akun login (password sementara). Sesi lama akun itu langsung tidak berlaku
    const o = await badanJson(q), op = String(o.op || ''); if (!k || !/^o[A-Za-z0-9]{6,30}$/.test(op) || !bolehKelola(k, P, op)) throw tolak();
    if (typeof o.pw !== 'string' || o.pw.length < 6 || o.pw.length > 200) throw salah('password minimal 6 karakter');
    const g = crypto.randomBytes(16), gen = acak(6); P.akunTulis(op, g, hashSandi(o.pw, g), gen, !!o.mustChange); P.sesiHapusOp(op); putusArus(op); gagal.delete(op);
    return kirim(res, 200, { ok: true, uid: op + '.' + gen });
  }
  if (a === 'akun' && m === 'GET' && b) { // keadaan akun: milik sendiri atau oleh admin
    if (!k || !sah(k) || (k.op !== b && !admin(k))) throw tolak(); const ak = P.akun(b);
    return kirim(res, 200, ak ? { ada: true, uid: b + '.' + ak.gen, gen: ak.gen, mustChange: !!ak.wajib_ganti, changedAt: ak.diubah } : { ada: false });
  }
  if (a === 'kunci' && m === 'POST') { // admin: nama & NIK yang bisa dipakai login akun ini
    const o = await badanJson(q), op = String(o.op || ''); if (!k || !bolehKelola(k, P, op)) throw tolak(); const okK = x => typeof x === 'string' && /^[nk]:.{1,100}$/.test(x);
    P.transaksi(() => { for (const x of (o.lama || []).filter(okK)) P.kunciHapus(x, op); for (const x of [o.nama, o.nik].filter(okK)) P.kunciTulis(x, op); }); return kirim(res, 200, { ok: true });
  }

  // --- AI pemeriksa ---
  if (a === 'ai-pemeriksa') {
    if (!sah(k)) throw k ? tolak() : new Galat(401, 'unauthenticated');
    if (b === 'aktif' && m === 'GET') { const id = P.meta('aip_aktif'), v = id && P.ambil('aipemeriksa', id); if (!v || v.status !== 'aktif') return kirim(res, 200, { versi: null });
      const sal = {}; for (const ch of v.lulus || []) { const bt = P.ambil('aipemeriksabobot', id + '_' + ch), r = v.saluran[ch]; if (bt && r) sal[ch] = { min: SALURAN[ch].min, max: SALURAN[ch].max, tol: r.tol, mode: r.mode, olah: r.olah || SALURAN[ch].olah || 'kotak', lapis: bt.lapis }; }
      return kirim(res, 200, { versi: id, saluran: sal }); }
    if (b === 'status' && m === 'GET') return kirim(res, 200, { tersedia: true, berjalan: aip.berjalan, mulai: aip.mulai, kemajuan: aip.kemajuan, aktif: P.meta('aip_aktif') || null, versi: aipVersi().slice(0, 12),
      jumlah: await aipRingkas(), saluran: Object.fromEntries(Object.entries(SALURAN).map(([ch, x]) => [ch, x.label])), jadwal: AIP.mati ? null : AIP.jadwal, minLatih: AIP.minLatih, kelola: superAdmin(k, P) });
    if (m !== 'POST') throw tolak();
    if (!superAdmin(k, P)) throw new Galat(403, 'super-only', 'hanya super admin: AI pemeriksa berlaku untuk semua departemen');
    const by = { id: k.op, name: (k.saya && k.saya.name) || '', role: (k.saya && k.saya.role) || 'operator' }, dept = (k.saya && k.saya.dkey) || 'prod';
    if (b === 'latih') { if (!aipLatih('manual', by)) throw new Galat(409, 'busy', 'latihan sedang berjalan'); return kirim(res, 200, { ok: true }); }
    if (!baruSaja(k)) throw new Galat(403, 'requires-recent-login');
    const o = await badanJson(q), id = String(o.versi || '');
    if (b === 'setujui' || b === 'tolak') { const v = ID_OK.test(id) && P.ambil('aipemeriksa', id); if (!v || v.status !== 'menunggu') throw salah('versi tidak menunggu persetujuan');
      if (b === 'tolak') { P.tulis('aipemeriksa', id, { ...v, status: 'ditolak', ditolak: { ...by, pada: new Date().toISOString() } }); logServer([dept, 'prod'], by, 'ai.tolak', { k: 'ai', id, label: 'AI pemeriksa ' + id }, {}); siar('aipemeriksa', id); return kirim(res, 200, { ok: true }); }
      P.transaksi(() => { const lama = P.meta('aip_aktif'), lv = lama && P.ambil('aipemeriksa', lama); if (lv && lv.status === 'aktif') P.tulis('aipemeriksa', lama, { ...lv, status: 'diganti', digantiPada: new Date().toISOString() });
        P.tulis('aipemeriksa', id, { ...v, status: 'aktif', disetujui: { ...by, pada: new Date().toISOString() }, sebelumnya: lama || null }); P.metaTulis('aip_aktif', id); });
      logServer([dept, 'prod'], by, 'ai.setujui', { k: 'ai', id, label: 'AI pemeriksa ' + id }, { dipakai: (v.lulus || []).map(c => SALURAN[c].label).join(', ') }); siar('aipemeriksa', id); return kirim(res, 200, { ok: true }); }
    if (b === 'kembalikan') { let ke = null; P.transaksi(() => { const kini = P.meta('aip_aktif'), kv = kini && P.ambil('aipemeriksa', kini); if (!kv || kv.status !== 'aktif') throw salah('tidak ada AI pemeriksa yang dipakai');
        P.tulis('aipemeriksa', kini, { ...kv, status: 'dikembalikan', dikembalikan: { ...by, pada: new Date().toISOString() } });
        const pv = kv.sebelumnya && P.ambil('aipemeriksa', kv.sebelumnya); if (pv && pv.status === 'diganti') { P.tulis('aipemeriksa', pv.versi, { ...pv, status: 'aktif' }); P.metaTulis('aip_aktif', pv.versi); ke = pv.versi; } else P.metaTulis('aip_aktif', ''); });
      logServer([dept, 'prod'], by, 'ai.kembalikan', { k: 'ai', id: ke || '-', label: ke ? 'AI pemeriksa ' + ke : 'tanpa AI pemeriksa' }, { ke: ke || 'tidak memakai AI pemeriksa' }); siar('aipemeriksa', ke || '-'); return kirim(res, 200, { ok: true, aktif: ke }); }
    throw new Galat(404, 'not-found');
  }

  // --- foto bukti ---
  if (a === 'foto' && m === 'POST') {
    if (!bolehFoto.unggah(k)) throw tolak(); const tipe = String(q.headers['content-type'] || '').split(';')[0], eks = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[tipe]; if (!eks) throw salah('jenis foto tidak didukung');
    const buf = await badan(q, 700 * 1024); if (!buf.length) throw salah('foto kosong');
    cekRuangFoto(buf.length);
    const dt = new Date(), id = `${dt.getFullYear()}${String(dt.getMonth() + 1).padStart(2, '0')}_${Date.now().toString(36)}${crypto.randomBytes(4).toString('hex')}.${eks}`;
    P.fotoBaru(id, tipe, buf, k.op); if (fotoTotal) fotoTotal.bytes += buf.length; return kirim(res, 200, { id: 'foto/' + id });
  }
  if (a === 'foto' && m === 'GET' && b) {
    if (!bolehFoto.lihat(k)) throw tolak(); if (!/^\d{6}_[a-z0-9]+\.(jpg|png|webp)$/.test(b)) throw salah('id foto'); const f = P.foto(b); if (!f) throw new Galat(404, 'not-found');
    res.writeHead(200, { ...AMAN, 'Content-Type': f.tipe, 'Content-Length': f.ukuran, 'Cache-Control': 'private, max-age=31536000, immutable' }); return fs.createReadStream(f.berkas).pipe(res);
  }
  if (a === 'foto-ringkas' && m === 'GET') { if (!sah(k)) throw tolak(); const r = P.fotoRingkas(), d = diskBebas(); fotoTotal = { bytes: r.bytes, pada: Date.now() }; return kirim(res, 200, { ...r, maxBytes: K.kuotaFotoGB * 1024 ** 3, ...(d != null ? { diskBebas: d } : {}), simpan: ringkasSimpan(r.bytes) }); }
  if (a === 'foto-periksa' && m === 'POST') { // pemeriksaan keutuhan di luar jadwal (super admin); hasilnya di foto-ringkas dan Log aktivitas
    if (!superAdmin(k, P)) throw k ? new Galat(403, 'super-only', 'hanya super admin') : new Galat(401, 'unauthenticated'); if (fotoCek.berjalan) throw new Galat(409, 'busy', 'pemeriksaan sedang berjalan');
    periksaFoto('manual', { id: k.op, name: (k.saya && k.saya.name) || '', role: (k.saya && k.saya.role) || 'operator' }); return kirim(res, 200, { ok: true }); }

  // --- pemberitahuan perubahan ---
  if (a === 'arus' && m === 'GET') {
    if (!sah(k)) throw new Galat(401, 'unauthenticated');
    res.writeHead(200, { ...AMAN, 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' }); res.write('retry: 3000\n\nevent: hidup\ndata: 1\n\n');
    const x = { res, op: k.op }; arus.add(x); q.on('close', () => arus.delete(x)); return;
  }

  // --- dokumen & koleksi ---
  if (a === 'kol' && m === 'GET' && b) {
    if (!KOL_OK.test(b) || !boleh(k, P, 'baca', b, '', null, null)) throw k ? tolak() : new Galat(401, 'unauthenticated');
    let saring = []; try { saring = JSON.parse(url.searchParams.get('w') || '[]'); } catch (e) { throw salah('saringan'); }
    if (!Array.isArray(saring) || saring.some(s => !Array.isArray(s) || !/^[A-Za-z0-9_]{1,40}$/.test(s[0]) || s[1] !== '==')) throw salah('saringan');
    const bt = url.searchParams.get('n'); return kirim(res, 200, { docs: P.daftar(b, saring.map(s => [s[0], s[2]]), bt ? Math.max(0, Math.min(5000, +bt || 0)) : null) });
  }
  if (a === 'dok' && b && c) {
    if (!KOL_OK.test(b) || !ID_OK.test(c)) throw salah('nama tidak sah');
    if (m === 'GET') { if (!boleh(k, P, 'baca', b, c, null, null)) throw k ? tolak() : new Galat(401, 'unauthenticated'); const x = P.ambilV(b, c); return kirim(res, 200, x ? { ada: true, data: x.data, v: x.v } : { ada: false }); }
    if (!k) { // sebelum login hanya boleh menulis jejak audit "login gagal" (bentuk tetap; lihat aturan.mjs)
      batasi(q, 30); if (m !== 'PUT') throw new Galat(401, 'unauthenticated'); }
    if (m === 'PUT') { const o = await badanJson(q), baru = tulisDok(k, b, c, () => o); setelahTulis(b, c, baru); return kirim(res, 200, { ok: true }); }
    if (m === 'PATCH') { const o = await badanJson(q), baru = tulisDok(k, b, c, lama => { if (!lama) throw new Galat(404, 'not-found'); return { ...lama, ...o }; }); setelahTulis(b, c, baru); return kirim(res, 200, { ok: true }); }
    if (m === 'POST' && d === 'tambah') { // tambah satu item ke akhir daftar secara atomik (catatan hanya boleh bertambah)
      const o = await badanJson(q); if (!/^[A-Za-z0-9_]{1,40}$/.test(o.medan || '') || o.item === undefined) throw salah('tambah');
      const baru = tulisDok(k, b, c, lama => ({ ...(lama || {}), ...(o.dasar && typeof o.dasar === 'object' ? o.dasar : {}), [o.medan]: [...((lama && Array.isArray(lama[o.medan])) ? lama[o.medan] : []), o.item] }));
      setelahTulis(b, c, baru); return kirim(res, 200, { ok: true });
    }
    if (m === 'DELETE') { let lamaH = null; P.transaksi(() => { const lama = P.ambil(b, c); if (!boleh(k, P, 'hapus', b, c, null, lama)) throw tolak(); lamaH = lama; P.hapus(b, c); }); siar(b, c); aipKotor(b, c, lamaH); return kirim(res, 200, { ok: true }); }
  }
  throw new Galat(404, 'not-found');
}

/* ---------- berkas aplikasi ---------- */
const mampatan = new Map(); // jalur -> { tanda, buf }
function berkas(q, res, url) {
  let rel = decodeURIComponent(url.pathname); if (rel.endsWith('/')) rel += 'index.html';
  const f = path.join(PUBLIK, rel); if (!f.startsWith(PUBLIK + path.sep) || /(^|\/)\./.test(rel)) { res.writeHead(404, AMAN); return res.end(); }
  fs.stat(f, (e, st) => {
    if (e || !st.isFile()) { res.writeHead(404, { ...AMAN, 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Tidak ditemukan'); }
    const eks = f.split('.').pop().toLowerCase(), tanda = `"${st.size.toString(36)}-${Math.floor(st.mtimeMs).toString(36)}"`;
    const h = { ...AMAN, 'Content-Type': TIPE[eks] || 'application/octet-stream', 'Cache-Control': 'no-cache', ETag: tanda };
    if (q.headers['if-none-match'] === tanda) { res.writeHead(304, h); return res.end(); }
    if (q.method === 'HEAD') { res.writeHead(200, { ...h, 'Content-Length': st.size }); return res.end(); }
    if (MAMPAT.has(eks) && /\bgzip\b/.test(q.headers['accept-encoding'] || '') && st.size > 1024) {
      const c = mampatan.get(f); if (c && c.tanda === tanda) { res.writeHead(200, { ...h, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', 'Content-Length': c.buf.length }); return res.end(c.buf); }
      return fs.readFile(f, (e2, d) => { if (e2) { res.writeHead(500, AMAN); return res.end(); } zlib.gzip(d, { level: 6 }, (e3, z) => { if (e3) { res.writeHead(200, { ...h, 'Content-Length': d.length }); return res.end(d); } mampatan.set(f, { tanda, buf: z }); res.writeHead(200, { ...h, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding', 'Content-Length': z.length }); res.end(z); }); });
    }
    res.writeHead(200, { ...h, 'Content-Length': st.size }); fs.createReadStream(f).pipe(res);
  });
}

async function tangani(q, res) {
  let url; try { url = new URL(q.url, 'http://x'); } catch (e) { res.writeHead(400, AMAN); return res.end(); }
  if (https_(q)) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  if (url.pathname.startsWith('/api/')) {
    try { await api(q, res, url); } catch (e) { if (!(e instanceof Galat)) console.error(new Date().toISOString(), q.method, url.pathname, e); if (!res.headersSent) kirim(res, e.status || 500, { code: e.code || 'internal', pesan: e instanceof Galat ? e.message : 'galat server' }, e.status === 413 ? { Connection: 'close' } : null); else res.end(); }
    return;
  }
  if (q.method !== 'GET' && q.method !== 'HEAD') { res.writeHead(405, AMAN); return res.end(); }
  berkas(q, res, url);
}

const server = K.tls ? https.createServer({ cert: fs.readFileSync(path.resolve(AKAR, K.tls.cert)), key: fs.readFileSync(path.resolve(AKAR, K.tls.key)) }, tangani) : http.createServer(tangani);
server.listen(K.port, K.host, () => console.log(`CleanRoom Sense versi ${VERSI} · ${K.tls ? 'https' : 'http'}://${K.host}:${server.address().port} · data: ${P.dir}${K.tls || K.proxy ? '' : ' · PERHATIAN: tanpa HTTPS kamera HP tidak bisa dibuka (lihat dok/02)'}`));
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { for (const a of arus) a.res.end(); server.close(() => { P.tutup(); process.exit(0); }); setTimeout(() => process.exit(0), 2000).unref(); });
