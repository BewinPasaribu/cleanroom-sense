// CleanRoom Sense · ukur ketepatan mesin baca tanpa kalibrasi pada foto berlabel (nilai "asli" dibaca mata dari foto).
// Membuka halaman /uji-ai/ dari folder situs, memasukkan tiap foto, dan mencatat hasilnya ke out/akurasi.json dan out/akurasi.csv.
//   node t_akurasi.js            (situs: ../proyek/public, atau APP=<folder public>)
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), http = require('http');
const SITE = process.env.APP || path.join(__dirname, '..', 'proyek', 'public'), IMG = n => path.join(__dirname, 'img', n + '.jpg');
// Magnehelic: nilai asli (Pa). Lulus bila "yakin" dan selisih ≤ 1,5 Pa.
const GAUGE = { u_g_pa: 37.5, g_31: 14.7, g_33: 0, g_7: 0, g_45: 12, g_25: 7.5, g_35: 0.9, g_37: 0.5, g_49: 2.7, g_51: 1.7, g_54: 1.3, g_57: 8.4, g_5: 11.4, g_15: 9.3, g_4: 15.5, g_6: 11.7, g_8: 12.1, g_39: 14.5, g_53: 14.4, g_32: 1.3 };
const GAUGE_JAUH = ['g_19', 'g_59']; // foto dari jauh: yang benar adalah MENOLAK atau tidak yakin
// Thermohygro jarum: rentang yang diterima [suhu] atau [suhu, RH]; null = foto sulit, yang benar adalah tidak yakin
const DIAL = { d_10: [[23, 25], [63.5, 66]], d_23: [[23.5, 25], [63, 65.5]], d_22: [[26, 28.5]], d_55: [[26, 28.5]], d_21: null };
// Termometer kaca: nilai asli (°C), lulus bila selisih ≤ 0,6; 'tolak' = angka skala terpotong, yang benar adalah menolak
const GLASS = { k_28: 6, k_47: 10, k_41: 'tolak' };
const TY = { html: 'text/html; charset=utf-8', js: 'text/javascript', wasm: 'application/wasm', css: 'text/css', txt: 'text/plain', jpg: 'image/jpeg' };
(async () => {
  const srv = http.createServer((q, r) => { let f = decodeURIComponent(q.url.split('?')[0]); if (f.endsWith('/')) f += 'index.html'; fs.readFile(path.join(SITE, f), (e, d) => { if (e) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'Content-Type': TY[f.split('.').pop()] || 'application/octet-stream' }); r.end(d); }); });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); const base = 'http://127.0.0.1:' + srv.address().port;
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(), rows = [];
  await p.goto(base + '/uji-ai/'); await p.waitForFunction(() => window.__uji && window.__uji.ready(), null, { timeout: 180000 });
  async function baca(kind, f) { await p.evaluate(() => { document.querySelector('#status').textContent = '…'; }); await p.check(`input[name=alat][value=${kind}]`, { force: true }); await p.setInputFiles('#fPick', IMG(f));
    await p.waitForFunction(() => /Selesai|Gagal/.test(document.querySelector('#status').textContent), null, { timeout: 240000 });
    return p.evaluate(() => { const x = window.__uji.last().r; return { tolak: !!x.fail, items: (x.items || []).map(i => ({ v: i.value, yakin: i.sure })), ms: x.ms }; }); }
  const catat = (alat, foto, asli, r, lulus, ket) => { rows.push({ alat, foto, asli, terbaca: r.tolak ? null : r.items.map(i => +i.v.toFixed(1)), yakin: r.tolak ? null : r.items.map(i => i.yakin), ms: Math.round(r.ms), lulus, ket }); console.log(`${lulus ? 'LULUS' : 'GAGAL'}  ${alat.padEnd(18)} ${foto.padEnd(7)} asli ${String(asli).padEnd(22)} terbaca ${r.tolak ? 'DITOLAK' : r.items.map(i => i.v.toFixed(1) + (i.yakin ? '' : ' (ragu)')).join(' / ')}  — ${ket}`); };
  for (const [f, t] of Object.entries(GAUGE)) { const r = await baca('gauge', f), y = !r.tolak && r.items[0].yakin, d = r.tolak ? null : Math.abs(r.items[0].v - t);
    catat('Magnehelic', f, t, r, y && d <= 1.5, r.tolak ? 'ditolak (minta foto ulang)' : !y ? `tidak yakin, selisih ${d.toFixed(1)} (minta foto ulang)` : `yakin, selisih ${d.toFixed(1)} Pa`); }
  for (const f of GAUGE_JAUH) { const r = await baca('gauge', f), y = !r.tolak && r.items[0].yakin; catat('Magnehelic (jauh)', f, 'harus menolak/ragu', r, !y, y ? 'YAKIN pada foto yang seharusnya ditolak' : 'tidak memaksakan angka'); }
  for (const [f, t] of Object.entries(DIAL)) { const r = await baca('dial', f), y = !r.tolak && r.items.every(i => i.yakin);
    if (t === null) catat('Thermohygro jarum', f, 'harus menolak/ragu', r, !y, y ? 'YAKIN pada foto sulit' : 'tidak memaksakan angka');
    else { const pas = !r.tolak && r.items.length === t.length && r.items.every((i, k) => i.v >= t[k][0] && i.v <= t[k][1]); catat('Thermohygro jarum', f, t.map(x => x.join('–')).join(' / '), r, y && pas, y ? (pas ? 'yakin, dalam rentang' : 'YAKIN tetapi di luar rentang') : 'tidak yakin (minta foto ulang)'); } }
  for (const [f, t] of Object.entries(GLASS)) { const r = await baca('glass', f), y = !r.tolak && r.items[0].yakin;
    if (t === 'tolak') catat('Termometer kaca', f, 'harus menolak/ragu', r, !y, y ? 'YAKIN pada foto yang seharusnya ditolak' : 'tidak memaksakan angka');
    else { const d = r.tolak ? null : Math.abs(r.items[0].v - t); catat('Termometer kaca', f, t, r, y && d <= 0.6, r.tolak ? 'ditolak' : `${y ? 'yakin' : 'tidak yakin'}, selisih ${d.toFixed(1)} °C`); } }
  // yang paling penting untuk GMP: tidak ada angka salah yang ditampilkan dengan "yakin"
  const yakinSalah = rows.filter(x => /YAKIN/.test(x.ket) || (x.yakin && x.yakin.every(Boolean) && !x.lulus && typeof x.asli === 'number'));
  const per = {}; for (const x of rows) { const k = x.alat; per[k] = per[k] || { lulus: 0, jumlah: 0 }; per[k].jumlah++; if (x.lulus) per[k].lulus++; }
  const ms = rows.map(x => x.ms).sort((a, b) => a - b), ring = { versi_situs: SITE, tanggal: new Date().toISOString(), per_alat: per, yakin_tetapi_salah: yakinSalah.map(x => x.foto), median_ms: ms[ms.length >> 1], maks_ms: ms[ms.length - 1] };
  console.log('\n== Ketepatan mesin baca:', Object.entries(per).map(([k, v]) => `${k} ${v.lulus}/${v.jumlah}`).join(' · '), '· yakin tetapi salah:', yakinSalah.length, '· median', ring.median_ms, 'ms');
  fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true }); fs.writeFileSync(path.join(__dirname, 'out', 'akurasi.json'), JSON.stringify({ ringkasan: ring, rinci: rows }, null, 1));
  fs.writeFileSync(path.join(__dirname, 'out', 'akurasi.csv'), 'alat;foto;asli;terbaca;yakin;ms;lulus;keterangan\n' + rows.map(x => [x.alat, x.foto, x.asli, x.terbaca ? x.terbaca.join('/') : 'ditolak', x.yakin ? x.yakin.map(v => v ? 'ya' : 'tidak').join('/') : '', x.ms, x.lulus ? 'ya' : 'tidak', x.ket].join(';')).join('\n') + '\n');
  await b.close(); srv.close();
})();
