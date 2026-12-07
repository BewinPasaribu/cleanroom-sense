/* CleanRoom Sense — AI pembaca foto: thermohygro digital & jarum, termometer kaca, Magnehelic
   Bagian 2 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ================= READING ENGINE (offline) ================= */
function otsu(arr) {
  const hist = new Array(256).fill(0); for (const v of arr) hist[v | 0]++;
  const total = arr.length; let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, max = -1, th = 127, th2 = 127;
  for (let i = 0; i < 256; i++) { wB += hist[i]; if (!wB) continue; const wF = total - wB; if (!wF) break; sumB += i * hist[i]; const mB = sumB / wB, mF = (sum - sumB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > max) { max = v; th = i; th2 = i; } else if (v === max) th2 = i; }
  return (th + th2) >> 1; // celah bersih antara dua kelompok: pakai tengahnya, agar derau latar tidak ikut dianggap digit
}
// segment order: a b c d e f g
const SEG = { "1111110":"0","0110000":"1","1101101":"2","1111001":"3","0110011":"4","1011011":"5","1011111":"6","0011111":"6","1110000":"7","1110010":"7","1111111":"8","1111011":"9","1110011":"9" };
/* ===== termometer kaca (liquid-in-glass): ujung kolom merah pada kotak skala -> suhu; koreksi belajar per alat ===== */
const LGB = 24;
function readLIG(img, box, vMin, vMax, model) {
  if (!box || !(vMax > vMin)) return null; const IW = img.width, IH = img.height, d = img.data, x0 = Math.max(0, Math.round(box.x * IW)), y0 = Math.max(0, Math.round(box.y * IH)), w = Math.min(IW - x0, Math.round(box.w * IW)), h = Math.min(IH - y0, Math.round(box.h * IH)); if (w < 20 || h < 3) return null;
  const p = new Float32Array(w); for (let x = 0; x < w; x++) { let mx = -999; for (let y = 0; y < h; y++) { const i = ((y0 + y) * IW + x0 + x) * 4, r = d[i] - Math.max(d[i + 1], d[i + 2] * 0.9); if (r > mx) mx = r; } p[x] = mx; } // kemerahan: merah (hijau rendah) vs kuning pipa (hijau tinggi)
  const sm = new Float32Array(w); for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let k = -2; k <= 2; k++) if (x + k >= 0 && x + k < w) { s += p[x + k]; n++; } sm[x] = s / n; }
  const q = Uint8Array.from(sm, v => Math.max(0, Math.min(255, Math.round(v + 128)))), tq = otsu(q); let sL = 0, nL = 0, sH = 0, nH = 0; for (const v of q) { if (v < tq) { sL += v; nL++; } else { sH += v; nH++; } } // Otsu: tahan berapa pun panjang kolom merah (freezer: kolom sangat pendek)
  const lo = (nL ? sL / nL : tq) - 128, hi = (nH ? sH / nH : tq) - 128, thr = tq - 128;
  let end = -1, cum = 0, best = 0; for (let x = 0; x < w; x++) { cum += sm[x] - thr; if (cum > best) { best = cum; end = x; } } // ujung = kumulatif kemerahan tertinggi: celah samar pendek tetap tertutup
  if (end < 0) return { value: null, text: "?", intValue: null, intConf: 0, conf: 0 };
  const px = (vMax - vMin) / w, det = vMin + (end + 0.5) * px, feats = [], span = Math.max(4, Math.round(3 / px));
  for (let k = 0; k < LGB; k++) { const x = Math.round(end - span + (k + .5) * 2 * span / LGB), v = x < 0 ? hi : x >= w ? lo : sm[x]; feats.push(Math.round(Math.max(0, Math.min(1, (v - lo) / Math.max(1, hi - lo))) * 255)); }
  let v = det, byModel = false; if (model && Array.isArray(model.w) && model.w.length === LGB + 1) { v = det + ridgePred(model.w, feats); byModel = true; }
  const startL = sm[0] > thr || sm[1] > thr, edge = end <= 1 || end >= w - 2; let conf = Math.max(0, Math.min(1, (hi - lo - 6) / 12)); if (!startL) conf = Math.min(conf, 0.4); if (edge) conf = Math.min(conf, 0.3);
  const iv0 = Math.round(v), iv = iv0 === 0 ? 0 : iv0; return { value: iv, text: String(iv), intValue: iv, // angka garis (tanpa desimal)
    intConf: conf, conf, det, feats, byModel };
}
function ridgePred(w, f) { let s = w[LGB]; for (let i = 0; i < LGB; i++) s += w[i] * f[i] / 255; return s; }
function ridgeFit(data, lam = 0.3) { // target: koreksi = nilai final operator - nilai deteksi
  const D = LGB + 1, A = Array.from({ length: D }, () => new Float64Array(D + 1));
  for (const e of data) { const x = [...e.f.map(v => v / 255), 1], y = e.y - e.det; for (let i = 0; i < D; i++) { for (let j = 0; j < D; j++) A[i][j] += x[i] * x[j]; A[i][D] += x[i] * y; } }
  for (let i = 0; i < LGB; i++) A[i][i] += lam;
  for (let c = 0; c < D; c++) { let pv = c; for (let r = c + 1; r < D; r++) if (Math.abs(A[r][c]) > Math.abs(A[pv][c])) pv = r; [A[c], A[pv]] = [A[pv], A[c]]; const dv = A[c][c] || 1e-9; for (let k = c; k <= D; k++) A[c][k] /= dv; for (let r = 0; r < D; r++) if (r !== c) { const f = A[r][c]; if (f) for (let k = c; k <= D; k++) A[r][k] -= f * A[c][k]; } }
  return Array.from({ length: D }, (_, i) => Math.round(A[i][D] * 1e4) / 1e4);
}
function cvLIG(data, K = 4) { const rng = mulberry32(5), sh = data.slice(); for (let i = sh.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [sh[i], sh[j]] = [sh[j], sh[i]]; }
  let eM = 0, eB = 0, n = 0; for (let k = 0; k < K; k++) { const w = ridgeFit(sh.filter((_, i) => i % K !== k)); for (const e of sh.filter((_, i) => i % K === k)) { eM += Math.abs(Math.round(e.det + ridgePred(w, e.f)) - e.y); eB += Math.abs(Math.round(e.det) - e.y); n++; } } return { mae: eM / n, maeK: eB / n, n }; }
const ligWins = (r, n) => n >= 12 && r.mae <= r.maeK * 0.8 && r.mae < r.maeK - 0.1;
/* ===== thermohygro jarum (analog, dua jarum): poros + 3 titik skala per skala -> sinar tergelap dari poros, dipotong dengan busur skala ===== */
function circPx(a, b, c) { const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1])); if (Math.abs(d) < 1e-6) return null; const s2 = p => p[0] * p[0] + p[1] * p[1];
  const ux = (s2(a) * (b[1] - c[1]) + s2(b) * (c[1] - a[1]) + s2(c) * (a[1] - b[1])) / d, uy = (s2(a) * (c[0] - b[0]) + s2(b) * (a[0] - c[0]) + s2(c) * (b[0] - a[0])) / d; return [ux, uy, Math.hypot(a[0] - ux, a[1] - uy)]; }
