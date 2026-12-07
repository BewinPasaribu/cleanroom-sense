# Panduan upload CleanRoom Sense ke Firebase

Project Firebase: **proyek-firebase-anda** → alamat aplikasi: **https://proyek-firebase-anda.web.app**

Isi folder ini:

| File / folder | Fungsi |
|---|---|
| `public/` | Aplikasi CleanRoom Sense: `index.html`, `css/`, `js/` (kode aplikasi per bagian), `assets/` (foto & formulir asli), `vendor/` (library) — rincian di README.md |
| `firestore.rules` | Aturan keamanan database |
| `storage.rules`, `firebase-dengan-storage.json` | Aturan & pengaturan Firebase Storage (dipakai nanti setelah paket Blaze) |
| `firebase.json`, `.firebaserc`, `firestore.indexes.json` | Pengaturan upload (jangan diubah) |

---

## Mode paket gratis (Spark) — untuk presentasi ke manajemen

Paket ini **tidak memerlukan paket Blaze**. Foto instrumen (sudah dikompres ±40 KB) disimpan di database Firestore, bukan di Firebase Storage. Cukup untuk uji coba dan presentasi (±15.000 foto).

Batas paket gratis yang perlu diketahui: 50.000 baca & 20.000 tulis data per hari, unduhan hosting 360 MB per hari (aplikasi ±4,6 MB saat pertama dibuka, selanjutnya browser hanya mengecek apakah ada versi baru, sehingga hampir tidak memakai kuota). Bila batas harian tercapai, aplikasi berhenti sementara sampai esok hari (tidak ada tagihan).

Layanan yang harus sudah aktif di Firebase Console: **Authentication (Email/Password)** dan **Firestore Database**. Storage **tidak** perlu diaktifkan.

## A. Persiapan (sekali saja)

1. Install **Node.js versi LTS** dari https://nodejs.org (klik tombol LTS, lalu Next sampai selesai).
2. Ekstrak file zip ini, misalnya ke `C:\gsense-firebase`.
3. Buka folder itu di File Explorer, klik kolom alamat di atas, ketik `cmd`, tekan Enter.
   Jendela hitam (Command Prompt) akan terbuka di folder tersebut.
4. Ketik perintah ini lalu Enter (menginstal alat Firebase):

   ```
   npm install -g firebase-tools
   ```

5. Login ke akun Google pemilik project:

   ```
   firebase login
   ```

   Browser akan terbuka. Pilih akun Google yang dipakai membuat project proyek-firebase-anda, lalu klik **Allow**.

## B. Upload aplikasi

Di Command Prompt yang sama (masih di folder `gsense-firebase`), ketik:

```
firebase deploy
```

- Tunggu sampai muncul **Deploy complete!** beserta alamat `https://proyek-firebase-anda.web.app`.

## C. Langkah pertama setelah online (penting, lakukan segera)

1. Buka **https://proyek-firebase-anda.web.app** di browser.
2. Layar akan meminta **membuat akun pertama**. Isi nama (misalnya `Operator Demo`) dan password minimal 6 karakter. Akun ini otomatis menjadi **admin**.
   > Hanya akun pertama yang bisa dibuat dari layar ini. Setelah itu layar pembuatan akun tertutup selamanya, jadi lakukan segera setelah upload.
3. Masuk dengan nama dan password tadi.
4. Menu **Operator**: isi NIK untuk akun Anda sendiri, lalu tambahkan akun operator, SPV, dan Dept Head (masing-masing dengan NIK dan password awal). Mereka wajib mengganti password saat login pertama.
5. Menu **Ruangan**: masukkan 45 ruangan beserta standarnya.
6. Menu **Alat**: kalibrasi profil alat ukur seperti biasa.
7. Menu **Operator** → unggah spesimen paraf untuk SPV dan Dept Head.

## D. Setelah manajemen menyetujui (pindah ke paket Blaze)

