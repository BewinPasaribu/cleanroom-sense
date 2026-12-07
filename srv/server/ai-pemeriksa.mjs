// CleanRoom Sense · AI pemeriksa: latihan & ujian otomatis di server (tanpa pustaka tambahan, tanpa GPU, tanpa Python).
//
// Bahan latihan: setiap catatan yang disimpan aplikasi membawa ringkasan gambar alat (1024 angka 0..255) per jenis bacaan
// di entri.latih.<foto>.ch.<saluran>.m (base64), beserta angka mesin baca utama dan status "yakin". Label = angka akhir
// yang disimpan operator. Hanya catatan yang formulir bulannya sudah ditandatangani SPV yang dipakai.
//
// Alur: kumpulkan -> bagi (data UJI = contoh terbaru, tidak pernah ikut latihan) -> latih jaringan saraf kecil
// (1024 -> 64 -> 32 -> 1) -> ujian gerbang -> simpan versi. Versi yang lulus MENUNGGU PERSETUJUAN admin sebelum dipakai.
// Berkas ini tidak mengubah apa pun sendiri: server.mjs yang menyimpan hasil dan mencatat log.

export const SALURAN = {
  g:  { label: 'Tekanan · Magnehelic',       unit: 'Pa', min: 0,   max: 60,  benar: 1.0, kunci: 'dpOpen|dpClosed', olah: 'polar' },
  dt: { label: 'Suhu · thermohygro jarum',   unit: '°C', min: -20, max: 50,  benar: 0.9, kunci: 'suhu', olah: 'polar' },
  dr: { label: 'RH · thermohygro jarum',     unit: '%',  min: 0,   max: 100, benar: 2.0, kunci: 'rh', olah: 'polar' },
  kt: { label: 'Suhu · termometer kaca',     unit: '°C', min: -20, max: 30,  benar: 0.9, kunci: 'suhu' },
  ds: { label: 'Suhu · thermohygro digital', unit: '°C', min: -20, max: 60,  benar: 0.9, kunci: 'suhu' },
  dh: { label: 'RH · thermohygro digital',   unit: '%',  min: 0,   max: 100, benar: 2.0, kunci: 'rh' },
  ls: { label: 'Suhu · controller LED',      unit: '°C', min: -20, max: 60,  benar: 0.9, kunci: 'suhu' },
  lh: { label: 'RH · controller LED',        unit: '%',  min: 0,   max: 100, benar: 2.0, kunci: 'rh' },
};
export const N_IN = 1024;
/** ciri masukan model. Alat berjarum ("polar", 16 jarak x 64 sudut): rata-rata & nilai tergelap per sudut (128 angka) — posisi
    jarum langsung terlihat sebagai "lekukan" di sudut tertentu. Lainnya: 1024 angka apa adanya. Sama persis dengan aipCiri() di aplikasi. */
export function ciri(x, olah) { if (olah !== 'polar') return x; const o = new Float32Array(128);
  for (let j = 0; j < 64; j++) { let s = 0, mn = 1; for (let i = 0; i < 16; i++) { const v = x[i * 64 + j]; s += v; if (v < mn) mn = v; } o[j] = s / 16; o[64 + j] = mn; } return o; }
const lapisUntuk = nIn => nIn === 128 ? [128, 48, 24, 1] : [1024, 64, 32, 1];
export const BAWAAN = { minLatih: 200, minUji: 50, maksAlarm: 0.10, minTangkap: 0.5, minIsi: 0.90, maksContoh: 3000 };

/* ---------- kumpulkan bahan latihan dari database ---------- */
// v149: data dibaca SEBULAN DEMI SEBULAN (terbaru dulu), bukan seluruh catatan sekaligus. Sebelumnya, setelah ±3 tahun pemakaian
// penghitungan memakan ±1 GB memori dan menahan server ±1–2 detik. Sekarang memori hanya sebesar satu bulan catatan
// ditambah contoh yang dipakai (≤ maksContoh per jenis bacaan), dan hasilnya sama persis dengan cara lama.

