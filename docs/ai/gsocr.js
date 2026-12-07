/* CleanRoom Sense · mesin baca tanpa kalibrasi (percobaan)
 * - Pembaca tulisan: model PP-OCRv4 (PaddleOCR, Apache-2.0) dijalankan dengan ONNX Runtime (MIT), sepenuhnya di perangkat.
 * - Magnehelic: angka skala (10,20,…,60) dibaca dari foto -> letak & arah skala diketahui sendiri -> jarum merah dicari -> nilai Pa.
 * Praproses deteksi/pengenalan mengikuti @gutenye/ocr (MIT); pascaproses kotak ditulis ulang tanpa OpenCV.
 * Berjalan di Node (uji) maupun browser (window.GSOCR). Gambar = { w, h, d: RGBA Uint8ClampedArray }.
 */
(function (root, factory) { if (typeof module === 'object' && module.exports) module.exports = factory(); else root.GSOCR = factory(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- gambar ---------- */
  function resize(img, W, H) {
    const out = new Uint8ClampedArray(W * H * 4), sx = img.w / W, sy = img.h / H, d = img.d, w = img.w, h = img.h;
    if (sx > 1.4 || sy > 1.4) { // memperkecil: rata-rata area (tanpa alias)
      for (let y = 0; y < H; y++) { const y0 = Math.floor(y * sy), y1 = Math.max(y0 + 1, Math.min(h, Math.floor((y + 1) * sy)));
        for (let x = 0; x < W; x++) { const x0 = Math.floor(x * sx), x1 = Math.max(x0 + 1, Math.min(w, Math.floor((x + 1) * sx))); let r = 0, g = 0, b = 0, n = 0;
          for (let yy = y0; yy < y1; yy++) { let i = (yy * w + x0) * 4; for (let xx = x0; xx < x1; xx++, i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; n++; } }
          const o = (y * W + x) * 4; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; out[o + 3] = 255; } }
    } else { // bilinear
      for (let y = 0; y < H; y++) { const fy = Math.min(h - 1, Math.max(0, (y + 0.5) * sy - 0.5)), y0 = Math.floor(fy), y1 = Math.min(h - 1, y0 + 1), ty = fy - y0;
        for (let x = 0; x < W; x++) { const fx = Math.min(w - 1, Math.max(0, (x + 0.5) * sx - 0.5)), x0 = Math.floor(fx), x1 = Math.min(w - 1, x0 + 1), tx = fx - x0, o = (y * W + x) * 4;
          const a = (y0 * w + x0) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + x0) * 4, e = (y1 * w + x1) * 4;
          for (let k = 0; k < 3; k++) out[o + k] = (d[a + k] * (1 - tx) + d[b + k] * tx) * (1 - ty) + (d[c + k] * (1 - tx) + d[e + k] * tx) * ty;
          out[o + 3] = 255; } }
    }
    return { w: W, h: H, d: out };
  }
  function crop(img, x, y, w, h) { x = Math.max(0, Math.round(x)); y = Math.max(0, Math.round(y)); w = Math.min(img.w - x, Math.round(w)); h = Math.min(img.h - y, Math.round(h));
    const out = new Uint8ClampedArray(w * h * 4); for (let r = 0; r < h; r++) out.set(img.d.subarray(((y + r) * img.w + x) * 4, ((y + r) * img.w + x + w) * 4), r * w * 4); return { w, h, d: out, ox: x, oy: y }; }
  function warp(img, box, W, H) { // potong kotak miring (TL,TR,BR,BL) menjadi W×H
    const out = new Uint8ClampedArray(W * H * 4), d = img.d, w = img.w, h = img.h, [tl, tr, , bl] = box, ux = (tr[0] - tl[0]) / W, uy = (tr[1] - tl[1]) / W, vx = (bl[0] - tl[0]) / H, vy = (bl[1] - tl[1]) / H;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let fx = tl[0] + ux * (x + 0.5) + vx * (y + 0.5) - 0.5, fy = tl[1] + uy * (x + 0.5) + vy * (y + 0.5) - 0.5;
      fx = Math.min(w - 1, Math.max(0, fx)); fy = Math.min(h - 1, Math.max(0, fy)); const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(w - 1, x0 + 1), y1 = Math.min(h - 1, y0 + 1), tx = fx - x0, ty = fy - y0, o = (y * W + x) * 4;
      const a = (y0 * w + x0) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + x0) * 4, e = (y1 * w + x1) * 4;
      for (let k = 0; k < 3; k++) out[o + k] = (d[a + k] * (1 - tx) + d[b + k] * tx) * (1 - ty) + (d[c + k] * (1 - tx) + d[e + k] * tx) * ty;
      out[o + 3] = 255; }
    return { w: W, h: H, d: out };
  }
  function planesBGR(img) { const n = img.w * img.h, f = new Float32Array(3 * n), d = img.d; for (let i = 0, j = 0; i < n; i++, j += 4) { f[i] = d[j + 2] / 255; f[n + i] = d[j + 1] / 255; f[2 * n + i] = d[j] / 255; } return f; }

  /* ---------- pembaca tulisan ---------- */
  async function create(ort, m) { // m = { det, rec: ArrayBuffer|Uint8Array|path, dict: string, options }
    const det = await ort.InferenceSession.create(m.det, m.options || {}), rec = await ort.InferenceSession.create(m.rec, m.options || {});
    return { ort, det, rec, dict: [...m.dict.split('\n'), ' '] };
  }
  async function detect(E, img, opt) { // -> [{ box:[TL,TR,BR,BL], score }] dalam koordinat img
    opt = opt || {}; const thr = opt.thr || 0.3, W = Math.max(32, Math.ceil(img.w / 32) * 32), H = Math.max(32, Math.ceil(img.h / 32) * 32);
    const inp = (W === img.w && H === img.h) ? img : resize(img, W, H), t = new E.ort.Tensor('float32', planesBGR(inp), [1, 3, H, W]);
    const out = await E.det.run({ [E.det.inputNames[0]]: t }), P = out[E.det.outputNames[0]].data, lab = new Int32Array(W * H), boxes = [], stack = [];
    for (let s = 0; s < W * H; s++) { if (lab[s] || P[s] <= thr) continue;
      let n = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sp = 0; const px = []; stack.push(s); lab[s] = 1;
      while (stack.length) { const i = stack.pop(), x = i % W, y = (i - x) / W; n++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y; sp += P[i]; px.push(i);
        if (x > 0 && !lab[i - 1] && P[i - 1] > thr) { lab[i - 1] = 1; stack.push(i - 1); } if (x < W - 1 && !lab[i + 1] && P[i + 1] > thr) { lab[i + 1] = 1; stack.push(i + 1); }
        if (y > 0 && !lab[i - W] && P[i - W] > thr) { lab[i - W] = 1; stack.push(i - W); } if (y < H - 1 && !lab[i + W] && P[i + W] > thr) { lab[i + W] = 1; stack.push(i + W); } }
      if (n < 8) continue; const mx = sx / n, my = sy / n, cxx = sxx / n - mx * mx, cyy = syy / n - my * my, cxy = sxy / n - mx * my;
      let th = 0.5 * Math.atan2(2 * cxy, cxx - cyy); const l1 = (cxx + cyy) / 2 + Math.hypot((cxx - cyy) / 2, cxy), l2 = (cxx + cyy) / 2 - Math.hypot((cxx - cyy) / 2, cxy);
      if (l1 < 2.2 * Math.max(l2, 0.5)) th = 0; // gumpalan hampir bujur sangkar (1–2 angka): arah tidak bermakna, pakai tegak
      if (Math.abs(th) > Math.PI / 3) th = 0;
      const c = Math.cos(th), sn = Math.sin(th); let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
      for (const i of px) { const x = i % W - mx, y = (i - i % W) / W - my, u = x * c + y * sn, v = -x * sn + y * c; if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v; }
      const lu = u1 - u0 + 1, lv = v1 - v0 + 1; if (Math.min(lu, lv) < 3) continue; const dd = lu * lv * (opt.unclip || 1.6) / (2 * (lu + lv)); u0 -= dd; u1 += dd; v0 -= dd; v1 += dd;
      const rx = img.w / W, ry = img.h / H, P2 = (u, v) => [(mx + u * c - v * sn + 0.5) * rx, (my + u * sn + v * c + 0.5) * ry];
      boxes.push({ box: [P2(u0, v0), P2(u1, v0), P2(u1, v1), P2(u0, v1)], score: sp / n }); }
    return boxes;
  }
  async function recognize(E, img, box) {
    const bw = Math.hypot(box[1][0] - box[0][0], box[1][1] - box[0][1]), bh = Math.hypot(box[3][0] - box[0][0], box[3][1] - box[0][1]); if (bw < 3 || bh < 3) return { text: '', mean: 0 };
    const H = 48, W = Math.max(16, Math.min(640, Math.round(H * bw / bh))), im = warp(img, box, W, H), t = new E.ort.Tensor('float32', planesBGR(im), [1, 3, H, W]);
    const out = await E.rec.run({ [E.rec.inputNames[0]]: t }), o = out[E.rec.outputNames[0]], T = o.dims[1], C = o.dims[2], D = o.data; let text = '', sum = 0, n = 0, prev = -1;
    for (let i = 0; i < T; i++) { let bi = 0, bv = -1e9; const off = i * C; for (let k = 0; k < C; k++) { const v = D[off + k]; if (v > bv) { bv = v; bi = k; } }
      if (bi !== 0 && bi !== prev) { text += E.dict[bi - 1] || ''; sum += bv; n++; } prev = bi; }
    return { text, mean: n ? sum / n : 0 };
  }
  async function readText(E, img, opt) { // seluruh tulisan pada gambar (untuk diagnosis)
    const bx = await detect(E, img, opt), out = []; for (const b of bx) { const r = await recognize(E, img, b.box); if (r.text && r.mean >= 0.5) out.push({ text: r.text, mean: r.mean, box: b.box }); } return out;
  }

  /* ---------- Magnehelic ---------- */
  const G = { max: 60, k: 1.21, labels: [0, 10, 20, 30, 40, 50, 60] }; // k = derajat per Pa pada skala 0–60 (busur ±72,6°)
  function tokens(text) { const s = text.replace(/\s+/g, ''); if (!/^\d+$/.test(s)) return null; const out = []; let i = 0;
    while (i < s.length) { const two = +s.slice(i, i + 2); if (s.length - i >= 2 && two >= 10 && two <= 60 && two % 10 === 0) { out.push({ v: two, len: 2 }); i += 2; } else if (s[i] === '0') { out.push({ v: 0, len: 1 }); i++; } else return null; }
    for (let j = 1; j < out.length; j++) if (out[j].v <= out[j - 1].v) return null; return out; }
  async function numbers(E, img, width, region) { // titik angka skala dalam koordinat gambar asli
    let src = img, ox = 0, oy = 0; if (region) { src = crop(img, region.x, region.y, region.w, region.h); ox = src.ox; oy = src.oy; }
    const sc = width / src.w, small = sc < 0.999 || sc > 1.001 ? resize(src, Math.round(src.w * sc), Math.round(src.h * sc)) : src, bx = await detect(E, small), pts = [];
    for (const b of bx) { const bw = Math.hypot(b.box[1][0] - b.box[0][0], b.box[1][1] - b.box[0][1]), bh = Math.hypot(b.box[3][0] - b.box[0][0], b.box[3][1] - b.box[0][1]);
      if (bw / bh > 9 || bh < 6) continue; const r = await recognize(E, small, b.box), tk = r.mean >= 0.6 ? tokens(r.text) : null; if (!tk) continue;
      const B = b.box.map(p => [p[0] / sc + ox, p[1] / sc + oy]), L = [(B[0][0] + B[3][0]) / 2, (B[0][1] + B[3][1]) / 2], R = [(B[1][0] + B[2][0]) / 2, (B[1][1] + B[2][1]) / 2];
      const h = bh / sc, len = Math.hypot(R[0] - L[0], R[1] - L[1]); if (len < 1) continue; const dx = (R[0] - L[0]) / len, dy = (R[1] - L[1]) / len, cw = h * 0.5, first = tk[0].len * cw / 2 + h * 0.18, last = len - tk[tk.length - 1].len * cw / 2 - h * 0.18;
      tk.forEach((t, i) => { const pos = tk.length === 1 ? len / 2 : first + (last - first) * i / (tk.length - 1); pts.push({ v: t.v, x: L[0] + dx * pos, y: L[1] + dy * pos, h }); }); }
    return pts;
  }
  function fit(pts, k) { // kemiripan (skala+putar+geser) dari templat busur ke titik angka
    const T = pts.map(p => { const a = (p.v - G.max / 2) * k * Math.PI / 180; return [Math.sin(a), -Math.cos(a)]; }), n = pts.length, mt = [0, 0], mp = [0, 0];
    T.forEach((t, i) => { mt[0] += t[0] / n; mt[1] += t[1] / n; mp[0] += pts[i].x / n; mp[1] += pts[i].y / n; });
    let ar = 0, ai = 0, den = 0; T.forEach((t, i) => { const tx = t[0] - mt[0], ty = t[1] - mt[1], px = pts[i].x - mp[0], py = pts[i].y - mp[1]; ar += px * tx + py * ty; ai += py * tx - px * ty; den += tx * tx + ty * ty; });
    if (!(den > 0)) return null; ar /= den; ai /= den; const cx = mp[0] - (ar * mt[0] - ai * mt[1]), cy = mp[1] - (ai * mt[0] + ar * mt[1]), R = Math.hypot(ar, ai), rot = Math.atan2(ai, ar);
    let err = 0; T.forEach((t, i) => { err += Math.hypot(cx + ar * t[0] - ai * t[1] - pts[i].x, cy + ai * t[0] + ar * t[1] - pts[i].y) ** 2; }); return { cx, cy, R, rot, err: Math.sqrt(err / n) / R };
  }
  function robustFit(pts, k) { if (pts.length < 2) return null; let best = null;
    const pred = (f, p) => { const a = (p.v - G.max / 2) * k * Math.PI / 180 + f.rot; return Math.hypot(f.cx + f.R * Math.sin(a) - p.x, f.cy - f.R * Math.cos(a) - p.y); };
    for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) { if (pts[i].v === pts[j].v) continue; const f = fit([pts[i], pts[j]], k); if (!f || !(f.R > 10) || Math.abs(f.rot) > 1.0) continue;
      const inl = pts.filter(p => pred(f, p) < 0.08 * f.R), uniq = new Set(inl.map(p => p.v)).size, e = inl.reduce((s, p) => s + pred(f, p), 0) / inl.length / f.R;
      if (!best || uniq > best.uniq || (uniq === best.uniq && e < best.e)) best = { inl, uniq, e }; }
    if (!best) return null; let f = fit(best.inl, k); const inl2 = pts.filter(p => pred(f, p) < 0.06 * f.R); let use = best.inl; if (new Set(inl2.map(p => p.v)).size >= 2) { use = inl2; f = fit(inl2, k); }
    f.vals = [...new Set(use.map(p => p.v))].sort((a, b) => a - b); f.uniq = f.vals.length; f.k = k;
    // koreksi kemiringan foto: selisih sudut terukur tiap angka terhadap sudut templat, dihaluskan (konstan / linear / kuadrat)
    const dev = f.vals.map(v => { const ps = use.filter(p => p.v === v), m = ps.map(p => { let a = Math.atan2(p.x - f.cx, -(p.y - f.cy)) - f.rot; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a * 180 / Math.PI - (v - G.max / 2) * k; }).sort((x, y) => x - y); return [v, m[m.length >> 1]]; });
    f.corr = polyfit(dev, f.uniq >= 5 ? 2 : f.uniq >= 3 ? 1 : 0); return f;
  }
  function polyfit(pts, deg) { // kuadrat terkecil, x dinormalkan ke [-1,1]
    const n = deg + 1, A = Array.from({ length: n }, () => new Array(n + 1).fill(0)), X = v => (v - G.max / 2) / (G.max / 2);
    for (const [v, y] of pts) { const x = X(v), pw = []; for (let i = 0; i < n; i++) pw.push(Math.pow(x, i)); for (let i = 0; i < n; i++) { for (let j = 0; j < n; j++) A[i][j] += pw[i] * pw[j]; A[i][n] += pw[i] * y; } }
    for (let i = 0; i < n; i++) A[i][i] += 1e-6;
    for (let i = 0; i < n; i++) { let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r; [A[i], A[p]] = [A[p], A[i]]; for (let r = 0; r < n; r++) if (r !== i) { const m = A[r][i] / A[i][i]; for (let c = i; c <= n; c++) A[r][c] -= m * A[i][c]; } }
    const c = A.map((row, i) => row[n] / row[i]); return v => { const x = Math.max(-1.25, Math.min(1.25, X(v))); let y = 0; for (let i = 0; i < n; i++) y += c[i] * Math.pow(x, i); return y; };
  }
  function needle(img, g) { // jarum: garis merah pada pita di sekitar garis skala; cadangan: garis gelap
    const k = g.k, W = img.w, H = img.h, d = img.d, A0 = -36 * k, A1 = 36 * k, step = 0.2, N = Math.round((A1 - A0) / step) + 1;
    const prof = (r0, r1, fn) => { const acc = new Float32Array(N), cnt = new Float32Array(N), vals = new Float32Array(N);
      for (let rr = r0; rr <= r1 + 1e-9; rr += 0.01) { let n = 0; for (let i = 0; i < N; i++) { const a = (A0 + i * step) * Math.PI / 180 + g.rot, x = Math.round(g.cx + g.R * rr * Math.sin(a)), y = Math.round(g.cy - g.R * rr * Math.cos(a));
          if (x < 0 || y < 0 || x >= W || y >= H) { vals[i] = NaN; continue; } const o = (y * W + x) * 4; vals[i] = fn(d[o], d[o + 1], d[o + 2]); n++; }
        if (n < N * 0.6) continue; const ok = Array.from(vals).filter(v => !isNaN(v)).sort((a, b) => a - b), med = ok[ok.length >> 1];
        for (let i = 0; i < N; i++) if (!isNaN(vals[i])) { acc[i] += Math.max(0, vals[i] - med); cnt[i]++; } }
      return acc.map((v, i) => cnt[i] ? v / cnt[i] : 0); };
    const smooth = (a, w) => a.map((_, i) => { let s = 0, c = 0; for (let q = -w; q <= w; q++) { const j = i + q; if (j >= 0 && j < N) { s += a[j]; c++; } } return s / c; });
    const peak = sm => { let bi = 0; for (let i = 0; i < N; i++) if (sm[i] > sm[bi]) bi = i; let second = 0; for (let i = 0; i < N; i++) if (Math.abs(i - bi) > 14 && sm[i] > second) second = sm[i];
      let sw = 0, sx = 0; for (let q = -6; q <= 6; q++) { const j = bi + q; if (j >= 0 && j < N) { sw += sm[j]; sx += sm[j] * j; } } return { idx: sw > 0 ? sx / sw : bi, top: sm[bi], second }; };
    const redP = peak(smooth(prof(0.78, 0.98, (r, gg, b) => r - (gg + b) / 2), 2)), useRed = redP.top > 9 && redP.top > redP.second * 1.25;
    const P = useRed ? redP : peak(smooth(prof(0.745, 0.86, (r, gg, b) => -(r + gg + b) / 3), 2));
    const aN = A0 + P.idx * step; let v = G.max / 2 + aN / k; if (g.corr) for (let it = 0; it < 4; it++) v = G.max / 2 + (aN - g.corr(v)) / k;
    return { raw: v, conf: P.top > 0 ? Math.max(0, (P.top - P.second) / P.top) * (useRed ? 1 : 0.5) : 0, red: useRed, ang: (A0 + P.idx * step) * Math.PI / 180 + g.rot };
  }
  async function readGauge(E, img, opt) {
    opt = opt || {}; const t0 = Date.now(), k = opt.k || G.k, log = []; let pts = [], g = null, passes = 0;
    const add = async (w, region) => { const p = await numbers(E, img, w, region); passes++; pts.push(...p); log.push((region ? 'potong' : 'penuh') + '@' + w + ':' + p.map(q => q.v).join('/')); g = robustFit(pts, k) || g; };
    const base = Math.min(img.w, opt.base || 640); await add(base);
    if (!g || g.uniq < 3) await add(Math.min(img.w, 960));
    if (!g || g.uniq < 3) for (const [fx, fy] of [[.25, .2], [0, 0], [.5, 0], [0, .4], [.5, .4], [.25, .5]]) { await add(640, { x: fx * img.w, y: fy * img.h, w: img.w / 2, h: img.h / 2 }); if (g && g.uniq >= 3) break; }
    if (g && g.uniq >= 2) { const s = 2.7 * g.R, region = { x: g.cx - s / 2, y: g.cy - 0.62 * g.R - s / 2, w: s, h: s }; await add(Math.min(640, Math.round(Math.min(s, img.w))), region); } // lintasan kedua: hanya dial, diperbesar
    if (!g || g.uniq < 2) return { ok: false, reason: 'angka skala tidak ditemukan', passes, ms: Date.now() - t0, log };
    const nd = needle(img, g), value = Math.max(0, Math.min(G.max, nd.raw)), sure = g.uniq >= 3 && nd.conf >= 0.5 && nd.raw > -6 && nd.raw < G.max + 6;
    const valueAt = (x, y) => { let a = Math.atan2(x - g.cx, -(y - g.cy)) - g.rot; while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; const aN = a * 180 / Math.PI; let v = G.max / 2 + aN / k; if (g.corr) for (let it = 0; it < 4; it++) v = G.max / 2 + (aN - g.corr(v)) / k; return Math.max(0, Math.min(G.max, v)); }; // nilai pada titik yang diketuk
    return { ok: true, sure, value, valueAt, raw: nd.raw, conf: nd.conf, red: nd.red, uniq: g.uniq, vals: g.vals, geom: { cx: g.cx, cy: g.cy, R: g.R, rot: g.rot, k, ang: nd.ang, err: g.err }, passes, ms: Date.now() - t0, log };
  }

  /* ---------- alat bantu untuk alat lain ---------- */
  function rot90(img, q) { // putar searah jarum jam q × 90°
    q = ((q % 4) + 4) % 4; if (!q) return img; const w = img.w, h = img.h, d = img.d, W = q % 2 ? h : w, H = q % 2 ? w : h, o = new Uint8ClampedArray(W * H * 4);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let X, Y; if (q === 1) { X = h - 1 - y; Y = x; } else if (q === 2) { X = w - 1 - x; Y = h - 1 - y; } else { X = y; Y = w - 1 - x; }
      const a = (y * w + x) * 4, b = (Y * W + X) * 4; o[b] = d[a]; o[b + 1] = d[a + 1]; o[b + 2] = d[a + 2]; o[b + 3] = 255; }
    return { w: W, h: H, d: o };
  }
  function unrot(X, Y, q, w, h) { q = ((q % 4) + 4) % 4; return q === 0 ? [X, Y] : q === 1 ? [Y, h - 1 - X] : q === 2 ? [w - 1 - X, h - 1 - Y] : [w - 1 - Y, X]; } // titik pada gambar terputar -> gambar asli (w,h asli)
  async function scan(E, img, width, thr) { // semua tulisan + letak + warna tinta, koordinat img
    const sc = width / img.w, sm = Math.abs(sc - 1) > 0.001 ? resize(img, Math.round(img.w * sc), Math.round(img.h * sc)) : img, bx = await detect(E, sm, { thr: thr || 0.3 }), out = [];
    for (const b of bx) { const bw = Math.hypot(b.box[1][0] - b.box[0][0], b.box[1][1] - b.box[0][1]), bh = Math.hypot(b.box[3][0] - b.box[0][0], b.box[3][1] - b.box[0][1]); if (bh < 6 || bw / bh > 9) continue;
      const r = await recognize(E, sm, b.box); if (!r.text || r.mean < 0.5) continue; const cx = (b.box[0][0] + b.box[2][0]) / 2, cy = (b.box[0][1] + b.box[2][1]) / 2;
      const x0 = Math.max(0, Math.round(cx - bw * 0.36)), x1 = Math.min(sm.w - 1, Math.round(cx + bw * 0.36)), y0 = Math.max(0, Math.round(cy - bh * 0.3)), y1 = Math.min(sm.h - 1, Math.round(cy + bh * 0.3)), px = [];
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const o = (y * sm.w + x) * 4; px.push([sm.d[o] + sm.d[o + 1] + sm.d[o + 2], sm.d[o], sm.d[o + 1], sm.d[o + 2]]); }
      // warna tinta = rata-rata 15% piksel yang paling berbeda dari warna latar (median) kotak
      const med = k => { const v = px.map(p => p[k]).sort((p, q) => p - q); return v[v.length >> 1]; }, bg = [med(1), med(2), med(3)]; px.forEach(p => { p[0] = Math.abs(p[1] - bg[0]) + Math.abs(p[2] - bg[1]) + Math.abs(p[3] - bg[2]); });
      px.sort((p, q) => q[0] - p[0]); const n = Math.max(1, Math.round(px.length * 0.15)); let R = 0, Gc = 0, B = 0; for (let i = 0; i < n; i++) { R += px[i][1]; Gc += px[i][2]; B += px[i][3]; } R /= n; Gc /= n; B /= n;
      out.push({ text: r.text, mean: r.mean, x: cx / sc, y: cy / sc, h: bh / sc, w: bw / sc, rgb: [Math.round(R), Math.round(Gc), Math.round(B)], cls: R - Gc >= 18 ? 'red' : 'dark' }); }
    return out;
  }
  const lum = (d, o) => (d[o] + d[o + 1] + d[o + 2]) / 3;

  /* ---------- termometer kaca (cairan merah, angka -20…30 ditulis menyamping) ---------- */
  const K = { labels: [-20, -10, 0, 10, 20, 30], tickOff: 0.126 }; // tickOff: jarak pusat angka ke garis skalanya, dalam satuan jarak antar-angka (10 °C)
  function glassFit(tok) { // tok: [{a (nilai mutlak), neg (ada tanda minus), x, y}] pada gambar tegak (angka terbaca mendatar; nilai naik ke atas)
    let best = null; const amb = tok.map(t => (t.a === 10 || t.a === 20) && !t.neg), n = tok.length, combos = 1 << amb.filter(Boolean).length;
    for (let c = 0; c < combos; c++) { let bit = 0; const v = tok.map((t, i) => t.a === 0 ? 0 : t.neg ? -t.a : amb[i] ? ((c >> bit++) & 1 ? -t.a : t.a) : t.a);
      if (new Set(v).size !== n) continue; let sy = 0, sv = 0, syy = 0, syv = 0; tok.forEach((t, i) => { sy += t.y; sv += v[i]; syy += t.y * t.y; syv += t.y * v[i]; });
      const den = n * syy - sy * sy; if (!(den > 0)) continue; const al = (n * syv - sy * sv) / den, be = (sv - al * sy) / n; if (!(al < 0)) continue; // nilai naik = y turun
      let e = 0; tok.forEach((t, i) => { e = Math.max(e, Math.abs(al * t.y + be - v[i])); }); if (e > 1.6) continue;
      if (!best || e < best.e) best = { al, be, e, v }; }
    return best;
  }
  async function readGlass(E, img, opt) {
    opt = opt || {}; const t0 = Date.now(), log = []; let found = null;
    for (const q of (opt.rots || [3, 1, 0, 2])) { const im = rot90(img, q), width = Math.round(Math.min(1700, Math.max(im.w * 1.45, 1300))), all = await scan(E, im, width), tok = [];
      for (const t of all) { const m = /^[^\d-]*(-?)\s*(\d{1,2})[^\d]*$/.exec(t.text.replace(/[|Il\[\]()]/g, '')); if (!m || t.mean < 0.6) continue; const a = +m[2]; if (a % 10 || a > 30) continue; tok.push({ a, neg: m[1] === '-', x: t.x, y: t.y, h: t.h }); }
      log.push('putar' + q * 90 + ':' + tok.map(t => (t.neg ? '-' : '') + t.a).join('/')); if (tok.length < 2) continue;
      // buang angka yang tidak segaris (ambil yang x-nya dekat median)
      const xs = tok.map(t => t.x).sort((a, b) => a - b), xm = xs[xs.length >> 1], hh = tok.map(t => t.h).sort((a, b) => a - b)[tok.length >> 1], tk = tok.filter(t => Math.abs(t.x - xm) < 2.5 * hh).sort((a, b) => a.y - b.y);
      const uniq = []; for (const t of tk) if (!uniq.some(u => Math.abs(u.y - t.y) < hh * 0.8)) uniq.push(t); if (uniq.length < 2) continue;
      const f = glassFit(uniq); if (!f) continue; if (!found || uniq.length > found.tk.length) found = { q, im, tk: uniq, f }; if (uniq.length >= 3) break; }
    if (!found) return { ok: false, reason: 'angka skala tidak ditemukan', ms: Date.now() - t0, log };
    const { q, im, tk, f } = found, S = 10 / Math.abs(f.al), d = im.d, W = im.w, H = im.h; // S = piksel per 10 °C
    // sumbu termometer: x sebagai fungsi y lewat pusat angka
    let sy = 0, sx = 0, syy = 0, sxy = 0; tk.forEach(t => { sy += t.y; sx += t.x; syy += t.y * t.y; sxy += t.x * t.y; }); const n = tk.length, den = n * syy - sy * sy, m = den > 0 ? (n * sxy - sy * sx) / den : 0, c0 = (sx - m * sy) / n, axisX = y => m * y + c0;
    const yTop = Math.max(2, Math.round((35 - f.be) / f.al)), yBot = Math.min(H - 3, Math.round((-26 - f.be) / f.al)), half = Math.round(0.34 * S), prof = [], posx = [];
    const lw = Math.max(4, Math.round(0.05 * S)); // garis cairan tipis: merah di x, tidak merah di x±lw (pita kuning lebar tidak dihitung)
    for (let y = yTop; y <= yBot; y++) { const xa = Math.round(axisX(y)), vals = []; for (let dx = -half - lw; dx <= half + lw; dx++) { const x = xa + dx; if (x < 1 || x >= W - 1) { vals.push(null); continue; } const o = (y * W + x) * 4; vals.push(((d[o] - d[o + 1]) + (d[o - 4] - d[o - 3]) + (d[o + 4] - d[o + 5])) / 3); }
      let bv = 0, bi = lw; for (let i = lw; i < vals.length - lw; i++) { if (vals[i] == null || vals[i - lw] == null || vals[i + lw] == null) continue; const v = vals[i] - Math.max(vals[i - lw], vals[i + lw]); if (v > bv) { bv = v; bi = i; } }
      prof.push(bv); posx.push(bi - half - lw); }
    // kolom cairan: garis merah menerus dari bawah; ujungnya = titik paling atas yang masih merah
    const N = prof.length, sm = prof.map((_, i) => { let t = 0, c = 0; for (let j = -3; j <= 3; j++) if (i + j >= 0 && i + j < N) { t += prof[i + j]; c++; } return t / c; }); // rata-rata sepanjang garis: redam bintik
    const low = sm.slice(Math.round(N * 0.78)).sort((a, b) => a - b), ref = low[low.length >> 1], thr = Math.max(8, ref * 0.6), win = Math.max(10, Math.round(0.5 * S)); let ye = -1;
    for (let i = 0; i + win < N; i++) { if (!(sm[i] > thr && sm[i + 1] > thr && sm[i + 2] > thr)) continue; let c = 0; for (let j = 0; j < win; j++) if (sm[i + j] > thr) c++; if (c >= win * 0.7) { ye = i; break; } } // jendela panjang: celah pendek (tanda panah, garis skala) tidak memutus kolom
    if (opt.debug) log.push('S=' + S.toFixed(0) + ' ref=' + ref.toFixed(0) + ' thr=' + thr.toFixed(0) + ' ye=' + ye + ' N=' + N + ' prof/' + Math.round(S / 10) + 'px: ' + prof.filter((_, i) => i % Math.max(1, Math.round(S / 10)) === 0).map(v => Math.round(v)).join(','));
    if (ye < 0 || ref < 12) return { ok: false, reason: 'cairan merah tidak ditemukan', ms: Date.now() - t0, log, vals: f.v };
    const yEnd = yTop + ye, value = f.al * (yEnd - K.tickOff * S) + f.be, sure = tk.length >= 3 && f.e < 1.2 && ref > 14 && value > -22 && value < 32;
    const P = (x, y) => unrot(x, y, q, img.w, img.h), xe = axisX(yEnd) + posx[ye];
    return { ok: true, sure, value, vals: f.v.slice().sort((a, b) => a - b), uniq: tk.length, rot: q, geom: { end: P(xe, yEnd), a: P(axisX(yTop), yTop), b: P(axisX(yBot), yBot), marks: tk.map((t, i) => ({ v: f.v[i], p: P(axisX(t.y + K.tickOff * S), t.y + K.tickOff * S) })) }, ms: Date.now() - t0, log };
  }

  /* ---------- thermohygro jarum ---------- */
  // Letak tiap angka skala pada muka alat (sudut dari atas searah jarum jam, terhadap pusat lingkaran angka) diukur dari foto alat asli.
  // A = putih dua poros: hygrometer (angka biru/gelap 10…100, poros atas) + thermometer (angka merah -20…50, poros bawah), jarum hitam.
  // B = bingkai emas satu poros: skala suhu hitam -30…50 (lingkar luar), skala RH merah (lingkar dalam, hanya sebagai jangkar); jarum suhu hitam.
  const DIAL = {
    A: { rings: { dark: { r: 1, amb: [], at: { 10: -70.0, 20: -53.9, 30: -36.9, 40: -21.6, 50: -6.2, 60: 7.9, 70: 23.3, 80: 38.7, 90: 56.0, 100: 72.6 } },
                  red: { r: 1, amb: [10, 20], at: { '-20': -103.0, '-10': -125.3, 0: -146.6, 10: -168.0, 20: -189.1, 30: -210.4, 40: -232.5, 50: -254.1 } } },
         read: { rh: { ring: 'dark', pivot: [0, -0.14], from: -115, to: 115, r0: 0.22, r1: 0.72, dark: 82, sat: 70, min: 10, max: 100 }, t: { ring: 'red', pivot: [0, 0.095], from: 65, to: 295, r0: 0.22, r1: 0.74, dark: 82, sat: 70, min: -20, max: 50 } } },
    B: { rings: { dark: { r: 1, amb: [10, 20, 30], at: { '-30': -106.2, '-20': -79.8, '-10': -54.5, 0: -26.4, 10: -0.4, 20: 26.3, 30: 53.3, 40: 81.8, 50: 109.8 } },
                  red: { r: 0.58, amb: [], at: { 100: -59.5, 90: -82.0, 80: -103.7, 70: -125.0, 60: -146.3, 30: -217.9, 20: -243.9 } } },
         read: { t: { ring: 'dark', pivot: [0, 0], from: -125, to: 125, r0: 0.2, r1: 0.66, dark: 78, sat: 60, min: -30, max: 50 } } }
  };
  const dpt = (ring, v) => { const a = ring.at[v] * Math.PI / 180; return [ring.r * Math.sin(a), -ring.r * Math.cos(a)]; }; // titik angka pada koordinat muka alat (pusat 0,0; atas = -y)
  function simFit(P, T) { // P ≈ skala+putar+geser dari T
    const n = P.length, mt = [0, 0], mp = [0, 0]; for (let i = 0; i < n; i++) { mt[0] += T[i][0] / n; mt[1] += T[i][1] / n; mp[0] += P[i][0] / n; mp[1] += P[i][1] / n; }
    let ar = 0, ai = 0, den = 0; for (let i = 0; i < n; i++) { const tx = T[i][0] - mt[0], ty = T[i][1] - mt[1], px = P[i][0] - mp[0], py = P[i][1] - mp[1]; ar += px * tx + py * ty; ai += py * tx - px * ty; den += tx * tx + ty * ty; }
    if (!(den > 0)) return null; ar /= den; ai /= den; return { m: [ar, -ai, ai, ar], b: [mp[0] - (ar * mt[0] - ai * mt[1]), mp[1] - (ai * mt[0] + ar * mt[1])], R: Math.hypot(ar, ai), rot: Math.atan2(ai, ar) };
  }
  function affFit(P, T) { // P ≈ M·T + b (6 parameter): menangani foto miring
    const n = P.length, A = [[0, 0, 0], [0, 0, 0], [0, 0, 0]], bx = [0, 0, 0], by = [0, 0, 0]; for (let i = 0; i < n; i++) { const t = [T[i][0], T[i][1], 1]; for (let r = 0; r < 3; r++) { for (let c = 0; c < 3; c++) A[r][c] += t[r] * t[c]; bx[r] += t[r] * P[i][0]; by[r] += t[r] * P[i][1]; } }
    const solve = b => { const M = A.map((r, i) => [...r, b[i]]); for (let i = 0; i < 3; i++) { let p = i; for (let r = i + 1; r < 3; r++) if (Math.abs(M[r][i]) > Math.abs(M[p][i])) p = r; [M[i], M[p]] = [M[p], M[i]]; if (Math.abs(M[i][i]) < 1e-9) return null; for (let r = 0; r < 3; r++) if (r !== i) { const k = M[r][i] / M[i][i]; for (let c = i; c < 4; c++) M[r][c] -= k * M[i][c]; } } return M.map((r, i) => r[3] / r[i]); };
    const x = solve(bx), y = solve(by); if (!x || !y) return null; const det = x[0] * y[1] - x[1] * y[0]; if (!(Math.abs(det) > 1e-6)) return null; return { m: [x[0], x[1], y[0], y[1]], b: [x[2], y[2]], R: Math.sqrt(Math.abs(det)), rot: Math.atan2(y[0], x[0]) };
  }
  const fwd = (f, t) => [f.m[0] * t[0] + f.m[1] * t[1] + f.b[0], f.m[2] * t[0] + f.m[3] * t[1] + f.b[1]];
  function dialFit(model, toks) { // cocokkan angka yang terbaca dengan letak angka pada muka alat; angka bermakna ganda (10 / -10) dicoba dua-duanya
    const cand = []; toks.forEach((t, id) => { const ring = model.rings[t.cls]; if (!ring) return; const vs = t.neg ? [-t.val] : ring.amb.includes(t.val) ? [t.val, -t.val] : [t.val]; for (const v of vs) if (ring.at[v] != null) cand.push({ id, v, cls: t.cls, x: t.x, y: t.y, T: dpt(ring, v) }); });
    const pick = (f, tol) => { const by = {}; for (const c of cand) { const p = fwd(f, c.T), e = Math.hypot(p[0] - c.x, p[1] - c.y) / f.R; if (e < tol && (!by[c.id] || e < by[c.id].e)) by[c.id] = { c, e }; } const byV = {}; for (const k in by) { const o = by[k], key = o.c.cls + o.c.v; if (!byV[key] || o.e < byV[key].e) byV[key] = o; } return Object.values(byV); };
    let best = null; for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) { if (cand[i].id === cand[j].id) continue; const f = simFit([[cand[i].x, cand[i].y], [cand[j].x, cand[j].y]], [cand[i].T, cand[j].T]); if (!f || !(f.R > 15) || Math.abs(f.rot) > 0.9) continue;
      const inl = pick(f, 0.12), e = inl.reduce((q, o) => q + o.e, 0) / (inl.length || 1); if (!best || inl.length > best.inl.length || (inl.length === best.inl.length && e < best.e)) best = { inl, e }; }
    if (!best || best.inl.length < 3) return null; const P = o => o.map(q => [q.c.x, q.c.y]), TT = o => o.map(q => q.c.T); let f = simFit(P(best.inl), TT(best.inl)), inl = pick(f, 0.1); if (inl.length < 3) inl = best.inl;
    if (inl.length >= 6) { const a = affFit(P(inl), TT(inl)); if (a && a.R > 0.6 * f.R && a.R < 1.6 * f.R) { const i2 = pick(a, 0.07); if (i2.length >= inl.length - 1) { const a2 = affFit(P(i2), TT(i2)); if (a2) { f = a2; inl = i2; } } } } else f = simFit(P(inl), TT(inl));
    f.err = inl.reduce((q, o) => { const p = fwd(f, o.c.T); return q + Math.hypot(p[0] - o.c.x, p[1] - o.c.y) / f.R; }, 0) / inl.length; f.n = inl.length; f.used = inl.map(o => (o.c.cls === 'red' ? 'm' : '') + o.c.v); f.pts = inl.map(o => fwd(f, o.c.T)); return f;
  }
  function tableValue(ring, phi) { // sudut pada lingkar angka -> nilai (interpolasi antar-angka)
    const e = Object.keys(ring.at).map(k => [ring.at[k], +k]).sort((a, b) => a[0] - b[0]), lo = e[0][0], hi = e[e.length - 1][0]; while (phi > hi + (360 - (hi - lo)) / 2) phi -= 360; while (phi < lo - (360 - (hi - lo)) / 2) phi += 360;
    let i = 0; while (i < e.length - 2 && phi > e[i + 1][0]) i++; const [a0, v0] = e[i], [a1, v1] = e[i + 1]; return v0 + (phi - a0) * (v1 - v0) / (a1 - a0);
  }
  function dialNeedle(img, model, key, f) { // jarum hitam dari poros; nilai = titik potong arah jarum dengan lingkar angka
    const sp = model.read[key], ring = model.rings[sp.ring], d = img.d, W = img.w, H = img.h, step = 0.3, N = Math.round((sp.to - sp.from) / step) + 1, dr = Math.max(0.006, 1.1 / f.R); let best = null;
    for (const ox of [0, -0.025, 0.025]) for (const oy of [0, -0.03, 0.03]) { const pv = [sp.pivot[0] + ox, sp.pivot[1] + oy], sc = new Float32Array(N);
      for (let i = 0; i < N; i++) { const a = (sp.from + i * step) * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a); let hit = 0, n = 0;
        for (let rr = sp.r0; rr <= sp.r1; rr += dr) { const p = fwd(f, [pv[0] + dx * rr, pv[1] + dy * rr]), x = Math.round(p[0]), y = Math.round(p[1]); if (x < 0 || y < 0 || x >= W || y >= H) continue; n++; const o = (y * W + x) * 4, R = d[o], Gc = d[o + 1], B = d[o + 2]; if ((R + Gc + B) / 3 < sp.dark && Math.max(R, Gc, B) - Math.min(R, Gc, B) < sp.sat) hit++; }
        sc[i] = n > 10 ? hit / n : 0; }
      const sm = sc.map((_, i) => (sc[Math.max(0, i - 1)] + sc[i] + sc[Math.min(N - 1, i + 1)]) / 3); let bi = 0; for (let i = 0; i < N; i++) if (sm[i] > sm[bi]) bi = i; let second = 0; for (let i = 0; i < N; i++) if (Math.abs(i - bi) > 30 && sm[i] > second) second = sm[i];
      if (!best || sm[bi] > best.top) { let sw = 0, sx = 0; for (let j = -6; j <= 6; j++) { const q = bi + j; if (q >= 0 && q < N) { const w = Math.max(0, sm[q] - second); sw += w; sx += w * q; } } best = { top: sm[bi], second, ang: sp.from + (sw > 0 ? sx / sw : bi) * step, pv }; } }
    const a = best.ang * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a), pv = best.pv, bq = pv[0] * dx + pv[1] * dy, t = -bq + Math.sqrt(Math.max(0, bq * bq - (pv[0] * pv[0] + pv[1] * pv[1] - ring.r * ring.r))), hit = [pv[0] + dx * t, pv[1] + dy * t];
    const phi = Math.atan2(hit[0], -hit[1]) * 180 / Math.PI, raw = tableValue(ring, phi);
    return { raw, value: Math.max(sp.min, Math.min(sp.max, raw)), top: best.top, conf: best.top > 0 ? (best.top - best.second) / best.top : 0, c: fwd(f, pv), tip: fwd(f, [pv[0] + dx * t * 0.97, pv[1] + dy * t * 0.97]) };
  }
  async function readDial(E, img, opt) {
    opt = opt || {}; const t0 = Date.now(), log = []; let toks = [];
    for (const w of [Math.min(img.w, 960), 640]) { const all = await scan(E, img, w); for (const t of all) { const m = /^(-?)\s*(\d{1,3})\s*([+\-]?)$/.exec(t.text.trim()); if (!m || t.mean < 0.6) continue; const val = +m[2]; if (val % 10 || val > 100) continue;
        if (toks.some(u => u.val === val && Math.hypot(u.x - t.x, u.y - t.y) < 0.7 * t.h)) continue; toks.push({ val, neg: m[1] === '-' || m[3] === '-', x: t.x, y: t.y, h: t.h, cls: t.cls, rgb: t.rgb }); }
      if (toks.length >= 12) break; }
    const type = toks.filter(t => t.cls !== 'red' && t.val >= 60).length >= 2 ? 'A' : 'B', model = DIAL[type], out = { ok: false, type, log }; log.push('angka:' + toks.map(t => (t.neg ? '-' : '') + t.val + t.cls[0]).join(' '));
    const f = dialFit(model, toks); if (!f) { out.reason = 'angka skala tidak cukup'; out.ms = Date.now() - t0; return out; }
    out.fit = { n: f.n, err: f.err, used: f.used, pts: f.pts };
    for (const key of Object.keys(model.read)) { const nd = dialNeedle(img, model, key, f), sp = model.read[key]; out[key] = { value: nd.value, raw: nd.raw, conf: nd.conf, top: nd.top, c: nd.c, tip: nd.tip, sure: f.n >= 5 && f.err < 0.05 && nd.top >= 0.45 && nd.conf >= 0.35 && nd.raw > sp.min - 3 && nd.raw < sp.max + 3 }; }
    out.ok = true; out.ms = Date.now() - t0; return out;
  }

  return { create, detect, recognize, readText, readGauge, readGlass, readDial, scan, rot90, resize, crop, G, K, DIAL };
});
