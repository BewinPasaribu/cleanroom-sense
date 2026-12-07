#!/usr/bin/env node
// CleanRoom Sense · jalankan setiap kali ada berkas di public/ yang diubah, sebelum server dinyalakan ulang.
// Menghitung ulang ?v=<sidik isi> agar HP operator langsung memuat berkas baru, dan (opsional) mengganti nomor versi yang tampil di layar login.
//   node perbarui-versi.mjs --versi "135 · 20 Nov 2026"
//   node perbarui-versi.mjs                      (hanya hitung ulang sidik)
import { args, proyek, perbaruiSidik, versiSekarang } from './lib.mjs';
const a = args(), dir = proyek(a);
const sebelum = versiSekarang(dir), n = perbaruiSidik(dir, { versi: typeof a.versi === 'string' ? a.versi : null });
console.log(`Proyek : ${dir}\nVersi  : ${sebelum}${typeof a.versi === 'string' ? '  ->  ' + versiSekarang(dir) : ''}\nTautan ?v= yang diperbarui: ${n}`);
console.log('Lanjut: nyalakan ulang server (nomor versi di catatan server ikut berubah).');