/** konteks per koleksi catatan (records, records_qc, …): departemen, divisi ruangan, dan cek tanda tangan SPV (di-cache) */
function konteks(P) {
  return P.koleksiAwalan('records').map(kol => {
    const suf = kol === 'records' ? '' : kol.slice('records'.length), dept = suf ? suf.slice(1) : 'prod';
    const rooms = ((P.ambil('config', 'rooms' + suf) || {}).rooms) || [], div = new Map(rooms.map(r => [r.id, r.div || '']));
    const so = new Map(), tanda = (bulan, d) => { const k = bulan + '|' + d; if (!so.has(k)) { const a = d ? P.ambil('signoffs' + suf, bulan + '__' + d) : null, b = P.ambil('signoffs' + suf, bulan); so.set(k, !!((a && a.spv) || (b && b.spv))); } return so.get(k); };
    return { kol, dept, divOf: id => div.get(id) || '', tanda };
  });
}
/** telusuri contoh dalam dokumen catatan satu bulan; fn(ch, contoh, terverifikasi) untuk tiap ringkasan gambar yang sah */
function telusuri(c, docs, fn) {
  for (const { data: d } of docs) for (const e of (d && d.entries) || []) {
    if (!e || e.type !== 'catat' || !e.latih) continue; const bulan = String(e.waktu || '').slice(0, 7), ok = c.tanda(bulan, c.divOf(e.roomId));
    for (const [slot, info] of Object.entries(e.latih)) for (const [ch, it] of Object.entries((info && info.ch) || {})) {
      if (!SALURAN[ch] || !it || typeof it.m !== 'string' || it.m.length < 1300 || it.m.length > 1400) continue; // 1024 byte = 1368 karakter base64
      const nilai = slot === 'gOpen' ? e.dpOpen : slot === 'gClosed' ? e.dpClosed : SALURAN[ch].kunci === 'rh' ? e.rh : e.suhu;
      if (typeof nilai !== 'number' || !isFinite(nilai)) continue;
      fn(ch, { m: it.m, nilai, mesin: typeof it.mesin === 'number' ? it.mesin : null, yakin: !!it.yakin, waktu: e.waktu || '', dept: c.dept }, ok);
    }
  }
}
const kosong = () => Object.fromEntries(Object.keys(SALURAN).map(ch => [ch, { total: 0, terverifikasi: 0 }]));
/** semua bulan yang ada di koleksi catatan, terbaru dulu ('' = dokumen tanpa medan month) */
export function daftarBulan(P, ks = konteks(P)) { const b = new Set(); for (const c of ks) for (const x of P.bulanKoleksi(c.kol)) b.add(x == null ? '' : x); return [...b].sort().reverse(); }
/** jumlah foto latihan satu bulan (semua departemen): { <saluran>: { total, terverifikasi } }. Server menyimpan hasil per bulan
    dan hanya menghitung ulang bulan yang catatan/tanda tangannya berubah. */
export function ringkasBulan(P, bulan, ks = konteks(P)) {
  const r = kosong(); for (const c of ks) telusuri(c, P.dokumenBulan(c.kol, bulan || null), (ch, _, ok) => { r[ch].total++; if (ok) r[ch].terverifikasi++; }); return r;
}
/** P = penyimpanan. -> { data: { <saluran>: [{ x: Uint8Array(1024), nilai, mesin, yakin, waktu, dept }] }, ringkas }
    opsi.maks   : per saluran hanya contoh TERBARU sebanyak ini yang dipakai (bawaan BAWAAN.maksContoh).
    opsi.hitung : hanya menghitung (untuk tampilan jumlah foto), tanpa membongkar ringkasan gambar. */
export function kumpulkan(P, opsi = {}) {
  const maks = opsi.maks > 0 ? opsi.maks : BAWAAN.maksContoh, ks = konteks(P), bulan = daftarBulan(P, ks), ringkas = kosong(), out = {};
  for (const ch of Object.keys(SALURAN)) out[ch] = [];
  if (opsi.hitung) { for (const b of bulan) { const r = ringkasBulan(P, b, ks); for (const ch in r) { ringkas[ch].total += r[ch].total; ringkas[ch].terverifikasi += r[ch].terverifikasi; } } return { ringkas }; }
  // dokumen lama tanpa medan month (jarang): entrinya dimasukkan ke bulan menurut jam entri, agar urutannya tetap sama dengan cara lama
  const tanpa = ks.map(c => P.dokumenBulan(c.kol, null)), blnEntri = e => String((e && e.waktu) || '').slice(0, 7);
  const urutBulan = [...new Set([...bulan.filter(Boolean), ...tanpa.flatMap(ds => ds.flatMap(d => ((d.data && d.data.entries) || []).map(blnEntri)))])].sort().reverse();
  const potong = {}, n = {}; for (const ch of Object.keys(SALURAN)) { potong[ch] = []; n[ch] = 0; }
  for (const b of urutBulan) { // terbaru dulu; dalam sebulan diurutkan lama → baru (urutan sama dengan cara lama), diambil yang terbaru
    const bln = {}; ks.forEach((c, i) => {
      const docs = [...(b ? P.dokumenBulan(c.kol, b) : []), ...tanpa[i].map(d => ({ id: d.id, data: { ...d.data, entries: ((d.data && d.data.entries) || []).filter(e => blnEntri(e) === b) } }))].sort((p, q) => (p.id < q.id ? -1 : p.id > q.id ? 1 : 0));
      telusuri(c, docs, (ch, x, ok) => { ringkas[ch].total++; if (!ok) return; ringkas[ch].terverifikasi++; if (n[ch] < maks) (bln[ch] || (bln[ch] = [])).push(x); }); });
    for (const [ch, a] of Object.entries(bln)) { a.sort((p, q) => (p.waktu < q.waktu ? -1 : p.waktu > q.waktu ? 1 : 0)); const ambil = a.slice(Math.max(0, a.length - (maks - n[ch]))); potong[ch].push(ambil); n[ch] += ambil.length; }
  }
  for (const ch of Object.keys(out)) { // potongan bulan disusun kembali lama → baru; ringkasan gambar baru dibongkar untuk contoh yang dipakai saja
    out[ch] = potong[ch].reverse().flat().map(({ m, ...c }) => ({ ...c, x: Uint8Array.from(Buffer.from(m, 'base64')) })).filter(c => c.x.length === N_IN);
    ringkas[ch].dipakai = out[ch].length;
  }
  return { data: out, ringkas };
}

