/* CleanRoom Sense · pembaca thermohygrometer digital (layar LCD tujuh-segmen) — v150
   Dua cara pakai:
   - dengan profil alat (aplikasi utama): angka dibaca di kotak suhu & RH profil, beberapa geseran/skala kecil, sehingga foto
     yang jaraknya sedikit berbeda dari foto kalibrasi tetap terbaca; bila kotak profil tidak jelas, seluruh foto ikut dicari;
   - tanpa profil (halaman uji): angka dicari sendiri di seluruh foto.
   Cara kerja:
   1) calon letak bilangan: garis gelap tipis (segmen LCD) dipisahkan dengan black-hat bertingkat, potongan yang sejajar & sama
      tinggi dirangkai menjadi baris bilangan (bingkai, garis pemisah baris dan pantulan dibuang);
   2) tiap calon dipotong (diluruskan, tinggi digit dinormalkan) lalu dibaca PaddleOCR rec (model yang sama dengan Magnehelic),
      apa adanya dan dengan segmen ditebalkan; letak tiap huruf dipakai untuk memisahkan jam, %, °C, label & tanggal;
   3) bacaan di tempat yang sama dipungut suaranya; bacaan terpotong ("23" dari "22,3") ikut memilih yang lebih lengkap;
   4) suhu = baris IN (kotak suhu profil, atau bilangan besar paling atas), RH = kotak RH / bilangan besar di bawahnya;
   5) "sedang" hanya bila banyak potongan sepakat; selain itu "rendah" (tidak ditawarkan). Tidak pernah "tinggi".
   Hanya bagian bulat yang dipakai formulir (27,5 -> 27). Berjalan di HP, tanpa jaringan. Gambar = { width, height, data RGBA }. */