1. Firebase Console → upgrade ke **Blaze**, pasang Budget alert (bagian F).
2. Firebase Console → **Storage → Get started**, lokasi **us-central1**, mode **Production**.
3. Buka `public/js/firebase-config.js`, ubah baris terakhir menjadi `window.GS_FB_FOTO = "storage";`
4. Upload dengan pengaturan Storage:

   ```
   firebase deploy --config firebase-dengan-storage.json
   ```

   Bila muncul pertanyaan izin Storage membaca Firestore (*cross-service rules*), jawab **Y**.

Foto yang sudah tersimpan selama mode gratis tetap ada di database; foto baru masuk ke Storage.

## E. Bila ada perubahan aplikasi

1. Ganti isi folder `public/` **dan** berkas `firestore.rules` serta `firebase.json` dengan yang baru (ekstrak ZIP baru menimpa folder lama).
2. Jalankan lagi `firebase deploy` dari folder ini (atau `firebase deploy --config firebase-dengan-storage.json` bila sudah memakai Storage).
3. **Cek versi di HP/tablet**: buka aplikasi, lihat tulisan kecil di bawah form login (dan di bawah menu samping), misalnya `CleanRoom Sense versi 136 · 22 Nov 2026`. Bila masih versi lama:
   - tutup tab aplikasi lalu buka lagi, atau tarik layar ke bawah untuk muat ulang;
   - bila tetap lama (biasanya hanya sekali, untuk versi sebelum 125): Chrome → ⋮ → Setelan → Privasi → Hapus data penjelajahan → *Gambar & file dalam cache*.
   Mulai versi 125 aplikasi tidak lagi disimpan lama oleh browser, jadi perubahan berikutnya langsung terlihat.
4. Tab aplikasi yang masih terbuka di HP lain sebelum upload perlu **dimuat ulang**. Bila tidak, saat menyimpan akan muncul pesan "Tidak diizinkan menyimpan. Muat ulang aplikasi…" — ini normal, cukup muat ulang.

**Bila `firebase deploy` gagal di bagian rules** (pesan merah menyebut `firestore.rules`): jalankan `firebase deploy --only hosting` agar aplikasi tetap terunggah, lalu simpan pesan galatnya untuk diperiksa. Aplikasi baru tetap berjalan dengan aturan lama.

## F. Pemeriksaan keamanan (opsional, 5 menit)

Setelah semua akun dibuat, coba hal berikut untuk memastikan aturan keamanan aktif:

- Login sebagai operator → pastikan menu Ruangan, Alat, Operator, Log tidak muncul.
- Buka https://proyek-firebase-anda.web.app di jendela penyamaran (incognito) tanpa login → tidak ada data yang terlihat.
- Di Firebase Console → **Firestore → Rules → Rules Playground**, simulasi `delete` pada dokumen `records/...` → harus **Denied**.

## G. Biaya

- Database, login, dan hosting: masuk kuota gratis untuk pemakaian CleanRoom Sense.
- Kuota harian paket gratis: 50.000 baca & 20.000 tulis database per hari. Pemakaian CleanRoom Sense (45 ruangan, beberapa pengguna) jauh di bawahnya; tanda "sedang online" sekarang hanya diperbarui tiap 5 menit dan berhenti saat aplikasi tidak dibuka, agar kuota aman.
- Foto: mode gratis memakai kuota database 1 GB; setelah Blaze, Storage gratis 5 GB bila lokasinya us-central1 / us-east1 / us-west1.
- Saat sudah Blaze: pasang **Budget alert** di Firebase Console → ⚙ → **Usage and billing** → **Details & settings** → *Create budget* (misalnya Rp50.000/bulan) agar ada email peringatan.

## H. Ringkasan keamanan yang sudah dipasang