/** jadwal latihan bulanan (jam WIB). Bila server mati tepat pada tanggal jadwal, latihan menyusul pada hari berikutnya
    (setelah jam jadwal) di bulan yang sama. w = 'YYYY-MM-DDTHH:...' (WIB); sudah = bulan terakhir yang sudah dilatih. */
export function waktunyaLatih(w, jadwal, sudah) {
  const tgl = +w.slice(8, 10), jam = +w.slice(11, 13), bln = w.slice(0, 7);
  if (sudah === bln) return false;
  return (tgl === jadwal.tanggal && jam >= jadwal.jam) || (tgl > jadwal.tanggal && jam >= jadwal.jam);
}

/** hasil latihan baru + versi yang sedang dipakai. Jenis alat yang lulus di versi aktif tetapi TIDAK lulus di latihan baru
    tetap memakai model versi aktif (dibawa), supaya menyetujui versi baru tidak menghilangkan AI pemeriksa alat itu.
    Hanya dilakukan bila latihan baru meluluskan sedikitnya satu jenis alat (agar tidak muncul versi "baru" yang isinya lama semua).
    -> { lulusBaru:[ch], dibawa:[{ch, dari}] } */
export function rencanaBawa(hasil, aktif) {
  const lulusBaru = Object.entries(hasil).filter(([, r]) => r && r.putusan === 'lulus' && r.bobot).map(([ch]) => ch), dibawa = [];
  if (lulusBaru.length && aktif && aktif.status === 'aktif') for (const ch of aktif.lulus || []) if (!lulusBaru.includes(ch) && SALURAN[ch]) dibawa.push({ ch, dari: aktif.dibawaDari && aktif.dibawaDari[ch] ? aktif.dibawaDari[ch] : aktif.versi });
  return { lulusBaru, dibawa };
}

/* ---------- jaringan saraf kecil ---------- */
function acakBenih(s) { return () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
function normal(r) { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); }
function buatModel(r, nIn) { const LAPIS = lapisUntuk(nIn), L = []; for (let i = 0; i < LAPIS.length - 1; i++) { const a = LAPIS[i], b = LAPIS[i + 1], w = new Float32Array(a * b), s = Math.sqrt(2 / a); for (let j = 0; j < w.length; j++) w[j] = normal(r) * s; L.push({ nIn: a, nOut: b, w, b: new Float32Array(b) }); } return L; }
const salin = L => L.map(l => ({ nIn: l.nIn, nOut: l.nOut, w: Float32Array.from(l.w), b: Float32Array.from(l.b) }));
/** maju: x Float32Array(1024) 0..1 -> keluaran (0..1 = rentang skala). Sama persis dengan aiMaju() di aplikasi. */
export function maju(L, x, simpan) {
  let a = x; const akt = simpan ? [x] : null;
  for (let i = 0; i < L.length; i++) { const l = L[i], o = new Float32Array(l.nOut);
    for (let j = 0; j < l.nOut; j++) { let s = l.b[j]; const off = j * l.nIn; for (let k = 0; k < l.nIn; k++) s += l.w[off + k] * a[k]; o[j] = i < L.length - 1 && s < 0 ? 0 : s; }
    a = o; if (akt) akt.push(o); }
  return simpan ? akt : a[0];
}
const keX0 = u8 => { const x = new Float32Array(N_IN); for (let i = 0; i < N_IN; i++) x[i] = u8[i] / 255; return x; };
function variasi(x, r) { if (r() < 0.2) return x; const t = 0.85 + r() * 0.3, k = 0.85 + r() * 0.35, y = new Float32Array(x.length); for (let i = 0; i < x.length; i++) { const v = (x[i] - 0.5) * k + 0.5 * t; y[i] = v < 0 ? 0 : v > 1 ? 1 : v; } return y; }

