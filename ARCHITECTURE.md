# Architecture

## One source, two deployments
```
app/pemantauan-ruang.html  (single file: markup, styles, 16 script sections, form templates)
        │  fb/build_fb.py  — splits into index.html, css/, js/app/01..16, assets/; swaps CDN libraries
        │                    for local vendor/ files; adds a ?v=<hash> to every file so phones never use a stale cache
        ▼
out/firebase/public  ──  js/firebase-adapter.js   → Firestore + Storage, rules in fb/deploy/*.rules
        │  srv/build_srv.py — replaces the data connector, removes cloud libraries, self-hosts fonts
        ▼
out/server/public    ──  js/penghubung-server.js  → srv/server (Node.js, no npm dependencies)
```
The app talks to storage only through one host object:
```js
window.GSHOST = { use: async name => ({ db, assets, user, downloads })[name] }
```
Swapping that object is how the same app runs on Firebase, on the self-hosted server, and in the browser-only demo (`docs/js/penghubung-server.js`).

## Language switch
`js/bahasa.js` (built from the `gs-i18n` block in the source) translates the interface between Bahasa Indonesia and English while it is displayed: a dictionary of ~1,000 phrases and ~270 sentence patterns (numbers, names and room codes pass through), applied to text nodes and `placeholder` / `title` / `aria-label` through a `MutationObserver`. Switching back restores the original text exactly. Data, the official Excel/PDF forms, CSV exports, the audit log and photo stamps are never translated. The choice is stored per device (`localStorage`).

## Reading engine (runs on the phone)
| Instrument | Method |
|---|---|
| Magnehelic, dial thermohygrometer, glass thermometer | PaddleOCR text detector + recogniser (ONNX Runtime Web, WASM) find the printed scale numbers; a fitted scale maps the needle angle / liquid top to a value. No per-instrument calibration. |
| LED controller | Red-pixel segmentation (tolerant of over-exposed yellow-white cores), digit boxes, 7-segment decoding; left display = °C, right = %RH; incomplete digits are rejected. |
| Digital LCD | Per-model profile (digit positions), read by segment pattern **and** by OCR; offered only when both agree. |

Safety rails: refuse when unsure, values clamped to the instrument range, digital readings capped at medium confidence, the operator confirms every number, the engine files are pinned by SHA-256 (`srv/alat/sidik-ai.json`).

**Learning from corrections:** per instrument per room, a bias is applied only after ≥10 independent samples and a leave-one-out test shows it reduces the error; size is capped and every adjustment is shown to the operator.

**Second-opinion model (server):** a worker thread trains monthly on records whose form has been signed by a supervisor, reading data one month at a time; it is tested on recent held-out photos, discarded if it fails, and only used after a super admin approves it with their password. Every run, approval and rollback is logged.

## Server (`srv/server`)
- `server.mjs` — HTTP(S), sessions, API, photo upload, server-sent events for live updates, server clock (WIB) as the only time source.
- `aturan.mjs` — access rules checked on every request: 5 roles, department boundaries, append-only records, login lock-out.
- `penyimpanan.mjs` — `node:sqlite` database + photo folder; photos fingerprinted, no delete path for 5 years, monthly integrity check.
- `alat/` — incremental backup with SHA-256 manifest, account recovery, health check, version update.

## Tests (`tests/`)
Playwright drives the real app against a mock store, a real temporary server, or both. `jalankan-semua.sh` runs all 335. The reading-engine tests need the labelled factory photos, which are not in this repository.