function readDial(img, sc, model) {
  if (!sc || !sc.P || !sc.A || !sc.M || !sc.B) return null; const W = img.width, H = img.height, d = img.data, px = q => [q.x * W, q.y * H], P = px(sc.P), A = px(sc.A), M = px(sc.M), B = px(sc.B);
  const cc = circPx(A, M, B); if (!cc || !isFinite(cc[2]) || cc[2] > 4 * Math.max(W, H)) return null; const [cx, cy, R] = cc; if (Math.hypot(P[0] - cx, P[1] - cy) >= R) return null;
  const nrm = a => { while (a <= -Math.PI) a += 2 * Math.PI; while (a > Math.PI) a -= 2 * Math.PI; return a; }, ang = p => Math.atan2(p[1] - cy, p[0] - cx), tA = ang(A), dM = nrm(ang(M) - tA), dB0 = nrm(ang(B) - tA), dir = Math.sign(dM) || 1, span = dir * dB0 > dir * dM ? dB0 : dB0 + dir * 2 * Math.PI;
  const prog = p => { let q = nrm(ang(p) - tA); if (dir * q < -0.3) q += dir * 2 * Math.PI; return q / span; }, pM = dM / span;
  const g = (x, y) => { x = Math.round(x); y = Math.round(y); if (x < 0 || y < 0 || x >= W || y >= H) return 255; const i = (y * W + x) * 4; return (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000; };
  const NR = 1440, S = new Float32Array(NR).fill(-1e9), QQ = []; let bi = -1;
  for (let k = 0; k < NR; k++) { const f = k / NR * 2 * Math.PI, ux = Math.cos(f), uy = Math.sin(f), qx = P[0] - cx, qy = P[1] - cy, b = qx * ux + qy * uy, c = qx * qx + qy * qy - R * R, t = -b + Math.sqrt(b * b - c), Q = [P[0] + ux * t, P[1] + uy * t], q = prog(Q);
    QQ[k] = [Q, q]; if (q < -0.03 || q > 1.03) continue; let on = 0, off = 0, n = 0;
    for (let s = 0.35; s <= 0.93; s += 0.02) { const x = P[0] + ux * t * s, y = P[1] + uy * t * s; on += 255 - g(x, y); off += (255 - g(x - uy * 7, y + ux * 7)) + (255 - g(x + uy * 7, y - ux * 7)); n++; } // jarum gelap vs latar di kiri-kanannya
    S[k] = on / n - off / (2 * n); if (bi < 0 || S[k] > S[bi]) bi = k; }
  if (bi < 0) return null; let second = -1e9; for (let k = 0; k < NR; k++) { const dk = Math.min(Math.abs(k - bi), NR - Math.abs(k - bi)); if (dk > 20 && S[k] > second) second = S[k]; }
  const q = QQ[bi][1], vAt = x => x <= pM ? sc.vA + x / pM * (sc.vM - sc.vA) : sc.vM + (x - pM) / (1 - pM) * (sc.vB - sc.vM), det = vAt(q);
  const feats = []; let mn = Infinity; const win = []; for (let j = -24; j < 24; j += 2) { const v = S[(bi + j + NR) % NR]; win.push(v > -1e8 ? v : 0); } for (const v of win) mn = Math.min(mn, v); for (const v of win) feats.push(Math.round(Math.max(0, Math.min(1, (v - mn) / Math.max(1, S[bi] - mn))) * 255));
  let v = det, byModel = false; if (model && Array.isArray(model.w) && model.w.length === LGB + 1) { v = det + ridgePred(model.w, feats); byModel = true; }
  const st = sc.step || 1, lo = Math.min(sc.vA, sc.vB), hi = Math.max(sc.vA, sc.vB), sn = Math.min(hi, Math.max(lo, sc.vA + Math.round((v - sc.vA) / st) * st)), iv = sn === 0 ? 0 : sn; // angka garis yang ditunjuk jarum (tanpa desimal)
  let conf = Math.max(0, Math.min(1, (S[bi] - second - 10) / 40)); if (S[bi] < 25) conf = Math.min(conf, 0.3); if (q < 0 || q > 1) conf = Math.min(conf, 0.3);
  return { value: iv, text: String(iv), intValue: iv, intConf: conf, conf, det, feats, Q: { x: QQ[bi][0][0] / W, y: QQ[bi][0][1] / H }, byModel };
}
/* ===== model belajar thermohygro: ciri per digit (kisi 4x7 + 7 segmen + rasio lebar) -> regresi softmax 10 kelas per profil alat ===== */
const THF = 36;
function thFeat(on, w, r, bT, bH, segs) {
  const f = [], gx = 4, gy = 7;
  for (let yy = 0; yy < gy; yy++) for (let xx = 0; xx < gx; xx++) { const X0 = r.x0 + Math.floor(xx * r.ww / gx), X1 = r.x0 + Math.max(Math.floor(xx * r.ww / gx) + 1, Math.floor((xx + 1) * r.ww / gx)), Y0 = bT + Math.floor(yy * bH / gy), Y1 = bT + Math.max(Math.floor(yy * bH / gy) + 1, Math.floor((yy + 1) * bH / gy)); let c = 0, n = 0; for (let y = Y0; y < Y1; y++) for (let x = X0; x < X1; x++) { n++; c += on[y * w + x]; } f.push(n ? c / n : 0); }
  for (const v of segs) f.push(v); f.push(Math.min(1, r.ww / bH)); return f.map(v => Math.round(Math.max(0, Math.min(1, v)) * 255));
}
function thPredict(M, f) { let best = 0, bz = -Infinity; const z = M.W.map(w => { let s = w[THF]; for (let i = 0; i < THF; i++) s += w[i] * f[i] / 255; return s; }), mx = Math.max(...z), ez = z.map(v => Math.exp(v - mx)), se = ez.reduce((a, b) => a + b, 0); z.forEach((v, k) => { if (v > bz) { bz = v; best = k; } }); return [String(best), ez[best] / se]; }
async function trainTH(data, epochs = 800, lr = 2, l2 = 1e-3) {
  const D = THF + 1, W = Array.from({ length: 10 }, () => new Float64Array(D)), X = data.map(e => { const x = new Float64Array(D); for (let i = 0; i < THF; i++) x[i] = e.f[i] / 255; x[THF] = 1; return x; }), z = new Float64Array(10);
  for (let ep = 0; ep < epochs; ep++) { const G = Array.from({ length: 10 }, () => new Float64Array(D));
    for (let n = 0; n < X.length; n++) { const x = X[n]; let mx = -Infinity; for (let k = 0; k < 10; k++) { let s = 0; const w = W[k]; for (let i = 0; i < D; i++) s += w[i] * x[i]; z[k] = s; if (s > mx) mx = s; } let se = 0; for (let k = 0; k < 10; k++) { z[k] = Math.exp(z[k] - mx); se += z[k]; }
      for (let k = 0; k < 10; k++) { const g = z[k] / se - (k === data[n].y ? 1 : 0), Gk = G[k]; for (let i = 0; i < D; i++) Gk[i] += g * x[i]; } }
    for (let k = 0; k < 10; k++) for (let i = 0; i < D; i++) W[k][i] -= lr * (G[k][i] / X.length + l2 * W[k][i]);
    if (ep % 20 === 19) await new Promise(r => setTimeout(r, 0)); } // beri jeda agar layar tidak macet
  return { W: W.map(w => Array.from(w, v => Math.round(v * 1e4) / 1e4)) };
}
// validasi silang: akurasi model vs aturan tetap pada digit yang TIDAK dipakai melatih model
async function cvTH(data, K = 4) {
  const rng = mulberry32(7), sh = data.slice(); for (let i = sh.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [sh[i], sh[j]] = [sh[j], sh[i]]; }
  let okM = 0, okR = 0, n = 0; for (let k = 0; k < K; k++) { const tr = sh.filter((_, i) => i % K !== k), te = sh.filter((_, i) => i % K === k), m = await trainTH(tr);
    for (const e of te) { if (thPredict(m, e.f)[0] === String(e.y)) okM++; if (e.r === String(e.y)) okR++; n++; } }
  return { accM: okM / n, accR: okR / n, n };
}
const thWins = (r, n) => n >= 60 && r.accM >= 0.9 && r.accM >= r.accR + 0.02;
function readSeg(img, box, slant, mode) {
  const W = img.width, H = img.height, d = img.data;
  const x0 = Math.round(box.x * W), y0 = Math.round(box.y * H), w = Math.round(box.w * W), h = Math.round(box.h * H);
  if (w < 12 || h < 10) return null;
  const t = Math.tan((slant || 0) * Math.PI / 180), g = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) { const sh = Math.round((h / 2 - y) * t); for (let x = 0; x < w; x++) { const sx = Math.min(W - 1, Math.max(0, x0 + x + sh)), sy = Math.min(H - 1, Math.max(0, y0 + y)); const i = (sy * W + sx) * 4; /* di luar tepi: pakai piksel tepi terdekat (putih palsu terbaca sebagai digit pada layar gelap) */ g[y * w + x] = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000; } }
  const bin = th => { const o = new Uint8Array(w * h); let tot = 0; for (let i = 0; i < w * h; i++) { o[i] = g[i] < th ? 1 : 0; tot += o[i]; }
    if (tot > 0.55 * w * h) for (let i = 0; i < w * h; i++) o[i] ^= 1; // layar terang di atas latar gelap
    // buang garis lurus panjang (tepi layar LCD, garis pemisah baris, bingkai label IN/OUT) agar digit tidak menyatu
    for (let y = 0; y < h; y++) { let c = 0; for (let x = 0; x < w; x++) c += o[y * w + x]; if (c > 0.7 * w) for (let x = 0; x < w; x++) o[y * w + x] = 0; }
    for (let x = 0; x < w; x++) { let c = 0; for (let y = 0; y < h; y++) c += o[y * w + x]; if (c > 0.85 * h) for (let y = 0; y < h; y++) o[y * w + x] = 0; }
    let ink = 0; for (const v of o) ink += v; return { o, ink, dark: Math.min(tot, w * h - tot) }; };
  let th = otsu(g), B = bin(th);
  if (mode === "bh" || mode === "bhl") { // ambang lokal (black-hat): latar & pantulan lebar dihapus, segmen tipis yang pucat tetap tertangkap
    const src = mode === "bhl" ? g.map(v => 255 - v) : g, k = Math.max(5, Math.round(h * 0.22) | 1), r = k >> 1;
    const tmp = new Uint8Array(w * h), mx = new Uint8Array(w * h), cl = new Uint8Array(w * h);
    const kk = 2 * r + 1, PL = Math.max(w, h) + 2 * r, pv = new Int16Array(PL), pg = new Int16Array(PL), ph = new Int16Array(PL);
    const pass = (a, out, horiz, isMax) => { // maks/min geser van Herk/Gil-Werman: waktu tetap per piksel, berapa pun lebar jendela
      const L = horiz ? w : h, M = horiz ? h : w, P = L + 2 * r, pad = isMax ? -1 : 256, mm = isMax ? Math.max : Math.min;
      for (let j = 0; j < M; j++) {
        for (let i = 0; i < P; i++) { const q = i - r; pv[i] = q < 0 || q >= L ? pad : (horiz ? a[j * w + q] : a[q * w + j]); }
        for (let i = 0; i < P; i++) pg[i] = i % kk === 0 ? pv[i] : mm(pg[i - 1], pv[i]);
        for (let i = P - 1; i >= 0; i--) ph[i] = (i % kk === kk - 1 || i === P - 1) ? pv[i] : mm(ph[i + 1], pv[i]);
        for (let i = 0; i < L; i++) { const m = mm(ph[i], pg[i + 2 * r]); if (horiz) out[j * w + i] = m; else out[i * w + j] = m; }
      } };
    pass(src, tmp, true, true); pass(tmp, mx, false, true); pass(mx, tmp, true, false); pass(tmp, cl, false, false);
    const D = new Uint8Array(w * h); let mxD = 0; for (let i = 0; i < w * h; i++) { D[i] = Math.max(0, cl[i] - src[i]); if (D[i] > mxD) mxD = D[i]; }
    if (mxD < 12) return null; const hist = new Uint32Array(256); for (let i = 0; i < w * h; i++) hist[D[i]]++; let p97 = 0; { const lim = Math.floor(w * h * 0.97); let acc = 0; for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc > lim) { p97 = v; break; } } } const tD = Math.max(8, otsu(D), Math.round(0.4 * p97)), o = new Uint8Array(w * h); // segmen hantu (tidak menyala) yang samar tidak ikut
    for (let i = 0; i < w * h; i++) o[i] = D[i] > tD ? 1 : 0;
    for (let y = 0; y < h; y++) { let c = 0; for (let x = 0; x < w; x++) c += o[y * w + x]; if (c > 0.7 * w) for (let x = 0; x < w; x++) o[y * w + x] = 0; }
    for (let x = 0; x < w; x++) { let c = 0; for (let y = 0; y < h; y++) c += o[y * w + x]; if (c > 0.85 * h) for (let y = 0; y < h; y++) o[y * w + x] = 0; }
    let ink = 0; for (const v of o) ink += v; B = { o, ink, dark: 0 };
  }
  else if (B.ink < 0.04 * w * h && B.dark > 0.08 * w * h) { // area gelap besar tapi hampir semuanya tepi/bingkai: hitung ulang ambang dari bagian layar saja
    const rest = []; for (const v of g) if (v >= th) rest.push(v);
    if (rest.length > 0.3 * w * h) { const B2 = bin(otsu(rest)); if (B2.ink > B.ink) B = B2; }
  }
  const on = B.o;
  const findRuns = cth => { let runs = [], s = -1;
    for (let x = 0; x <= w; x++) { let c = 0; if (x < w) for (let y = 0; y < h; y++) c += on[y * w + x]; const ink = x < w && c > cth; if (ink && s < 0) s = x; if (!ink && s >= 0) { runs.push({ x0: s, x1: x - 1 }); s = -1; } }
    runs = runs.reduce((a, r) => { const p = a[a.length - 1]; if (p && r.x0 - p.x1 <= 2) p.x1 = r.x1; else a.push(r); return a; }, []);
    for (const r of runs) { let top = h, bot = -1; for (let y = 0; y < h; y++) { let rc = 0; for (let x = r.x0; x <= r.x1; x++) rc += on[y * w + x]; if (rc > 0) { if (y < top) top = y; bot = y; } } r.top = top; r.bot = bot; r.hh = bot - top + 1; r.ww = r.x1 - r.x0 + 1; }
    return runs; };
  const cth0 = Math.max(1, h * 0.05); let runs = findRuns(cth0);
  if (!runs.length) return null;
  let Hd = Math.max(...runs.map(r => r.hh));
  // kotak yang longgar: ambang tinta mengikuti tinggi digit (bukan tinggi kotak) agar batang tipis (atas angka 7, miring angka 4) tidak hilang
  if (Hd < h * 0.85) { const c2 = Math.max(1, Math.round(Hd * 0.05)); if (c2 < cth0) { const r2 = findRuns(c2), H2 = r2.length ? Math.max(...r2.map(r => r.hh)) : 0; if (H2 >= Hd && H2 <= Hd * 1.15) { runs = r2; Hd = H2; } } }
  if (Hd < h * 0.3) return null;
  { // layar dengan celah antarsegmen (mis. tipe HTC-1): potongan berdekatan dari SATU angka digabung kembali, agar "3" tidak terbelah menjadi "11"
    const gap = Math.max(2, Math.round(Hd * 0.12)), maxW = Hd * 0.65, tall = r => r.hh >= 0.3 * Hd;
    runs = runs.reduce((a, r) => { const p = a[a.length - 1];
      if (p && tall(p) && tall(r) && r.x0 - p.x1 <= gap && r.x1 - p.x0 + 1 <= maxW) { p.x1 = r.x1; p.top = Math.min(p.top, r.top); p.bot = Math.max(p.bot, r.bot); p.hh = p.bot - p.top + 1; p.ww = p.x1 - p.x0 + 1; }
      else a.push({ ...r }); return a; }, []);
  }
  const digs = runs.filter(r => r.hh >= 0.6 * Hd && r.ww >= 2); if (!digs.length) return null;
  const bT = Math.min(...digs.map(r => r.top)), bB = Math.max(...digs.map(r => r.bot)), bH = bB - bT + 1;
  const dots = box.dec === 0 ? [] : runs.filter(r => r.hh < 0.3 * Hd && r.top > bT + 0.55 * Hd && r.ww < 0.5 * Hd);
  const refW = Math.max(...digs.map(r => r.ww));
  const firstX = Math.min(...digs.map(r => r.x0)), minus = box.allowNeg ? runs.find(r => r.x1 < firstX && r.hh <= 0.3 * Hd && r.ww >= 0.45 * refW && r.top >= bT + 0.28 * bH && r.bot <= bT + 0.72 * bH) : null; // tanda minus: batang pendek di tengah, di kiri digit pertama
  const frac = (r, fx0, fx1, fy0, fy1) => { const X0 = r.x0 + Math.floor(fx0 * r.ww), X1 = r.x0 + Math.max(Math.floor(fx0 * r.ww), Math.ceil(fx1 * r.ww) - 1), Y0 = bT + Math.floor(fy0 * bH), Y1 = bT + Math.max(Math.floor(fy0 * bH), Math.ceil(fy1 * bH) - 1); let c = 0, n = 0; for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) { n++; c += on[y * w + x]; } return n ? c / n : 0; };
  const items = [...digs.map(r => ({ r, dot: false })), ...dots.map(r => ({ r, dot: true }))].sort((a, b) => a.r.x0 - b.r.x0);
  const ch = []; let dotAt = -1; // ch: {c, ok}; dotAt = jumlah digit sebelum titik desimal
  for (const it of items) {
    if (it.dot) { if (ch.length && dotAt < 0) dotAt = ch.length; continue; }
    const r = it.r, sv = [frac(r,.3,.7,0,.14), frac(r,.72,1,.14,.44), frac(r,.72,1,.56,.86), frac(r,.3,.7,.86,1), frac(r,0,.28,.56,.86), frac(r,0,.28,.14,.44), frac(r,.3,.7,.43,.57)], fv = !mode && (box.thModel || box.feat) ? thFeat(on, w, r, bT, bH, sv) : null;
    if (r.ww < 0.45 * refW || r.ww < 0.3 * bH) { ch.push({ c: "1", ok: 1, nar: 1, f: fv }); continue; }
    const code = sv.map(v => v > 0.3 ? 1 : 0).join("");
    if (SEG[code]) { ch.push({ c: SEG[code], ok: 1, f: fv }); continue; }
    let bk = null, bd = 9; for (const k in SEG) { let dd = 0; for (let i = 0; i < 7; i++) if (k[i] !== code[i]) dd++; if (dd < bd) { bd = dd; bk = k; } }
    ch.push({ c: bd <= 1 ? SEG[bk] : "?", ok: 0, f: fv });
  }
  for (const x of ch) { x.rule = x.c; if (!mode && box.thModel && x.f) { const [m, pm] = thPredict(box.thModel, x.f); // model profil alat (hanya bila sudah terbukti lebih akurat)
    if (pm >= 0.95) { x.c = m; x.ok = 1; x.nar = 0; } else if (m !== x.c) { if (pm >= 0.8) x.c = m; x.ok = 0; } } }
  if (dotAt >= ch.length) dotAt = -1;
  if (dotAt < 0 && box.dec > 0 && ch.length > box.dec) dotAt = ch.length - box.dec;
  const ip = dotAt < 0 ? ch : ch.slice(0, dotAt), fp = dotAt < 0 ? [] : ch.slice(dotAt);
  const body = ip.map(x => x.c).join("") + (fp.length ? "." + fp.map(x => x.c).join("") : ""), sg = minus ? -1 : 1, nz = v => v === 0 ? 0 : v, text = (minus && body ? "-" : "") + body;
  const value = /^\d+(\.\d+)?$/.test(body) ? nz(sg * Number(body)) : null;
  const intText = ip.map(x => x.c).join(""), intValue = /^\d+$/.test(intText) ? nz(sg * Number(intText)) : null; // angka di depan koma
  const oks = []; if (minus && body) oks.push(1); { let ci = 0; for (const c of body) oks.push(c === "." ? 1 : ch[ci++].ok); } // status yakin per karakter, selaras dengan text
  return { value, text: text || "?", oks, neg: !!minus, feats: ch.map(x => x.f || null), rules: ch.map(x => x.rule), nInt: ip.length, nExact: ch.filter(x => x.ok && !x.nar).length, conf: value === null ? 0 : ch.filter(x => x.ok).length / ch.length,
    intValue, intConf: intValue === null ? 0 : ip.filter(x => x.ok).length / ip.length };
}
// kemiringan hasil kalibrasi profil didahulukan. Kemiringan lain (0/4/8°) hanya dicoba bila bacaan itu gagal, dan hanya diterima bila semua digit valid,
// jumlah karakternya sama, dan keyakinannya dibatasi (supaya operator diminta memeriksa). Dulu kemiringan lain bisa menimpa bacaan yang benar.
/* pemungutan suara: beberapa cara baca (ambang global & black-hat lokal) x kotak sedikit diperkecil/diperbesar.
   Hasil = angka bulat yang paling banyak didukung; keyakinan dibatasi oleh tingkat kesepakatan, sehingga bacaan yang
   goyah (pantulan, kontras LCD tidak rata) diminta diperiksa operator alih-alih lolos dengan yakin penuh. */