/** latih satu model (Adam, galat kuadrat, berhenti dini pada data validasi). */
export function latihModel(Xl, yl, Xv, yv, { benih = 1, epoch = 400, sabar = 25, batch = 32, lr = 1e-3 } = {}) {
  const r = acakBenih(benih), L = buatModel(r, Xl[0].length), m = L.map(l => ({ w: new Float32Array(l.w.length), b: new Float32Array(l.b.length) })), v = L.map(l => ({ w: new Float32Array(l.w.length), b: new Float32Array(l.b.length) }));
  const g = L.map(l => ({ w: new Float32Array(l.w.length), b: new Float32Array(l.b.length) })), b1 = 0.9, b2 = 0.999, eps = 1e-8;
  let terbaik = Infinity, simpanan = salin(L), tanpaMaju = 0, t = 0, ep = 0; const idx = Xl.map((_, i) => i);
  const galatVal = () => { let s = 0; for (let i = 0; i < Xv.length; i++) s += Math.abs(maju(L, Xv[i]) - yv[i]); return s / Math.max(1, Xv.length); };
  for (ep = 0; ep < epoch; ep++) {
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    for (let s0 = 0; s0 < idx.length; s0 += batch) {
      const bt = idx.slice(s0, s0 + batch); for (const q of g) { q.w.fill(0); q.b.fill(0); }
      for (const i of bt) { const akt = maju(L, variasi(Xl[i], r), true); let d = new Float32Array([2 * (akt[akt.length - 1][0] - yl[i]) / bt.length]);
        for (let li = L.length - 1; li >= 0; li--) { const l = L[li], ain = akt[li], dIn = li > 0 ? new Float32Array(l.nIn) : null;
          for (let j = 0; j < l.nOut; j++) { const dj = d[j]; if (dj === 0) continue; g[li].b[j] += dj; const off = j * l.nIn; for (let k = 0; k < l.nIn; k++) { g[li].w[off + k] += dj * ain[k]; if (dIn) dIn[k] += dj * l.w[off + k]; } }
          if (dIn) { const ap = akt[li]; for (let k = 0; k < l.nIn; k++) if (ap[k] <= 0) dIn[k] = 0; d = dIn; } } }
      t++; const c1 = 1 - b1 ** t, c2 = 1 - b2 ** t;
      for (let li = 0; li < L.length; li++) for (const f of ['w', 'b']) { const P = L[li][f], G = g[li][f], M = m[li][f], V = v[li][f];
        for (let k = 0; k < P.length; k++) { const gk = G[k]; M[k] = b1 * M[k] + (1 - b1) * gk; V[k] = b2 * V[k] + (1 - b2) * gk * gk; P[k] -= lr * (M[k] / c1) / (Math.sqrt(V[k] / c2) + eps); } }
    }
    const gv = galatVal(); if (gv < terbaik - 1e-5) { terbaik = gv; simpanan = salin(L); tanpaMaju = 0; } else if (++tanpaMaju >= sabar) break;
  }
  return { L: simpanan, epoch: ep + 1 };
}

