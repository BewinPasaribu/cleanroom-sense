// CleanRoom Sense · aturan keamanan data. Setiap baca/tulis dari aplikasi diperiksa di sini, di server.
// Prinsip: hanya akun yang login dan aktif yang bisa membaca; data induk hanya diubah admin departemennya;
// catatan hanya bisa DITAMBAH atas nama sendiri, di departemen sendiri, dengan jam server; tanda tangan sesuai peran &
// departemen dan wajib password ulang; jejak audit dan foto tidak bisa diubah/dihapus; password tidak pernah ikut di data.
//
// k (konteks permintaan) = { op, saya, wajibGanti, sandiPada }  atau null bila belum login
//   op         id operator yang login            saya       dokumen operators/<op>
//   wajibGanti masih memakai password sementara   sandiPada  kapan password terakhir dimasukkan (ms)
// p = penyimpanan (untuk melihat dokumen operator lain)

const get = (o, k, d) => (o && o[k] !== undefined && o[k] !== null ? o[k] : d);
const sah = k => !!k && !!k.saya && k.saya.active !== false;                       // akun terpetakan & operator aktif
const sahTulis = k => sah(k) && !k.wajibGanti;                                      // sudah mengganti password sementara
const admin = k => sahTulis(k) && (k.saya.admin === true || k.saya.super === true);
const peran = k => get(k.saya, 'role', 'operator');
const deptSaya = k => get(k.saya, 'dkey', 'prod');
// lintas departemen: super admin, dan admin Pharma ("prod")
const luas = k => admin(k) && (k.saya.super === true || deptSaya(k) === 'prod');
// koleksi per departemen: "records" = Pharma, "records_qc" = QC, dst.
export const deptDariNama = n => (n.split('_').length === 2 ? n.split('_')[1] : 'prod');
// admin departemen hanya mengelola akun departemennya sendiri dan tidak bisa menyentuh super admin
export function bolehKelola(k, p, op) {
  if (!admin(k)) return false; if (luas(k)) return true;
  const o = p.ambil('operators', op); if (!o) return true;
  return get(o, 'dkey', 'prod') === deptSaya(k) && o.super !== true;
}
// password dimasukkan ulang dalam 10 menit terakhir (dipakai untuk tanda tangan dan ganti password)
export const baruSaja = (k, kini = Date.now()) => !!k && kini - k.sandiPada < 600000;

export function sama(a, b) { // kesamaan isi, tidak bergantung urutan kunci
  if (a === b) return true; if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => sama(x, b[i]));
  const ka = Object.keys(a).filter(x => a[x] !== undefined), kb = Object.keys(b).filter(x => b[x] !== undefined);
  return ka.length === kb.length && ka.every(x => sama(a[x], b[x]));
}
const hanya = (o, daftar) => !!o && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).every(x => daftar.includes(x));
const teks = (v, maks) => typeof v === 'string' && v.length < maks;

const POLA = { rec: /^records(_[a-z0-9]+)?$/, sign: /^signoffs(_[a-z0-9]+)?$/, audit: /^audit(_[a-z0-9]+)?$/ };
const TETAP = ['operators', 'config', 'parafs', 'models', 'train', 'stats', 'presence', 'avatars', 'avthumb'];
export const koleksiDikenal = kol => TETAP.includes(kol) || POLA.rec.test(kol) || POLA.sign.test(kol) || POLA.audit.test(kol);

