/* CleanRoom Sense — perpindahan menu, kartu ruangan
   Bagian 3 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ================= tabs / helpers ================= */
// izin halaman: operator/SPV/Dept Head = Dashboard, Catat, Riwayat (+ Tanda tangan khusus SPV/Dept Head); Ruangan, Alat, Operator = admin (Editor/Pemilik)
function tabAllowed(t) {
  if (!S.op) return false;
  if (t === "dash" || t === "catat" || t === "riwayat") return true;
  if (t === "ttd") return roleOf(S.op) !== "operator";
  if (t === "ruangan" || t === "alat" || t === "operator" || t === "log") return isAdminAcct(S.op);
  return false;
}
function showTab(n) { if (S.op && !tabAllowed(n)) n = "dash"; const wasDash = !!$("#v-dash") && !$("#v-dash").hidden; document.body.dataset.tab = n; $$("nav.tabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === n))); $$("section.view").forEach(v => v.hidden = v.id !== "v-" + n);
  $$("#mnavList [data-tab]").forEach(x => { x.classList.toggle("active", x.dataset.tab === n); if (x.dataset.tab === n) x.setAttribute("aria-current", "page"); else x.removeAttribute("aria-current"); });
  const pt = $("#pageTitle"); if (pt) pt.textContent = ({ dash: "Dashboard", catat: "Catat", riwayat: "Riwayat", ruangan: "Ruangan", alat: "Alat", operator: "Operator", ttd: "Tanda tangan", log: "Log aktivitas" })[n] || "";
  if (n === "dash" && !wasDash) dashIntro(); if (n === "dash") renderDash(); if (n === "operator") renderOperators(); if (n === "log") renderLog(); if (n === "alat" && S.canEdit && $("#aipBox")) aipRender(true); } // status AI pemeriksa selalu terbaru saat halaman Alat dibuka
$$("nav.tabs button").forEach(b => b.addEventListener("click", () => { showTab(b.dataset.tab); if (b.dataset.tab === "alat") renderStorage(); }));
document.addEventListener("click", e => { const g = e.target.closest("[data-go]"); if (g) showTab(g.dataset.go); });
const entriesOf = map => Object.values(map).flatMap(d => Array.isArray(d.entries) ? d.entries : []);
function todayByRoom() { const t = today(), out = {}; entriesOf(S.cur).filter(e => (e.waktu || "").startsWith(t)).forEach(e => (out[e.roomId] = out[e.roomId] || []).push(e)); Object.values(out).forEach(a => a.sort((x, y) => x.waktu.localeCompare(y.waktu))); return out; }
const room = () => S.rooms.find(r => r.id === S.roomId) || null;
const hasDp = r => !!r && r.hasDp !== false && deptGauge();
// Standar & batas sesuai CRS-F01 (Alert/Action Limit dari tabel Parameter)
const STANDARDS = [
  { id: "pharma", name: "Prod. Pharma, Prod. Non Pharma, R.Sampling, Ruang Mikro", tLo: 20, tHi: 27, tAlert: 26, tAct: 27, rhOn: true, rhAlert: 69, rhAct: 70, hasDp: true, dpAlert: 6, dpAct: 5 },
  { id: "kemas", name: "Kemas Pharma & Non Pharma", tLo: 20, tHi: 28, tAlert: 27, tAct: 28, rhOn: false, hasDp: false },
  { id: "lab", name: "Lab QC dan RnD", tLo: 20, tHi: 28, tAlert: 27, tAct: 28, rhOn: false, hasDp: false },
  { id: "kos", name: "Prod. Kosmetik 2 (Powder) dan Kosmetik 3", tLo: 25, tHi: 30, tAlert: 29, tAct: 30, rhOn: true, rhAlert: 69, rhAct: 70, hasDp: true, dpAlert: 6, dpAct: 5 },
  { id: "kosbayi", name: "Prod. Kosmetik 2/3 sediaan bayi & sekitar mata (**)", tLo: 20, tHi: 27, tAlert: 26, tAct: 27, rhOn: true, rhAlert: 69, rhAct: 70, hasDp: true, dpAlert: 6, dpAct: 5 },
  { id: "kemaskos", name: "Prod. Kemas Kosmetik 2 dan Kosmetik 3", tLo: 25, tHi: 30, tAlert: 29, tAct: 30, rhOn: false, hasDp: false },
  { id: "sabun", name: "Pro. Kosmetik 2 (Sabun)", tLo: 25, tHi: 30, tAlert: 29, tAct: 30, rhOn: false, hasDp: false },
  { id: "kulkas", name: "Refrigerator (Suhu Dingin)", tLo: 2, tHi: 8, tAlert: null, tAct: null, rhOn: false, hasDp: false },
  { id: "freezer", name: "Refrigerator (Freezer)", tLo: null, tHi: -1, tAlert: null, tAct: null, rhOn: false, hasDp: false },
  { id: "gudang", name: "Gudang & Retained Sample Suhu Kamar", tLo: null, tHi: 30, tAlert: 29, tAct: 30, rhOn: false, hasDp: false },
  { id: "gudangac", name: "Gudang AC & Retained Sample AC", tLo: null, tHi: 25, tAlert: 24, tAct: 25, rhOn: false, rhAlert: 69, rhAct: 70, hasDp: false },
  { id: "lain", name: "Lainnya (atur manual)" }
];
const LIMKEYS = ["tLo", "tHi", "tAlert", "tAct", "rhAlert", "rhAct", "dpAlert", "dpAct"];
const lim = r => ({ tLo: r?.tLo ?? r?.tMin ?? null, tHi: r?.tHi ?? r?.tMax ?? null, tAlert: r?.tAlert ?? null, tAct: r?.tAct ?? null, rhOn: r?.rhOn ?? true, rhAlert: r?.rhAlert ?? null, rhAct: r?.rhAct ?? r?.rhMax ?? null, dpAlert: r?.dpAlert ?? null, dpAct: r?.dpAct ?? r?.dpMin ?? null });
const LVRANK = { ok: 0, alert: 1, action: 2 };
function levels(r, v) {
  const L = lim(r), o = {};
  if (v.suhu != null) o.suhu = (L.tLo != null && v.suhu < L.tLo) || (L.tHi != null && v.suhu > L.tHi) || (L.tAct != null && v.suhu >= L.tAct) ? "action" : L.tAlert != null && v.suhu >= L.tAlert ? "alert" : "ok";
  if (L.rhOn && v.rh != null) o.rh = L.rhAct != null && v.rh >= L.rhAct ? "action" : L.rhAlert != null && v.rh >= L.rhAlert ? "alert" : "ok";
  if (hasDp(r) && v.dpClosed != null) o.dpClosed = L.dpAct != null && v.dpClosed <= L.dpAct ? "action" : L.dpAlert != null && v.dpClosed <= L.dpAlert ? "alert" : "ok";
  return o;
}
const worst = o => Object.values(o).reduce((a, b) => LVRANK[b] > LVRANK[a] ? b : a, "ok");
const roomLabel = r => (r.noRuang ? r.noRuang + " · " : "") + r.name;
const inWindow = t => { const hm = (t || "").slice(11, 16); return hm >= "11:00" && hm <= "14:00"; };
const intOr = v => v == null || v === "" ? "-" : String(Math.trunc(v));
const DEF_LIG = { id: "_deflig", kind: "lig", name: "Bawaan termometer kaca (belum dikalibrasi)", boxes: { skala: { x: .06, y: .46, w: .88, h: .07 } }, vMin: -20, vMax: 30, slant: 0, noRh: true };
const DEF_DIAL = { id: "_defdial", kind: "dial", name: "Bawaan thermohygro jarum (belum dikalibrasi)", step: 1, boxes: {},
  rh: { P: { x: .498, y: .556 }, A: { x: .209, y: .514 }, M: { x: .464, y: .366 }, B: { x: .792, y: .520 }, vA: 10, vM: 50, vB: 100, step: 1 },
  suhu: { P: { x: .494, y: .616 }, A: { x: .2, y: .658 }, M: { x: .547, y: .812 }, B: { x: .788, y: .666 }, vA: -20, vM: 20, vB: 50, step: 1 } };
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
const DEF_LED = { id: "_defled", kind: "led", name: "Controller LED (tanpa kalibrasi)", boxes: {}, slant: 0 }; // angka merah menyala dibaca langsung; tidak ada profil
const kindOf = p => (p && p.kind) || "thermo";
const roomKind = r => r?.tKind || kindOf(S.devices.thermo.find(p => p.id === r?.thermoId)); // ruangan lama: jenis disimpulkan dari profilnya
const thermoProf = r => { const k = roomKind(r); if (k === "led") return DEF_LED; const sel = S.devices.thermo.find(p => p.id === r?.thermoId && kindOf(p) === k);
  return sel || S.devices.thermo.find(p => kindOf(p) === k) || (k === "lig" ? DEF_LIG : k === "dial" ? DEF_DIAL : DEF_THERMO); }; // "Otomatis" mengikuti jenis alat ruangan // "Otomatis" mengikuti jenis alat; termometer kaca tanpa profil memakai bawaan
const gaugeProf = r => S.devices.gauge.find(p => p.id === r?.gaugeId) || S.devices.gauge[0] || null;

/* ================= room grid & form ================= */
/* ================= avatar operator di catatan (kehadiran) ================= */
S.thumbs = {};
const hueOf = str => { let h = 0; for (const c of String(str || "")) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % 360; };
function avChip(id, name, size, extra) {
  const t = (id && S.thumbs[id]) || (S.op && id && id === S.op.id ? S.myAvatar : null), nm = esc((name || "") + (extra ? " · " + extra : ""));
  return `<i class="avc" style="--s:${size || 22}px;--h:${hueOf(id || name)}" title="${nm}" role="img" aria-label="${nm}">${esc(initialsOf(name))}${b64ok(t) ? `<img alt="" src="data:image/jpeg;base64,${t}">` : ""}</i>`;
}
function avChipP(id, name, size, online) { return `<span class="avw" style="--s:${size}px">${avChip(id, name, size, online ? "online" : "")}${online ? '<b class="pdot" aria-hidden="true"></b>' : ""}</span>`; }
function recorders(list) { // operator berbeda dari catatan hari itu, yang terbaru dulu
  const seen = new Set(), out = [];
  for (let i = list.length - 1; i >= 0; i--) { const e = list[i], k = e.operatorId || e.operatorName; if (!k || seen.has(k)) continue; seen.add(k); out.push({ id: e.operatorId, name: e.operatorName || "" }); }
  return out;
}
function avStack(list, size) {
  const rs = recorders(list); if (!rs.length) return { html: "", n: 0, names: "" };
  const shown = rs.slice(0, 3), more = rs.length - shown.length;
  return { n: shown.length + (more ? 1 : 0), names: rs.map(x => x.name).join(", "), html: `<span class="avstack">${shown.map(x => avChip(x.id, x.name, size)).join("")}${more ? `<i class="avmore">+${more}</i>` : ""}</span>` };
}
function fillFormHead() {
  const r = room(); if (!r) return; const e = todayByRoom()[r.id];
  if (!e) { $("#fLast").textContent = "Belum dicatat hari ini"; return; }
  const last = e[e.length - 1], who = last.operatorName ? ` oleh <b>${esc(last.operatorName)}</b>` : "";
  $("#fLast").innerHTML = `<span class="fhead">${last.operatorName ? avChip(last.operatorId, last.operatorName, 22) : ""}<span>Hari ini sudah dicatat ${e.length}×, terakhir pukul ${hhmm(last.waktu)}${who}</span></span>`;
}
function renderGrid() {
  const byRoom = todayByRoom(), q = $("#roomSearch").value.trim().toLowerCase();
  const doneN = S.rooms.filter(r => byRoom[r.id]).length;
  $("#progNum").textContent = `${doneN}/${S.rooms.length}`;
  $("#progBar").style.width = S.rooms.length ? (doneN / S.rooms.length * 100) + "%" : "0";
  $("#noRooms").hidden = S.rooms.length > 0;
  if (S.db) $("#noRooms").innerHTML = isAdminAcct(S.op) ? 'Belum ada ruangan terdaftar. Tambahkan di tab <button class="btn link" data-go="ruangan">Ruangan</button>.' : "Belum ada ruangan terdaftar. Hubungi admin untuk menambahkannya.";
  const list = S.rooms.filter(r => (!q || roomLabel(r).toLowerCase().includes(q)) && (S.filter === "all" || (S.filter === "done") === !!byRoom[r.id]));
  $("#roomGrid").innerHTML = list.map(r => {
    const e = byRoom[r.id], last = e && e[e.length - 1];
    const st = last ? (last.type === "libur" ? "libur" : last.status === "oos" ? "action" : last.status) : null;
    const cls = !st ? "" : st === "action" ? "oos" : st === "alert" ? "alert" : st === "libur" ? "done libur" : "done";
    const sub = !last ? "Belum dicatat" : st === "libur" ? "Libur" : `${e.length}× · terakhir ${hhmm(last.waktu)}${st === "action" ? " · Action" : st === "alert" ? " · Alert" : ""}`;
    const av = e ? avStack(e, 22) : { html: "", n: 0, names: "" }, ttl = last && av.names ? ` title="${esc("Dicatat oleh " + av.names)}"` : "";
    return `<button class="rbtn ${cls}${av.n ? " hasav" : ""}" data-room="${esc(r.id)}" aria-pressed="${r.id === S.roomId}"${ttl}${av.n ? ` style="--n:${av.n}"` : ""}><b>${esc(roomLabel(r))}</b><span>${sub}</span>${av.html}</button>`;
  }).join("") || (S.rooms.length ? `<div class="empty">Tidak ada ruangan yang cocok.</div>` : "");
}
$("#roomSearch").addEventListener("input", renderGrid);
$$(".chip").forEach(c => c.addEventListener("click", () => { S.filter = c.dataset.filter; $$(".chip").forEach(x => x.setAttribute("aria-pressed", String(x === c))); renderGrid(); }));
$("#roomGrid").addEventListener("click", e => { const b = e.target.closest("[data-room]"); if (b) openRoom(b.dataset.room); });

function openRoom(id) {
  if (S.roomId !== id) clearForm();
  S.roomId = id; const r = room(); if (!r) return;
  $("#recForm").hidden = false; $("#fRoom").textContent = roomLabel(r);
  const e = todayByRoom()[id];
  fillFormHead();
  const dp = hasDp(r); { const tl = $("#t-thermo-lbl"), tp0 = thermoProf(r); if (tl) tl.textContent = tp0 && tp0.kind === "led" ? "Foto controller LED" : tp0 && tp0.kind === "lig" ? "Foto termometer kaca" : tp0 && tp0.kind === "dial" ? "Foto thermohygro jarum" : "Foto thermohygro"; try { renderShot("thermo"); } catch (e) {} } { const ro = $("#ro-rh"); if (ro) ro.style.display = lim(r).rhOn ? "" : "none"; }
  ["gOpen", "gClosed"].forEach(k => $("#shot-" + k).hidden = !dp); $("#shots").classList.toggle("one", !dp);
  ["dpOpen", "dpClosed"].forEach(k => $("#ro-" + k).hidden = !dp); $("#gauges").classList.toggle("four", dp); $("#gauges").classList.toggle("two", !dp);
  $$(".dpOnly").forEach(x => x.hidden = !dp);
  const notes = [];
  if (thermoProf(r) === DEF_THERMO) notes.push("Thermohygro belum dikalibrasi; posisi kotak baca memakai bawaan.");
  if (dp && !gaugeProf(r) && !(typeof aiOn === "function" && aiOn())) notes.push("Pengukur tekanan belum dikalibrasi, jadi nilainya belum bisa dibaca otomatis.");
  $("#calNotice").innerHTML = notes.length ? `<div class="notice warn">${notes.map(esc).join(" ")} ${isAdminAcct(S.op) ? 'Kalibrasi di tab <button class="btn link" data-go="alat">Alat</button>.' : "Hubungi admin untuk melakukan kalibrasi."}</div>` : "";
  renderGrid(); renderVals(); evaluate();
  $("#recForm").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
}
$("#closeForm").addEventListener("click", () => { clearForm(); S.roomId = null; $("#recForm").hidden = true; renderGrid(); window.scrollTo({ top: 0 }); });

const CAMSVG = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>`;
const phLbl = k => { if (k === "thermo") { const r = room(), tp = r ? thermoProf(r) : null; if (tp && tp.kind === "dial") return tp.noRh || lim(r).rhOn === false ? ["Foto thermohygro jarum", "Suhu terbaca dari jarum"] : ["Foto thermohygro jarum", "Suhu & RH terbaca dari kedua jarum"]; if (tp && tp.kind === "lig") return ["Foto termometer kaca", "Suhu terbaca otomatis dari ujung garis merah"]; if (tp && tp.kind === "led") return ["Foto controller LED", lim(r).rhOn === false ? "Angka merah suhu terbaca otomatis" : "Angka merah suhu & RH terbaca otomatis"]; if (r && (lim(r).rhOn === false || (tp && tp.noRh))) return ["Foto thermohygrometer", "Suhu IN terbaca otomatis"]; } return PH[k]; }; // label mengikuti jenis alat ruangan
const PH = { thermo: ["Foto thermohygrometer", "Suhu IN &amp; RH terbaca otomatis"], gOpen: ["Magnehelic · pintu TERBUKA", "Buka pintu, lalu foto magnehelic"], gClosed: ["Magnehelic · pintu TERTUTUP", "Tutup pintu, tunggu jarum stabil, lalu foto"] };
const PHOTO_LBL = { thermo: "Thermohygrometer", gOpen: "Magnehelic pintu terbuka", gClosed: "Magnehelic pintu tertutup", door: "Bukti pintu", gauge: "Pengukur tekanan" };
const SLOTS_PH = ["thermo", "gOpen", "gClosed"];
function renderShot(k) {
  const box = $("#shot-" + k), p = S.photos[k];
  box.classList.toggle("has", !!p);
  box.innerHTML = p
    ? `<img src="${p.url}" alt="${PHOTO_LBL[k]}"><div class="meta"><span>${esc(PHOTO_LBL[k])} · ${fmtTime(p.time)}</span><button class="btn link" data-cam="${k}">Foto ulang</button></div>`
    : `<button class="ph" data-cam="${k}">${CAMSVG}<b>${phLbl(k)[0]}</b><span class="muted small">${phLbl(k)[1]}</span></button>`;
  $("#t-" + k).textContent = p ? fmtTime(p.time) : "–";
}
$("#shots").addEventListener("click", e => { const b = e.target.closest("[data-cam]"); if (!b) return; const r = room(), k = b.dataset.cam;
  if (k === "thermo") openCam("thermo", { prof: clone(thermoProf(r)) });
  else openCam("gauge", { prof: gaugeProf(r) ? clone(gaugeProf(r)) : null, slot: k }); });

function renderVals() {
  ["suhu", "rh", "dpOpen", "dpClosed"].forEach(k => {
    const v = S.vals[k];
    setRoll($("#v-" + k), v ? String(Math.trunc(v.v)) : "--");
    const m = $("#m-" + k);
    m.textContent = v ? MLBL[v.m] + (v.m === "otomatis" ? ` · keyakinan ${confWord(v.c)}` : "") : "Menunggu foto";
    m.className = "m " + (v ? v.m : "");
  });
}

