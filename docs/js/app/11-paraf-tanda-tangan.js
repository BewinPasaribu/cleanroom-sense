/* CleanRoom Sense — impor spesimen paraf & tanda tangan bulanan
   Bagian 11 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ===== SPX: baca lembar spesimen paraf (tabel hasil scan) di perangkat ===== */
const SPX = (() => {
  const LUM = (d, i) => (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000;
  const CHR = (d, i) => Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]);
  const cv = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };

  /* luminans + topeng garis (gelap & tidak berwarna) */
  function prep(img) {
    const { width: w, height: h, data: d } = img, n = w * h, L = new Uint8Array(n), G = new Uint8Array(n);
    for (let p = 0, i = 0; p < n; p++, i += 4) { const l = LUM(d, i); L[p] = l; G[p] = l < 200 && CHR(d, i) < 60 ? 1 : 0; }
    return { w, h, L, G, d };
  }

  /* kemiringan scan: sudut dengan proyeksi baris paling tajam */
  function skewAngle(img) {
    const { width: w, height: h, data: d } = img, s = 4, pts = [];
    for (let y = 0; y < h; y += s) for (let x = 0; x < w; x += s) { const i = (y * w + x) * 4; if (LUM(d, i) < 140 && CHR(d, i) < 60) pts.push(x, y); }
    if (pts.length < 200) return 0;
    let best = 0, bestS = -1;
    for (let a = -3; a <= 3.0001; a += 0.1) { const t = Math.tan(a * Math.PI / 180), H = new Float32Array(Math.ceil(h / s) + Math.ceil(w * 0.06 / s) * 2 + 4), off = Math.ceil(w * 0.06 / s) + 2;
      for (let k = 0; k < pts.length; k += 2) { const yy = Math.round((pts[k + 1] - pts[k] * t) / s) + off; if (yy >= 0 && yy < H.length) H[yy]++; }
      let sc = 0; for (const v of H) sc += v * v; if (sc > bestS) { bestS = sc; best = a; } }
    return Math.abs(best) < 0.15 ? 0 : best;
  }
  function rotate(img, deg) {
    if (!deg) return img; const c = cv(img.width, img.height), x = c.getContext("2d", { willReadFrequently: true }), src = cv(img.width, img.height);
    src.getContext("2d").putImageData(img, 0, 0); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height);
    x.translate(c.width / 2, c.height / 2); x.rotate(-deg * Math.PI / 180); x.drawImage(src, -c.width / 2, -c.height / 2);
    return x.getImageData(0, 0, c.width, c.height);
  }

  /* garis tabel: tegak = rentang panjang piksel garis, datar = baris yang hampir penuh garis */
  function grid(P) {
    const { w, h, G } = P, run = new Int32Array(w), ry0 = new Int32Array(w), ry1 = new Int32Array(w);
    for (let x = 0; x < w; x++) { let cur = 0, gap = 0, st = -1, best = 0, b0 = 0, b1 = 0;
      for (let y = 0; y < h; y++) { const on = G[y * w + x] || (x > 0 && G[y * w + x - 1]) || (x < w - 1 && G[y * w + x + 1]);
        if (on) { if (cur === 0) st = y; cur += 1 + gap; gap = 0; if (cur > best) { best = cur; b0 = st; b1 = y; } } else if (cur > 0) { gap++; if (gap > 5) { cur = 0; gap = 0; } } }
      run[x] = best; ry0[x] = b0; ry1[x] = b1; }
    const minRun = Math.max(110, h * 0.045), groups = [];
    for (let x = 0; x < w; x++) if (run[x] >= minRun) { const g = groups[groups.length - 1]; if (g && x - g.x1 <= 3) { g.x1 = x; if (run[x] > g.run) { g.run = run[x]; g.y0 = ry0[x]; g.y1 = ry1[x]; } } else groups.push({ x0: x, x1: x, run: run[x], y0: ry0[x], y1: ry1[x] }); }
    if (groups.length < 3) return null;
    // garis tabel: berbagi rentang tegak yang sama dengan garis terpanjang
    const ref = groups.reduce((a, b) => b.run > a.run ? b : a), ov = g => Math.max(0, Math.min(g.y1, ref.y1) - Math.max(g.y0, ref.y0)) / Math.max(1, Math.min(g.y1 - g.y0, ref.y1 - ref.y0));
    const V = groups.filter(g => g.run >= ref.run * 0.5 && ov(g) > 0.6).map(g => ({ x: (g.x0 + g.x1) / 2, a: g.x0 - 2, b: g.x1 + 2, y0: g.y0, y1: g.y1 }));
    if (V.length < 3) return null;
    const med = a => a.slice().sort((p, q) => p - q)[a.length >> 1], ty0 = med(V.map(v => v.y0)), ty1 = med(V.map(v => v.y1)), tx0 = V[0].x, tx1 = V[V.length - 1].x;
    const inV = new Uint8Array(w); V.forEach(v => { for (let x = Math.max(0, v.a - 2); x <= Math.min(w - 1, v.b + 2); x++) inV[x] = 1; });
    let span = 0; for (let x = Math.ceil(tx0); x <= tx1; x++) if (!inV[x]) span++;
    // garis datar (utuh atau putus-putus, boleh sedikit bergelombang): puncak tipis pada cakupan 5 baris
    const xs = []; for (let x = Math.ceil(tx0) + 3; x <= tx1 - 3; x++) if (!inV[x]) xs.push(x);
    const ya = Math.max(3, ty0 - 8), yb = Math.min(h - 4, ty1 + 8), U = new Float32Array(h), { L } = P, g2 = (x, y) => { const p = y * w + x, i = p * 4; return L[p] < 215 && CHR(P.d, i) < 60; };
    for (let y = ya; y <= yb; y++) { let c = 0; for (const x of xs) { for (let k = -2; k <= 2; k++) if (g2(x, y + k)) { c++; break; } } U[y] = c / xs.length; }
    const Hl = []; for (let y = ya + 13; y <= yb - 13; y++) { let s1 = 0, s2 = 0; for (let k = 6; k <= 12; k++) { s1 = Math.max(s1, U[y - k]); s2 = Math.max(s2, U[y + k]); }
      if (U[y] >= 0.35 && Math.max(s1, s2) < 0.5 * U[y]) { const g = Hl[Hl.length - 1]; if (g && y - g.b <= 2) g.b = y; else Hl.push({ a: y, b: y }); } }
    // tepi atas/bawah tabel (garis tebal) kadang tidak lolos uji puncak karena dekat tepi jendela
    const Hs = Hl.map(g => ({ y: (g.a + g.b) / 2, a: g.a - 2, b: g.b + 2 }));
    if (!Hs.length || Hs[0].y > ty0 + 8) Hs.unshift({ y: ty0, a: ty0 - 3, b: ty0 + 3 });
    if (Hs[Hs.length - 1].y < ty1 - 8) Hs.push({ y: ty1, a: ty1 - 3, b: ty1 + 3 });
    const rows = []; for (let i = 0; i + 1 < Hs.length; i++) { const y0 = Hs[i].b + 1, y1 = Hs[i + 1].a - 1; if (y1 - y0 >= Math.max(24, h * 0.011)) rows.push({ y0, y1 }); }
    const cols = []; for (let i = 0; i + 1 < V.length; i++) cols.push({ x0: V[i].b + 1, x1: V[i + 1].a - 1 });
    return { V, H: Hs, rows, cols, tx0, tx1, ty0, ty1 };
  }

  /* gambar teks di dalam sel -> biner terpotong rapat */
  function cellText(P, r) {
    const { w, L } = P, m = 5, x0 = r.x0 + m, x1 = r.x1 - m, y0 = r.y0 + m, y1 = r.y1 - m; if (x1 <= x0 || y1 <= y0) return null;
    const cw = x1 - x0 + 1, ch = y1 - y0 + 1, B = new Uint8Array(cw * ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) B[y * cw + x] = L[(y + y0) * w + x + x0] < 165 ? 1 : 0;
    const comps = cc(B, cw, ch), keep = comps.filter(c => c.n >= 6);
    if (!keep.length) return null;
    // baris teks utama: komponen yang tumpang tindih tegak dengan komponen terbesar
    const big = keep.reduce((a, b) => b.n > a.n ? b : a), line = keep.filter(c => c.y1 >= big.y0 - (big.y1 - big.y0) * 0.6 && c.y0 <= big.y1 + (big.y1 - big.y0) * 0.6);
    let bx0 = cw, by0 = ch, bx1 = 0, by1 = 0; line.forEach(c => { bx0 = Math.min(bx0, c.x0); by0 = Math.min(by0, c.y0); bx1 = Math.max(bx1, c.x1); by1 = Math.max(by1, c.y1); });
    const ow = bx1 - bx0 + 1, oh = by1 - by0 + 1, O = new Uint8Array(ow * oh), lab = comps.lab, ids = new Set(line.map(c => c.id));
    for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) { const k = (y + by0) * cw + x + bx0; O[y * ow + x] = ids.has(lab[k]) ? 1 : 0; }
    return { w: ow, h: oh, B: O, box: { x0: bx0 + x0, y0: by0 + y0, x1: bx1 + x0, y1: by1 + y0 } };
  }

  /* komponen terhubung 8-arah */
  function cc(B, w, h) {
    const lab = new Int32Array(w * h), out = []; let id = 0; const st = new Int32Array(w * h);
    for (let p = 0; p < w * h; p++) { if (!B[p] || lab[p]) continue; id++; let sp = 0; st[sp++] = p; lab[p] = id; const c = { id, n: 0, x0: w, y0: h, x1: 0, y1: 0, px: [] };
      while (sp) { const q = st[--sp], qx = q % w, qy = (q - qx) / w; c.n++; c.px.push(q); if (qx < c.x0) c.x0 = qx; if (qx > c.x1) c.x1 = qx; if (qy < c.y0) c.y0 = qy; if (qy > c.y1) c.y1 = qy;
        for (let dy = -1; dy <= 1; dy++) { const yy = qy + dy; if (yy < 0 || yy >= h) continue; for (let dx = -1; dx <= 1; dx++) { const xx = qx + dx; if (xx < 0 || xx >= w) continue; const r = yy * w + xx; if (B[r] && !lab[r]) { lab[r] = id; st[sp++] = r; } } } }
      out.push(c); }
    out.lab = lab; return out;
  }

  /* tanda bentuk kata: tinggi 24, lebar mengikuti; dibandingkan setelah disamakan lebarnya */
  const SH = 24, BR = 2;
  function sigOf(t) { if (!t) return null; const sw = Math.max(4, Math.round(t.w * SH / t.h)), S = new Float32Array(sw * SH);
    for (let y = 0; y < SH; y++) for (let x = 0; x < sw; x++) { const fx0 = x * t.w / sw, fx1 = (x + 1) * t.w / sw, fy0 = y * t.h / SH, fy1 = (y + 1) * t.h / SH; let s = 0, n = 0;
      for (let yy = Math.floor(fy0); yy < Math.max(Math.floor(fy0) + 1, Math.ceil(fy1)); yy++) for (let xx = Math.floor(fx0); xx < Math.max(Math.floor(fx0) + 1, Math.ceil(fx1)); xx++) { if (yy < t.h && xx < t.w) { s += t.B[yy * t.w + xx]; n++; } }
      S[y * sw + x] = n ? s / n : 0; }
    return { w: sw, S, t }; }
  function resampleW(g, nw) { if (g.w === nw) return g.S; const O = new Float32Array(nw * SH); for (let y = 0; y < SH; y++) for (let x = 0; x < nw; x++) { const f = (x + 0.5) * g.w / nw - 0.5, a = Math.max(0, Math.floor(f)), b = Math.min(g.w - 1, a + 1), t = Math.min(1, Math.max(0, f - a)); O[y * nw + x] = g.S[y * g.w + a] * (1 - t) + g.S[y * g.w + b] * t; } return O; }
  function blur(S, w) { const O = new Float32Array(S.length); for (let y = 0; y < SH; y++) for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let dy = -BR; dy <= BR; dy++) for (let dx = -BR; dx <= BR; dx++) { const yy = y + dy, xx = x + dx; if (yy >= 0 && yy < SH && xx >= 0 && xx < w) { s += S[yy * w + xx]; n++; } } O[y * w + x] = s / n; } return O; }
  function sim(a, b) {
    if (!a || !b) return 0; const ratio = Math.min(a.w, b.w) / Math.max(a.w, b.w); if (ratio < 0.6) return 0;
    const nw = Math.round((a.w + b.w) / 2), A = blur(resampleW(a, nw), nw), B = blur(resampleW(b, nw), nw); let ma = 0, mb = 0; for (let i = 0; i < A.length; i++) { ma += A[i]; mb += B[i]; } ma /= A.length; mb /= B.length;
    let sab = 0, saa = 0, sbb = 0; for (let i = 0; i < A.length; i++) { const p = A[i] - ma, q = B[i] - mb; sab += p * q; saa += p * p; sbb += q * q; }
    const corr = saa && sbb ? sab / Math.sqrt(saa * sbb) : 0; return Math.max(0, corr) * Math.pow(ratio, 0.75);
  }

  function words(t) { if (!t) return []; const col = new Uint8Array(t.w); for (let x = 0; x < t.w; x++) for (let y = 0; y < t.h; y++) if (t.B[y * t.w + x]) { col[x] = 1; break; }
    const gapMin = Math.max(3, t.h * 0.22), segs = []; let st = -1, gap = 0;
    for (let x = 0; x < t.w; x++) { if (col[x]) { if (st < 0) st = x; else if (gap >= gapMin) { segs.push([st, x - gap - 1]); st = x; } gap = 0; } else if (st >= 0) gap++; }
    if (st >= 0) segs.push([st, t.w - 1 - gap]);
    return segs.map(([a, b]) => { const w = b - a + 1; let y0 = t.h, y1 = -1; for (let y = 0; y < t.h; y++) for (let x = a; x <= b; x++) if (t.B[y * t.w + x]) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
      const B = new Uint8Array(w * t.h); for (let y = 0; y < t.h; y++) for (let x = 0; x < w; x++) B[y * w + x] = t.B[y * t.w + x + a]; return { w, h: t.h, B }; }); }
  const wcache = new Map();
  function wordSigs(sig) { if (!sig) return []; if (!wcache.has(sig)) wcache.set(sig, words(sig.t).map(sigOf)); return wcache.get(sig); }
  function sim2(a, b) { const whole = sim(a, b); const A = wordSigs(a), B = wordSigs(b); if (A.length < 2 || A.length !== B.length) return whole * (A.length === B.length ? 1 : 0.9); let mn = 1; for (let i = 0; i < A.length; i++) mn = Math.min(mn, sim(A[i], B[i])); return 0.5 * whole + 0.5 * mn; }
  const FONT = "'GS Name Sans', Arial, sans-serif", sigCache = new Map();
  function wordSig(text, bold) {
    const k = (bold ? "b|" : "r|") + text; if (sigCache.has(k)) return sigCache.get(k);
    const px = 64, c = cv(text.length * px * 0.75 + 40, px * 1.6), x = c.getContext("2d", { willReadFrequently: true });
    x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.fillStyle = "#000"; x.font = `${bold ? 700 : 400} ${px}px ${FONT}`; x.textBaseline = "middle"; x.fillText(text, 20, c.height / 2);
    const im = x.getImageData(0, 0, c.width, c.height), P = prep(im), t = cellText(P, { x0: 0, y0: 0, x1: c.width - 1, y1: c.height - 1 }), s = sigOf(t);
    sigCache.set(k, s); return s;
  }
  const title = s => s.toLowerCase().replace(/(^|[\s.'-])\p{L}/gu, m => m.toUpperCase());
  function nameScore(sig, name) { const n = String(name || "").trim().replace(/\s+/g, " "); if (!n) return 0; return Math.max(sim2(sig, wordSig(title(n))), sim2(sig, wordSig(n.toUpperCase())), n !== title(n) && n !== n.toUpperCase() ? sim2(sig, wordSig(n)) : 0); }

  /* kolom dari judul tabel */
  const LABELS = ["No", "Nama", "Inisial", "Jabatan", "Paraf", "Tanda tangan"];
  function headerMap(P, g) {
    if (!g.rows.length) return null; const hr = g.rows[0], sc = g.cols.map(c => { const s = sigOf(cellText(P, { x0: c.x0, x1: c.x1, y0: hr.y0, y1: hr.y1 })); return LABELS.map(l => sim(s, wordSig(l, true))); });
    let paraf = -1, nama = -1, bp = 0, bn = 0;
    sc.forEach((v, i) => { if (v[4] > bp && v[4] >= Math.max(...v)) { bp = v[4]; paraf = i; } if (v[1] > bn && v[1] >= Math.max(...v)) { bn = v[1]; nama = i; } });
    return bp > 0.45 && bn > 0.45 ? { paraf, nama, score: Math.min(bp, bn) } : null;
  }

  /* potong paraf: buang garis tabel, ambil goresan yang sebagian besar berada di sel */
  function paraf(P, g, row, col) {
    const { w, h, L, d } = P, cw = col.x1 - col.x0 + 1, rh = row.y1 - row.y0 + 1;
    const X0 = Math.max(0, Math.round(col.x0 - cw * 1.1)), X1 = Math.min(w - 1, Math.round(col.x1 + cw * 1.1)), Y0 = Math.max(0, Math.round(row.y0 - rh * 0.7)), Y1 = Math.min(h - 1, Math.round(row.y1 + rh * 0.7));
    const RW = X1 - X0 + 1, RH = Y1 - Y0 + 1, band = new Uint8Array(RW * RH), ink = new Uint8Array(RW * RH);
    const inT = (x, y) => x >= g.tx0 - 4 && x <= g.tx1 + 4 && y >= g.ty0 - 4 && y <= g.ty1 + 4;
    g.V.forEach(v => { for (let x = Math.max(X0, v.a); x <= Math.min(X1, v.b); x++) for (let y = Y0; y <= Y1; y++) if (inT(x, y)) band[(y - Y0) * RW + x - X0] = 1; });
    g.H.forEach(hh => { for (let y = Math.max(Y0, hh.a); y <= Math.min(Y1, hh.b); y++) for (let x = X0; x <= X1; x++) if (inT(x, y)) band[(y - Y0) * RW + x - X0] = 2; });
    for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) { const p = y * RW + x, i = ((y + Y0) * w + x + X0) * 4; if (band[p]) continue; ink[p] = L[(y + Y0) * w + x + X0] < 185 ? 1 : 0; }
    // sambung goresan yang memotong garis: isi pita garis bila kedua sisinya bertinta
    const bridged = new Uint8Array(RW * RH);
    // tinta di dekat titik (x,y) pada sisi garis; toleransi 2 piksel sejajar garis karena goresan miring
    const near = (x, y, dx, dy) => { for (let t = -2; t <= 2; t++) for (let k = 0; k <= 1; k++) { const xx = x + (dy ? t : k * dx), yy = y + (dx ? t : k * dy); if (xx >= 0 && xx < RW && yy >= 0 && yy < RH && !band[yy * RW + xx] && ink[yy * RW + xx]) return true; } return false; };
    for (let y = 0; y < RH; y++) for (let x = 0; x < RW; x++) { const p = y * RW + x; if (!band[p]) continue;
      const i = ((y + Y0) * w + x + X0) * 4, colored = CHR(d, i) > 45 && L[(y + Y0) * w + x + X0] < 200; if (colored) { ink[p] = 1; bridged[p] = 1; continue; }
      if (band[p] === 1) { let l = x, r = x; while (l > 0 && band[y * RW + l - 1]) l--; while (r < RW - 1 && band[y * RW + r + 1]) r++; const a = l - 2, b = r + 2; if (a >= 0 && b < RW && near(a, y, 1, 0) && near(b, y, -1, 0)) { ink[p] = 1; bridged[p] = 1; } }
      else { let u = y, dn = y; while (u > 0 && band[(u - 1) * RW + x]) u--; while (dn < RH - 1 && band[(dn + 1) * RW + x]) dn++; const a = u - 2, b = dn + 2; if (a >= 0 && b < RH && near(x, a, 0, 1) && near(x, b, 0, -1)) { ink[p] = 1; bridged[p] = 1; } } }
    const comps = cc(ink, RW, RH), cx0 = col.x0 + 2 - X0, cx1 = col.x1 - 2 - X0, cy0 = row.y0 + 2 - Y0, cy1 = row.y1 - 2 - Y0;
    const inside = c => { let k = 0; for (const q of c.px) { const qx = q % RW, qy = (q - qx) / RW; if (qx >= cx0 && qx <= cx1 && qy >= cy0 && qy <= cy1) k++; } return k / c.n; };
    const bigMin = Math.max(30, cw * rh * 0.0015), big = comps.filter(c => c.n >= bigMin && inside(c) >= 0.5);
    if (!big.length) return null;
    let bx0 = RW, by0 = RH, bx1 = 0, by1 = 0; big.forEach(c => { bx0 = Math.min(bx0, c.x0); by0 = Math.min(by0, c.y0); bx1 = Math.max(bx1, c.x1); by1 = Math.max(by1, c.y1); });
    const nr = rh * 0.22, small = comps.filter(c => c.n >= 4 && c.n < bigMin && inside(c) >= 0.6 && c.x1 >= bx0 - nr && c.x0 <= bx1 + nr && c.y1 >= by0 - nr && c.y0 <= by1 + nr);
    const keep = big.concat(small), ids = new Set(keep.map(c => c.id)); keep.forEach(c => { bx0 = Math.min(bx0, c.x0); by0 = Math.min(by0, c.y0); bx1 = Math.max(bx1, c.x1); by1 = Math.max(by1, c.y1); });
    // warna tinta rata-rata untuk piksel sambungan
    let sr = 0, sg = 0, sb = 0, sn = 0; keep.forEach(c => c.px.forEach(q => { if (bridged[q]) return; const qx = q % RW, qy = (q - qx) / RW, i = ((qy + Y0) * w + qx + X0) * 4; if (L[(qy + Y0) * w + qx + X0] < 140) { sr += d[i]; sg += d[i + 1]; sb += d[i + 2]; sn++; } }));
    const ic = sn ? [sr / sn, sg / sn, sb / sn] : [30, 40, 120], pad = 6;
    bx0 = Math.max(0, bx0 - pad); by0 = Math.max(0, by0 - pad); bx1 = Math.min(RW - 1, bx1 + pad); by1 = Math.min(RH - 1, by1 + pad);
    const ow = bx1 - bx0 + 1, oh = by1 - by0 + 1, out = new Uint8ClampedArray(ow * oh * 4), lab = comps.lab;
    // halo: piksel antialias di sekitar goresan yang disimpan ikut dibawa agar tepi tetap halus
    const keepPx = new Uint8Array(RW * RH); for (let p = 0; p < RW * RH; p++) if (ink[p] && ids.has(lab[p])) keepPx[p] = 1;
    for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) { const p = (y + by0) * RW + x + bx0, o = (y * ow + x) * 4, i = ((y + by0 + Y0) * w + x + bx0 + X0) * 4;
      let on = keepPx[p] ? 2 : 0;
      if (!on && !band[p]) { const px = x + bx0, py = y + by0; for (let dy = -1; dy <= 1 && !on; dy++) for (let dx = -1; dx <= 1; dx++) { const yy = py + dy, xx = px + dx; if (yy >= 0 && yy < RH && xx >= 0 && xx < RW && keepPx[yy * RW + xx]) { on = 1; break; } } }
      if (on === 2 && bridged[p] && !(CHR(d, i) > 45)) { out[o] = ic[0]; out[o + 1] = ic[1]; out[o + 2] = ic[2]; }
      else if (on) { out[o] = d[i]; out[o + 1] = d[i + 1]; out[o + 2] = d[i + 2]; }
      else { out[o] = out[o + 1] = out[o + 2] = 255; }
      out[o + 3] = 255; }
    const raw = { x0: X0 + bx0, y0: Y0 + by0, x1: X0 + bx1, y1: Y0 + by1 };
    return { img: new ImageData(out, ow, oh), raw, cell: { x0: col.x0, y0: row.y0, x1: col.x1, y1: row.y1 } };
  }

  function crop(img, r, maxW) { const c = cv(r.x1 - r.x0 + 1, r.y1 - r.y0 + 1); c.getContext("2d").putImageData(img, -r.x0, -r.y0); if (!maxW || c.width <= maxW) return c; const k = maxW / c.width, o = cv(c.width * k, c.height * k), ox = o.getContext("2d"); ox.imageSmoothingQuality = "high"; ox.drawImage(c, 0, 0, o.width, o.height); return o; }

  /* satu halaman -> baris {nameSig, nameImg, paraf} */
  function page(img0, prevMap) {
    const ang = skewAngle(img0), img = rotate(img0, ang), P = prep(img), g = grid(P);
    if (!g || g.cols.length < 2 || g.rows.length < 1) return { rows: [], map: prevMap, note: "tabel tidak ditemukan" };
    let map = headerMap(P, g), first = 1;
    if (!map) { first = 0; map = prevMap && prevMap.ncol === g.cols.length ? prevMap : g.cols.length >= 5 ? { nama: 1, paraf: g.cols.length - 2 } : null; }
    if (!map) return { rows: [], map: prevMap, note: "kolom Nama/Paraf tidak dikenali" };
    map = { ...map, ncol: g.cols.length };
    const rows = [];
    for (let i = first; i < g.rows.length; i++) { const row = g.rows[i], nc = g.cols[map.nama], pc = g.cols[map.paraf];
      const nt = cellText(P, { x0: nc.x0, x1: nc.x1, y0: row.y0, y1: row.y1 }); if (!nt) continue;
      const nb = nt.box, nameImg = crop(img, { x0: Math.max(0, nb.x0 - 6), y0: Math.max(0, nb.y0 - 6), x1: Math.min(P.w - 1, nb.x1 + 6), y1: Math.min(P.h - 1, nb.y1 + 6) }, 420);
      const pf = paraf(P, g, row, pc), orig = crop(img, { x0: pc.x0, y0: row.y0, x1: pc.x1, y1: row.y1 }, 400);
      rows.push({ sig: sigOf(nt), nameImg, pf, orig }); }
    return { rows, map, angle: ang };
  }
  const ready = () => Promise.all([document.fonts.load("400 64px 'GS Name Sans'"), document.fonts.load("700 64px 'GS Name Sans'")]).catch(() => {});
  return { ready, page, nameScore, wordSig, sim, title, _grid: g => grid(prep(g)), _prep: prep };
})();

