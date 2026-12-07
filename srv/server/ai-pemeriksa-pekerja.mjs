// CleanRoom Sense · pekerja latihan AI pemeriksa (berjalan di thread terpisah agar server tetap melayani pengguna saat berlatih).
// Sejak v149 pekerja ini juga MENGUMPULKAN foto latihan sendiri lewat sambungan database hanya-baca, sebulan demi sebulan,
// sehingga thread utama server tidak tertahan dan memorinya dilepas lagi setelah latihan selesai.
import { parentPort, workerData } from 'node:worker_threads';
import { latihSaluran, keSimpan, kumpulkan } from './ai-pemeriksa.mjs';
import { bukaPenyimpanan } from './penyimpanan.mjs';
let data = workerData.data;
if (!data) { const P = bukaPenyimpanan(workerData.dir, { baca: true }); try { data = kumpulkan(P, { maks: workerData.opsi.maksContoh }).data; } finally { P.tutup(); } }
const hasil = {};
for (const [ch, contoh] of Object.entries(data)) {
  if (!contoh.length) continue;
  const r = latihSaluran(ch, contoh.map(c => ({ ...c, x: c.x instanceof Uint8Array ? c.x : Uint8Array.from(c.x) })), workerData.opsi || {});
  if (r.model) { r.bobot = keSimpan(r.model); delete r.model; }
  hasil[ch] = r; parentPort.postMessage({ jenis: 'kemajuan', ch, putusan: r.putusan });
}
parentPort.postMessage({ jenis: 'selesai', hasil });
