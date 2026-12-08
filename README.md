# CleanRoom Sense

**Cleanroom environmental monitoring from a phone camera.** Operators photograph the room's instruments (Magnehelic gauge, dial thermohygrometer, glass thermometer, digital thermohygrometer, LED controller); the app reads the numbers on the device, the operator confirms them, and the system produces the signed monthly form and yearly recap.

**Pemantauan lingkungan ruang bersih dari kamera HP.** Operator memotret alat ukur di ruangan; aplikasi membaca angkanya langsung di HP, operator mengonfirmasi, lalu sistem menyusun formulir bulanan berparaf dan rekap tahunan.

[English](#english) · [Bahasa Indonesia](#bahasa-indonesia) · **Live demo:** https://bewinpasaribu.github.io/cleanroom-sense/ (login `Admin Demo` / `demo1234`)

<p align="center">
  <img src="media/layar/02-dashboard.png" width="64%" alt="Dashboard">
  <img src="media/layar/03b-baca-controller-led.png" width="16%" alt="Reading an LED controller">
  <img src="media/layar/04-baca-magnehelic.png" width="16%" alt="Reading a Magnehelic gauge">
</p>

---

## English

### The problem
In a pharmaceutical plant, every production room must be checked daily for temperature, relative humidity (RH) and differential pressure. On paper this means: writing numbers by hand across dozens of rooms, misread gauges, missing signatures, and hours spent retyping forms into Excel at the end of the month. Auditors want proof that the number written is the number on the instrument.

### What it does
- **Record from a photo.** The photo is taken inside the app (gallery photos older than 15 minutes are rejected) and stamped with server time, room and operator.
- **On-device reading engine** — no cloud AI, no per-photo cost:
  - Magnehelic 0–60 Pa, dial thermohygrometer and glass thermometer: scale numbers are read with an OCR model (PaddleOCR running in ONNX Runtime Web), then the needle / liquid position is measured geometrically. No per-instrument calibration.
  - LED controller (two red 7-segment displays: left = temperature, right = RH): colour segmentation + segment decoding.
  - Digital LCD thermohygrometer: a one-time profile per instrument model; the number is read two independent ways and only offered when both agree.
  - **Knows when to refuse.** Far, tilted, glare or obstructed photos are rejected with a specific hint ("move back so both controllers are fully in frame"). Digital readings are capped at "medium confidence" and must be matched by the operator.
  - **Learns from corrections** per instrument per room, but only when a leave-one-out test proves the correction is more accurate.
- **Alert / Action limits** per room, flagged the moment a record is saved.
- **Approval chain**: operator → supervisor → department head, with signature specimens; records are never edited or deleted, only superseded.
- **Exports**: monthly form as Excel and PDF (initials embedded), raw CSV, yearly recap (3 sheets: temperature, RH, pressure).
- **Second-opinion model** (server): trains monthly on signed-off records, is tested on held-out recent photos, and is only used after a super admin approves it.
- **Audit trail**: login, every change, approvals and model versions are logged; photos are fingerprinted (SHA-256) and kept 5 years.
- **Bilingual interface**: Bahasa Indonesia / English switch on the sign-in screen and the top bar, remembered per device. Official forms, exports and evidence photos stay in Indonesian.

### Two ways to deploy
| | `fb/` Firebase | `srv/` Self-hosted server |
|---|---|---|
| Hosting | Firebase Hosting | Any machine with Node.js ≥ 22.13 |
| Data | Firestore + Storage | SQLite (built into Node.js) + photo folder |
| Internet | required | not required (works on a factory LAN) |
| Third-party npm packages at runtime | Firebase SDK | **none** |

Both are built from one source file, `app/pemantauan-ruang.html`:

```bash
npm run build          # -> out/firebase and out/server
cd out/server && cp konfig.contoh.json konfig.json && npm start
```
Phone cameras only open over HTTPS — put the server behind a certificate the phones trust. Firebase setup: `fb/deploy/PANDUAN-DEPLOY.md`.

### Testing
**346 automated tests, 346 passed** — 234 app tests in a real browser (Playwright, including 11 for the language switch), 37 server security-rule tests, 39 end-to-end tests (browser + real server, zero requests to the internet), 16 second-opinion-model tests, 7 backup tests, 13 retention / integrity tests. Source in `tests/`.

Reading-engine accuracy on labelled factory photos:

| Instrument | Result |
|---|---|
| Magnehelic (20 photos) | 16 confident and correct (±1.5 Pa); 2 confident but off by 1.7 / 2.3 Pa; rest asked for a retake |
| Dial thermohygrometer (5) | 4 of 4 usable photos correct; 1 hard photo flagged as uncertain |
| Glass thermometer (3) | 2 of 2 usable correct (0.1 and 0.3 °C off) |
| LED controller, two displays (10) | 10/10 temperature and RH correct; 108 photo variations: 0 wrong, rest refused |
| Digital LCD with profile (38, 5 models) | 18 offered, 0 wrong; 168 variations: 85 offered, 2 wrong (very blurred / 6° tilt) |
| Non-instrument images (29 × 3 readers) | 0 out-of-range numbers |

These numbers show the engine works and knows when to refuse; they are not a formal validation. The factory test photos are not published (they show a real production site); `docs/contoh-foto/` holds cropped samples you can try in the demo.

### Demo
`docs/` is a static copy of the app with a browser-only data layer (`localStorage`) and six sample rooms — nothing is sent anywhere. Switch to **English** with the language button at the top right if you like. Open **Record** (*Catat*), pick *R04* (LED) or *R01* (Magnehelic), and upload a photo from `docs/contoh-foto/`.

<p align="center"><img src="media/layar/08-dashboard-english.png" width="70%" alt="Dashboard in English"></p>

### Stack
Vanilla JavaScript (no framework), ONNX Runtime Web + PaddleOCR models, ExcelJS, pdf-lib, PDF.js, Node.js 22 (`node:sqlite`, `worker_threads`), Firebase (optional), Playwright for tests.

### Repository layout
```
app/        single-file source of the web app
fb/         Firebase build script, adapter, security rules, reading engine (ai/), test page (uji-ai/)
srv/        self-hosted server: server/, client connector, admin tools (backup, accounts, health check)
tests/      automated test suites (test photos not included)
docs/       live demo (GitHub Pages) + sample photos
media/      screenshots
```
More detail: [ARCHITECTURE.md](ARCHITECTURE.md).

---

## Bahasa Indonesia

### Masalah
Di pabrik farmasi, setiap ruang produksi wajib dicek setiap hari: suhu, kelembaban (RH) dan perbedaan tekanan. Dengan kertas: angka ditulis tangan di puluhan ruangan, jarum salah baca, paraf terlewat, dan berjam-jam mengetik ulang ke Excel di akhir bulan. Auditor ingin bukti bahwa angka yang ditulis sama dengan angka di alat.

### Yang dilakukan sistem ini
- **Catat dari foto** yang diambil di aplikasi (foto galeri > 15 menit ditolak), dengan jam server, ruangan dan nama operator.
- **Mesin baca di HP**, tanpa layanan AI awan dan tanpa biaya per foto:
  - Magnehelic, thermohygro jarum, termometer kaca: angka skala dibaca model OCR (PaddleOCR di ONNX Runtime Web), posisi jarum/cairan dihitung. Tanpa kalibrasi per alat.
  - Controller LED (dua layar merah: kiri suhu, kanan RH).
  - Thermohygro digital (LCD): profil sekali per model alat; angka dibaca dua cara dan hanya ditawarkan bila sepakat.
  - **Tahu kapan menolak**: foto jauh, miring, silau atau tertutup diminta foto ulang dengan petunjuk jelas. Bacaan digital dibatasi "keyakinan sedang" dan wajib dicocokkan operator.
  - **Belajar dari koreksi** per alat per ruangan, hanya bila terbukti lebih tepat.
- **Batas Alert/Action** per ruangan, langsung ditandai saat disimpan.
- **Alur persetujuan** operator → SPV → Dept Head dengan spesimen paraf; catatan tidak bisa diubah/dihapus.
- **Ekspor** formulir bulanan Excel & PDF berparaf, CSV, rekap tahunan.
- **AI pemeriksa** di server: berlatih bulanan dari catatan yang sudah ditandatangani, diuji dengan foto terbaru, dipakai setelah disetujui super admin.
- **Jejak audit** lengkap; foto bersidik SHA-256 dan disimpan 5 tahun.
- **Dua bahasa**: saklar Bahasa Indonesia / English di layar masuk dan bilah atas, diingat per perangkat. Formulir resmi, ekspor dan foto bukti tetap berbahasa Indonesia.

### Dua cara pasang
- `fb/` — Firebase (Hosting + Firestore + Storage), butuh internet.
- `srv/` — server sendiri dengan Node.js ≥ 22.13, SQLite bawaan, **tanpa pustaka pihak ketiga**, jalan di jaringan lokal pabrik tanpa internet.

```bash
npm run build          # -> out/firebase dan out/server
cd out/server && cp konfig.contoh.json konfig.json && npm start
```

### Pengujian
**346 uji otomatis, 346 lulus** (aplikasi di browser, saklar bahasa, aturan keamanan server, ujung-ke-ujung, AI pemeriksa, cadangan, masa simpan). Hasil ketepatan mesin baca ada di tabel bagian English di atas. Foto uji asli dari pabrik tidak dipublikasikan; contoh foto yang sudah dipotong ada di `docs/contoh-foto/`.

### Demo
Buka https://bewinpasaribu.github.io/cleanroom-sense/, masuk dengan `Admin Demo` / `demo1234`, pilih **Catat** → *R04* (LED) atau *R01* (Magnehelic), lalu unggah foto dari `docs/contoh-foto/`. Data demo hanya tersimpan di browser Anda.

---

**Author / Pembuat:** Bewin Pasaribu — production administration, 12+ years in pharmaceutical manufacturing; S1 Information Systems.

© 2026 Bewin Pasaribu. All rights reserved. The source is public for portfolio review; contact the author for any other use. PaddleOCR models and ONNX Runtime are © their respective authors under the Apache 2.0 / MIT licenses.