/* ---- impor spesimen paraf dari PDF/scan: AI memotong kolom Paraf & mencocokkan nama, admin memeriksa ---- */
const SPI = { rows: [], file: "", busy: false, pages: 0 };
const SPI_OK = 0.6, SPI_GAP = 0.15, SPI_MIN = 0.55;
function pfPack(r) { // hasil cleanSignature -> {png, w, h, thumb}, ukuran sama dengan unggah manual
  const c = mkCanvas(r.width, r.height); c.getContext("2d").putImageData(new ImageData(r.data, r.width, r.height), 0, 0);
  const sc = Math.min(1, 120 / r.height), f = mkCanvas(r.width * sc, r.height * sc), fx = f.getContext("2d"); fx.imageSmoothingQuality = "high"; fx.drawImage(c, 0, 0, f.width, f.height);
  const t = mkCanvas(30 * f.width / f.height, 30), tx = t.getContext("2d"); tx.imageSmoothingQuality = "high"; tx.drawImage(f, 0, 0, t.width, t.height);
  return { png: f.toDataURL("image/png").split(",")[1], w: f.width, h: f.height, thumb: t.toDataURL("image/png").split(",")[1] };
}
async function spiImages(file) { // halaman PDF (atau satu gambar) -> ImageData lebar ~1650 px (setara scan 200 dpi)
  const toData = (src, w, h) => { const k = Math.min(2.2, Math.max(0.5, 1650 / w)), c = mkCanvas(w * k, h * k), x = c.getContext("2d", { willReadFrequently: true }); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = "high"; x.drawImage(src, 0, 0, c.width, c.height); return x.getImageData(0, 0, c.width, c.height); };
  if (!/pdf$/i.test(file.type) && !/\.pdf$/i.test(file.name)) { const b = await createImageBitmap(file, { imageOrientation: "from-image" }); return [toData(b, b.width, b.height)]; }
  const buf = new Uint8Array(await file.arrayBuffer()), out = [];
  try {
    if (!window.pdfjsLib) await loadScript("vendor/pdf.min.js?v=5b5799e6f8");
    pdfjsLib.GlobalWorkerOptions.workerSrc = "vendor/pdf.worker.min.js?v=feabdf3097";
    const doc = await pdfjsLib.getDocument({ data: buf.slice() }).promise;
    for (let p = 1; p <= Math.min(doc.numPages, 25); p++) { const pg = await doc.getPage(p), v1 = pg.getViewport({ scale: 1 }), vp = pg.getViewport({ scale: 1650 / v1.width }), c = mkCanvas(vp.width, vp.height), x = c.getContext("2d", { willReadFrequently: true });
      x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); await pg.render({ canvasContext: x, viewport: vp }).promise; out.push(x.getImageData(0, 0, c.width, c.height)); }
    if (out.length) return out;
  } catch (e) { out.length = 0; }
  // cadangan tanpa pustaka: PDF hasil scan menyimpan tiap halaman sebagai satu gambar JPEG
  const isJ = i => buf[i] === 0xFF && buf[i + 1] === 0xD8 && buf[i + 2] === 0xFF, tag = (i, s) => { for (let k = 0; k < s.length; k++) if (buf[i + k] !== s.charCodeAt(k)) return false; return true; };
  for (let i = 0; i < buf.length - 12; i++) { if (!tag(i, "stream")) continue; let j = i + 6; if (buf[j] === 13) j++; if (buf[j] === 10) j++; if (!isJ(j)) continue;
    let e = j; while (e < buf.length - 9 && !tag(e, "endstream")) e++; let z = e; while (z > j && !(buf[z - 2] === 0xFF && buf[z - 1] === 0xD9)) z--;
    try { const b = await createImageBitmap(new Blob([buf.slice(j, z)], { type: "image/jpeg" })); if (b.width >= 800 && b.height >= 800) out.push(toData(b, b.width, b.height)); } catch (er) {} i = e; }
  if (!out.length) throw new Error("pdf tidak terbaca");
  return out;
}
function spiCands() { return opList().filter(o => o.active !== false && deptOf(o) === curDept()); }
function spiMatch() { // pasangan unik: skor tertinggi lebih dulu, satu akun hanya untuk satu baris
  const cands = spiCands(), pairs = [];
  SPI.rows.forEach((r, i) => { r.sc = cands.map(o => ({ id: o.id, s: SPX.nameScore(r.sig, o.name) })).sort((a, b) => b.s - a.s); r.sc.forEach(c => pairs.push({ i, id: c.id, s: c.s })); r.auto = ""; });
  pairs.sort((a, b) => b.s - a.s); const uR = new Set(), uA = new Set();
  for (const p of pairs) { if (p.s < SPI_MIN) break; if (uR.has(p.i) || uA.has(p.id)) continue; uR.add(p.i); uA.add(p.id); SPI.rows[p.i].auto = p.id; }
  SPI.rows.forEach(r => { if (!r.auto) { r.st = "none"; r.sel = ""; r.inc = false; return; } const s1 = r.sc.find(c => c.id === r.auto).s, s2 = (r.sc.find(c => c.id !== r.auto) || { s: 0 }).s;
    r.st = s1 >= SPI_OK && s1 - s2 >= SPI_GAP ? "ok" : "chk"; r.sel = r.auto; r.inc = r.st === "ok" && !!r.pf; r.score = s1; });
}
$("#spx-pick").addEventListener("click", () => { if (SPI.busy) return; $("#spx-file").value = ""; $("#spx-file").click(); });
$("#spx-file").addEventListener("change", async () => {
  const f = $("#spx-file").files[0]; if (!f || SPI.busy) return; const pr = $("#spx-prog"); SPI.busy = true; $("#spx-pick").disabled = true;
  try {
    pr.className = "status"; pr.textContent = "Membuka berkas…"; await SPX.ready(); const imgs = await spiImages(f); let map = null; SPI.rows = []; SPI.file = f.name; SPI.pages = imgs.length;
    for (let p = 0; p < imgs.length; p++) { pr.textContent = `AI membaca halaman ${p + 1} dari ${imgs.length}…`; await new Promise(r => setTimeout(r, 30));
      const r = SPX.page(imgs[p], map); map = r.map || map; r.rows.forEach(x => SPI.rows.push({ ...x, page: p + 1 })); }
    if (!SPI.rows.length) { pr.className = "status err"; pr.textContent = "Tabel spesimen tidak ditemukan. Pastikan berkas berisi tabel dengan kolom Nama dan Paraf, hasil scan tegak dan jelas."; return; }
    SPI.rows.forEach(r => { if (r.pf) { const cl = cleanSignature(r.pf.img, 1, 1.2); r.full = cl ? pfPack(cl) : null; if (!r.full) r.pf = null; } r.origB64 = r.orig.toDataURL("image/jpeg", 0.85).split(",")[1]; r.nameUrl = r.nameImg.toDataURL("image/png"); });
    spiMatch(); pr.textContent = ""; openSpi();
  } catch (e) { pr.className = "status err"; pr.textContent = "Berkas tidak dapat dibaca. Gunakan PDF hasil scan lembar spesimen, atau foto/gambar JPG/PNG."; }
  finally { SPI.busy = false; $("#spx-pick").disabled = false; }
});
function openSpi() { $("#spx-ok").checked = false; $("#spx-status").textContent = ""; $("#spx-sub").textContent = `${SPI.file} · ${SPI.pages} halaman · ${SPI.rows.length} nama terbaca · departemen ${deptTable()[curDept()].name}`; renderSpi(); $("#spxDlg").showModal(); }
const SPI_ST = { ok: ["Cocok", "ok"], chk: ["Perlu dicek", "warn"], none: ["Nama tidak ditemukan", "bad"], pick: ["Dikonfirmasi admin", "ok"], skip: ["Dilewati", ""], nopf: ["Paraf tidak terbaca", "bad"], dup: ["Akun dipakai dua kali", "bad"] };
function spiState(r, dups) { if (!r.pf) return "nopf"; if (!r.sel) return r.st === "none" ? "none" : "skip"; if (dups.has(r.sel)) return "dup"; if (r.sel !== r.auto || (r.st === "chk" && r.inc)) return "pick"; return r.st; }
function renderSpi() {
  const cands = spiCands(), cnt = {}; SPI.rows.forEach(r => { if (r.sel) cnt[r.sel] = (cnt[r.sel] || 0) + 1; }); const dups = new Set(Object.keys(cnt).filter(k => cnt[k] > 1));
  $("#spx-list").innerHTML = SPI.rows.map((r, i) => { const st = spiState(r, dups), [lb, cl] = SPI_ST[st], o = r.sel ? S.ops[r.sel] : null;
    const opts = `<option value="">— Lewati baris ini —</option>` + cands.map(c => `<option value="${esc(c.id)}"${c.id === r.sel ? " selected" : ""}>${esc(c.name)}${c.empNo ? " · NIK " + esc(c.empNo) : ""}</option>`).join("");
    return `<div class="spx-row st-${st}" data-i="${i}">
      <div class="spx-n">${i + 1}</div>
      <div class="spx-src"><span class="spx-k">Nama di PDF</span><img src="${r.nameUrl}" alt="Nama baris ${i + 1} di PDF"><span class="pill ${cl}">${lb}</span></div>
      <div class="spx-pf"><span class="spx-k">Paraf hasil potong AI</span>${r.full ? `<div class="spx-box"><img src="data:image/png;base64,${r.full.png}" alt="Paraf baris ${i + 1}"></div>` : `<div class="spx-box none">Tidak ada goresan paraf di kolom Paraf</div>`}</div>
      <div class="spx-acc"><label class="spx-k" for="spx-sel-${i}">Simpan ke akun</label><select id="spx-sel-${i}" data-sel="${i}">${opts}</select><span class="small muted">${o ? (o.parafV ? `Paraf lama versi ${o.parafV} diganti menjadi versi ${o.parafV + 1}` : "Belum punya paraf; ini menjadi versi 1") : st === "none" ? "Tambahkan akunnya dulu lewat Tambah operator, lalu tekan Cocokkan ulang" : "Baris ini tidak disimpan"}</span></div>
      <label class="spx-inc"><input type="checkbox" data-inc="${i}"${r.inc && r.sel && r.full && !dups.has(r.sel) ? " checked" : ""}${!r.sel || !r.full || dups.has(r.sel) ? " disabled" : ""}><span>Simpan</span></label>
    </div>`; }).join("");
  const n = { ok: 0, chk: 0, none: 0 }; SPI.rows.forEach(r => { const s = spiState(r, dups); if (s === "ok" || s === "pick") n.ok++; else if (s === "chk" || s === "dup") n.chk++; else if (s === "none" || s === "nopf") n.none++; });
  const sel = SPI.rows.filter(r => r.inc && r.sel && r.full && !dups.has(r.sel)).length;
  $("#spx-sum").innerHTML = `<span class="pill ok">${n.ok} cocok</span><span class="pill warn">${n.chk} perlu dicek</span><span class="pill bad">${n.none} tidak ditemukan / tanpa paraf</span>`;
  $("#spx-save").textContent = sel ? `Simpan ${sel} paraf` : "Simpan paraf"; $("#spx-save").disabled = !sel || !$("#spx-ok").checked || dups.size > 0;
  $("#spx-dupmsg").hidden = !dups.size;
}
$("#spx-list").addEventListener("change", e => {
  const s = e.target.closest("[data-sel]"), c = e.target.closest("[data-inc]");
  if (s) { const r = SPI.rows[+s.dataset.sel]; r.sel = s.value; r.inc = !!r.sel && !!r.full; renderSpi(); return; }
  if (c) { SPI.rows[+c.dataset.inc].inc = c.checked; renderSpi(); }
});
$("#spx-ok").addEventListener("change", renderSpi);
$("#spx-rematch").addEventListener("click", () => { const keep = SPI.rows.map(r => r.sel !== r.auto ? r.sel : null); spiMatch(); SPI.rows.forEach((r, i) => { if (keep[i] !== null) { r.sel = keep[i]; r.inc = !!r.sel && !!r.full; } }); renderSpi(); toast("Nama dicocokkan ulang dengan daftar akun terbaru"); });
$("#spx-cancel").addEventListener("click", () => $("#spxDlg").close());
$("#spx-save").addEventListener("click", async () => {
  const todo = SPI.rows.filter(r => r.inc && r.sel && r.full); if (!todo.length) return; const st = $("#spx-status"); $("#spx-save").disabled = true; let ok = 0, fail = [];
  for (const r of todo) { const nm = S.ops[r.sel] ? S.ops[r.sel].name : r.sel; st.textContent = `Menyimpan paraf ${ok + fail.length + 1} dari ${todo.length}: ${nm}…`;
    try { await commitParaf(r.sel, r.full, r.origB64, 1.2, { sumber: "impor PDF" }); ok++; r.done = true; } catch (e) { fail.push(nm); } }
  audit("paraf.import", { k: "berkas", id: SPI.file, label: SPI.file }, { jumlah: ok, gagal: fail.length });
  if (!fail.length) { $("#spxDlg").close(); toast(`${ok} paraf diperbarui dari ${SPI.file}`); }
  else { SPI.rows = SPI.rows.filter(r => !r.done); renderSpi(); st.textContent = `${ok} paraf tersimpan. Gagal: ${fail.join(", ")}. Coba lagi atau unggah manual.`; }
});


