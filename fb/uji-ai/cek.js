/* CleanRoom Sense · cek mandiri mesin baca: 6 foto contoh dibaca lalu dibandingkan dengan rentang yang seharusnya. */
(() => {
  'use strict';
  const $ = s => document.querySelector(s), status = $('#status'), bar = $('#barFill');
  const FILES = [['../ai/det.onnx', 4.6], ['../ai/rec.onnx', 10.4], ['../ai/keys.txt', 0.03]];
  const CASES = [
    { f: 'g_45.jpg', alat: 'Magnehelic', read: 'readGauge', pick: r => r.ok && r.sure ? [r.value] : null, want: [[11, 13]], unit: 'Pa' },
    { f: 'g_53.jpg', alat: 'Magnehelic', read: 'readGauge', pick: r => r.ok && r.sure ? [r.value] : null, want: [[13.4, 15.4]], unit: 'Pa' },
    { f: 'd_10.jpg', alat: 'Thermohygro jarum (putih)', read: 'readDial', pick: r => r.ok && r.t && r.rh && r.t.sure && r.rh.sure ? [r.t.value, r.rh.value] : null, want: [[23, 25], [63.5, 66]], unit: '°C / %' },
    { f: 'd_22.jpg', alat: 'Thermohygro jarum (emas)', read: 'readDial', pick: r => r.ok && r.t && r.t.sure ? [r.t.value] : null, want: [[26, 28.5]], unit: '°C' },
    { f: 'k_47.jpg', alat: 'Termometer kaca', read: 'readGlass', pick: r => r.ok && r.sure ? [r.value] : null, want: [[9.5, 10.5]], unit: '°C' },
    { f: 'k_28.jpg', alat: 'Termometer kaca', read: 'readGlass', pick: r => r.ok && r.sure ? [r.value] : null, want: [[5, 6.5]], unit: '°C' }
  ];
  let E = null, OUT = [];
  async function fetchBytes(url, onProg) { const r = await fetch(url); if (!r.ok) throw new Error('gagal memuat ' + url + ' (' + r.status + ')'); if (!r.body || !r.body.getReader) return new Uint8Array(await r.arrayBuffer());
    const rd = r.body.getReader(), chunks = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); n += value.length; onProg(n); } const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out; }
  async function init() { $('#go').disabled = true;
    try { ort.env.wasm.wasmPaths = '../ai/'; ort.env.wasm.numThreads = 1; ort.env.wasm.proxy = false; const total = 15, got = [0, 0, 0], bufs = [];
      for (let i = 0; i < FILES.length; i++) bufs.push(await fetchBytes(FILES[i][0], n => { got[i] = n / 1048576; const g = got.reduce((a, b) => a + b, 0); status.textContent = `Mengunduh mesin baca… ${g.toFixed(1)} dari ±${total} MB`; bar.style.width = Math.min(100, g / total * 100) + '%'; }));
      status.textContent = 'Menyalakan mesin baca…'; const t0 = performance.now(); E = await GSOCR.create(ort, { det: bufs[0], rec: bufs[1], dict: new TextDecoder().decode(bufs[2]), options: { executionProviders: ['wasm'] } });
      status.textContent = `Siap (mesin menyala dalam ${((performance.now() - t0) / 1000).toFixed(1)} detik). Tekan "Jalankan cek".`; bar.style.width = '100%'; $('#go').disabled = false;
    } catch (e) { status.textContent = 'Mesin baca GAGAL dimuat: ' + (e && e.message || e); $('#resCard').hidden = false; $('#sum').textContent = 'GAGAL'; $('#verdict').className = 'chip fail'; $('#verdict').textContent = 'mesin tidak menyala'; }
  }
  async function load(url) { const b = await (await fetch(url)).blob(), bmp = await createImageBitmap(b), c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height; const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0); return { w: c.width, h: c.height, d: x.getImageData(0, 0, c.width, c.height).data }; }
  async function run() { if (!E) return; $('#go').disabled = true; OUT = []; $('#resCard').hidden = false; $('#rows').innerHTML = '';
    for (let i = 0; i < CASES.length; i++) { const c = CASES[i]; status.textContent = `Membaca foto ${i + 1} dari ${CASES.length}…`; await new Promise(r => setTimeout(r, 30)); let vals = null, ms = 0, err = '';
      try { const img = await load('contoh/' + c.f), r = await GSOCR[c.read](E, img); ms = r.ms; vals = c.pick(r); } catch (e) { err = String(e && e.message || e); }
      const ok = !!vals && vals.length === c.want.length && vals.every((v, k) => v >= c.want[k][0] && v <= c.want[k][1]); OUT.push({ f: c.f, alat: c.alat, vals, want: c.want, ok, ms, err });
      $('#rows').insertAdjacentHTML('beforeend', `<tr><td>${c.alat}<br><small>${c.f}</small></td><td><b>${ok ? 'LULUS' : 'GAGAL'}</b></td><td>${vals ? vals.map(v => v.toFixed(1)).join(' / ') : (err ? 'galat' : 'tidak terbaca')}</td><td>${c.want.map(w => w[0] + '–' + w[1]).join(' / ')}</td><td>${(ms / 1000).toFixed(1)}</td></tr>`); }
    const n = OUT.filter(o => o.ok).length, all = n === CASES.length; $('#sum').textContent = `${n} dari ${CASES.length}`; $('#verdict').className = 'chip ' + (all ? 'ok' : 'fail'); $('#verdict').textContent = all ? 'Mesin baca bekerja' : 'Ada yang gagal';
    const avg = OUT.reduce((a, o) => a + o.ms, 0) / OUT.length / 1000; $('#env').textContent = `Rata-rata ${avg.toFixed(1)} detik per foto di perangkat ini. ${navigator.userAgent}`;
    status.textContent = all ? 'Selesai: semua foto contoh terbaca sesuai.' : 'Selesai: ada foto contoh yang tidak sesuai. Lihat catatan di bawah halaman.'; $('#go').disabled = false; window.__cek = { done: true, n, total: CASES.length, out: OUT };
  }
  $('#go').addEventListener('click', run);
  $('#copyBtn').addEventListener('click', async () => { const txt = ['Foto\tAlat\tTerbaca\tSeharusnya\tHasil\tDetik'].concat(OUT.map(o => [o.f, o.alat, o.vals ? o.vals.map(v => v.toFixed(1)).join('/') : 'tidak terbaca', o.want.map(w => w.join('–')).join('/'), o.ok ? 'LULUS' : 'GAGAL', (o.ms / 1000).toFixed(1)].join('\t'))).concat([navigator.userAgent]).join('\n');
    const box = $('#copyBox'); box.hidden = false; box.value = txt; try { await navigator.clipboard.writeText(txt); $('#copyBtn').textContent = 'Tersalin'; } catch (e) { box.focus(); box.select(); } });
  window.__cek = { done: false }; init();
})();
