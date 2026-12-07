/* CleanRoom Sense · halaman uji mesin baca baru (tanpa kalibrasi): Magnehelic, thermohygro jarum, termometer kaca, controller LED, thermohygro digital (LCD). Tidak menyimpan apa pun. */
(() => {
  'use strict';
  const $ = s => document.querySelector(s), status = $('#status'), bar = $('#barFill');
  const FILES = [['../ai/det.onnx', 4.6], ['../ai/rec.onnx', 10.4], ['../ai/keys.txt', 0.03]];
  const ALAT = {
    gauge: { nama: 'Magnehelic', note: 'Skala 0–60 Pa. Pastikan angka skala 10–60 terlihat.' },
    dial: { nama: 'Thermohygro jarum', note: 'Dua model: putih dua jarum (suhu dan RH) dan bingkai emas (hanya suhu). Pastikan angka skala terlihat.' },
    glass: { nama: 'Termometer kaca', note: 'Pastikan angka 10, 20, 30 dan ujung cairan merah terlihat. Membaca butuh waktu lebih lama.' },
    lcd: { nama: 'Thermohygro digital', note: 'Layar angka (LCD) seperti HTC-1, HTC-2, ditech, testo. PERCOBAAN tanpa profil: angka dicari sendiri di seluruh foto. Suhu = baris paling atas (IN), RH = angka besar di bawahnya. Foto dari depan, zoom sampai angka layar cukup besar, hindari pantulan lampu.' },
    led: { nama: 'Controller LED', note: 'Dua controller berdampingan (mis. Autonics TK4S): kiri suhu, kanan RH. Hanya angka MERAH yang dibaca; angka hijau diabaikan. Foto kedua controller sekaligus, angka merah utuh dan tidak silau.' }
  };
  let E = null, last = null; const LOG = [];
  const fmt = v => (Math.round(v * 2) / 2).toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }); // dibulatkan ke 0,5
  const setBusy = b => document.querySelectorAll('label.btn').forEach(x => x.setAttribute('aria-disabled', b ? 'true' : 'false'));
  const alat = () => document.querySelector('input[name=alat]:checked').value;
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  async function fetchBytes(url, onProg) {
    const r = await fetch(url); if (!r.ok) throw new Error('gagal memuat ' + url);
    if (!r.body || !r.body.getReader) return new Uint8Array(await r.arrayBuffer());
    const rd = r.body.getReader(), chunks = []; let n = 0;
    for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); n += value.length; onProg(n); }
    const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out;
  }
  async function init() {
    setBusy(true); $('#alatNote').textContent = ALAT[alat()].note;
    try {
      ort.env.wasm.wasmPaths = '../ai/'; ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false;
      const total = FILES.reduce((s, f) => s + f[1], 0), got = [0, 0, 0], bufs = [];
      for (let i = 0; i < FILES.length; i++) bufs.push(await fetchBytes(FILES[i][0], n => { got[i] = n / 1048576; const g = got.reduce((a, b) => a + b, 0); status.textContent = `Mengunduh mesin baca… ${g.toFixed(1)} dari ±${total.toFixed(0)} MB (sekali saja)`; bar.style.width = Math.min(100, g / total * 100) + '%'; }));
      status.textContent = 'Menyalakan mesin baca…';
      E = await GSOCR.create(ort, { det: bufs[0], rec: bufs[1], dict: new TextDecoder().decode(bufs[2]), options: { executionProviders: ['wasm'] } });
      status.textContent = 'Siap. Pilih alat, lalu ambil foto.'; bar.style.width = '100%'; setBusy(false);
    } catch (e) { status.textContent = 'Mesin baca gagal dimuat: ' + (e && e.message || e) + '. Muat ulang halaman.'; }
  }
  async function toImage(file) { // foto -> RGBA, sisi terpanjang maks 1280, orientasi EXIF dihormati
    let bmp; try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { bmp = await new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => no(new Error('foto tidak bisa dibuka')); im.src = URL.createObjectURL(file); }); }
    const sc = Math.min(1, 1280 / Math.max(bmp.width, bmp.height)), w = Math.round(bmp.width * sc), h = Math.round(bmp.height * sc);
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, w, h);
    return { canvas: c, img: { w, h, d: x.getImageData(0, 0, w, h).data } };
  }
  /* tiap pembaca mengembalikan { items: [{nama, unit, value, sure}], note, draw(ctx) } atau { fail } */
  async function readGauge(img) { const r = await GSOCR.readGauge(E, img); if (!r.ok) return { fail: 'Angka skala (10–60) tidak ditemukan. Dekatkan atau zoom sampai angka skala terlihat jelas.', ms: r.ms };
    return { ms: r.ms, items: [{ nama: 'Tekanan', unit: 'Pa', value: r.value, sure: r.sure }], note: `Angka skala terbaca: ${r.vals.join(', ')}. ${r.red ? 'Jarum merah ditemukan.' : 'Jarum merah tidak jelas.'}`,
      draw: x => { const g = r.geom, lw = Math.max(2, g.R / 110), P = (a, k) => [g.cx + g.R * k * Math.sin(a), g.cy - g.R * k * Math.cos(a)]; x.strokeStyle = '#5EEAD4'; x.lineWidth = lw;
        for (let v = 0; v <= 60; v += 10) { const a = (v - 30) * g.k * Math.PI / 180 + g.rot, p1 = P(a, 0.86), p2 = P(a, 0.93); x.beginPath(); x.moveTo(p1[0], p1[1]); x.lineTo(p2[0], p2[1]); x.stroke(); }
        x.strokeStyle = '#FFE600'; x.lineWidth = lw * 1.3; const n1 = P(g.ang, 0.35), n2 = P(g.ang, 0.97); x.beginPath(); x.moveTo(n1[0], n1[1]); x.lineTo(n2[0], n2[1]); x.stroke(); } }; }
  async function readDial(img) { const r = await GSOCR.readDial(E, img); if (!r.ok) return { fail: 'Angka skala tidak cukup terbaca. Dekatkan, hindari pantulan lampu, dan foto dari depan.', ms: r.ms };
    const items = [{ nama: 'Suhu', unit: '°C', value: r.t.value, sure: r.t.sure, o: r.t, col: '#FFE600' }]; if (r.rh) items.push({ nama: 'RH', unit: '%', value: r.rh.value, sure: r.rh.sure, o: r.rh, col: '#5EEAD4' });
    return { ms: r.ms, items, note: `Model ${r.type === 'A' ? 'putih dua jarum' : 'bingkai emas (hanya suhu)'}. ${r.fit.n} angka skala cocok.`,
      draw: x => { const lw = Math.max(3, img.w / 260); x.strokeStyle = '#FF4FD8'; x.lineWidth = lw * 0.6; for (const p of r.fit.pts) { x.beginPath(); x.arc(p[0], p[1], lw * 2.2, 0, 7); x.stroke(); }
        for (const it of items) { x.strokeStyle = it.col; x.lineWidth = lw; x.beginPath(); x.moveTo(it.o.c[0], it.o.c[1]); x.lineTo(it.o.tip[0], it.o.tip[1]); x.stroke(); } } }; }
  async function readGlass(img) { const r = await GSOCR.readGlass(E, img); if (!r.ok) return { fail: r.reason === 'cairan merah tidak ditemukan' ? 'Cairan merah tidak ditemukan. Foto lebih dekat dan lebih terang.' : 'Angka skala tidak terbaca. Dekatkan sampai angka 10, 20, 30 terlihat jelas dan tidak terpotong.', ms: r.ms };
    return { ms: r.ms, items: [{ nama: 'Suhu', unit: '°C', value: r.value, sure: r.sure }], note: `Angka skala terbaca: ${r.vals.join(', ')}. Lingkaran merah muda menandai ujung cairan.`,
      draw: x => { const g = r.geom, lw = Math.max(3, img.w / 300); x.strokeStyle = '#5EEAD4'; x.lineWidth = lw * 0.7; for (const m of g.marks) { x.beginPath(); x.arc(m.p[0], m.p[1], lw * 2, 0, 7); x.stroke(); } x.strokeStyle = '#FF4FD8'; x.lineWidth = lw; x.beginPath(); x.arc(g.end[0], g.end[1], lw * 3.2, 0, 7); x.stroke(); } }; }
  function readLed(img, canvas) { // tidak memakai pembaca tulisan; cukup warna dan bentuk segmen
    const r = GSLED.read({ width: img.w, height: img.h, data: img.d, small: (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(canvas, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; } });
    if (!r.ok) return { fail: r.pesan, ms: r.ms };
    const it = (nama, unit, o, col) => ({ nama, unit, value: o.value, text: o.text, sure: o.yakin === 'sedang', o, col });
    const items = [it('Suhu', '°C', r.suhu, '#FFE600'), it('RH', '%', r.rh, '#5EEAD4')];
    return { ms: r.ms, items, note: `Layar terbaca ${r.suhu.text.replace('.', ',')} °C dan ${r.rh.text.replace('.', ',')} %.${r.suhu.decOk && r.rh.decOk ? '' : ' Angka belakang koma kurang jelas, jadi tidak ditampilkan.'} Yang dicatat ke form hanya angka depan koma: suhu ${r.suhu.intValue}, RH ${r.rh.intValue}.`,
      draw: x => { const lw = Math.max(3, img.w / 300); for (const q of items) { const [x0, y0, x1, y1] = q.o.box; x.strokeStyle = q.col; x.lineWidth = lw; x.strokeRect(x0, y0, x1 - x0, y1 - y0); x.fillStyle = q.col; x.font = `600 ${Math.round(lw * 6)}px system-ui`; x.fillText(q.nama, x0, Math.max(lw * 7, y0 - lw * 2)); } } };
  }
  async function readLcd(img) { // tanpa profil: angka layar dicari di seluruh foto lalu dibaca pembaca tulisan
    const r = await GSLCD.read(E, { width: img.w, height: img.h, data: img.d }, { rh: true });
    if (!r.temp) return { fail: r.pesan, ms: r.ms };
    const it = (nama, unit, o, col) => ({ nama, unit, value: o.value, text: String(o.value), sure: o.yakin === 'sedang', o, col });
    const items = [it('Suhu', '°C', r.temp, '#FFE600')]; if (r.rh) items.push(it('RH', '%', r.rh, '#5EEAD4'));
    return { ms: r.ms, items, note: `Layar terbaca ${r.temp.text} °C${r.rh ? ' dan ' + r.rh.text + ' %' : ''}${r.q ? ' (foto diputar)' : ''}. Yang dicatat ke form hanya angka depan koma. ${r.temp.votes} potongan sepakat untuk suhu.`,
      draw: x => { const lw = Math.max(3, img.w / 300); for (const q of items) { const b = q.o.box, x0 = b.x0 * img.w, y0 = b.y0 * img.h, x1 = b.x1 * img.w, y1 = b.y1 * img.h; if (r.q) continue; x.strokeStyle = q.col; x.lineWidth = lw; x.strokeRect(x0, y0, x1 - x0, y1 - y0); x.fillStyle = q.col; x.font = `600 ${Math.round(lw * 6)}px system-ui`; x.fillText(q.nama, x0, Math.max(lw * 7, y0 - lw * 2)); } } };
  }
  const READ = { gauge: readGauge, dial: readDial, glass: readGlass, led: readLed, lcd: readLcd };

  async function run(file) {
    const kind = alat(); if (!file || (!E && kind !== 'led')) return; setBusy(true); status.textContent = 'Membaca foto…'; await new Promise(r => setTimeout(r, 30));
    try {
      const { canvas, img } = await toImage(file), r = await READ[kind](img, canvas), v = $('#view'), x = v.getContext('2d');
      v.width = canvas.width; v.height = canvas.height; x.drawImage(canvas, 0, 0); x.lineCap = 'round'; if (r.draw) r.draw(x);
      last = { kind, r, truth: {} }; $('#resCard').hidden = false; const secs = (r.ms / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 });
      if (r.fail) { $('#resList').innerHTML = `<p class="val"><b>—</b><em class="chip fail">Tidak terbaca</em></p>`; $('#rNote').textContent = `${r.fail} (${secs} detik)`; $('#truthRows').innerHTML = ''; }
      else { $('#resList').innerHTML = r.items.map(it => `<div><p class="lbl">${esc(it.nama)} terbaca</p><p class="val"><b>${it.text ? esc(it.text.replace('.', ',')) : fmt(it.value)}</b><span>${esc(it.unit)}</span><em class="chip ${it.sure ? 'ok' : 'unsure'}">${it.sure ? 'Yakin' : 'Tidak yakin'}</em></p></div>`).join('');
        $('#rNote').textContent = `${r.note} ${r.items.every(it => it.sure) ? '' : 'Bila tidak yakin, foto ulang lebih dekat, dari depan, dan lebih terang. '}(${secs} detik)`;
        $('#truthRows').innerHTML = r.items.map((it, i) => `<label><span>${esc(it.nama)}</span><input id="tVal${i}" type="number" inputmode="decimal" step="0.5" placeholder="${esc(it.unit)}"></label>`).join(''); }
      LOG.push(last); renderLog(); status.textContent = 'Selesai. Foto berikutnya bisa langsung diambil.';
      $('#resCard').scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (e) { status.textContent = 'Gagal membaca foto: ' + (e && e.message || e); }
    setBusy(false);
  }
  function rowsOf() { const out = []; LOG.forEach((x, n) => { if (x.r.fail) out.push({ n: n + 1, alat: ALAT[x.kind].nama, ai: null, ms: x.r.ms }); else x.r.items.forEach((it, i) => out.push({ led: x.kind === 'led', lcd: x.kind === 'lcd', n: n + 1, alat: ALAT[x.kind].nama + (x.r.items.length > 1 ? ' · ' + it.nama : ''), ai: it.value, t: x.truth[i], sure: it.sure, ms: x.r.ms })); }); return out; }
  const f1 = (q, v) => q.lcd ? String(Math.trunc(v)) : q.led ? v.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) : fmt(v);
  function renderLog() {
    const rows = rowsOf(); $('#logCard').hidden = !rows.length;
    $('#logBody').innerHTML = rows.map(q => `<tr><td>${q.n}</td><td style="text-align:left">${esc(q.alat)}</td><td>${q.ai == null ? '—' : f1(q, q.ai)}</td><td>${q.t == null ? '' : f1(q, q.t)}</td><td>${q.ai != null && q.t != null ? f1(q, Math.abs(q.ai - q.t)) : ''}</td><td>${q.ai == null ? '—' : q.sure ? 'ya' : 'tidak'}</td><td>${(q.ms / 1000).toFixed(1)}</td></tr>`).join('');
    const cmp = rows.filter(q => q.ai != null && q.t != null), good = cmp.filter(q => Math.abs(q.ai - q.t) <= 1.5).length;
    $('#logSum').textContent = cmp.length ? `${good} dari ${cmp.length} bacaan yang dibandingkan berada dalam ±1,5 dari nilai asli.` : 'Isi "nilai sebenarnya" tiap foto agar ketepatannya terhitung.';
  }
  document.querySelectorAll('input[name=alat]').forEach(el => el.addEventListener('change', () => { $('#alatNote').textContent = ALAT[alat()].note; }));
  $('#fCam').addEventListener('change', e => { run(e.target.files[0]); e.target.value = ''; });
  $('#fPick').addEventListener('change', e => { run(e.target.files[0]); e.target.value = ''; });
  $('#tSave').addEventListener('click', () => { if (!last || last.r.fail) return; last.r.items.forEach((it, i) => { const el = $('#tVal' + i), v = el ? parseFloat(String(el.value).replace(',', '.')) : NaN; if (!isNaN(v)) last.truth[i] = v; }); renderLog(); });
  $('#copyBtn').addEventListener('click', async () => {
    const txt = ['No\tAlat\tAI\tAsli\tYakin\tDetik'].concat(rowsOf().map(q => [q.n, q.alat, q.ai == null ? 'tidak terbaca' : q.ai.toFixed(1), q.t == null ? '' : q.t, q.ai == null ? '' : q.sure ? 'ya' : 'tidak', (q.ms / 1000).toFixed(1)].join('\t'))).join('\n');
    const box = $('#copyBox'); box.hidden = false; box.value = txt;
    try { await navigator.clipboard.writeText(txt); $('#copyBtn').textContent = 'Tersalin'; } catch (e) { box.focus(); box.select(); $('#copyBtn').textContent = 'Tekan lama teks di bawah, lalu Salin'; }
  });
  window.__uji = { ready: () => !!E, last: () => last, log: LOG };
  init();
})();