/* ================= tanda tangan bulanan: SPV lalu Dept Head ================= */
const SG = { month: null, hist: null, so: null }, MONTHS_BACK = 24;
function lastMonths(n) { const [y, m] = today().slice(0, 7).split("-").map(Number), out = []; for (let i = 1; i <= n; i++) { const t = y * 12 + (m - 1) - i; out.push(`${Math.floor(t / 12)}-${pad(t % 12 + 1)}`); } return out; }
const monthLabel = m => { const [y, mm] = m.split("-").map(Number); return `${BULAN[mm - 1]} ${y}`; };
async function trustedNow() { // jam server (header Date) bila terjangkau; bila tidak, jam perangkat
  try { const r = await fetch(location.href.split("#")[0], { method: "HEAD", cache: "no-store" }), h = r && r.headers && r.headers.get("date"), t = h ? new Date(h) : null;
    if (t && !isNaN(t)) return { t, src: "server", skew: Math.abs(t.getTime() - Date.now()) }; } catch (e) {}
  return { t: new Date(), src: "perangkat", skew: 0 };
}
async function loadSignQueue() { // bulan yang sudah berakhir & punya catatan, per unit (divisi), yang menunggu peran ini
  const role = roleOf(S.op), me = S.ops[S.op.id] || {}, dv = deptDivs().length;
  const units = signUnits().filter(u => !u.div || role === "head" || me.div === u.div); if (!units.length) return [];
  const all = await Promise.all(lastMonths(MONTHS_BACK).map(async m => { try {
    const qq = S.db.collection(DCOL("records")).where("month", "==", m), q = await (dv ? qq : qq.limit(1)).get(); if (!q.docs.length) return [];
    const ids = new Set(q.docs.map(d => d.data().roomId)), us = units.filter(u => !u.div || u.rooms.some(r => ids.has(r.id)));
    return Promise.all(us.map(async u => ({ month: m, div: u.div, unit: u, so: await loadSignoff(m, u.div) }))); } catch (e) { return []; } }));
  return all.flat().filter(x => role === "spv" ? !(x.so && x.so.spv) : role === "head" ? !!(x.so && x.so.spv && !x.so.head) : false);
}
function renderSignQueue(q) {
  const role = roleOf(S.op), me = S.ops[S.op.id], dv = deptDivs().length, myDiv = me && divOf(me.div);
  const scope = !dv ? "semua ruangan" : role === "spv" ? `semua ruangan divisi ${myDiv ? myDiv.short + " (" + myDiv.name + ")" : ""}` : "semua ruangan satu divisi; setiap divisi ditandatangani terpisah";
  $("#sg-intro").textContent = role === "spv" ? (dv && !myDiv ? "Divisi Anda belum diatur. Minta admin memilih divisi pada akun Anda di menu Operator; sebelum itu Anda belum dapat menandatangani." : `Formulir bulan yang sudah berakhir. Anda menandatangani sebagai SPV / Officer${myDiv ? " " + myDiv.short : ""} (Diperiksa Oleh). Satu tanda tangan berlaku untuk ${scope} pada bulan itu.`)
    : `Formulir bulan yang sudah ditandatangani SPV. Anda menandatangani sebagai Dept Head (Diketahui Oleh). Satu tanda tangan berlaku untuk ${scope}.`;
  $("#sg-warn").hidden = !!(me && me.parafV); $("#sg-list").hidden = false; $("#sg-detail").hidden = true;
  $("#sg-list").innerHTML = q.length ? q.map(x => `<div class="item"><div><b>${esc(monthLabel(x.month))}${x.div ? ` · <span class="dtag">${esc(x.unit.short)}</span>${esc(x.unit.name)}` : ""}</b><div class="lim">${role === "head" ? `Sudah ditandatangani SPV${x.div ? " " + esc(x.unit.short) : ""}: ${esc(x.so.spv.name)}, ${esc(sigDate(x.so.spv.at))}` : "Belum ada tanda tangan"}${x.div ? ` · ${x.unit.rooms.length} ruangan` : ""}</div></div><div><button class="btn primary" data-sg="${esc(x.month)}" data-sgdiv="${esc(x.div)}" style="flex:0 0 auto">Periksa &amp; tanda tangani</button></div></div>`).join("") : `<div class="empty">Tidak ada formulir yang perlu Anda tanda tangani saat ini.</div>`;
}
async function refreshSign() {
  if (!S.db || !S.op || roleOf(S.op) === "operator") return;
  $("#sg-list").hidden = false; $("#sg-detail").hidden = true; $("#sg-list").innerHTML = `<div class="empty">Memuat…</div>`;
  try { renderSignQueue(await loadSignQueue()); } catch (e) { $("#sg-list").innerHTML = `<div class="empty">Gagal memuat daftar. Coba lagi.</div>`; }
}
function roomSummary(room, month, hist) {
  const o = { rec: 0, libur: 0, miss: 0, alert: 0, action: 0, nopf: 0 };
  for (const v of Object.values(formRows(room, month, hist))) { if (!v) continue; if (v.ket === "Libur") o.libur++; else if (v.jam === "-") o.miss++; else { o.rec++; if (v.lvl === "alert") o.alert++; if (v.lvl === "action") o.action++; if (!v.parafRef) o.nopf++; } }
  return o;
}
async function openSign(month, div) {
  div = div || ""; const u = signUnits().find(x => x.div === div) || signUnits()[0], rooms = u.rooms;
  const st = $("#sg-status"); st.textContent = "Memuat data bulan…"; $("#sg-list").hidden = true; $("#sg-detail").hidden = false;
  try {
    const snap = await S.db.collection(DCOL("records")).where("month", "==", month).get(), hist = {}; snap.docs.forEach(d => hist[d.id] = d.data());
    const so = await loadSignoff(month, div); Object.assign(SG, { month, div, hist, so, rooms });
    $("#sg-title").textContent = monthLabel(month) + (div ? ` · ${u.short} (${u.name})` : "");
    $("#sg-info").textContent = roleOf(S.op) === "head" && so && so.spv ? `Sudah ditandatangani SPV${div ? " " + u.short : ""}: ${so.spv.name}, ${sigDate(so.spv.at)}` : "Belum ada tanda tangan.";
    $("#sg-body").innerHTML = rooms.map(r => { const o = roomSummary(r, month, hist); return `<tr><td>${esc(r.noRuang || "–")}</td><td>${esc(r.name)}</td><td class="num">${o.rec}</td><td class="num">${o.libur}</td><td class="num ${o.miss ? "bad" : ""}">${o.miss}</td><td class="num">${o.alert}</td><td class="num ${o.action ? "bad" : ""}">${o.action}</td><td class="num ${o.nopf ? "bad" : ""}">${o.nopf}</td></tr>`; }).join("") || `<tr><td colspan="8" class="empty">Belum ada ruangan terdaftar${div ? " di divisi ini" : ""}.</td></tr>`;
    $("#sg-ok").checked = false; $("#sg-pw").value = ""; $("#sg-go").textContent = `Tanda tangani semua ruangan${div ? " " + u.short : ""} (${rooms.length})`; st.textContent = "";
  } catch (e) { st.textContent = "Gagal memuat data bulan. Coba lagi."; }
}
async function doSign() {
  const st = $("#sg-status"), month = SG.month, div = SG.div || ""; if (!S.op || !month || !S.db) return; const role = roleOf(S.op);
  const u = signUnits().find(x => x.div === div) || signUnits()[0], rooms = u.rooms, ids = div ? rooms.map(r => r.id) : null, lbl = monthLabel(month) + (div ? " · " + u.short : "");
  const rej = (kode, msg) => { st.textContent = msg; audit("signoff.reject", { k: "bulan", id: soKey(month, div), label: lbl }, { peran: role, sebab: kode, ...(div ? { divisi: u.short } : {}) }); };
  if (role === "operator") return;
  if (!rooms.length) { st.textContent = div ? `Belum ada ruangan di divisi ${u.short}.` : "Belum ada ruangan terdaftar."; return; }
  if (!$("#sg-ok").checked) { st.textContent = "Centang pernyataan pemeriksaan terlebih dahulu."; return; }
  const pw = $("#sg-pw").value; if (!pw) { st.textContent = "Masukkan password Anda."; $("#sg-pw").focus(); return; }
  $("#sg-go").disabled = true; st.textContent = "Memeriksa…";
  try {
    if (MODE_SERVER) { if (!(await window.GSAKUN.reauth(pw))) { rej("password_salah", "Password salah."); return; } } else { const cs = await S.db.doc("cred/" + S.op.id).get(); if (!(await checkPw(cs.exists ? cs.data() : null, pw))) { rej("password_salah", "Password salah."); return; } }
    const me = S.ops[S.op.id]; if (!me || !me.parafV) { rej("tanpa_spesimen", "Spesimen paraf Anda belum diunggah oleh admin."); return; }
    if (div && role === "spv" && me.div !== div) { const md = divOf(me.div); rej("divisi_lain", md ? `Anda SPV ${md.short}. Formulir ${u.short} hanya dapat ditandatangani SPV ${u.short}.` : "Divisi Anda belum diatur. Minta admin memilih divisi pada akun Anda."); return; }
    const tn = await trustedNow();
    if (tn.skew > 5 * 60 * 1000) { rej("jam_beda", "Jam perangkat berbeda lebih dari 5 menit dari jam server. Perbaiki tanggal dan jam perangkat, lalu coba lagi."); return; }
    if (month >= jktMonth(tn.t)) { rej("bulan_berjalan", "Bulan ini belum berakhir, belum dapat ditandatangani."); return; }
    const snap = await S.db.collection(DCOL("records")).where("month", "==", month).get(), hist0 = {}; snap.docs.forEach(d => hist0[d.id] = d.data());
    const hist = ids ? histOf(hist0, ids) : hist0, ref = S.db.doc(DCOL("signoffs") + "/" + soKey(month, div)), cur = await ref.get(), so = cur.exists ? cur.data() : null;
    const sig = { opId: S.op.id, name: me.name, parafV: me.parafV, at: tn.t.toISOString(), src: tn.src };
    const myRef = S.op.id + "_" + me.parafV, hs = await parafHashes([...new Set([myRef, ...monthParafRefs(hist)])]);
    if (!hs[myRef]) { rej("spesimen_hilang", "Gambar spesimen paraf Anda tidak ditemukan. Hubungi admin."); return; }
    sig.pfHash = hs[myRef];
    if (role === "spv") { if (so && so.spv) { rej("sudah_spv", `Bulan ini sudah ditandatangani SPV${div ? " " + u.short : ""}.`); return; } const seal = await auditDigest(month), hash = await monthHash(hist);
      await ref.set({ month, ...(div ? { div, roomIds: ids } : {}), dataHash: hash, nRooms: rooms.length, pf: Object.fromEntries(Object.entries(hs).filter(([, v]) => v)), ...(seal ? { logSeal: seal } : {}), spv: sig }); }
    else { if (!so || !so.spv) { rej("spv_belum", `SPV${div ? " " + u.short : ""} belum menandatangani bulan ini.`); return; } if (so.head) { rej("sudah_head", "Bulan ini sudah ditandatangani Dept Head."); return; }
      if (so.dataHash !== (await soHash(hist0, so, ids))) { rej("data_berubah", "Data bulan ini berubah setelah SPV menandatangani. Hubungi admin."); return; }
      const chg = await parafChanged({ ...(so.pf || {}), ...(so.spv.pfHash ? { [so.spv.opId + "_" + so.spv.parafV]: so.spv.pfHash } : {}) });
      if (chg.length) { rej("paraf_berubah", "Gambar paraf berubah setelah SPV menandatangani. Hubungi admin."); return; } await ref.update({ head: sig }); }
    $("#sg-pw").value = ""; audit("signoff.sign", { k: "bulan", id: soKey(month, div), label: lbl }, { peran: role, ...(div ? { divisi: u.short } : {}) }); toast(`${lbl} ditandatangani`); await refreshSign();
  } catch (e) { st.textContent = "Gagal menyimpan tanda tangan. Coba lagi."; } finally { $("#sg-go").disabled = false; }
}
$("#sg-list").addEventListener("click", e => { const b = e.target.closest("[data-sg]"); if (b) openSign(b.dataset.sg, b.dataset.sgdiv || ""); });
$("#sg-back").addEventListener("click", () => refreshSign());
$("#sg-go").addEventListener("click", doSign);
$("#sg-xlsx").addEventListener("click", () => { if (!SG.month) return; const st = $("#sg-status"); st.textContent = "Menyiapkan Excel…"; exportXlsx({ month: SG.month, rooms: (SG.rooms || S.rooms).slice() }, SG.hist, st); });
$("#sg-pdf").addEventListener("click", () => { if (!SG.month) return; const st = $("#sg-status"); st.textContent = "Menyiapkan PDF…"; exportPdf({ month: SG.month, rooms: (SG.rooms || S.rooms).slice() }, SG.hist, st); });


