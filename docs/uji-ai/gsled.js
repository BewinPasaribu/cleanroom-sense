/* CleanRoom Sense · pembaca controller LED tujuh-segmen (mis. Autonics TK4S): angka MERAH menyala = nilai ukur (PV).
   Angka hijau (set value) dan segmen padam (abu-abu) diabaikan. Tanpa kalibrasi; berjalan di HP, tanpa jaringan.
   Cara kerja singkat:
   1) cari piksel inti segmen menyala (merah-jingga terang; latar dinding, kabel merah dan pendar merah gelap tidak lolos),
   2) kelompokkan segmen menjadi baris angka (satu baris per controller),
   3) luruskan kemiringan foto dan huruf miring, tentukan letak tiap segmen (a–g) per digit, cocokkan dengan pola 0–9.
   Hasil: baris kiri = suhu, baris kanan = RH (susunan di Warehouse). Satu angka di belakang koma (format XX.X). */
(function (root) {
  'use strict';
  const PAT = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg' };
  const ALT = { 7: ['abcf'], 9: ['abcfg'], 6: ['cdefg'] }; // variasi huruf pada controller (7 berkaki kiri, 9 tanpa ekor, 6 tanpa atap)
  const LOOK = [];
  for (const d in PAT) LOOK.push([PAT[d], +d]);
  for (const d in ALT) for (const p of ALT[d]) LOOK.push([p, +d]);
  function nearest(set) {
    const per = new Map(); // jarak terdekat per digit (0–9)
    for (const [p, d] of LOOK) {
      let dist = 0; for (const c of 'abcdefg') if (set.has(c) !== p.includes(c)) dist++;
      if (!per.has(d) || dist < per.get(d)) per.set(d, dist);
    }
    const s = [...per.entries()].sort((a, b) => a[1] - b[1]);
    return { d: s[0][0], dist: s[0][1], margin: s[1][1] - s[0][1] };
  }
  // inti segmen merah menyala: jingga terang (merah > hijau > biru). Ambang disesuaikan dengan segmen paling terang di foto ini,
  // jadi foto yang agak gelap tetap terbaca. Pendar merah tua di sekitar angka, kabel merah, dinding krem dan segmen padam tidak lolos.
  function coreMask(px, w, h) {
    const n = w * h, m = new Uint8Array(n), hist = new Uint32Array(256); let cnt = 0;
    for (let j = 0; j < n * 4; j += 4) { const r = px[j], g = px[j + 1], b = px[j + 2]; if (r > 90 && r - b > 0.38 * r && g - b > 0.08 * r) { hist[r]++; cnt++; } }
    let ref = 255; if (cnt) { let acc = 0; for (let v = 255; v >= 0; v--) { acc += hist[v]; if (acc >= Math.max(1, cnt * 0.02)) { ref = v; break; } } }
    const k = 255 / Math.max(ref, 120); // maksimal diperterang ±2×
    for (let i = 0, j = 0; i < n; i++, j += 4) {
      const r = px[j] * k / 255, g = px[j + 1] * k / 255, b = px[j + 2] * k / 255;
      if (r > 0.55 && g - b > 0.12 && r - g > 0.2 && r - b > 0.38) m[i] = 1;
      else if (r > 0.88 && r >= g && g - b > 0.12 && r - b > 0.38) m[i] = 1; // v151: inti segmen yang terlalu terang (tampak kuning) di kamera aplikasi; segmen hijau (g > r) dan dinding krem tetap tidak lolos
    }
    return m;
  }
  function opening(m, w, h) { // erosi lalu dilatasi, unsur silang 3×3
    const e = new Uint8Array(w * h), o = new Uint8Array(w * h);
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; e[i] = m[i] && m[i - 1] && m[i + 1] && m[i - w] && m[i + w] ? 1 : 0; }
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; o[i] = e[i] || e[i - 1] || e[i + 1] || e[i - w] || e[i + w] ? 1 : 0; }
    return o;
  }
  // komponen terhubung (4-arah) + momen bentuk
  function comps(m, w, h) {
    const lab = new Int32Array(w * h), out = [], st = new Int32Array(w * h); let n = 0;
    for (let s = 0; s < m.length; s++) {
      if (!m[s] || lab[s]) continue; n++;
      let top = 0; st[top++] = s; lab[s] = n;
      let cnt = 0, sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
      while (top) {
        const i = st[--top], x = i % w, y = (i / w) | 0;
        cnt++; sx += x; sy += y; sxx += x * x; syy += y * y; sxy += x * y;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        if (x > 0 && m[i - 1] && !lab[i - 1]) { lab[i - 1] = n; st[top++] = i - 1; }
        if (x < w - 1 && m[i + 1] && !lab[i + 1]) { lab[i + 1] = n; st[top++] = i + 1; }
        if (y > 0 && m[i - w] && !lab[i - w]) { lab[i - w] = n; st[top++] = i - w; }
        if (y < h - 1 && m[i + w] && !lab[i + w]) { lab[i + w] = n; st[top++] = i + w; }
      }
      if (cnt < 6) continue;
      const cx = sx / cnt, cy = sy / cnt, vxx = sxx / cnt - cx * cx, vyy = syy / cnt - cy * cy, vxy = sxy / cnt - cx * cy;
      const tr = vxx + vyy, det = vxx * vyy - vxy * vxy, disc = Math.sqrt(Math.max(0, tr * tr / 4 - det));
      const l1 = tr / 2 + disc, l2 = Math.max(tr / 2 - disc, 1e-6);
      let vx, vy; if (Math.abs(vxy) > 1e-9) { vx = l1 - vyy; vy = vxy; } else if (vxx >= vyy) { vx = 1; vy = 0; } else { vx = 0; vy = 1; }
      const nn = Math.hypot(vx, vy); vx /= nn; vy /= nn;
      let th = Math.atan2(vy, vx) * 180 / Math.PI; if (th < -90) th += 180; if (th > 90) th -= 180;
      out.push({ n: cnt, cx, cy, el: Math.sqrt(l1 / l2), th, vx, vy, L: 4 * Math.sqrt(l1), x0, y0, x1, y1 });
    }
    return out;
  }
  const median = a => { const s = [...a].sort((p, q) => p - q), k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };

  // satu baris angka -> digit
  function readRow(m, w, h) {
    let cs = comps(m, w, h).filter(c => c.el > 1.4 && c.el < 5.5);
    if (cs.length < 3) return null;
    const medn = median(cs.map(c => c.n)); cs = cs.filter(c => c.n > 0.3 * medn);
    const hor = cs.filter(c => Math.abs(c.th) < 35); let ver = cs.filter(c => Math.abs(c.th) > 50);
    if (ver.length) { const mL = median(ver.map(c => c.L)); ver = ver.filter(c => c.L > 0.6 * mL); cs = cs.filter(c => Math.abs(c.th) <= 50 || c.L > 0.6 * mL); }
    if (ver.length < 2) return null;
    const al = hor.length ? median(hor.map(c => c.th)) * Math.PI / 180 : 0, ca = Math.cos(-al), sa = Math.sin(-al);
    const rot = (x, y) => [x * ca - y * sa, x * sa + y * ca];
    for (const c of cs) { [c.X, c.Y] = rot(c.cx, c.cy); c.rv = rot(c.vx, c.vy); }
    const ks = ver.filter(c => Math.abs(c.rv[1]) > 1e-3).map(c => c.rv[0] / c.rv[1]), k = ks.length ? median(ks) : 0;
    for (const c of cs) c.X -= k * c.Y; // huruf miring diluruskan
    const vy = ver.map(c => c.Y); let lo = Math.min(...vy), hi = Math.max(...vy);
    for (let it = 0; it < 10; it++) {
      const up = vy.filter(y => Math.abs(y - lo) <= Math.abs(y - hi)), dn = vy.filter(y => Math.abs(y - lo) > Math.abs(y - hi));
      if (!up.length || !dn.length) break; lo = up.reduce((a, b) => a + b) / up.length; hi = dn.reduce((a, b) => a + b) / dn.length;
    }
    const s = hi - lo, Lv = median(ver.map(c => c.L));
    if (s < 0.5 * Lv) return null;
    const lv = [lo - s / 2, (lo + hi) / 2, hi + s / 2], feats = [];
    for (const c of cs) {
      if (Math.abs(c.th) < 35) { const d = lv.map(y => Math.abs(c.Y - y)), j = d.indexOf(Math.min(...d)); if (d[j] < 0.3 * s) feats.push({ seg: 'agd'[j], x: c.X, t: 'h' }); }
      else if (Math.abs(c.th) > 50) { if (Math.abs(c.Y - lo) < 0.3 * s) feats.push({ seg: 'u', x: c.X, t: 'v' }); else if (Math.abs(c.Y - hi) < 0.3 * s) feats.push({ seg: 'l', x: c.X, t: 'v' }); }
    }
    if (feats.length < 3) return null;
    const xmin = Math.min(...feats.map(f => f.x)); let best = null;
    for (let a = 0; a < 13; a++) { const W = s * (0.75 + 0.05 * a);
      for (let b = 0; b < 18; b++) { const P = W * (1.15 + b * 0.85 / 17);
        for (let q = 0; q < 16; q++) { const x0 = xmin - W / 2 - P / 2 + q * P / 15; let cost = 0;
          for (const f of feats) {
            if (f.t === 'h') { const i = Math.round((f.x - x0) / P); cost += Math.min(Math.abs(f.x - (x0 + i * P)), 0.5 * P); }
            else { const il = Math.round((f.x + W / 2 - x0) / P), ir = Math.round((f.x - W / 2 - x0) / P); cost += Math.min(Math.abs(f.x + W / 2 - (x0 + il * P)), Math.abs(f.x - W / 2 - (x0 + ir * P)), 0.5 * P); }
          }
          cost /= feats.length; if (!best || cost < best.cost) best = { cost, W, P, x0 };
        } } }
    const { W, P, x0 } = best, digs = new Map();
    for (const f of feats) {
      let i, seg;
      if (f.t === 'h') { i = Math.round((f.x - x0) / P); seg = f.seg; }
      else { const il = Math.round((f.x + W / 2 - x0) / P), ir = Math.round((f.x - W / 2 - x0) / P);
        if (Math.abs(f.x + W / 2 - (x0 + il * P)) < Math.abs(f.x - W / 2 - (x0 + ir * P))) { i = il; seg = f.seg === 'u' ? 'f' : 'e'; } else { i = ir; seg = f.seg === 'u' ? 'b' : 'c'; } }
      if (!digs.has(i)) digs.set(i, new Set()); digs.get(i).add(seg);
    }
    const idx = [...digs.keys()].sort((p, q) => p - q), out = [];
    for (let j = 0; j < idx.length; j++) {
      if (j && idx[j] !== idx[j - 1] + 1) return null; // ada celah di tengah: bukan satu baris angka utuh
      const r = nearest(digs.get(idx[j])); out.push({ d: r.d, dist: r.dist, margin: r.margin, segs: [...digs.get(idx[j])].sort().join('') });
    }
    return { digits: out, cost: best.cost / s, s, angle: al * 180 / Math.PI };
  }

  // cari baris-baris angka merah di seluruh foto
  function locate(img, W, H) {
    const k = Math.min(1, 1200 / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k);
    const small = img.small(w, h), m = coreMask(small, w, h);
    const seg = comps(m, w, h).filter(c => c.el > 1.4);
    if (seg.length < 5) return [];
    const par = seg.map((_, i) => i), f = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    for (let i = 0; i < seg.length; i++) for (let j = i + 1; j < seg.length; j++) {
      const A = seg[i], B = seg[j]; if (A.n > 6 * B.n || B.n > 6 * A.n) continue;
      if (Math.hypot(A.cx - B.cx, A.cy - B.cy) < 2.0 * Math.max(A.L, B.L)) par[f(i)] = f(j);
    }
    const G = new Map(); seg.forEach((c, i) => { const r = f(i); if (!G.has(r)) G.set(r, []); G.get(r).push(c); });
    const boxes = [];
    for (const g of G.values()) {
      if (g.length < 5) continue;
      const x0 = Math.min(...g.map(c => c.x0)), x1 = Math.max(...g.map(c => c.x1)), y0 = Math.min(...g.map(c => c.y0)), y1 = Math.max(...g.map(c => c.y1)), p = 0.25 * (y1 - y0);
      boxes.push([Math.max(0, (x0 - p) / k) | 0, Math.max(0, (y0 - p) / k) | 0, Math.min(W, Math.ceil((x1 + p) / k)), Math.min(H, Math.ceil((y1 + p) / k)), g.length]);
    }
    return boxes;
  }

  /* img: { width, height, data (RGBA penuh), small(w,h) -> RGBA diperkecil }
     hasil: { ok, suhu:{value,intValue,text,yakin}, rh:{…}, rows:[…], pesan } */
  function read(img) {
    const t0 = Date.now(), W = img.width, H = img.height, rows = [];
    for (const [x0, y0, x1, y1] of locate(img, W, H)) {
      const w = x1 - x0, h = y1 - y0; if (w < 8 || h < 8) continue;
      const crop = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) crop.set(img.data.subarray(((y0 + y) * W + x0) * 4, ((y0 + y) * W + x1) * 4), y * w * 4);
      const m = opening(coreMask(crop, w, h), w, h), r = readRow(m, w, h);
      if (!r || r.digits.length !== 3) continue; // format controller: XX.X (suhu 10–99, RH 10–99); kurang/lebih dari 3 digit = ada angka yang hilang/tambahan
      const intD = r.digits.slice(0, -1), decD = r.digits[r.digits.length - 1];
      const yakinInt = intD.every(d => d.dist === 0 || (d.dist === 1 && d.margin >= 1 && d.segs.length >= 4)); // satu segmen hilang hanya dimaafkan bila bukti segmen lain cukup
      const tegas = intD.every(d => d.dist === 0);
      const txt = intD.map(d => d.d).join('') + '.' + decD.d;
      rows.push({ box: [x0, y0, x1, y1], text: txt, value: +txt, intValue: +intD.map(d => d.d).join(''), decOk: decD.dist === 0, yakinInt, tegas, s: r.s, digits: r.digits, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 });
    }
    // pasangan dua controller bersebelahan: tinggi angka mirip, sejajar
    const good = rows.filter(r => r.yakinInt); let pair = null;
    for (let i = 0; i < good.length; i++) for (let j = i + 1; j < good.length; j++) {
      const A = good[i], B = good[j], rs = Math.max(A.s, B.s) / Math.min(A.s, B.s);
      if (rs > 1.6 || Math.abs(A.cy - B.cy) > 3 * Math.max(A.s, B.s)) continue;
      const sc = A.s + B.s; if (!pair || sc > pair.sc) pair = { sc, L: A.cx < B.cx ? A : B, R: A.cx < B.cx ? B : A };
    }
    const ms = Date.now() - t0;
    if (!pair) return { ok: false, rows, ms, pesan: good.length === 1 ? 'Hanya satu angka merah yang terbaca. Mundur sedikit sampai kedua controller (kiri suhu, kanan RH) masuk utuh di foto, HP tegak.' : 'Angka merah controller tidak terbaca. Pastikan kedua controller (kiri suhu, kanan RH) masuk utuh di foto, HP tegak, tidak terlalu dekat.' };
    const pack = r => ({ value: r.decOk ? r.value : r.intValue, intValue: r.intValue, text: r.decOk ? r.text : String(r.intValue), decOk: r.decOk, yakin: r.tegas ? 'sedang' : 'rendah', box: r.box }); // angka belakang koma yang meragukan tidak ditampilkan
    return { ok: true, suhu: pack(pair.L), rh: pack(pair.R), rows, ms };
  }
  root.GSLED = { read, _readRow: readRow, _locate: locate };
})(typeof window !== 'undefined' ? window : globalThis);
