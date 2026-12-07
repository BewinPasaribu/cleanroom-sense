# CleanRoom Sense — kode sumber (versi Firebase)

Cleanroom Environmental Monitoring: pencatatan suhu, kelembaban (RH), dan tekanan ruang produksi dari foto alat ukur, dengan AI pembaca yang berjalan di perangkat.

Cara upload ke Firebase: lihat **PANDUAN-DEPLOY.md**.

## Struktur folder

```
gsense-firebase/
├── PANDUAN-DEPLOY.md          langkah upload ke Firebase
├── README.md                  berkas ini
├── firebase.json              pengaturan hosting & aturan (jangan diubah)
├── .firebaserc                nama project: proyek-firebase-anda
├── firestore.rules            aturan keamanan database
├── firestore.indexes.json     indeks database (kosong, tidak diperlukan)
├── storage.rules              aturan keamanan foto
├── sumber/
│   ├── firebase-sdk-entry.js  daftar fungsi Firebase yang dikemas ke vendor/firebase-sdk.js
│   └── package.json           versi pasti Firebase SDK & esbuild; `npm install && npm run build:sdk` membangun ulang vendor/firebase-sdk.js
└── public/                    SEMUA yang di-upload ke https://proyek-firebase-anda.web.app
    ├── index.html             kerangka halaman (login, menu, form, dialog)
    ├── css/
    │   └── gsense.css         seluruh tampilan: warna, kaca, animasi, tema terang/gelap, tampilan HP
    ├── js/
    │   ├── firebase-config.js konfigurasi project Firebase
    │   ├── firebase-adapter.js penghubung aplikasi ↔ Firebase (login, database, foto, unduhan)
    │   ├── tema-awal.js       memasang tema sebelum halaman tampil
    │   └── app/               aplikasi, dimuat berurutan 01 → 16
    │       ├── 01-dasar.js                 fungsi bantu umum & status aplikasi
    │       ├── 02-mesin-baca-ai.js         AI pembaca foto: thermohygro digital & jarum, termometer kaca, Magnehelic
    │       ├── 03-menu-dan-ruangan.js      perpindahan menu, kartu ruangan
    │       ├── 04-simpan-catatan.js        validasi nilai, batas Alert/Action, simpan catatan, cek jam server
    │       ├── 05-kamera.js                kamera & pembacaan langsung
    │       ├── 06-belajar-ai.js            AI belajar dari koreksi operator
    │       ├── 07-alat-dan-ruangan.js      profil/kalibrasi alat & pengaturan ruangan
    │       ├── 08-riwayat-ekspor.js        riwayat, ekspor Excel/PDF/CSV, rekap tahunan
    │       ├── 09-akun-login.js            login (NIK/nama), sesi, password, operator, paraf
    │       ├── 10-dashboard.js             dashboard & status online
    │       ├── 11-paraf-tanda-tangan.js    impor spesimen paraf & tanda tangan SPV/Dept Head
    │       ├── 12-tema-avatar-log.js       tema, avatar, log aktivitas (jejak audit)
    │       ├── 13-efek-tampilan.js         efek sentuh & animasi
    │       ├── 14-departemen.js            pemisahan data per departemen
    │       ├── 15-mulai.js                 memulai aplikasi: sambung penyimpanan & muat data
    │       └── 16-super-admin-dan-kaca.js  ringkasan semua departemen, bar asisten, transisi menu, kartu kaca
    ├── assets/
    │   ├── img/               foto login, banner Dashboard & Catat, ikon
    │   └── templates/         formulir asli: CRS-F01 (Excel & PDF), CRS-F02 rekap tahunan
    ├── ai/                    mesin baca tanpa kalibrasi (Magnehelic, thermohygro jarum, termometer kaca)
    │   ├── gsocr.js           kode mesin baca: cari angka skala → geometri → jarum/ujung cairan → nilai
    │   ├── det.onnx, rec.onnx, keys.txt   model pembaca teks PaddleOCR PP-OCRv4
    │   └── ort.min.js, ort-wasm*.wasm     ONNX Runtime Web 1.17.3 (menjalankan model di browser)
    ├── uji-ai/                halaman uji mesin baca (index.html) dan cek mandiri 6 foto contoh (cek.html)
    └── vendor/                library pihak ketiga (versi tetap, tidak diambil dari internet)
        ├── firebase-sdk.js    Firebase JS SDK v12 (Auth, Firestore, Storage)
        ├── exceljs.min.js     ExcelJS 4.4.0   — membuat file Excel
        ├── pdf-lib.min.js     pdf-lib 1.17.1  — membuat file PDF
        ├── pdf.min.js         pdf.js 3.11.174 — membaca PDF spesimen paraf
        └── pdf.worker.min.js  pdf.js worker
```

## Catatan untuk pengembang

- Skrip di `js/app/` berbagi satu ruang nama dan **harus dimuat sesuai urutan nomornya** (sudah diatur di `index.html`).
- Data disimpan di Firestore (koleksi utama: `operators`, `config`, `records*`, `signoffs*`, `audit*`, `parafs`, `models`, `train`, `foto`). Paket gratis: foto di koleksi `foto/` (base64); paket Blaze: Storage folder `foto/<tahun-bulan>/`.
- Login memakai Firebase Authentication; password tidak pernah disimpan di database. Peta akun: `logins` (hash nama/NIK) → `acct` (akun login aktif) ↔ `uids`.
- Bagian kode yang khusus Firebase ditandai `FBM` (mode Firebase); aplikasi berbicara ke penyimpanan lewat antarmuka `window.GSHOST` yang disediakan `js/firebase-adapter.js`.
- Setelah mengubah berkas di `public/`, upload ulang dengan `firebase deploy`.
- Versi tampil di layar login & menu samping (meta `gsense-version` di `index.html`). Setiap berkas lokal dipanggil dengan `?v=<hash isi>` dan hosting mengirim `Cache-Control: no-cache`, sehingga HP selalu memuat versi terbaru.
- Setiap entri catatan membawa `ms` (jam pembuatan, milidetik); aturan Firestore menolak bila selisihnya dengan jam server lebih dari 30 menit.