(function (root) {
  'use strict';
  const PAT = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
  const ALT = { 7: ['abcf'], 9: ['abcfg'], 6: ['cdefg'] };
  const LOOK = []; for (const d in PAT) LOOK.push([PAT[d], +d]); for (const d in ALT) for (const p of ALT[d]) LOOK.push([p, +d]);
  const SEGS = 'abcdefg';
  // zona tiap segmen dalam kotak digit (x0,x1,y0,y1 sebagai pecahan lebar/tinggi)
  const ZONE = { a: [.25, .75, 0, .16], b: [.66, 1, .12, .46], c: [.66, 1, .54, .88], d: [.25, .75, .84, 1], e: [0, .34, .54, .88], f: [0, .34, .12, .46], g: [.25, .75, .42, .58] };

  function nearest(on) { // on: 7 nilai 0..1 (0,5 = ragu)
    const per = new Map();
    for (const [p, d] of LOOK) { let dist = 0; for (let i = 0; i < 7; i++) dist += Math.abs((p.includes(SEGS[i]) ? 1 : 0) - on[i]); if (!per.has(d) || dist < per.get(d)) per.set(d, dist); }
    const s = [...per.entries()].sort((a, b) => a[1] - b[1]);
    return { d: s[0][0], dist: s[0][1], margin: s[1][1] - s[0][1] };
  }
  function toGray(px, w, h) { const g = new Uint8Array(w * h); for (let i = 0, j = 0; i < w * h; i++, j += 4) g[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8; return g; }
  function down(g, w, h, f) { // perkecil dengan rata-rata luas (integral image)
    const W = Math.max(1, Math.round(w * f)), H = Math.max(1, Math.round(h * f)), S = new Float64Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += g[y * w + x]; S[(y + 1) * (w + 1) + x + 1] = S[y * (w + 1) + x + 1] + row; } }
    const o = new Uint8Array(W * H), sx = w / W, sy = h / H;
    for (let Y = 0; Y < H; Y++) { const y0 = Math.floor(Y * sy), y1 = Math.max(y0 + 1, Math.floor((Y + 1) * sy)); for (let X = 0; X < W; X++) { const x0 = Math.floor(X * sx), x1 = Math.max(x0 + 1, Math.floor((X + 1) * sx));
      o[Y * W + X] = (S[y1 * (w + 1) + x1] - S[y0 * (w + 1) + x1] - S[y1 * (w + 1) + x0] + S[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0)); } }
    return { g: o, w: W, h: H };
  }
  function pass(a, out, w, h, r, isMax, horiz) { // maks/min geser van Herk/Gil-Werman: waktu tetap per piksel
    const L = horiz ? w : h, M = horiz ? h : w, k = 2 * r + 1, P = L + 2 * r, pad = isMax ? 0 : 255;
    const pv = new Uint8Array(P), pg = new Uint8Array(P), ph = new Uint8Array(P);
    for (let j = 0; j < M; j++) {
      for (let i = 0; i < P; i++) { const q = i - r; pv[i] = q < 0 || q >= L ? pad : (horiz ? a[j * w + q] : a[q * w + j]); }
      if (isMax) { for (let i = 0; i < P; i++) pg[i] = i % k === 0 ? pv[i] : (pg[i - 1] > pv[i] ? pg[i - 1] : pv[i]); for (let i = P - 1; i >= 0; i--) ph[i] = (i % k === k - 1 || i === P - 1) ? pv[i] : (ph[i + 1] > pv[i] ? ph[i + 1] : pv[i]); }
      else { for (let i = 0; i < P; i++) pg[i] = i % k === 0 ? pv[i] : (pg[i - 1] < pv[i] ? pg[i - 1] : pv[i]); for (let i = P - 1; i >= 0; i--) ph[i] = (i % k === k - 1 || i === P - 1) ? pv[i] : (ph[i + 1] < pv[i] ? ph[i + 1] : pv[i]); }
      for (let i = 0; i < L; i++) { const A = ph[i], B = pg[i + 2 * r], m = isMax ? (A > B ? A : B) : (A < B ? A : B); if (horiz) out[j * w + i] = m; else out[i * w + j] = m; }
    }
  }
  function filt(a, w, h, rx, ry, isMax) { let t = a; if (rx) { const o = new Uint8Array(w * h); pass(t, o, w, h, rx, isMax, true); t = o; } if (ry) { const o = new Uint8Array(w * h); pass(t, o, w, h, ry, isMax, false); t = o; } return t === a ? a.slice() : t; }
  function pct(arr, p) { const hist = new Uint32Array(256); for (const v of arr) hist[v]++; const lim = arr.length * p; let acc = 0; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= lim) return v; } return 255; }
  function otsu(arr) { const hist = new Uint32Array(256); for (const v of arr) hist[v]++; const n = arr.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i]; let sB = 0, wB = 0, best = 0, th = 0;
    for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = n - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; th = t; } } return th; }
  function label(bin, w, h) { // komponen terhubung (8 tetangga)
    const lab = new Int32Array(w * h), par = [0]; let n = 0;
    const find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
    const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) { if (a < b) par[b] = a; else par[a] = b; } };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!bin[i]) continue;
      const l = x > 0 ? lab[i - 1] : 0, ul = x > 0 && y > 0 ? lab[i - w - 1] : 0, u = y > 0 ? lab[i - w] : 0, ur = x < w - 1 && y > 0 ? lab[i - w + 1] : 0;
      let m = 0; if (l && (!m || l < m)) m = l; if (ul && (!m || ul < m)) m = ul; if (u && (!m || u < m)) m = u; if (ur && (!m || ur < m)) m = ur;
      if (!m) { n++; par.push(n); lab[i] = n; } else { lab[i] = m; if (l && l !== m) uni(m, l); if (ul && ul !== m) uni(m, ul); if (u && u !== m) uni(m, u); if (ur && ur !== m) uni(m, ur); } }
    const st = new Map();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!lab[i]) continue; const r = find(lab[i]); lab[i] = r;
      let s = st.get(r); if (!s) { s = { id: r, x0: x, y0: y, x1: x, y1: y, n: 0 }; st.set(r, s); } if (x < s.x0) s.x0 = x; if (x > s.x1) s.x1 = x; if (y < s.y0) s.y0 = y; if (y > s.y1) s.y1 = y; s.n++; }
    return { lab, comps: [...st.values()] };
  }

  /* ---------- satu tingkat piramida: cari letak bilangan (kasar) ---------- */
  const HMIN = 20, HMAX = 46, KR = 6, LF = 0.7; // tinggi digit yang dicari di tingkat ini (px), jari-jari black-hat, faktor antartingkat
  function levelRegions(g, w, h, thrFs, dbg) {
    const cl = filt(filt(g, w, h, KR, KR, true), w, h, KR, KR, false), D = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) { const v = cl[i] - g[i]; D[i] = v > 0 ? v : 0; }
    // ambang lokal: relatif terhadap garis paling kontras di sekitarnya (layar redup/terang sebagian tetap tertangkap)
    const LM = filt(D, w, h, 18, 18, true), out = [];
    for (const thrF of thrFs) {
      let bin = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) bin[i] = D[i] > 12 && D[i] > LM[i] * thrF ? 1 : 0;
      { // yang bukan segmen dibuang: gumpal tebal (pantulan, bayangan) dan garis lurus panjang (bingkai, garis pemisah baris)
        const thick = filt(filt(bin, w, h, 4, 4, false), w, h, 4, 4, true), hl = filt(filt(bin, w, h, 15, 0, false), w, h, 15, 0, true), vl = filt(filt(bin, w, h, 0, 17, false), w, h, 0, 17, true);
        for (let i = 0; i < w * h; i++) if (thick[i] || hl[i] || vl[i]) bin[i] = 0;
        const { lab: L0, comps: C0 } = label(bin, w, h), drop = new Set(); // sisa bingkai: potongan lebih panjang/tinggi dari digit mana pun
        for (const c of C0) { const cw = c.x1 - c.x0 + 1, chh = c.y1 - c.y0 + 1; if (chh > 1.2 * HMAX || cw > 1.3 * HMAX || c.n < 4) drop.add(c.id); }
        if (drop.size) for (let i = 0; i < w * h; i++) if (bin[i] && drop.has(L0[i])) bin[i] = 0; }
      { // cara A: digit = komponen utuh (celah antarsegmen kecil ditutup), digit-digit sejajar & sama tinggi = satu bilangan
        const bc = filt(filt(bin, w, h, 1, 1, true), w, h, 1, 1, false), { comps } = label(bc, w, h);
        const cand = comps.filter(c => { const cw = c.x1 - c.x0 + 1, chh = c.y1 - c.y0 + 1; return chh >= HMIN && chh <= HMAX && cw <= 0.95 * chh && cw >= 2 && c.n >= 0.08 * cw * chh && c.n <= 0.85 * cw * chh; });
        const par = cand.map((_, i) => i), find = x => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
        for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) { const A = cand[i], B = cand[j], ha = A.y1 - A.y0 + 1, hb = B.y1 - B.y0 + 1, hm = Math.max(ha, hb);
          if (Math.min(ha, hb) < 0.6 * hm) continue; const ov = Math.min(A.y1, B.y1) - Math.max(A.y0, B.y0) + 1; if (ov < 0.6 * hm) continue;
          const gap = Math.max(A.x0, B.x0) - Math.min(A.x1, B.x1) - 1; if (gap > 0.9 * hm || gap < -0.3 * hm) continue; par[find(i)] = find(j); }
        const groups = new Map(); cand.forEach((c, i) => { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(c); });
        for (const gp of groups.values()) { if (gp.length < 2) continue; const R = regionOf(gp); if (R) { R.src = 'A'; out.push(R); } } }
      // cara B: potongan segmen & digit yang berdekatan disatukan menjadi "baris bilangan" (dilatasi mendatar), lalu tiap baris diukur dari tintanya
      const dil = filt(filt(bin, w, h, 4, 0, true), w, h, 0, 2, true), { lab, comps } = label(dil, w, h), st = new Map();
      for (const c of comps) { const bw = c.x1 - c.x0 + 1, bh = c.y1 - c.y0 + 1 - 4; if (bh >= 0.8 * HMIN && bw >= 0.6 * HMIN && bw <= 40 * HMAX) st.set(c.id, { c, pts: [] }); }
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (!bin[i]) continue; const o = st.get(lab[i]); if (o) o.pts.push(x, y); }
      // gumpal berisi beberapa baris (baris suhu & RH menyatu lewat garis pemisah): dipotong per pita baris dari profil tinta mendatar
      const pieces = [];
      for (const o of st.values()) { const { c, pts } = o, bh = c.y1 - c.y0 + 1; if (pts.length < 30) continue;
        if (bh - 4 <= 1.35 * HMAX) pieces.push(pts);
        const prof = new Float32Array(bh); for (let k = 1; k < pts.length; k += 2) prof[pts[k] - c.y0]++;
        const nz = [...prof].filter(v => v > 0).sort((a, b) => a - b), med = nz.length ? nz[nz.length >> 1] : 0, bands = []; let b0 = -1;
        for (let y = 0; y < bh;) { if (prof[y] > 2.2 * med) { let e = y; while (e + 1 < bh && prof[e + 1] > 2.2 * med) e++; if (e - y + 1 <= Math.max(3, 0.15 * HMAX)) for (let q = y; q <= e; q++) prof[q] = 0; y = e + 1; } else y++; } // garis pemisah baris
        for (let y = 0; y <= bh; y++) { const on = y < bh && prof[y] > 0.2 * med; if (on && b0 < 0) b0 = y; if (!on && b0 >= 0) { bands.push([b0, y - 1]); b0 = -1; } }
        if (bands.length > 1 || bh - 4 > 1.35 * HMAX) for (const [a, b] of bands) { if (b - a + 1 < HMIN || b - a + 1 > 1.35 * HMAX) continue; const sub = []; for (let k = 0; k < pts.length; k += 2) { const yy = pts[k + 1] - c.y0; if (yy >= a && yy <= b) sub.push(pts[k], pts[k + 1]); } if (sub.length >= 60) pieces.push(sub); } }
      const cand = [];
      for (const pts of pieces) { const o = { n: pts.length / 2, sx: 0, sy: 0, sxx: 0, syy: 0, sxy: 0, pts, c: null }; for (let k = 0; k < pts.length; k += 2) { const x = pts[k], y = pts[k + 1]; o.sx += x; o.sy += y; o.sxx += x * x; o.syy += y * y; o.sxy += x * y; }
        if (o.n < 30) continue; const mx = o.sx / o.n, my = o.sy / o.n, cxx = o.sxx / o.n - mx * mx, cyy = o.syy / o.n - my * my, cxy = o.sxy / o.n - mx * my;
        let th = 0.5 * Math.atan2(2 * cxy, cxx - cyy); if (Math.abs(th) > 0.3 || cxx < 1.2 * cyy) th = 0; // garis bilangan: arah sebaran tinta terpanjang (miring foto)
        const cs = Math.cos(th), sn = Math.sin(th), T = [], Sx = []; for (let k = 0; k < o.pts.length; k += 2) { const dx = o.pts[k] - mx, dy = o.pts[k + 1] - my; Sx.push(dx * cs + dy * sn); T.push(-dx * sn + dy * cs); }
        T.sort((a, b) => a - b); Sx.sort((a, b) => a - b); const t0 = T[Math.floor(T.length * 0.01)], t1 = T[Math.ceil(T.length * 0.99) - 1], Hd = t1 - t0 + 1;
        if (Hd < HMIN || Hd > HMAX) continue; const s0 = Sx[0], s1 = Sx[Sx.length - 1]; if (s1 - s0 < 0.6 * Hd) continue;
        const R = { C: [mx - ((t0 + t1) / 2) * sn, my + ((t0 + t1) / 2) * cs], th, s0, s1, t0: -Hd / 2, t1: Hd / 2, Hd, n: Math.round((s1 - s0) / Hd * 2) }; out.push(R); if (dbg) dbg.groups.push({ gp: [], R, thrF }); }
      if (dbg && thrF === thrFs[0]) Object.assign(dbg, { bc: bin, cand, D });
    }
    return out;
  }
  function regionOf(comps) { // garis dasar & letak bilangan dari kotak-kotak digit
    comps.sort((a, b) => a.x0 - b.x0);
    const Hs = comps.map(c => c.y1 - c.y0 + 1).sort((a, b) => a - b), Hd = Hs[Hs.length - 1];
    const cx = comps.map(c => (c.x0 + c.x1) / 2), by = comps.map(c => c.y1), mx = cx.reduce((a, b) => a + b, 0) / cx.length, my = by.reduce((a, b) => a + b, 0) / by.length;
    let sxx = 0, sxy = 0; for (let i = 0; i < cx.length; i++) { sxx += (cx[i] - mx) ** 2; sxy += (cx[i] - mx) * (by[i] - my); }
    const th = sxx > 0 && comps.length >= 3 ? Math.atan(sxy / sxx) : 0; if (Math.abs(th) > 0.35) return null;
    const cs = Math.cos(th), sn = Math.sin(th), C = [mx, my - Hd / 2]; // C: tengah tinggi digit
    let s0 = Infinity, s1 = -Infinity; for (const c of comps) for (const x of [c.x0, c.x1]) { const s = (x - C[0]) * cs + ((c.y0 + c.y1) / 2 - C[1]) * sn; s0 = Math.min(s0, s); s1 = Math.max(s1, s); }
    return { C, th, s0, s1, t0: -Hd / 2, t1: Hd / 2, Hd, n: comps.length };
  }

  /* ---------- potongan bilangan (abu-abu, tinggi digit dinormalkan) ---------- */
  const HN = 48;
  function samplePatch(gB, W, H, R, sl, padS, padT, padL) {
    const k = HN / R.Hd, s0 = R.s0 - (padL ?? padS) * R.Hd, s1 = R.s1 + padS * R.Hd, t0 = R.t0 - padT * R.Hd, t1 = R.t1 + padT * R.Hd;
    const PW = Math.max(8, Math.round((s1 - s0) * k)), PH = Math.max(8, Math.round((t1 - t0) * k)); if (PW > 1600) return null;
    const cs = Math.cos(R.th), sn = Math.sin(R.th), ts = Math.tan(sl * Math.PI / 180), P = new Uint8Array(PW * PH);
    for (let v = 0; v < PH; v++) { const t = t0 + v / k, sh = -t * ts; for (let u = 0; u < PW; u++) { const s = s0 + u / k + sh, x = R.C[0] + s * cs - t * sn, y = R.C[1] + s * sn + t * cs;
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi; if (xi < 0 || yi < 0 || xi >= W - 1 || yi >= H - 1) { P[v * PW + u] = 200; continue; }
      const i = yi * W + xi; P[v * PW + u] = (gB[i] * (1 - fx) + gB[i + 1] * fx) * (1 - fy) + (gB[i + W] * (1 - fx) + gB[i + W + 1] * fx) * fy; } }
    return { P, w: PW, h: PH, map: u => { const s = s0 + u / k; return [R.C[0] + s * cs, R.C[1] + s * sn]; }, Hd: R.Hd };
  }
  function boxPatch(gB, W, H, b, sl) { // kotak profil (pecahan bingkai) -> potongan; digit dianggap ±80% tinggi kotak
    const padX = 0.25, padY = 0.14, x0 = (b.x - padX * b.w) * W, y0 = (b.y - padY * b.h) * H, bw = b.w * (1 + 2 * padX) * W, bh = b.h * (1 + 2 * padY) * H, Hd = b.h * H * 0.8;
    if (Hd < 6) return null; const k = HN / Hd, PW = Math.max(16, Math.min(1600, Math.round(bw * k))), PH = Math.max(16, Math.round(bh * k)), P = new Uint8Array(PW * PH), t = Math.tan((sl || 0) * Math.PI / 180), yc = y0 + bh / 2;
    for (let v = 0; v < PH; v++) { const y = y0 + v / k, sh = (yc - y) * t; for (let u = 0; u < PW; u++) { const x = x0 + u / k + sh, xi = Math.floor(x), yi = Math.floor(y); P[v * PW + u] = xi < 0 || yi < 0 || xi >= W - 1 || yi >= H - 1 ? 200 : gB[yi * W + xi]; } }
    return { P, w: PW, h: PH, map: u => [x0 + u / k, yc], Hd };
  }
  /* ---------- calon letak bilangan ---------- */
  const iou = (a, b) => { const ix = Math.max(0, Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)), iy = Math.max(0, Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)), I = ix * iy, U = (a.x1 - a.x0) * (a.y1 - a.y0) + (b.x1 - b.x0) * (b.y1 - b.y0) - I; return U > 0 ? I / U : 0; };
  const boxOf = R => { const cs = Math.cos(R.th), sn = Math.sin(R.th), P = [[R.s0, R.t0], [R.s1, R.t0], [R.s0, R.t1], [R.s1, R.t1]].map(([s, t]) => [R.C[0] + s * cs - t * sn, R.C[1] + s * sn + t * cs]);
    return { x0: Math.min(...P.map(p => p[0])), y0: Math.min(...P.map(p => p[1])), x1: Math.max(...P.map(p => p[0])), y1: Math.max(...P.map(p => p[1])) }; };
  function proposals(g, w, h, max) {
    const regs = []; let L = { g, w, h }, f = 1;
    for (let lv = 0; lv < 12; lv++) { if (Math.min(L.w, L.h) < 2.2 * HMAX) break; const k = 1 / f;
      for (const R of levelRegions(L.g, L.w, L.h, [0.3, 0.5])) regs.push({ ...R, C: [R.C[0] * k, R.C[1] * k], s0: R.s0 * k, s1: R.s1 * k, t0: R.t0 * k, t1: R.t1 * k, Hd: R.Hd * k, lv });
      f *= LF; L = down(g, w, h, f); }
    const uniq = []; // wilayah kembar cukup sekali; yang besar (angka utama layar) didahulukan
    for (const R of regs.sort((a, b) => b.Hd - a.Hd)) { R.box = boxOf(R); if (uniq.some(U => iou(U.box, R.box) > 0.55)) continue; uniq.push(R); }
    return uniq.slice(0, max || 30);
  }
  /* ---------- pembaca tulisan (PaddleOCR rec) dengan letak tiap huruf ---------- */
  async function recPos(E, S) { // S: potongan abu-abu -> { text, mean, ch:[{c,u,p}] } (u = letak mendatar di potongan)
    const H = 48, W = Math.max(16, Math.min(800, Math.round(H * S.w / S.h))), n = W * H, f = new Float32Array(3 * n);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const sx = Math.min(S.w - 1, Math.floor((x + 0.5) * S.w / W)), sy = Math.min(S.h - 1, Math.floor((y + 0.5) * S.h / H)), v = S.P[sy * S.w + sx] / 255, i = y * W + x; f[i] = v; f[n + i] = v; f[2 * n + i] = v; }
    const out = await E.rec.run({ [E.rec.inputNames[0]]: new E.ort.Tensor('float32', f, [1, 3, H, W]) }), o = out[E.rec.outputNames[0]], T = o.dims[1], C = o.dims[2], D = o.data;
    let text = '', sum = 0, nn = 0, prev = -1; const ch = [];
    for (let i = 0; i < T; i++) { let bi = 0, bv = -1e9; const off = i * C; for (let k = 0; k < C; k++) { const v = D[off + k]; if (v > bv) { bv = v; bi = k; } }
      if (bi !== 0 && bi !== prev) { const c = E.dict[bi - 1] || ''; text += c; sum += bv; nn++; ch.push({ c, u: (i + 0.5) / T * S.w, p: bv }); } prev = bi; }
    return { text, mean: nn ? sum / nn : 0, ch };
  }
  // huruf -> calon bilangan { v, digs, dec, rh, unit, u0, u1, p }
  function parseChars(ch) {
    const out = [], N = ch.length, isD = c => /[0-9oO]/.test(c), val = c => /[oO]/.test(c) ? '0' : c;
    for (let i = 0; i < N; i++) { if (!isD(ch[i].c) || (i > 0 && isD(ch[i - 1].c))) continue;
      let j = i; while (j + 1 < N && isD(ch[j + 1].c)) j++; // i..j = digit berurutan
      const prev = i > 0 ? ch[i - 1].c : '', next = j + 1 < N ? ch[j + 1].c : '';
      if ((/[A-Za-z]/.test(prev) && !/[oO]/.test(prev)) || (/[A-BD-Za-bd-z]/.test(next) && !/[oO]/.test(next))) continue; // bagian label (174H, THPF96, PR16)
      if (/[-\/]/.test(prev) || (/[-\/]/.test(next) && j + 2 < N && isD(ch[j + 2].c))) continue; // tanggal
      if (next === ':' || prev === ':') continue; // jam
      const ip = ch.slice(i, j + 1).map(x => val(x.c)).join(''); let dec = null, k = j;
      if (/[.,]/.test(next) && j + 2 < N && isD(ch[j + 2].c)) { dec = val(ch[j + 2].c); k = j + 2; }
      const after = k + 1 < N ? ch[k + 1].c : '', pct = after === '%' || next === '%';
      let digs = ip, first = i;
      if (pct && digs.length > 2) { digs = digs.slice(-2); first = j - 1; } // jam menempel di depan RH: ambil 2 digit terakhir sebelum %
      else if (dec == null && digs.length === 3) { dec = digs[2]; digs = digs.slice(0, 2); } // 3 digit tanpa titik: XX,X
      else if (digs.length >= 4) continue; // jam tanpa titik dua / nomor seri
      out.push({ v: +digs, digs, dec, seq: digs + (dec ?? ''), rh: pct, unit: /[°cC]/.test(after) || /[°cC]/.test(next), u0: ch[first].u, u1: ch[k].u, p: Math.min(...ch.slice(first, k + 1).map(x => x.p)) });
    }
    return out;
  }
  function rotate(g, w, h, q) { if (!q) return { g, w, h }; const W = q % 2 ? h : w, H = q % 2 ? w : h, o = new Uint8Array(W * H);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let X, Y; if (q === 1) { X = h - 1 - y; Y = x; } else if (q === 2) { X = w - 1 - x; Y = h - 1 - y; } else { X = y; Y = w - 1 - x; } o[Y * W + X] = g[y * w + x]; } return { g: o, w: W, h: H }; }

  function thicken(S) { // segmen tipis (angka 1 pada layar testo) ditebalkan agar tidak terlewat pembaca tulisan
    const r = Math.max(1, Math.round(HN * 0.035)), P = filt(S.P, S.w, S.h, r, r, false); return { ...S, P }; }
  async function readPatchOCR(E, S, role, out) { // satu potongan -> calon bilangan (koordinat foto); dibaca apa adanya & versi segmen ditebalkan
    if (!S) return; for (const V of [S, thicken(S)]) { const r = await recPos(E, V); if (r.mean < 0.5) continue;
    for (const c of parseChars(r.ch)) { const a = S.map(c.u0 - 0.3 * HN), b = S.map(c.u1 + 0.3 * HN), cy = (a[1] + b[1]) / 2, edge = c.u0 < 0.3 * HN || c.u1 > S.w - 0.3 * HN; // menempel tepi potongan: digit bisa terpotong ("15" dari "45")
      out.push({ ...c, edge, role, Hd: S.Hd, x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), cy, y0: cy - S.Hd / 2, y1: cy + S.Hd / 2 }); } }
  }
  function cluster(cands, decExp) { // calon di tempat yang sama -> satu kelompok; nilai dipungut suara
    const cl = [];
    for (const c of cands.slice().sort((a, b) => b.Hd - a.Hd)) { let k = cl.find(k => { const ix = Math.min(k.x1, c.x1) - Math.max(k.x0, c.x0), iy = Math.min(k.y1, c.y1) - Math.max(k.y0, c.y0); return ix > 0.3 * Math.min(k.x1 - k.x0, c.x1 - c.x0) && iy > 0.5 * Math.min(k.y1 - k.y0, c.y1 - c.y0); });
      if (!k) { k = { x0: c.x0, x1: c.x1, y0: c.y0, y1: c.y1, items: [] }; cl.push(k); } k.items.push(c); }
    for (const k of cl) { const t = new Map();
      for (const c of k.items) { // bacaan terpotong (digit depan hilang: "23" dari "22,3") ikut memilih bacaan yang lebih lengkap
        const longer = k.items.filter(o => o.seq.length > c.seq.length && o.seq.endsWith(c.seq) && o.p >= 0.6 && !o.edge).sort((a, b) => b.p - a.p)[0], tg = longer || c;
        const de = decExp && c.role ? decExp[c.role] : null, wd = de > 0 ? (c.dec != null ? 1.3 : 0.6) : (c.dec != null || c.rh || c.unit ? 1.2 : 1); // profil tahu jumlah desimal layar
        const key = tg.v + (tg.rh ? '%' : ''), wgt = c.p * (c.digs.length >= 2 ? 1 : 0.4) * wd * (c.edge ? 0.3 : 1); t.set(key, (t.get(key) || 0) + wgt); }
      let best = null, bs = 0, tot = 0; for (const [key, v] of t) { tot += v; if (v > bs) { bs = v; best = key; } }
      const grp0 = k.items.filter(c => c.v + (c.rh ? '%' : '') === best), grp = grp0.length ? grp0 : k.items;
      Object.assign(k, { v: parseInt(best), rh: best.endsWith('%'), str: bs, agree: bs / tot, votes: grp.length, Hd: Math.max(...grp.map(c => c.Hd)), cx: (k.x0 + k.x1) / 2, cy: grp.reduce((a, c) => a + c.cy, 0) / grp.length,
        nd: Math.max(...grp.map(c => c.digs.length)), dec: (grp.find(c => c.dec != null) || {}).dec ?? null, unit: grp.some(c => c.unit), p: Math.max(...grp.map(c => c.p)),
        role: { suhu: k.items.filter(c => c.role === 'suhu').reduce((a, c) => a + c.p, 0), rh: k.items.filter(c => c.role === 'rh').reduce((a, c) => a + c.p, 0) } }); }
    return cl;
  }
  function choose(cl, opt, W, H) {
    const tr = opt.tRange || [10, 45], ndT = tr[0] >= 10 ? [2] : tr[1] < 10 ? [1] : [1, 2]; // jumlah digit depan koma yang wajar
    const okT = k => !k.rh && k.v >= tr[0] - 5 && k.v <= tr[1] + 5 && ndT.includes(k.nd), okR = k => k.v >= 5 && k.v <= 100 && (k.nd === 2 || k.v === 100);
    const strong = cl.filter(k => k.p >= 0.6 && k.str >= 0.6); if (!strong.length) return { temp: null, rh: null };
    if (opt.prof) { // profil admin: bilangan yang terbaca di kotak suhu / RH (beberapa geseran) paling banyak menang
      const pick = (role, ok) => strong.filter(ok).sort((a, b) => b.role[role] - a.role[role] || b.str - a.str)[0];
      const t = pick('suhu', okT), r = opt.rh !== false ? pick('rh', k => k !== t && okR(k)) : null;
      if (t) t.ambig = strong.some(k => k !== t && okT(k) && k.Hd >= 0.8 * t.Hd && k.cy < t.cy - 0.6 * t.Hd && Math.abs(k.cx - t.cx) < 2 * t.Hd && k.str >= 0.5 * t.str); // ada baris suhu lain di atasnya (IN/OUT): kotak profil mungkin bergeser
      if (t && t.role.suhu > 0) return { temp: t, rh: r && r.role.rh > 0 ? r : null };
      // kotak profil tidak mengena (foto jauh lebih dekat/jauh dari foto kalibrasi): pasangan suhu-RH yang ditemukan di seluruh foto
      // diterima bila susunannya (arah, jarak, perbandingan tinggi angka) sama dengan susunan kotak profil
      const B = opt.prof.boxes; if (!B.suhu || !B.rh || opt.rh === false) return { temp: null, rh: null };
      const ps = [(B.suhu.x + B.suhu.w / 2) * W, (B.suhu.y + B.suhu.h / 2) * H], pr = [(B.rh.x + B.rh.w / 2) * W, (B.rh.y + B.rh.h / 2) * H], vP = [pr[0] - ps[0], pr[1] - ps[1]], lP = Math.hypot(vP[0], vP[1]), hr = B.rh.h / B.suhu.h;
      let best = null;
      for (const a of strong.filter(okT)) for (const b of strong.filter(okR)) { if (a === b) continue; const vC = [b.cx - a.cx, b.cy - a.cy], lC = Math.hypot(vC[0], vC[1]), sc = lC / lP;
        const ang = Math.abs(Math.atan2(vC[0] * vP[1] - vC[1] * vP[0], vC[0] * vP[0] + vC[1] * vP[1])), hq = (b.Hd / a.Hd) / hr, sz = a.Hd / (B.suhu.h * H * 0.8) / sc;
        if (sc < 0.4 || sc > 2.5 || ang > 0.22 || hq < 0.7 || hq > 1.4 || sz < 0.6 || sz > 1.65) continue; const v = a.str + b.str; if (!best || v > best.v) best = { a, b, v }; }
      return best ? { temp: best.a, rh: best.b, layout: true } : { temp: null, rh: null };
    }
    const smax = Math.max(...strong.map(k => k.str)), main0 = strong.filter(k => k.str >= 0.45 * smax), Hm = Math.max(...main0.map(k => k.Hd)), main = main0.filter(k => k.Hd >= 0.55 * Hm).sort((a, b) => a.cy - b.cy);
    const temp = main.find(okT) || null;
    let rh = null; if (opt.rh !== false) { const below = main.filter(k => k !== temp && (!temp || k.cy > temp.cy + 0.4 * temp.Hd) && okR(k)); rh = below.find(k => k.rh) || below[below.length - 1] || null; }
    return { temp, rh };
  }
  const decOf = opt => opt.prof && opt.prof.boxes ? { suhu: opt.prof.boxes.suhu ? opt.prof.boxes.suhu.dec : null, rh: opt.prof.boxes.rh ? opt.prof.boxes.rh.dec : null } : null;
  async function readOnce(E, g, w, h, opt) {
    const cands = [];
    if (opt.prof && opt.prof.boxes) { const B = opt.prof.boxes, sl = opt.prof.slant || 0;
      for (const k of ['suhu', 'rh']) { if (!B[k] || (k === 'rh' && opt.rh === false)) continue;
        for (const s of [0.88, 1, 1.15]) for (const fy of [-0.12, 0, 0.12]) { const b = B[k], bb = { x: b.x + b.w * (1 - s) / 2, y: b.y + b.h * (1 - s) / 2 + fy * b.h, w: b.w * s, h: b.h * s }; await readPatchOCR(E, boxPatch(g, w, h, bb, sl), k, cands); } }
      const cl0 = cluster(cands, decOf(opt)), p0 = choose(cl0, opt, w, h); // kotak profil sudah cukup jelas: tidak perlu mencari di seluruh foto
      if (p0.temp && p0.temp.votes >= 5 && p0.temp.agree >= 0.8 && (opt.rh === false || (p0.rh && p0.rh.votes >= 5 && p0.rh.agree >= 0.8))) return { cl: cl0, ...p0, nProps: 0 }; }
    const props = proposals(g, w, h, opt.max || 30);
    for (const R of props) for (const [pS, pL] of [[1.0, 1.6], [1.8, 2.8]]) await readPatchOCR(E, samplePatch(g, w, h, R, 6, pS, 0.3, pL), null, cands);
    const cl = cluster(cands, decOf(opt)); return { cl, ...choose(cl, opt, w, h), nProps: props.length };
  }
  async function read(E, img, opt) {
    opt = opt || {}; const t0 = Date.now();
    let W = img.width, H = img.height, g = toGray(img.data, W, H);
    const sc = Math.min(1, 1280 / Math.max(W, H)); if (sc < 1) { const d = down(g, W, H, sc); g = d.g; W = d.w; H = d.h; }
    let best = null;
    for (const q of opt.prof ? [0] : [0, 1, 3]) { const R = rotate(g, W, H, q), r = await readOnce(E, R.g, R.w, R.h, opt), sc2 = r.temp ? r.temp.str * r.temp.agree + (r.rh ? 0.5 : 0) : 0;
      if (!best || sc2 > best.sc) best = { q, ...r, sc: sc2 }; if (r.temp && (opt.rh === false || r.rh)) break; }
    const de = decOf(opt) || {}, yakin = (k, role) => (de[role] > 0 && k.dec == null) || k.ambig ? 'rendah' : ((k.votes >= 3 && k.agree >= 0.75 && k.p >= 0.85) || (k.votes >= 6 && k.agree >= 0.6 && k.p >= 0.9)) ? 'sedang' : 'rendah';
    const mk = (k, role) => k ? { value: k.v, dec: k.dec, text: k.v + (k.dec != null ? ',' + k.dec : ''), votes: k.votes, agree: Math.round(k.agree * 100) / 100, yakin: best.q ? 'rendah' : yakin(k, role), box: { x0: k.x0 / W, y0: k.y0 / H, x1: k.x1 / W, y1: k.y1 / H } } : null;
    const ok = !!best.temp && (opt.rh === false || !!best.rh);
    return { ok, temp: mk(best.temp, 'suhu'), rh: mk(best.rh, 'rh'), vals: (best.cl || []).filter(k => k.p >= 0.6).map(k => k.v), q: best.q, ms: Date.now() - t0, cl: best.cl, nProps: best.nProps,
      pesan: ok ? '' : best.temp ? 'RH tidak terbaca dengan yakin. Foto ulang lebih dekat dan dari depan, atau isi manual.' : 'Angka layar tidak terbaca dengan yakin. Dekatkan HP, foto dari depan, hindari pantulan lampu.' };
  }
  root.GSLCD = { read, _proposals: proposals, _samplePatch: samplePatch, _boxPatch: boxPatch, _recPos: recPos, _parseChars: parseChars, _toGray: toGray, _down: down };
})(typeof window !== 'undefined' ? window : (typeof self !== 'undefined' ? self : globalThis));
