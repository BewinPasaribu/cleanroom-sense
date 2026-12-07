# CleanRoom Sense — aplikasi dan server

Cleanroom Environmental Monitoring: pencatatan suhu, kelembaban (RH) dan tekanan ruang dari foto alat ukur, dengan mesin baca yang berjalan di perangkat operator.

Folder ini adalah **kode sumber sekaligus yang dijalankan**. Tidak ada langkah kompilasi dan tidak ada pustaka yang perlu diunduh (`npm install` tidak diperlukan).

## Menjalankan

```bash
# prasyarat: Node.js 22.13 atau lebih baru (22 LTS / 24 LTS)
cp konfig.contoh.json konfig.json      # lalu sesuaikan (port, folder data, HTTPS)
npm start                               # = node server/server.mjs
```

Buka alamat server di browser, lalu **segera buat akun pertama** (menjadi admin). Kamera HP hanya bisa dibuka lewat **HTTPS**; lihat `dok/02` pada paket serah terima.

## Struktur

```
proyek/
├── package.json            perintah "npm start"; tanpa dependensi
├── konfig.contoh.json      contoh pengaturan → salin menjadi konfig.json
├── server/
│   ├── server.mjs          server HTTP(S): berkas aplikasi, login & sesi, API data, foto, pemberitahuan perubahan (SSE)
│   ├── aturan.mjs          ATURAN KEAMANAN: siapa boleh membaca/menulis apa (diperiksa di server untuk setiap permintaan)
│   └── penyimpanan.mjs     lapisan database (SQLite bawaan Node.js) dan berkas foto
├── data/                   dibuat saat server pertama kali menyala (JANGAN dihapus; inilah yang dicadangkan)
│   ├── gsense.db           database
│   └── foto/<tahunbulan>/  foto bukti
└── public/                 aplikasi yang dikirim ke browser
    ├── index.html          kerangka halaman (login, menu, form, dialog)
    ├── css/gsense.css      seluruh tampilan
    ├── js/
    │   ├── penghubung-server.js   penghubung aplikasi ↔ server (satu-satunya berkas yang memanggil api/)
    │   ├── tema-awal.js           memasang tema sebelum halaman tampil
    │   └── app/01…16-*.js         aplikasi; berbagi satu ruang nama, HARUS dimuat sesuai nomor
    │       ├── 01-dasar.js                 fungsi bantu umum & status aplikasi
    │       ├── 02-mesin-baca-ai.js         pembaca angka tujuh-segmen (thermohygro digital), garis, jarum lama
    │       ├── 03-menu-dan-ruangan.js      perpindahan menu, kartu ruangan
    │       ├── 04-simpan-catatan.js        validasi nilai, batas Alert/Action, simpan catatan
    │       ├── 05-kamera.js                kamera, pelurusan foto, pemanggilan mesin baca tanpa kalibrasi
    │       ├── 06-belajar-ai.js            pembaca digital belajar dari koreksi operator
    │       ├── 07-alat-dan-ruangan.js      profil/kalibrasi alat & pengaturan ruangan
    │       ├── 08-riwayat-ekspor.js        riwayat, ekspor Excel/PDF/CSV, rekap tahunan
    │       ├── 09-akun-login.js            login (NIK/nama), sesi, password, operator, paraf
    │       ├── 10-dashboard.js             dashboard & status online
    │       ├── 11-paraf-tanda-tangan.js    spesimen paraf & tanda tangan SPV/Dept Head
    │       ├── 12-tema-avatar-log.js       tema, avatar, log aktivitas (jejak audit)
    │       ├── 13-efek-tampilan.js         efek sentuh & animasi
    │       ├── 14-departemen.js            pemisahan data per departemen
    │       ├── 15-mulai.js                 memulai aplikasi: sambung penyimpanan & muat data
    │       └── 16-super-admin-dan-kaca.js  ringkasan semua departemen, transisi, kartu kaca
    ├── ai/                 mesin baca (gsocr.js, gslcd.js + model PaddleOCR + ONNX Runtime)
    ├── uji-ai/             halaman uji mesin baca (index.html) dan cek mandiri 6 foto contoh (cek.html)
    ├── assets/             gambar, huruf (assets/fonts/), formulir asli CRS-F01 & CRS-F02
    └── vendor/             ExcelJS, pdf-lib, pdf.js (versi tetap)
```

## Pengaturan (`konfig.json`)

| Kunci | Bawaan | Arti |
|---|---|---|
| `port`, `host` | 8080, `0.0.0.0` | alamat dengar server |
| `data` | `./data` | folder database dan foto |
| `tls` | `null` | `{ "cert": "…/fullchain.pem", "key": "…/privkey.pem" }` bila server ini sendiri yang melayani HTTPS |
| `proxy` | `false` | `true` bila ada proxy (Nginx/IIS) di depan yang melayani HTTPS dan meneruskan `X-Forwarded-Proto`/`X-Forwarded-For` |
| `kuotaFotoGB` | 20 | batas total ukuran foto bukti. Sejak v144 **ditegakkan**: bila terlampaui, unggah foto ditolak (507 `kuota-penuh`) dan operator diminta menghubungi admin/IT. Admin melihat peringatan sejak 80%. Naikkan bila disk masih cukup |
| `cadanganDiskMB` | 1024 | sisa disk minimal di folder data. Bila kurang, unggah foto ditolak (507 `disk-penuh`) agar database tidak ikut rusak karena disk penuh |
| `retensiFoto.tahun` | 5 | masa simpan foto bukti (CPOB 2024 butir 10.11; keputusan pertemuan Dept Head). **Minimal 5**: angka lebih kecil diabaikan. Hanya dipakai untuk tampilan dan perkiraan kapasitas — server tidak punya jalur hapus foto sama sekali, jadi foto tersimpan selama server dan cadangannya ada |
| `periksaFoto.jadwal` | tanggal 1, jam 3 (WIB) | pemeriksaan keutuhan bulanan: setiap foto dibaca ulang dan dicocokkan dengan sidik SHA-256-nya; hasil di halaman Alat dan Log aktivitas (`foto.periksa` / `foto.bermasalah`). `periksaFoto.mati: true` mematikannya (tidak dianjurkan) |
| `aiPemeriksa.maksContoh` | 3000 | jumlah foto latihan TERBARU per jenis alat yang dipakai satu kali latihan (membatasi memori; ±60 MB per 3.000 foto) |
| `aiPemeriksa.memoriMB` | 768 | batas memori thread latihan AI pemeriksa. Bila terlampaui, latihan bulan itu gagal dan tercatat di Log; server tetap berjalan |

Variabel lingkungan `GS_PORT`, `GS_HOST`, `GS_DATA`, `GS_PROXY=1`, `GS_KONFIG` menimpa isi berkas.

## Catatan untuk pengembang

- Aplikasi tidak memanggil server secara langsung; semua lewat `window.GSHOST` (data, foto, unduhan) dan `window.GSAKUN` (akun) yang dibuat `js/penghubung-server.js`.
- Semua hak ditegakkan di `server/aturan.mjs`. Tampilan yang menyembunyikan menu hanyalah kenyamanan, bukan pengaman.
- Setelah mengubah berkas di `public/`: jalankan `alat/perbarui-versi.mjs`, lalu seluruh uji (`uji/jalankan-semua.sh`), lalu nyalakan ulang server.
- CSP melarang skrip sebaris dan sumber dari luar. Jangan menambah `<script>` sebaris, `onclick="…"`, atau tautan ke CDN.