/* ---------- satu saluran: bagi data, latih, ujian gerbang ---------- */
const pct = (a, p) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * (s.length - 1) + 0.5))]; };
export function latihSaluran(ch, contoh, opsi = {}) {
  const O = { ...BAWAAN, ...opsi }, S = SALURAN[ch], keX = u8 => ciri(keX0(u8), S.olah), ke = v => (v - S.min) / (S.max - S.min), dari = y => S.min + Math.min(1.2, Math.max(-0.2, y)) * (S.max - S.min);
  const urut = [...contoh].sort((a, b) => (a.waktu < b.waktu ? -1 : a.waktu > b.waktu ? 1 : 0));
  let nUji = Math.max(20, Math.round(urut.length * 0.2)); nUji = Math.min(nUji, Math.floor(urut.length / 2));
  const latih = urut.slice(0, urut.length - nUji), uji = urut.slice(urut.length - nUji), hasil = { label: S.label, unit: S.unit, contoh: contoh.length, latih: latih.length, uji: uji.length };
  if (latih.length < O.minLatih) return { ...hasil, putusan: 'dilewati', alasan: `baru ${latih.length} foto latihan (minimal ${O.minLatih})` };
  const nv = Math.max(10, Math.floor(latih.length * 0.15)), lat = latih.slice(0, latih.length - nv), val = latih.slice(latih.length - nv);
  const t0 = Date.now(), { L, epoch } = latihModel(lat.map(c => keX(c.x)), lat.map(c => ke(c.nilai)), val.map(c => keX(c.x)), val.map(c => ke(c.nilai)), { benih: O.benih || 1, epoch: O.epoch || 400 });
  const galV = val.map(c => Math.abs(dari(maju(L, keX(c.x))) - c.nilai)), tol = Math.round(Math.max(S.benar * 2, pct(galV, 0.97)) * 100) / 100;
  // ujian pada data yang tidak pernah dilihat saat latihan
  const T = S.benar; let yb = 0, ys = 0, ragu = 0, alarm = 0, tangkap = 0, isiB = 0, utB = 0, kdB = 0, galU = 0, nU = 0;
  for (const c of uji) { const p = dari(maju(L, keX(c.x))), ada = c.mesin != null, utBenar = ada && Math.abs(c.mesin - c.nilai) <= T, beda = ada && Math.abs(p - c.mesin) > tol;
    if (Math.abs(p - c.nilai) <= T) kdB++; if (utBenar) utB++; if (ada) { galU += Math.abs(c.mesin - c.nilai); nU++; }
    if (c.yakin && ada) { if (utBenar) { yb++; if (beda) alarm++; } else { ys++; if (beda) tangkap++; } } else { ragu++; if (Math.abs(p - c.nilai) <= T) isiB++; } }
  const m = { contohUji: uji.length, utamaBenar: +(utB / Math.max(1, uji.length)).toFixed(3), pemeriksaBenar: +(kdB / Math.max(1, uji.length)).toFixed(3), galatUtama: nU ? +(galU / nU).toFixed(2) : null,
    galatPemeriksa: +(uji.reduce((s, c) => s + Math.abs(dari(maju(L, keX(c.x))) - c.nilai), 0) / Math.max(1, uji.length)).toFixed(2),
    alarmPalsu: +(alarm / Math.max(1, yb)).toFixed(3), salahTertangkap: ys ? +(tangkap / ys).toFixed(3) : null, usulanBenarSaatRagu: ragu ? +(isiB / ragu).toFixed(3) : null, ragu, yakinSalah: ys, epoch, detik: Math.round((Date.now() - t0) / 1000) };
  const alasan = [];
  if (uji.length < O.minUji) alasan.push(`foto ujian baru ${uji.length} (minimal ${O.minUji})`);
  if (m.alarmPalsu > O.maksAlarm) alasan.push(`salah menandai ${Math.round(m.alarmPalsu * 100)}% angka yang sebenarnya benar (maksimal ${Math.round(O.maksAlarm * 100)}%)`);
  if (m.salahTertangkap != null && m.salahTertangkap < O.minTangkap) alasan.push(`hanya menangkap ${Math.round(m.salahTertangkap * 100)}% angka yang salah (minimal ${Math.round(O.minTangkap * 100)}%)`);
  if (alasan.length) return { ...hasil, tol, metrik: m, putusan: 'tidak lulus', alasan: alasan.join('; ') };
  const mode = m.usulanBenarSaatRagu != null && m.usulanBenarSaatRagu >= O.minIsi && ragu >= 10 ? 'isi' : 'cek';
  return { ...hasil, tol, olah: S.olah || 'kotak', metrik: m, putusan: 'lulus', mode, alasan: mode === 'isi' ? 'lulus: memeriksa angka dan boleh mengusulkan angka saat AI utama ragu' : 'lulus: memeriksa angka AI utama', model: L };
}

/* ---------- simpan/muat bobot (Float32 -> base64) ---------- */
export const keSimpan = L => L.map(l => ({ nIn: l.nIn, nOut: l.nOut, w: Buffer.from(l.w.buffer, l.w.byteOffset, l.w.byteLength).toString('base64'), b: Buffer.from(l.b.buffer, l.b.byteOffset, l.b.byteLength).toString('base64') }));
export const dariSimpan = A => A.map(l => { const w = Buffer.from(l.w, 'base64'), b = Buffer.from(l.b, 'base64'); return { nIn: l.nIn, nOut: l.nOut, w: new Float32Array(w.buffer.slice(w.byteOffset, w.byteOffset + w.byteLength)), b: new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)) }; });