- Password tidak pernah tersimpan di database; login memakai Firebase Authentication (NIK atau nama).
- Hanya akun yang login dan aktif yang bisa membaca data; operator yang dinonaktifkan langsung tidak bisa membaca/menulis.
- Akun dengan password sementara belum bisa menulis data sampai password diganti.
- Data ruangan, operator, paraf, dan pengaturan hanya bisa diubah admin.
- Catatan suhu/RH/tekanan hanya bisa **ditambah** atas nama akun yang login; tidak bisa diubah atau dihapus siapa pun.
- Tanda tangan SPV/Dept Head hanya oleh peran itu sendiri dan wajib memasukkan password ulang (berlaku 10 menit).
- Log aktivitas tidak bisa diubah atau dihapus.
- Reset password oleh admin membuat akun login lama langsung tidak berlaku.
- Foto instrumen (di database maupun Storage) tidak bisa ditimpa atau dihapus.
- Admin departemen (QC, dll.) hanya bisa mengelola akun, ruangan, dan paraf departemennya sendiri; tidak bisa membuat atau mengubah super admin.
- Catatan dan tanda tangan hanya bisa ditulis di departemen sendiri.
- Jam catatan dicek terhadap jam server Google (selisih maksimal 30 menit) — catatan tidak bisa dimundurkan/dimajukan meskipun ditulis langsung ke database.
- HP yang zona waktunya bukan WIB ditolak saat menyimpan (jam di formulir selalu WIB).
- Foto lama dari galeri (lebih dari 15 menit) ditolak; foto harus diambil saat itu juga.
- Log "login gagal" dari luar hanya bisa ditulis dengan bentuk dan ukuran tetap (tidak bisa dipakai untuk membanjiri database).
- Ekspor CSV menetralkan isian yang bisa menjadi rumus Excel berbahaya.
- Header keamanan situs: Content-Security-Policy, larangan dibingkai situs lain, dan aplikasi tidak disimpan lama di cache browser.

### Risiko yang masih ada (untuk diketahui manajemen)

- Siapa pun bisa mengecek apakah sebuah NIK terdaftar (tanpa melihat datanya). Bisa ditutup nanti dengan **Firebase App Check** (gratis).
- Admin Pharma diperlakukan setara super admin (sesuai cara kerja aplikasi). Batasi jumlah admin Pharma.
- Pengguna yang login bisa *membaca* data departemen lain (tidak bisa mengubah).
- Pengguna yang login bisa mengajari AI pembaca dengan contoh yang salah; admin bisa menghapus model AI bila perlu.



## H. Mesin baca tanpa kalibrasi

Menu **Catat** membaca tiga jenis alat tanpa kalibrasi. Angka skala di foto dibaca sendiri, lalu jarum atau ujung cairan dicari.

| Alat | Sejak versi | Syarat |
|---|---|---|
| Magnehelic (pintu terbuka dan tertutup) | 130 | Skala 0–60 Pa, angka skala terlihat |
| Thermohygro jarum | 132 | Model putih dua jarum (suhu dan RH) dan model bingkai emas (hanya suhu) |
| Termometer kaca | 132 | Skala -20 sampai 30 °C; angka 10, 20, 30 dan ujung cairan merah terlihat utuh |

- Mesin baca berjalan di HP. Foto tidak dikirim ke layanan luar.
- Saat pertama kali memotret salah satu alat di atas, HP mengunduh mesin baca ±26 MB (sekali saja, sesudahnya tersimpan di HP). Lakukan ini sekali di jaringan Wi-Fi sebelum dipakai operator.
- Paket gratis Firebase membatasi unduhan 360 MB per hari, jadi cukup untuk sekitar 13 HP baru per hari.
- Bila foto tidak terbaca dengan yakin (terlalu jauh, miring, silau, angka tertutup), aplikasi meminta foto ulang atau isi manual.
- Thermohygrometer digital masih memakai profil kalibrasi di menu Alat.
- Halaman uji terpisah ada di `https://proyek-firebase-anda.web.app/uji-ai/` (tanpa login, tidak menyimpan data).
- Cek cepat setelah setiap deploy atau pindah server: buka `/uji-ai/cek.html` di HP operator dan tekan **Jalankan cek**. Enam foto contoh dibaca dan dibandingkan dengan nilai seharusnya; hasilnya harus **6 dari 6**.
- Aturan keamanan situs (CSP) mengizinkan WebAssembly dari situs sendiri (`'wasm-unsafe-eval'`); ini dibutuhkan mesin baca dan tidak mengizinkan skrip dari luar.
