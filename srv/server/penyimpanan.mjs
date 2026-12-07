// CleanRoom Sense · lapisan penyimpanan (SQLite bawaan Node.js, satu berkas: data/gsense.db; foto sebagai berkas di data/foto/).
// Semua akses database server lewat berkas ini. Untuk pindah ke PostgreSQL/MySQL/SQL Server, cukup tulis ulang fungsi-fungsi
// di bawah dengan nama dan hasil yang sama; server.mjs dan aturan.mjs tidak perlu diubah.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';

/** sidik (SHA-256, heksadesimal) isi sebuah berkas foto: dicatat saat diunggah dan dicocokkan lagi oleh pemeriksaan keutuhan */
export const sidikIsi = buf => crypto.createHash('sha256').update(buf).digest('hex');

/** opsi.baca = true: buka hanya-baca (dipakai thread latihan AI pemeriksa; tidak membuat atau mengubah apa pun) */
export function bukaPenyimpanan(dir, opsi = {}) {
  const baca = !!opsi.baca;
  if (!baca) fs.mkdirSync(path.join(dir, 'foto'), { recursive: true });
  const db = new DatabaseSync(path.join(dir, 'gsense.db'), baca ? { readOnly: true } : {});
  if (baca) db.exec('PRAGMA busy_timeout = 5000'); else db.exec(`
    PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS dok   (kol TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, diubah INTEGER NOT NULL, PRIMARY KEY (kol, id)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS akun  (op TEXT PRIMARY KEY, garam BLOB NOT NULL, sandi BLOB NOT NULL, gen TEXT NOT NULL, wajib_ganti INTEGER NOT NULL DEFAULT 0, diubah TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS kunci_login (kunci TEXT PRIMARY KEY, op TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS sesi  (token TEXT PRIMARY KEY, op TEXT NOT NULL, gen TEXT NOT NULL, dibuat INTEGER NOT NULL, terakhir INTEGER NOT NULL, sandi_pada INTEGER NOT NULL, ingat INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS foto  (id TEXT PRIMARY KEY, tipe TEXT NOT NULL, ukuran INTEGER NOT NULL, pada TEXT NOT NULL, oleh TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS meta  (k TEXT PRIMARY KEY, v TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS sesi_op ON sesi (op);
    -- indeks untuk saringan yang dipakai aplikasi (catatan & log per bulan, contoh belajar per profil alat)
    CREATE INDEX IF NOT EXISTS dok_bulan ON dok (kol, json_extract(data, '$.month'));
    CREATE INDEX IF NOT EXISTS dok_profil ON dok (kol, json_extract(data, '$.profId'));
  `);
  // v149: sidik SHA-256 tiap foto (keutuhan selama masa simpan). Database lama mendapat kolom ini otomatis; foto lama diberi sidik
  // pada pemeriksaan keutuhan pertama (server.mjs), lalu dicocokkan setiap bulan.
  if (!baca && !db.prepare('PRAGMA table_info(foto)').all().some(r => r.name === 'sidik')) db.exec('ALTER TABLE foto ADD COLUMN sidik TEXT');
  if (!baca) db.exec('PRAGMA optimize = 0x10002'); // perbarui statistik indeks bila perlu (dianjurkan SQLite saat membuka database)
  const adaSidik = db.prepare('PRAGMA table_info(foto)').all().some(r => r.name === 'sidik'); // cadangan lama yang dibuka hanya-baca bisa belum punya kolom ini
  const q = sql => db.prepare(sql);
  const S = {
    ambil: q('SELECT data, diubah FROM dok WHERE kol = ? AND id = ?'), tulis: q('INSERT INTO dok (kol, id, data, diubah) VALUES (?, ?, ?, ?) ON CONFLICT (kol, id) DO UPDATE SET data = excluded.data, diubah = excluded.diubah'),
    hapus: q('DELETE FROM dok WHERE kol = ? AND id = ?'), semua: q('SELECT id, data FROM dok WHERE kol = ? ORDER BY id'),
    akun: q('SELECT * FROM akun WHERE op = ?'), akunTulis: q('INSERT INTO akun (op, garam, sandi, gen, wajib_ganti, diubah) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (op) DO UPDATE SET garam = excluded.garam, sandi = excluded.sandi, gen = excluded.gen, wajib_ganti = excluded.wajib_ganti, diubah = excluded.diubah'),
    kunci: q('SELECT op FROM kunci_login WHERE kunci = ?'), kunciTulis: q('INSERT INTO kunci_login (kunci, op) VALUES (?, ?) ON CONFLICT (kunci) DO UPDATE SET op = excluded.op'), kunciHapus: q('DELETE FROM kunci_login WHERE kunci = ? AND op = ?'),
    sesi: q('SELECT * FROM sesi WHERE token = ?'), sesiBaru: q('INSERT INTO sesi (token, op, gen, dibuat, terakhir, sandi_pada, ingat) VALUES (?, ?, ?, ?, ?, ?, ?)'), sesiSentuh: q('UPDATE sesi SET terakhir = ? WHERE token = ?'),
    sesiSandi: q('UPDATE sesi SET sandi_pada = ? WHERE token = ?'), sesiHapus: q('DELETE FROM sesi WHERE token = ?'), sesiHapusOp: q('DELETE FROM sesi WHERE op = ? AND token <> ?'), sesiBersih: q('DELETE FROM sesi WHERE (ingat = 0 AND terakhir < ?) OR (ingat = 1 AND sandi_pada < ?)'),
    fotoBaru: adaSidik ? q('INSERT INTO foto (id, tipe, ukuran, pada, oleh, sidik) VALUES (?, ?, ?, ?, ?, ?)') : null, foto: q('SELECT * FROM foto WHERE id = ?'), fotoRingkas: q('SELECT COUNT(*) AS n, COALESCE(SUM(ukuran), 0) AS b FROM foto'),
    fotoHalaman: q(`SELECT id, ukuran, ${adaSidik ? 'sidik' : 'NULL AS sidik'} FROM foto WHERE id > ? ORDER BY id LIMIT ?`), fotoSidik: adaSidik ? q('UPDATE foto SET sidik = ? WHERE id = ? AND sidik IS NULL') : null,
    fotoPerBulan: q('SELECT substr(id, 1, 6) AS ym, COUNT(*) AS n, COALESCE(SUM(ukuran), 0) AS b FROM foto GROUP BY ym ORDER BY ym'),
    bulanKol: q("SELECT DISTINCT json_extract(data, '$.month') AS b FROM dok INDEXED BY dok_bulan WHERE kol = ?"),
    dokBulan: q("SELECT id, data FROM dok INDEXED BY dok_bulan WHERE kol = ? AND json_extract(data, '$.month') = ? ORDER BY id"), dokTanpaBulan: q("SELECT id, data FROM dok WHERE kol = ? AND json_extract(data, '$.month') IS NULL ORDER BY id"),
    meta: q('SELECT v FROM meta WHERE k = ?'), metaTulis: q('INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v'),
  };
  const one = (st, ...a) => st.get(...a) || null;
  return {
    dir,
    // ---- dokumen (kol/id -> objek JSON) ----
    ambil(kol, id) { const r = one(S.ambil, kol, id); return r ? JSON.parse(r.data) : null; },
    /** dokumen beserta penanda waktu ubah (ms), untuk pembaruan bertahap di browser */
    ambilV(kol, id) { const r = one(S.ambil, kol, id); return r ? { data: JSON.parse(r.data), v: Number(r.diubah) } : null; },
    tulis(kol, id, data) { S.tulis.run(kol, id, JSON.stringify(data), Date.now()); },
    hapus(kol, id) { S.hapus.run(kol, id); },
    /** nama koleksi yang berawalan tertentu (mis. 'records' -> records, records_qc, …) */
    koleksiAwalan(awal) { return q('SELECT DISTINCT kol FROM dok WHERE kol >= ? AND kol < ?').all(awal, awal + '\uffff').map(r => r.kol).filter(k => k === awal || k.startsWith(awal + '_')); },
    /** dokumen satu koleksi; saring = [[medan, nilai]] (hanya kesamaan), batas = jumlah maksimum.
        Saringan dijalankan di database (memakai indeks dok_bulan/dok_profil), lalu dicek ulang persis di sini. */
    daftar(kol, saring = [], batas = null) {
      const IDX = { month: 'dok_bulan', profId: 'dok_profil' }, pakai = saring.length && IDX[saring[0][0]] && typeof saring[0][1] === 'string' ? ` INDEXED BY ${IDX[saring[0][0]]}` : '';
      let sql = `SELECT id, data, diubah FROM dok${pakai} WHERE kol = ?`; const a = [kol];
      for (const [f, v] of saring) { if (!/^[A-Za-z0-9_]{1,40}$/.test(f)) throw new Error('nama medan tidak sah'); if (typeof v === 'string' || typeof v === 'number') { sql += ` AND json_extract(data, '$.${f}') = ?`; a.push(v); } }
      let rows = q(sql + ' ORDER BY id').all(...a).map(r => ({ id: r.id, data: JSON.parse(r.data), v: Number(r.diubah) }));
      for (const [f, v] of saring) rows = rows.filter(r => r.data != null && r.data[f] === v);
      return batas != null ? rows.slice(0, batas) : rows;
    },
    /** bulan ('YYYY-MM') yang ada di sebuah koleksi, terbaru dulu (dokumen tanpa medan month: null, paling akhir).
        Dibaca dari indeks dok_bulan saja, tanpa membuka isi dokumen. */
    bulanKoleksi(kol) { return S.bulanKol.all(kol).map(r => r.b).sort((a, b) => (a === b ? 0 : a == null ? 1 : b == null ? -1 : a < b ? 1 : -1)); },
    /** dokumen satu koleksi untuk satu bulan saja (bulan null = dokumen tanpa medan month). Dipakai AI pemeriksa agar data
        dibaca sebulan demi sebulan — memori tetap kecil walau data sudah bertahun-tahun. */
    dokumenBulan(kol, bulan) { return (bulan == null ? S.dokTanpaBulan.all(kol) : S.dokBulan.all(kol, bulan)).map(r => ({ id: r.id, data: JSON.parse(r.data) })); },
    // ---- akun login (password tersimpan sebagai hash scrypt + garam, tidak pernah teks asli) ----
    akun(op) { return one(S.akun, op); },
    akunTulis(op, garam, sandi, gen, wajibGanti) { S.akunTulis.run(op, garam, sandi, gen, wajibGanti ? 1 : 0, new Date().toISOString()); },
    kunci(k) { const r = one(S.kunci, k); return r ? r.op : null; },
    kunciTulis(k, op) { S.kunciTulis.run(k, op); }, kunciHapus(k, op) { S.kunciHapus.run(k, op); },
    // ---- sesi ----
    sesi(t) { return one(S.sesi, t); },
    sesiBaru(t, op, gen, ingat) { const n = Date.now(); S.sesiBaru.run(t, op, gen, n, n, n, ingat ? 1 : 0); },
    sesiSentuh(t) { S.sesiSentuh.run(Date.now(), t); }, sesiSandi(t) { S.sesiSandi.run(Date.now(), t); },
    sesiHapus(t) { S.sesiHapus.run(t); }, sesiHapusOp(op, kecuali = '') { S.sesiHapusOp.run(op, kecuali); },
    sesiBersih(batasDiam, batasIngat) { S.sesiBersih.run(batasDiam, batasIngat); },
    // ---- foto bukti (berkas di data/foto/<tahunbulan>/; hanya bisa ditambah) ----
    // Tidak ada fungsi untuk menghapus atau mengganti foto: masa simpan minimal 5 tahun dijamin karena tidak ada jalur penghapusan.
    fotoBaru(id, tipe, buf, oleh) { const [ym, nama] = id.split('_'), d = path.join(dir, 'foto', ym); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, nama), buf, { flag: 'wx' }); S.fotoBaru.run(id, tipe, buf.length, new Date().toISOString(), oleh, sidikIsi(buf)); },
    foto(id) { const r = one(S.foto, id); if (!r) return null; const f = this.fotoBerkas(id); return fs.existsSync(f) ? { tipe: r.tipe, berkas: f, ukuran: r.ukuran, sidik: r.sidik || null } : null; },
    fotoBerkas(id) { const [ym, nama] = String(id).split('_'); return path.join(dir, 'foto', ym, nama); },
    fotoRingkas() { const r = S.fotoRingkas.get(); return { files: Number(r.n), bytes: Number(r.b) }; },
    /** daftar foto berurutan id, per halaman (untuk pemeriksaan keutuhan): [{ id, ukuran, sidik }] */
    fotoHalaman(setelah, n) { return S.fotoHalaman.all(String(setelah || ''), n).map(r => ({ id: r.id, ukuran: Number(r.ukuran), sidik: r.sidik || null })); },
    /** catat sidik foto lama (sebelum v149) — hanya bila belum ada; sidik yang sudah tercatat tidak pernah ditimpa */
    fotoSidikTulis(id, sidik) { if (S.fotoSidik) S.fotoSidik.run(sidik, id); },
    /** jumlah & ukuran foto per bulan unggah ('YYYYMM'), untuk perkiraan kebutuhan ruang selama masa simpan */
    fotoPerBulan() { return S.fotoPerBulan.all().map(r => ({ ym: r.ym, n: Number(r.n), bytes: Number(r.b) })); },
    // ---- lain-lain ----
    meta(k) { const r = one(S.meta, k); return r ? r.v : null; }, metaTulis(k, v) { S.metaTulis.run(k, String(v)); },
    transaksi(fn) { db.exec('BEGIN IMMEDIATE'); try { const r = fn(); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } },
    cadangkan(tujuan) { db.exec(`VACUUM INTO '${String(tujuan).replace(/'/g, "''")}'`); },
    tutup() { db.close(); },
  };
}