/** aksi: 'baca' | 'buat' | 'ubah' | 'hapus'.  baru = isi sesudah, lama = isi sebelum (null bila belum ada). */
export function boleh(k, p, aksi, kol, id, baru, lama, kini = Date.now()) {
  if (!koleksiDikenal(kol)) return false;                                            // koleksi lain (termasuk akun & sesi) tidak pernah terbuka
  if (aksi === 'baca') return sah(k);

  if (kol === 'operators') {
    const d = baru || {};
    if (aksi === 'buat') return luas(k) || (admin(k) && get(d, 'dkey', 'prod') === deptSaya(k) && d.super !== true);
    if (aksi === 'ubah') return luas(k) || (bolehKelola(k, p, id) && get(d, 'dkey', 'prod') === deptSaya(k) && d.super !== true);
    return bolehKelola(k, p, id);
  }
  if (kol === 'config') return luas(k) || (admin(k) && deptDariNama(id) === deptSaya(k));
  if (kol === 'parafs') return aksi !== 'hapus' && bolehKelola(k, p, id.split('_')[0]);

  if (POLA.rec.test(kol)) { // catatan: hanya bisa ditambah satu entri di akhir
    if (aksi === 'hapus' || !sahTulis(k) || !baru || !Array.isArray(baru.entries)) return false;
    const e = baru.entries, akhir = e[e.length - 1];
    const entriBaruSah = !!akhir && akhir.operatorId === k.op && (deptDariNama(kol) === deptSaya(k) || luas(k))
      && Number.isInteger(akhir.ms) && Math.abs(akhir.ms - kini) < 1800000;         // jam entri harus dekat jam server (±30 menit)
    if (aksi === 'buat') return e.length === 1 && entriBaruSah;
    const el = (lama && lama.entries) || [];
    return e.length === el.length + 1 && sama(e.slice(0, el.length), el) && baru.roomId === lama.roomId && baru.month === lama.month && entriBaruSah;
  }
  if (POLA.sign.test(kol)) { // tanda tangan: SPV membuat, Dept Head menambahkan; departemen sendiri; password baru saja dimasukkan
    if (aksi === 'hapus' || !sahTulis(k) || !baruSaja(k, kini) || deptDariNama(kol) !== deptSaya(k) || !baru) return false;
    if (aksi === 'buat') return peran(k) === 'spv' && !!baru.spv && baru.spv.opId === k.op && !('head' in baru) && (!('div' in baru) || get(k.saya, 'div', '') === baru.div);
    const berubah = [...new Set([...Object.keys(baru), ...Object.keys(lama)])].filter(x => !sama(baru[x], lama[x]));
    return peran(k) === 'head' && !('head' in lama) && berubah.every(x => x === 'head') && !!baru.head && baru.head.opId === k.op;
  }
  if (POLA.audit.test(kol)) { // jejak audit: hanya bisa ditambah
    if (aksi === 'hapus' || !baru) return false;
    if (aksi === 'ubah') return sama(baru, lama);
    if (sahTulis(k) && baru.by && baru.by.id === k.op) return true;
    // sebelum login hanya "login gagal/terkunci" dengan bentuk dan ukuran tetap
    return ['login.fail', 'login.lock'].includes(baru.act) && hanya(baru, ['id', 't', 'day', 'month', 'by', 'act', 'obj', 'det', 'h']) && baru.id === id
      && hanya(baru.by, ['id', 'name', 'role']) && hanya(baru.obj, ['k', 'id', 'label']) && teks(baru.by.id, 80) && teks(baru.by.name, 80)
      && teks(baru.obj.id, 80) && teks(baru.obj.label, 80) && hanya(baru.det, ['percobaan']) && teks(baru.h, 100);
  }
  if (kol === 'models' || kol === 'train') return aksi === 'hapus' ? admin(k) : sahTulis(k);
  if (kol === 'stats') return sahTulis(k);
  if (kol === 'presence') return sah(k) && id === k.op;
  if (kol === 'avatars' || kol === 'avthumb') return sah(k) && (id === k.op || bolehKelola(k, p, id));
  return false;
}
export const bolehFoto = { unggah: sahTulis, lihat: sah };
// super admin: pemilik sistem. Bila belum ada akun super admin yang aktif, admin Pharma ("prod") yang memegang peran ini
// (sama dengan aplikasi: isSuperAcct). Dipakai untuk keputusan yang berlaku di SEMUA departemen, mis. AI pemeriksa.
export function superAdmin(k, p) {
  if (!admin(k)) return false; if (k.saya.super === true) return true;
  if (deptSaya(k) !== 'prod') return false;
  for (const { data: o } of p.daftar('operators')) if (o && o.super === true && o.active !== false) return false;
  return true;
}
export { sah, sahTulis, admin };