function readBest(img, box, slant) {
  const inR = r => !!r && r.intValue != null && (box.min == null || r.intValue >= box.min) && (box.max == null || r.intValue <= box.max); // kewajaran nilai (RH 0-100, suhu dalam rentang alat)
  const base0 = readBest0(img, box, slant), bad = r => r ? { ...r, intConf: 0, conf: 0, outRange: true } : r, base = base0 && base0.intValue != null && !inR(base0) ? null : base0;
  if (!box || box.vote === false) return base || bad(base0);
  const nDig0 = t => (t || "").replace(/\D/g, "").length, strong0 = base && base.intValue != null && (base.intConf || 0) >= 0.99 && (base.nExact || 0) >= nDig0(base.text);
  const S2 = (strong0 ? [1] : [1, 0.94, 1.06]).map(f => ({ ...box, x: box.x - (f - 1) * box.w / 2, y: box.y - (f - 1) * box.h / 2, w: box.w * f, h: box.h * f }));
  const cands = []; if (base && base.intValue != null) cands.push({ r: base, wt: 1.5 + (base.nExact || 0) / Math.max(1, base.text.replace(/\D/g, "").length) });
  for (const b of S2) for (const m of ["bh", "bhl"]) { const r = readSeg(img, b, slant || 0, m); if (inR(r) && r.conf >= 0.5) cands.push({ r: { ...r, slant: slant || 0, mode: m }, wt: 1 + (r.nExact || 0) / Math.max(1, r.text.replace(/\D/g, "").length) }); }
  if (!cands.length) return base || bad(base0);
  const nDig = t => (t || "").replace(/\D/g, "").length, strong = base && base.intValue != null && (base.intConf || 0) >= 0.99 && (base.nExact || 0) >= nDig(base.text);
  if (strong) { // bacaan utama sempurna (semua digit cocok segmen utuh): dipakai apa adanya, kecuali hampir semua cara lain menyanggahnya
    const iDig = r => String(Math.abs(r.intValue)).length, others = cands.filter(c => c.r !== base && (c.r.intValue === base.intValue || (iDig(c.r) === iDig(base) && c.r.conf >= 0.99))), agreeN = others.filter(c => c.r.intValue === base.intValue).length; // hanya sanggahan yang masuk akal (jumlah digit sama, semua digit valid) yang dihitung
    return others.length && agreeN / others.length < 0.34 ? { ...base, intConf: 0.69, conf: Math.min(base.conf || 0, 0.69), agree: Math.round(agreeN / others.length * 100) / 100 } : base;
  }
  const tally = new Map(); for (const c of cands) tally.set(c.r.intValue, (tally.get(c.r.intValue) || 0) + c.wt);
  const tot = [...tally.values()].reduce((a, v) => a + v, 0); let win = null, ws = -1; for (const [v, t] of tally) if (t > ws) { ws = t; win = v; }
  const agree = ws / tot, grp = cands.filter(c => c.r.intValue === win).sort((a, b) => (b.r.intConf || 0) - (a.r.intConf || 0) || b.wt - a.wt);
  const pick = base && base.intValue === win ? base : grp[0].r, cap = agree >= 0.8 ? 1 : agree >= 0.6 ? 0.69 : 0.4;
  return { ...pick, intConf: Math.min(pick.intConf || 0, cap), conf: Math.min(pick.conf || 0, cap), agree: Math.round(agree * 100) / 100 };
}
function readBest0(img, box, slant) {
  const s0 = slant || 0, sc = r => (r.intConf || 0) * 2 + (r.conf || 0), base = readSeg(img, box, s0);
  if (base && base.value != null && base.conf >= 0.99) return { ...base, sc: sc(base) + 1, slant: s0 };
  const agree = (a, b) => a.text.length === b.text.length && [...a.text].every((ch, i) => b.text[i] === ch || a.oks[i] === 0); // boleh mengisi yang ragu, tidak boleh menyalahi yang yakin
  let best = base ? { ...base, sc: sc(base), slant: s0 } : null;
  for (const sl of [0, 4, 8].filter(x => x !== s0)) {
    const r = readSeg(img, box, sl); if (!r || r.value == null || r.conf < 0.6) continue;
    if (base && !agree(base, r)) continue;
    const cand = { ...r, conf: Math.min(r.conf, 0.69), sc: sc(r) - 0.5, slant: sl, viaAlt: true };
    if (base && base.intValue != null && base.intConf >= 0.99) { cand.intValue = base.intValue; cand.intConf = base.intConf; } else cand.intConf = Math.min(r.intConf, 0.69); // bagian bulat yang sudah yakin dari bacaan utama dipertahankan
    if (!best || cand.sc > best.sc || (base && base.value == null)) best = cand;
  }
  return best;
}
const cwDiff = (a, b) => { let d = b - a; while (d <= 0) d += TAU; while (d > TAU) d -= TAU; return d; };
function circle3(a, b, c) { // lingkaran melalui 3 titik (koordinat bingkai 3:4)
  const ax = a.x * 3, ay = a.y * 4, bx = b.x * 3, by = b.y * 4, cx = c.x * 3, cy = c.y * 4, d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  if (Math.abs(d) < 1e-9) return null;
  const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d, uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
  return { cx: ux / 3, cy: uy / 4, r: Math.hypot(ax - ux, ay - uy) / 3, zeroAng: Math.atan2(ay - uy, ax - ux), midAng: Math.atan2(by - uy, bx - ux), maxAng: Math.atan2(cy - uy, cx - ux) };
}
const occToFrame = (p, o) => ({ x: p.cx + o.x * p.r, y: p.cy + o.y * p.r * 0.75, w: o.w * p.r, h: o.h * p.r * 0.75 });
const frameToOcc = (p, f) => ({ x: (f.x - p.cx) / p.r, y: (f.y - p.cy) / (p.r * 0.75), w: f.w / p.r, h: f.h / (p.r * 0.75) });
const DEF_OCC = { x: -0.45, y: -0.72, w: 1.1, h: 0.6 };
const roundStep = (v, st) => { st = st || 0.5; return Math.round(Math.round(v / st) * st * 100) / 100; };
function rawValue(p, a) { // a = sudut dari garis nol (radian); pakai tabel garis skala bila ada
  const T = p.ticks, sw = cwDiff(p.zeroAng, p.maxAng);
  if (!T || T.length < 3) return p.minVal + clamp(a, 0, sw) / sw * (p.maxVal - p.minVal);
  const st = (p.maxVal - p.minVal) / (T.length - 1);
  if (a <= T[0]) return p.minVal; if (a >= T[T.length - 1]) return p.maxVal;
  let i = 0; while (i < T.length - 2 && a > T[i + 1]) i++;
  return p.minVal + (i + (a - T[i]) / (T[i + 1] - T[i])) * st;
}
function valueToAng(p, v) {
  const T = p.ticks, sw = cwDiff(p.zeroAng, p.maxAng), f = (v - p.minVal) / (p.maxVal - p.minVal);
  if (!T || T.length < 3) return clamp(f, 0, 1) * sw;
  const x = clamp(f, 0, 1) * (T.length - 1), i = Math.min(T.length - 2, Math.floor(x)); return T[i] + (x - i) * (T[i + 1] - T[i]);
}
function gaugeValue(p, a) { return roundStep(rawValue(p, a), p.step); }
/* ---- magnehelic: kunci posisi skala dari garis skala, lalu baca jarum (resolusi foto penuh) ---- */
const J = 16, EXT = 6, BPD = 4; // 16 sampel radial, ±6° di luar skala, 4 bin per derajat (0,25°)
const sig = x => 1 / (1 + Math.exp(-x));
function pixFns(img) {
  const W = img.width, H = img.height, d = img.data;
  const at = (x, y) => { x = Math.round(x); y = Math.round(y); return x < 0 || y < 0 || x >= W || y >= H ? -1 : (y * W + x) * 4; };
  return { W, H,
    gray: (x, y) => { const i = at(x, y); return i < 0 ? -1 : (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000; },
    red: (x, y) => { const i = at(x, y); if (i < 0) return -1; const r = d[i], g = d[i + 1], b = d[i + 2]; const m = Math.max(g, b), dm = r - m; return r > 40 && dm > 6 ? clamp(r > 1.3 * m ? dm / r * 400 : dm * 4, 0, 254) : 0; } /* jarum merah di foto jauh tampak merah muda (pudar): selisih merah kecil tetap dihitung */ };
}
const inOcc = (p, g, x, y) => { const o = p.occ; if (!o) return false; const gx = (x - g.cx) / g.rx, gy = (y - g.cy) / g.ry; return gx >= o.x && gx <= o.x + o.w && gy >= o.y && gy <= o.y + o.h; };
const warpTable = (A, wp) => { const n = A.length - 1, L = A[n]; return A.map(a => { const u = a / L; return a + wp * L * u * (u - 1); }); };
function tickTable(p) { const n = Math.max(2, Math.round((p.maxVal - p.minVal) / (p.step || 2))), sw = cwDiff(p.zeroAng, p.maxAng); return p.ticks && p.ticks.length > 2 ? p.ticks : Array.from({ length: n + 1 }, (_, t) => t / n * sw); }
function register(img, p, opt) { // cari elips skala (pusat, jari-jari x/y, putaran kecil) yang paling pas dengan garis & angka skala
  const f = pixFns(img), R0 = p.r * f.W, A = tickTable(p), nT = A.length - 1, maj = Math.max(1, Math.round(10 / ((p.maxVal - p.minVal) / nT)));
  const sp = (A[nT] - A[0]) / nT, T = [0.97, 1, 1.03], Lb = [0.945, 1.055], N = [1.075, 1.095];
  const mkPts = wp => { const B = warpTable(A, wp), pts = [];
    for (let t = 0; t <= nT; t++) { pts.push([B[t], "on"]); pts.push([B[t], t % maj === 0 ? "mOn" : "mOff"]); if (t < nT) pts.push([(B[t] + B[t + 1]) / 2, "off"]); }
    for (const k of [1, 1.5]) { pts.push([B[0] - k * sp, "end"]); pts.push([B[nT] + k * sp, "end"]); }
    for (let t = 0; t <= nT; t += maj) pts.push([B[t], "nOn"]); for (let t = Math.floor(maj / 2); t <= nT; t += maj) pts.push([B[t], "nOff"]);
    return pts; };
  // penilaian cepat (dipanggil puluhan ribu kali): titik skala disimpan sebagai larik, piksel dibaca langsung
  const KI = { on: 0, off: 1, end: 2, mOn: 3, mOff: 4, nOn: 5, nOff: 6 }, BANDS = [T, T, T, Lb, Lb, N, N], cache = new Map(), sum = new Float64Array(7), cnt = new Int32Array(7);
  const Wd = f.W, Hd = f.H, D = img.data, occ = p.occ;
  const score = g => {
    const key = Math.round(g.wp * 1e4); let P = cache.get(key);
    if (!P) { const pts = mkPts(g.wp); P = { ra: Float64Array.from(pts, q => q[0]), kd: Uint8Array.from(pts, q => KI[q[1]]) }; cache.set(key, P); }
    sum.fill(0); cnt.fill(0); const base = p.zeroAng + g.rot, n = P.ra.length;
    for (let i = 0; i < n; i++) { const a = base + P.ra[i], ca = Math.cos(a) * g.rx, sa = Math.sin(a) * g.ry, kd = P.kd[i], B = BANDS[kd];
      for (let q = 0; q < B.length; q++) { const k = B[q], x = g.cx + ca * k, y = g.cy + sa * k;
        if (occ) { const gx = (x - g.cx) / g.rx, gy = (y - g.cy) / g.ry; if (gx >= occ.x && gx <= occ.x + occ.w && gy >= occ.y && gy <= occ.y + occ.h) continue; }
        const xi = Math.round(x), yi = Math.round(y); if (xi < 0 || yi < 0 || xi >= Wd || yi >= Hd) continue;
        const o = (yi * Wd + xi) * 4; sum[kd] += (D[o] * 299 + D[o + 1] * 587 + D[o + 2] * 114) / 1000; cnt[kd]++; } }
    if (cnt[0] < 8 || cnt[1] < 8) return -1e9;
    const m = k => cnt[k] ? sum[k] / cnt[k] : NaN, d = (a, b) => isNaN(a) || isNaN(b) ? 0 : a - b;
    return d(m(1), m(0)) + 0.5 * d(m(2), m(0)) + 0.7 * d(m(4), m(3)) + 0.5 * d(m(6), m(5));
  };
  const cand = [], rotMax = opt && opt.rotMax || 0.03;
  if (opt && opt.seeds) for (const g of opt.seeds) cand.push({ ...g, s: score(g) }); // titik awal dari dial yang ditemukan otomatis
  else for (const wp of [-.2, -.1, 0, .1, .2]) for (const dr of [-.12, -.08, -.04, 0, .04, .08, .12]) for (let dx = -.1; dx <= .1001; dx += .025) for (let dy = -.1; dy <= .1001; dy += .025) {
    const g = { cx: p.cx * f.W + dx * R0, cy: p.cy * f.H + dy * R0, rx: R0 * (1 + dr), ry: R0 * (1 + dr), rot: 0, wp }; cand.push({ ...g, s: score(g) });
  }
  cand.sort((a, b) => b.s - a.s);
  const R1 = opt && opt.seeds && opt.seeds.length ? opt.seeds[0].rx : R0, steps = { cx: R1, cy: R1, rx: R1, ry: R1, rot: 1, wp: 5 };
  const climb = start => { let best = start;
    for (let st = .01; st >= .002; st /= 2) {
      let improved = true, guard = 0;
      while (improved && guard++ < 40) { improved = false;
        for (const k of ["cx", "cy", "rx", "ry", "rot", "wp"]) for (const sgn of [-1, 1]) {
          const g = { ...best, [k]: best[k] + sgn * st * steps[k] }; if (Math.abs(g.rx / g.ry - 1) > 0.15 || Math.abs(g.rot) > rotMax || Math.abs(g.wp) > 0.35) continue;
          const sc = score(g); if (sc > best.s) { best = { ...g, s: sc }; improved = true; } }
      }
    }
    return best; };
  let best = null; for (const c of cand.slice(0, opt && opt.top || 6)) { const b = climb(c); if (!best || b.s > best.s) best = b; }
  return best;
}
// kalibrasi: deteksi posisi tiap garis skala di sepanjang busur (menangani foto yang agak miring/perspektif)
function detectTicks(img, p) {
  const f = pixFns(img), W = f.W, cx = p.cx * W, cy = p.cy * f.H, R = p.r * W, sw = cwDiff(p.zeroAng, p.maxAng), n = Math.max(2, Math.round((p.maxVal - p.minVal) / (p.step || 2)));
  const G = { cx, cy, rx: R, ry: R }, sp0 = sw / n, d = sp0 / 50, prof = [];
  const a0 = -sp0 * 1.2, nS = Math.ceil((sw + 2.4 * sp0) / d);
  for (let i = 0; i <= nS; i++) { const A = p.zeroAng + a0 + i * d, ca = Math.cos(A), sa = Math.sin(A); let mx = NaN;
    for (let k = 0.92; k <= 1.055; k += 0.01) { const x = cx + ca * R * k, y = cy + sa * R * k; if (inOcc(p, G, x, y)) continue; const g = f.gray(x, y); if (g >= 0 && !(mx >= 255 - g)) mx = 255 - g; }
    prof.push(mx); }
  const win = 75, hp = prof.map((v, i) => { if (isNaN(v)) return NaN; let s = 0, c = 0; for (let k = i - win; k <= i + win; k++) if (k >= 0 && k <= nS && !isNaN(prof[k])) { s += prof[k]; c++; } return v - s / c; });
  const at = a => Math.round((a - a0) / d);
  const H = a => { let m = 0; for (let i = at(a) - 6; i <= at(a) + 6; i++) if (i >= 0 && i <= nS && hp[i] > m) m = hp[i]; return m; };
  const model = (o, e, c, t) => { const u = t / n; return o + (sw + e - o) * (u + c * u * (u - 1)); };
  let best = null;
  for (let o = -0.5; o <= 0.501; o += 0.1) for (let e = -0.5; e <= 0.501; e += 0.1) for (let c = -0.3; c <= 0.301; c += 0.05) {
    let sc = 0; for (let t = 0; t <= n; t++) sc += H(model(o * sp0, e * sp0, c, t)); if (!best || sc > best.sc) best = { sc, o: o * sp0, e: e * sp0, c };
  }
  const T = [], vals = []; let found = 0;
  for (let t = 0; t <= n; t++) { const m = model(best.o, best.e, best.c, t); let bi = -1, bv = 0; for (let i = at(m) - 8; i <= at(m) + 8; i++) if (i >= 0 && i <= nS && hp[i] > bv) { bv = hp[i]; bi = i; } vals.push(bv); T.push({ m, pk: bi >= 0 ? a0 + bi * d : null, v: bv }); }
  const med = vals.slice().sort((x, y) => x - y)[vals.length >> 1];
  const out = T.map(x => { if (x.pk != null && x.v > 0.35 * med) { found++; return x.pk; } return x.m; });
  for (let t = 1; t <= n; t++) if (out[t] <= out[t - 1]) out[t] = out[t - 1] + sp0 * 0.3;
  const base = out[0]; return { ticks: out.map(v => Math.round((v - base) * 1e5) / 1e5), shift: base, found, n };
}
function unwrapImg(img, p, reg) {
  const f = pixFns(img), sweepDeg = cwDiff(p.zeroAng, p.maxAng) * 180 / Math.PI, nA = Math.ceil((sweepDeg + 2 * EXT) * BPD) + 1, u = new Uint8Array(nA * J);
  const red = p.needle === "red", rIn = p.rIn ?? 0.5, rOut = p.rOut ?? 1.0, off = Math.max(1, reg.rx * 0.004);
  for (let i = 0; i < nA; i++) { const a = p.zeroAng + (reg.rot || 0) + (i / BPD - EXT) * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
    for (let j = 0; j < J; j++) { const k = rIn + j / (J - 1) * (rOut - rIn), x = reg.cx + ca * k * reg.rx, y = reg.cy + sa * k * reg.ry;
      if (inOcc(p, reg, x, y)) { u[i * J + j] = 255; continue; } // 255 = tertutup / tidak terlihat
      let mx = -1; for (const k of [-1, 0, 1]) { const X = x - sa * off * k, Y = y + ca * off * k; let v; if (red) v = f.red(X, Y); else { const g = f.gray(X, Y); v = g < 0 ? -1 : Math.min(254, 255 - g); } if (v > mx) mx = v; }
      u[i * J + j] = mx < 0 ? 255 : mx; } }
  return { u, nA, sweepDeg };
}
const NB = [-6, -5, -4, -3, 3, 4, 5, 6].map(k => k * BPD);
function rayFeat(u, nA, i) {
  const f = new Float32Array(2 * J), val = q => { const v = u[q]; return v === 255 ? 0 : v; };
  for (let j = 0; j < J; j++) { let s = 0, c = 0; for (const k of NB) { const q = i + k; if (q >= 0 && q < nA) { s += val(q * J + j); c++; } } const v = val(i * J + j); f[j] = v / 255; f[J + j] = (v - (c ? s / c : v)) / 255; }
  return f;
}
function scoreRays(U, model) {
  const { u, nA } = U, sc = new Float32Array(nA);
  if (model) { for (let i = 0; i < nA; i++) { const f = rayFeat(u, nA, i); let s = model.b; for (let k = 0; k < f.length; k++) s += model.w[k] * f[k]; sc[i] = s; } return sc; }
  const seen = []; for (const v of u) if (v !== 255) seen.push(v);
  const t = Math.max(seen.length ? otsu(seen) : 128, 40);
  for (let i = 0; i < nA; i++) { let c = 0, n = 0; for (let j = 0; j < J; j++) { const v = u[i * J + j]; if (v === 255) continue; n++; if (v > t) c++; } sc[i] = n >= 3 ? c / n : 0; }
  return sc;
}
function pickPeak(sc) {
  let bi = 0; for (let i = 1; i < sc.length; i++) if (sc[i] > sc[bi]) bi = i;
  let second = -Infinity; for (let i = 0; i < sc.length; i++) if (Math.abs(i - bi) > 8 * BPD && sc[i] > second) second = sc[i];
  const nb = []; for (let i = bi - 3; i <= bi + 3; i++) if (i >= 0 && i < sc.length) nb.push(i);
  const base = Math.min(...nb.map(i => sc[i])); let ws = 0, wi = 0; for (const i of nb) { const w = sc[i] - base + 1e-6; ws += w; wi += w * i; }
  return { idx: wi / ws, best: sc[bi], second };
}
const idxToA = (p, idx) => { const T = tickTable(p); return clamp((idx / BPD - EXT) * Math.PI / 180, 0, T[T.length - 1]); };
function usableModel(p) { const m = S.models[p.id]; return !p.modelOff && m && m.useModel && m.n >= 20 && (m.rIn ?? 0.5) === (p.rIn ?? 0.5) && m.bpd === BPD && Array.isArray(m.w) && m.w.length === 2 * J ? m : null; }
// cari dial Magnehelic: muka terang yang dikelilingi bingkai (bezel) gelap berbentuk lingkaran, di mana pun letak & besarnya di foto
function locateDial(img, many) { // cari dial: muka terang yang dikelilingi bingkai (bezel) gelap berbentuk lingkaran/elips, di mana pun letak & besarnya di foto (boleh sedikit terpotong tepi foto)
  const W = img.width, H = img.height, d = img.data;
  const mk = tw => { const w = Math.max(8, Math.round(tw)), sc = w / W, h = Math.max(8, Math.round(H * sc)), g = new Float32Array(w * h), bx = W / w, by = H / h, stp = Math.max(1, Math.floor(bx / 3));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let t = 0, c = 0; const x0 = Math.floor(x * bx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * bx)), y0 = Math.floor(y * by), y1 = Math.max(y0 + 1, Math.floor((y + 1) * by));
      for (let yy = y0; yy < y1; yy += stp) for (let xx = x0; xx < x1; xx += stp) { const i = (yy * W + xx) * 4; t += d[i] * .299 + d[i + 1] * .587 + d[i + 2] * .114; c++; } g[y * w + x] = t / c; }
    return { g, w, h, s: sc }; };
  const NA = 32, IN = [0.8, 0.88], OUT = [1.04, 1.1, 1.16], MINV = 22, v = new Float32Array(NA);
  const CS = Array.from({ length: NA }, (_, i) => [Math.cos(i / NA * Math.PI * 2), Math.sin(i / NA * Math.PI * 2)]);
  const robust = n => { const so = v.slice(0, n).sort(); return so[Math.floor(n * 0.3)] * 0.6 + so[n >> 1] * 0.4; };
  const score = (P, cx, cy, r, ry) => { const { g, w, h } = P; ry = ry || r; let n = 0;
    for (let k = 0; k < NA; k++) { const [c, s] = CS[k]; let fi = 0, bz = 0, ok = true;
      for (const q of IN) { const x = Math.round(cx + c * r * q), y = Math.round(cy + s * ry * q); if (x < 0 || y < 0 || x >= w || y >= h) { ok = false; break; } fi += g[y * w + x]; }
      if (ok) for (const q of OUT) { const x = Math.round(cx + c * r * q), y = Math.round(cy + s * ry * q); if (x < 0 || y < 0 || x >= w || y >= h) { ok = false; break; } bz += g[y * w + x]; }
      if (ok) v[n++] = fi / IN.length - bz / OUT.length; }
    return n >= MINV ? robust(n) : -1e9; };
  // tahap kasar: gambar kecil; arah yang jatuh di luar foto dilewati (minimal 22 dari 32 arah harus terlihat)
  const P1 = mk(120), { g, w, h } = P1, cand = [];
  for (let r = 4; r <= Math.min(w, h) * 0.46; r *= 1.07) { const st = Math.max(1, Math.round(r / 6)), m = Math.round(r * 0.5);
    const off = q => CS.map(([c, s]) => [Math.round(c * r * q), Math.round(s * r * q)]), oi = IN.map(off), oo = OUT.map(off), OO = oo[2];
    for (let cy = m; cy < h - m; cy += st) for (let cx = m; cx < w - m; cx += st) { let pos = 0, seen = 0;
      for (let k = 0; k < NA; k += 4) { const X = cx + OO[k][0], Y = cy + OO[k][1]; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; seen++;
        const df = (g[(cy + oi[0][k][1]) * w + cx + oi[0][k][0]] + g[(cy + oi[1][k][1]) * w + cx + oi[1][k][0]]) / 2 - (g[(cy + oo[0][k][1]) * w + cx + oo[0][k][0]] + g[(cy + oo[1][k][1]) * w + cx + oo[1][k][0]] + g[Y * w + X]) / 3; if (df > 10) pos++; }
      if (seen < 6 || pos < seen * 0.6) continue; // saringan cepat: sebagian besar arah yang terlihat harus "muka terang, bingkai gelap"
      const sc = score(P1, cx, cy, r); if (sc > 12) cand.push({ cx, cy, r, sc }); } }
  if (!cand.length) return null;
  cand.sort((a, b) => b.sc - a.sc);
  const top = []; for (const c of cand) { if (top.every(t => Math.hypot(t.cx - c.cx, t.cy - c.cy) > t.r * 0.3 || Math.abs(Math.log(t.r / c.r)) > 0.2)) top.push(c); if (top.length >= 6) break; }
  // tahap halus: gambar lebih besar; foto dari bawah/samping membuat dial tampak lonjong, jadi jari-jari mendatar (r) dan tegak (ry) dicari terpisah
  const P2 = mk(Math.min(W, 480)), f = P2.s / P1.s, found = []; let best = null;
  for (const b of top) { let cur = { cx: b.cx * f, cy: b.cy * f, r: b.r * f, ry: b.r * f }; cur.sc = score(P2, cur.cx, cur.cy, cur.r, cur.ry);
    for (let st = Math.max(1, cur.r * 0.06); st >= 0.5; st /= 2) { let imp = true, guard = 0;
      while (imp && guard++ < 40) { imp = false; for (const [k, dv] of [["cx", st], ["cx", -st], ["cy", st], ["cy", -st], ["r", st], ["r", -st], ["ry", st], ["ry", -st]]) { const t = { ...cur, [k]: cur[k] + dv }; if (t.ry / t.r < 0.72 || t.ry / t.r > 1.25) continue; const sc = score(P2, t.cx, t.cy, t.r, t.ry); if (sc > cur.sc) { cur = { ...t, sc }; imp = true; } } } }
    found.push(cur); if (!best || cur.sc > best.sc) best = cur; }
  const outL = b => ({ cx: b.cx / P2.s, cy: b.cy / P2.s, r: b.r / P2.s, ry: b.ry / P2.s, sc: b.sc });
  if (many) { const L = []; for (const b of found.sort((a, c) => c.sc - a.sc)) if (b.sc > 15 && L.every(t => Math.hypot(t.cx - b.cx / P2.s, t.cy - b.cy / P2.s) > t.r * 0.25 || Math.abs(Math.log(t.r / (b.r / P2.s))) > 0.15)) L.push(outL(b)); return L; }
  return best && best.sc > 15 ? outL(best) : null;
}
// hubungan dial (bingkai) dengan busur skala untuk profil lama yang belum menyimpannya: diukur dari Magnehelic 0-60 Pa Pharma PR.01
const DEF_LOC = { dx: 0, dy: 1, k: 1.55 };
function gaugeReg(img, p) { // posisi profil (kamera live dengan panduan busur) vs dial yang dicari otomatis (foto dari jauh, di-zoom, miring); ambil yang skalanya paling pas
  const r0 = register(img, p), lc = p.loc || DEF_LOC, Ls = locateDial(img, true).slice(0, 4); if (!Ls.length) return { reg: r0, L: null };
  const A = tickTable(p), nT = A.length - 1, maj = Math.max(1, Math.round(10 / ((p.maxVal - p.minVal) / nT))), mA = (A[nT] - A[0]) * maj / nT;
  const Lm = L => ((L.r + (L.ry || L.r)) / 2); // jari-jari rata-rata dial: lebih stabil daripada salah satu sumbu elips
  const seedsOf = (L, SD, SR) => { const seeds = [], m = Lm(L);
    for (let rot = -0.2; rot <= 0.2001; rot += SR) { const c = Math.cos(rot), s = Math.sin(rot), bx = L.cx + (lc.dx * c - lc.dy * s) * m, by = L.cy + (lc.dx * s + lc.dy * c) * m;
      for (let ks = 0.82; ks <= 1.1801; ks += 0.06) { const R = lc.k * m * ks, Ry = R * Math.min(1.12, Math.max(0.88, (L.ry || L.r) / L.r)); for (let dx = -0.24; dx <= 0.2401; dx += SD) for (let dy = -0.24; dy <= 0.2401; dy += SD) seeds.push({ cx: bx + dx * R, cy: by + dy * R, rx: R, ry: Ry, rot, wp: 0 }); } }
    return seeds; };
  // beberapa kandidat (dial asli, stiker kalibrasi, dsb.): nilai cepat dengan pola garis skala, lalu cari teliti pada kandidat terbaik
  const rk = c => c.sc * (1 + 0.1 * Math.log(Math.max(c.r, 20) / 50)); Ls.sort((a, b) => rk(b) - rk(a)); // dial asli biasanya lebih besar daripada stiker/benda lain
  const near = Ls.filter(c => rk(c) >= 0.85 * rk(Ls[0]));
  let L = near[0]; if (near.length > 1) { let bs = -Infinity; for (const c of near) { const q = register(img, p, { seeds: seedsOf(c, 0.08, 0.05), rotMax: 0.3, top: 2 }); if (q && q.s > bs) { bs = q.s; L = c; } } }
  let r1 = register(img, p, { seeds: seedsOf(L, 0.04, 0.025), rotMax: 0.3, top: 6 });
  // garis skala berulang tiap 2 Pa: periksa juga posisi yang bergeser 1–2 angka besar (10 Pa) agar tidak terkunci di angka yang salah
  if (r1) for (const k of [-2, -1, 1, 2]) { const g = register(img, p, { seeds: [{ ...r1, rot: r1.rot + k * mA }], rotMax: 0.45, top: 1 }); if (g && g.s > r1.s) r1 = g; }
  // posisi profil hanya dipakai bila cocok dengan dial yang ditemukan (foto diambil dengan panduan busur); selain itu pakai hasil pencarian otomatis
  const fit = g => { const Lr = g.rx / lc.k, c = Math.cos(g.rot || 0), s = Math.sin(g.rot || 0), x = g.cx - (lc.dx * c - lc.dy * s) * Lr, y = g.cy - (lc.dx * s + lc.dy * c) * Lr; return Math.abs(Lr / Lm(L) - 1) < 0.15 && Math.hypot(x - L.cx, y - L.cy) < 0.2 * Lm(L); };
  const use1 = r1 && (!fit(r0) || r1.s > r0.s);
  return { reg: use1 ? r1 : r0, L, auto: !!use1 };
}
function readGauge(img, p) {
  if (!p || p.zeroAng == null) return null;
  const G = gaugeReg(img, p), reg = G.reg, pw = { ...p, ticks: warpTable(tickTable(p), reg.wp || 0) }, U = unwrapImg(img, p, reg), model = usableModel(p);
  const confOf = q => model ? clamp((sig(q.best) - sig(q.second)) * 1.2, 0, 1) : (q.best < 0.3 ? 0.2 : clamp((q.best - q.second) / 0.45, 0, 1));
  let pk = pickPeak(scoreRays(U, model)), conf = confOf(pk);
  // jarum yang hanya merah di ujungnya (badan jarum gelap): bila ragu, baca juga bagian ujung dekat skala saja; contoh latihan (U) tetap memakai pengaturan profil
  if (!model && p.needle === "red" && (p.rIn ?? 0.5) < 0.7 && conf < 0.6) { const q = pickPeak(scoreRays(unwrapImg(img, { ...p, rIn: 0.8 }, reg), null)), c2 = confOf(q); if (c2 > conf) { pk = q; conf = c2; } }
  const a = idxToA(pw, pk.idx);
  const tickPx = reg.rx * cwDiff(p.zeroAng, p.maxAng) / Math.max(1, tickTable(p).length - 1), far = tickPx < 3; // jarak antar garis skala di foto (piksel)
  if (far) conf = Math.min(conf, 0.35); // foto terlalu jauh: garis skala tidak terbedakan
  return { far, auto: !!G.auto, raw: Math.round(rawValue(pw, a) * 100) / 100, value: gaugeValue(pw, a), ang: p.zeroAng + (reg.rot || 0) + a, rot: reg.rot || 0, wp: reg.wp || 0, ticksW: pw.ticks, conf, c: { x: reg.cx / img.width, y: reg.cy / img.height }, R: reg.rx / img.width, Ry: reg.ry / img.width, U, byModel: !!model };
}
/* ---- pelatihan (regresi logistik di perangkat) ---- */
function mulberry32(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
const labelIdx = (p, U, value) => Math.round((valueToAng(p, value) * 180 / Math.PI + EXT) * BPD);
// Batas model: hanya 32 bobot + 1 bias untuk menilai posisi jarum magnehelic; nilainya dijepit ±WMAX.
const WMAX = 8, MAX_EXAMPLES = 320;
// bobot label menurut cara memperolehnya: 'disesuaikan' (operator mengetuk ujung jarum) paling dipercaya; 'otomatis' (menerima tebakan AI) cukup; 'manual' (diketik) paling lemah
const LABEL_W = { disesuaikan: 1.5, otomatis: 1, manual: 0.6 };
const tickUI = () => new Promise(r => setTimeout(r, 0));
async function trainLR(exs, epochs) {
  const D = 2 * J, w = new Float32Array(D), rng = mulberry32(7), lr = 0.05, l2 = 1e-4; let b = 0, t0 = Date.now();
  const far = (ex, i) => Math.abs(i - ex.lab) > 6 * BPD;
  const HN = exs.map(ex => { const cl = scoreRays(ex, null); return Array.from(cl.keys()).filter(i => far(ex, i)).sort((x, y) => cl[y] - cl[x]).slice(0, 3); }); // tidak bergantung bobot: cukup sekali
  for (let ep = 0; ep < (epochs || 40); ep++) for (let n = 0; n < exs.length; n++) {
    const ex = exs[n], lw = LABEL_W[ex.mt] ?? 1, pos = [], negs = HN[n].slice(); for (let i = ex.lab - 2; i <= ex.lab + 2; i++) if (i >= 0 && i < ex.nA) pos.push(i);
    let guard = 0; while (negs.length < 15 && guard++ < 300) { const i = Math.floor(rng() * ex.nA); if (far(ex, i)) negs.push(i); }
    for (const [i, y, wt] of [...pos.map(i => [i, 1, 3 * lw]), ...negs.map(i => [i, 0, lw])]) {
      const f = rayFeat(ex.u, ex.nA, i); let s = b; for (let k = 0; k < D; k++) s += w[k] * f[k];
      const g = (sig(s) - y) * wt; for (let k = 0; k < D; k++) w[k] = clamp(w[k] - lr * (g * f[k] + l2 * w[k]), -WMAX, WMAX); b = clamp(b - lr * g, -WMAX, WMAX);
    }
    if (Date.now() - t0 > 25) { await tickUI(); t0 = Date.now(); } // beri napas ke layar agar aplikasi tidak macet saat melatih di HP
  }
  return { w: Array.from(w, v => Math.round(v * 1e5) / 1e5), b, bpd: BPD };
}
const exValue = (ex, model, p) => { const pw = ex.tw ? { ...p, ticks: ex.tw } : p; return gaugeValue(pw, idxToA(pw, pickPeak(scoreRays(ex, model)).idx)); };
const maeOf = (exs, model, p) => exs.reduce((q, ex) => q + Math.abs(exValue(ex, model, p) - ex.v), 0) / exs.length;
const toB64 = u => { let s = ""; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); return btoa(s); };
const fromB64 = b => Uint8Array.from(atob(b), c => c.charCodeAt(0));
