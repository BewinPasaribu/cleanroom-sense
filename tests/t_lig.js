const H = require('./h.js'), { ev, sleep, T } = H;
(async () => {
  const b = await H.browser(), p = await H.page(b);
  const r = await ev(p, () => { const g = window.__gs;
    const mk = (ang) => { const W = 900, Hh = 1200, c = document.createElement('canvas'); c.width = W; c.height = Hh; const x = c.getContext('2d'); x.fillStyle = '#ddd'; x.fillRect(0, 0, W, Hh);
      x.translate(W / 2, Hh / 2); x.rotate(ang); x.fillStyle = '#f4f4f4'; x.fillRect(-330, -18, 660, 36); x.fillStyle = '#c00'; const L = 600, v = 24, f = (v + 20) / 50; x.fillRect(-300, -5, L * f, 10);
      x.fillStyle = '#333'; for (let i = 0; i <= 50; i++) x.fillRect(-300 + i * 12 - 0.5, -18, 1, i % 5 ? 6 : 12); return { img: c.getContext('2d').getImageData(0, 0, W, Hh), W, Hh }; };
    const out = {};
    { const { img, W, Hh } = mk(0); const box = { x: (450 - 300) / W, y: (600 - 9) / Hh, w: 600 / W, h: 18 / Hh };
      out.box = g.readLIG(img, box, -20, 30).intValue; out.line = g.readLIGLine(img, g.boxToLine(box), -20, 30).intValue; }
    { const a = 0.6, { img, W, Hh } = mk(a); const cx = 450, cy = 600, A = { x: (cx - 300 * Math.cos(a)) / W, y: (cy - 300 * Math.sin(a)) / Hh }, B = { x: (cx + 300 * Math.cos(a)) / W, y: (cy + 300 * Math.sin(a)) / Hh };
      out.miring = g.readLIGLine(img, { a: A, b: B, t: 18 / Hh }, -20, 30).intValue; }
    return out; });
  T('L01', 'Termometer kaca: baca lewat garis = baca lewat kotak (24 °C)', r.box === 24 && r.line === 24, JSON.stringify(r));
  T('L02', 'Termometer kaca difoto miring (±34°): tetap terbaca 24 °C', r.miring === 24, String(r.miring));
  T('L99', 'Tidak ada galat skrip', !p.errs.length, p.errs.slice(0, 2).join(' | '));
  H.report('L_lig'); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
