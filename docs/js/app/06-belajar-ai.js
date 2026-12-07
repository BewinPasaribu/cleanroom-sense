/* CleanRoom Sense — AI belajar dari koreksi operator
   Bagian 6 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ================= learning store ================= */
/* ===== mesin baca tanpa kalibrasi (Magnehelic, thermohygro jarum, termometer kaca): belajar dari koreksi operator =====
   Per alat fisik (ruangan) dan per jenis bacaan. Contoh = (angka mesin baca, angka akhir yang disimpan operator).
   1) Koreksi selisih tetap: hanya dipakai bila uji tinggal-satu-keluar membuktikan selisih rata-rata turun nyata.
   2) Hati-hati: bila mesin sering salah padahal "yakin", AI tidak lagi menawarkan angka tanpa dipastikan operator.
   Mesin bacanya sendiri (model PaddleOCR) tidak pernah diubah. */
const AIK = {
  g:  { label: "Tekanan · Magnehelic", unit: "Pa", int: false, out: 6, tol: 1.5, gain: 0.3, shift: 5, span: 10, min: 0, max: 60 },
  dt: { label: "Suhu · thermohygro jarum", unit: "°C", int: true, out: 4, tol: 1, gain: 0.15, shift: 3, span: 8 },
  dr: { label: "RH · thermohygro jarum", unit: "%", int: true, out: 10, tol: 3, gain: 0.3, shift: 8, span: 20, min: 0, max: 100 },
  kt: { label: "Suhu · termometer kaca", unit: "°C", int: true, out: 4, tol: 1, gain: 0.15, shift: 3, span: 8 }
};
const AIK_MIN = 10, AIK_WIN = 40;
const aikId = (ch, roomId, dept) => `ai${ch}_${dept || curDept()}_${roomId}`;
const aikMed = a => { const s = [...a].sort((x, y) => x - y), n = s.length; return n ? (n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : 0; };
const aikQ = (P, x) => P.int ? Math.round(x) : x;
function aikFit(ex, P) { // garis kokoh (Theil–Sen); kemiringan hanya bila rentang nilainya cukup lebar, selain itu koreksi selisih tetap
  const vs = ex.map(e => e.v); let b = 1;
  if (ex.length >= 12 && Math.max(...vs) - Math.min(...vs) >= P.span) { const sl = []; for (let i = 0; i < ex.length; i++) for (let j = i + 1; j < ex.length; j++) if (Math.abs(ex[j].v - ex[i].v) > 1e-6) sl.push((ex[j].t - ex[i].t) / (ex[j].v - ex[i].v)); if (sl.length) b = Math.min(1.15, Math.max(0.85, aikMed(sl))); }
  return { a: aikMed(ex.map(e => e.t - b * e.v)), b };
}
function aikEval(raw, P) { // raw: [{v, t, s, at}] → keputusan yang dapat diperiksa
  // contoh yang angkanya sudah dikoreksi lalu diterima begitu saja (k = 1) bukan bukti mandiri: tidak dipakai menilai koreksi (cegah AI membenarkan dirinya sendiri)
  const r2 = x => Math.round(x * 100) / 100, all = raw.filter(e => !e.k).sort((x, y) => (x.at || 0) - (y.at || 0));
  const out = { nAll: raw.length, a: 0, b: 1, shift: 0, useModel: false };
  const ex = all.filter(e => Math.abs(e.t - e.v) <= P.out).slice(-AIK_WIN); out.n = ex.length; // salah deteksi besar tidak dipakai untuk koreksi
  if (ex.length >= AIK_MIN) {
    let eRaw = 0, eCor = 0;
    for (let i = 0; i < ex.length; i++) { const f = aikFit(ex.filter((_, j) => j !== i), P); eRaw += Math.abs(aikQ(P, ex[i].v) - ex[i].t); eCor += Math.abs(aikQ(P, f.a + f.b * ex[i].v) - ex[i].t); }
    const f = aikFit(ex, P), mid = aikMed(ex.map(e => e.v)), shift = f.a + (f.b - 1) * mid, maeRaw = eRaw / ex.length, maeCor = eCor / ex.length;
    Object.assign(out, { a: r2(f.a), b: Math.round(f.b * 1000) / 1000, shift: r2(shift), maeRaw: r2(maeRaw), maeCor: r2(maeCor),
      useModel: maeCor <= maeRaw - P.gain && maeCor <= 0.85 * maeRaw && Math.abs(shift) <= P.shift });
  }
  // hati-hati: dinilai SETELAH koreksi; selisih tetap yang sudah dikoreksi tidak dihitung salah
  const pred = v => { let o = out.useModel ? Math.max(v - P.shift, Math.min(v + P.shift, out.a + out.b * v)) : v; if (P.min != null) o = Math.max(P.min, Math.min(P.max, o)); return aikQ(P, o); };
  const sure = all.filter(e => e.s).slice(-20), salah = sure.filter(e => Math.abs(pred(e.v) - e.t) > P.tol).length;
  return { ...out, nSure: sure.length, salah: sure.length ? r2(salah / sure.length) : 0, caution: sure.length >= AIK_MIN && salah / sure.length >= 0.2 };
}
function aikModel(ch, roomId) { const m = S.models[aikId(ch, roomId)]; return m && m.kind === "aikor" ? m : null; }
function aikApply(ch, v, sure) { // dipakai saat foto dibaca: koreksi (bila aktif) dan sikap hati-hati
  const r = room(), P = AIK[ch]; if (v == null || !r || !P) return { v, sure, kor: null, hati: false };
  const m = aikModel(ch, r.id); if (!m || m.off) return { v, sure, kor: null, hati: false };
  let o = v, kor = null;
  if (m.useModel && typeof m.a === "number" && typeof m.b === "number") { o = Math.max(v - P.shift, Math.min(v + P.shift, m.a + m.b * v)); if (P.min != null) o = Math.max(P.min, Math.min(P.max, o)); kor = Math.round((o - v) * 100) / 100; }
  return { v: o, sure: sure && !m.caution, kor, hati: !!m.caution, n: m.n };
}
const aikNote = (kor, unit, n) => kor != null && Math.abs(kor) >= 0.05 ? `Angka sudah disesuaikan ${kor > 0 ? "+" : "−"}${String(Math.abs(Math.round(kor * 10) / 10)).replace(".", ",")} ${unit} mengikuti koreksi operator sebelumnya untuk alat ini (${n} catatan). ` : "";
async function learnAI(ch, roomId, v, t, s, k) { // k = 1: operator menerima angka yang SUDAH dikoreksi tanpa mengubahnya
  const P = AIK[ch]; if (!S.db || !P || typeof v !== "number" || typeof t !== "number" || !isFinite(v) || !isFinite(t)) return;
  const id = aikId(ch, roomId), slot = Math.floor(Math.random() * SLOTS);
  await appendCapped(S.db.doc(`train/${id}_${slot}`), { profId: id }, { d: [{ v: Math.round(v * 100) / 100, t, s: s ? 1 : 0, k: k ? 1 : 0, at: Date.now() }], t: new Date().toISOString() }, PER_SLOT);
  return trainAI(ch, roomId);
}
async function trainAI(ch, roomId) {
  const P = AIK[ch], id = aikId(ch, roomId), raw = (await loadThExamples(id)).filter(e => typeof e.v === "number" && typeof e.t === "number");
  const res = aikEval(raw, P), pm = S.models[id] && S.models[id].kind === "aikor" ? S.models[id] : null, rm = S.rooms.find(x => x.id === roomId), label = `${rm ? roomLabel(rm) : roomId} · ${P.label}`;
  const m = { kind: "aikor", ch, room: roomId, dept: curDept(), ...res, off: !!(pm && pm.off), trainedAt: new Date().toISOString() };
  await S.db.doc("models/" + id).set(m); S.models[id] = cleanModel(m);
  if ((pm ? !!pm.useModel : false) !== res.useModel) audit("model.update", { k: "model", id, label }, { aktif: [pm ? !!pm.useModel : null, res.useModel], contoh: res.n, selisihMesin: res.maeRaw ?? null, selisihKoreksi: res.maeCor ?? null, koreksi: res.shift, otomatis: true });
  if ((pm ? !!pm.caution : false) !== res.caution) audit("model.update", { k: "model", id, label }, { hatiHati: [pm ? !!pm.caution : null, res.caution], contoh: res.nSure, salahSaatYakin: res.salah, otomatis: true });
  return res;
}
const SLOTS = 40, PER_SLOT = 8;
async function appendCapped(ref, base, item, cap) {
  const holder = S.uid || "anon-" + uid8();
  for (let i = 0; i < 6; i++) {
    const got = await ref.acquire({ holder, ttlMs: 15000 });
    if (!got.acquired) { await new Promise(r => setTimeout(r, 500 + Math.random() * 800)); continue; }
    const snap = await ref.get(), d = snap.exists ? snap.data() : {};
    const ex = (Array.isArray(d.ex) ? d.ex : []).concat([item]).slice(-cap);
    while (ex.length > 1 && JSON.stringify(ex).length > 230000) ex.shift(); // jaga di bawah batas ukuran dokumen agar penulisan tidak gagal diam-diam
    await ref.set({ ...base, ex }); return;
  }
}
/* koreksi belajar generik (thermohygro jarum: dlS = suhu, dlR = RH) */
function ridgeModelFor(pref, p) { const m = p && S.models[pref + "_" + p.id]; return m && m.kind === "ridge" && m.useModel && !p.modelOff && Array.isArray(m.w) ? m : null; }
const dialModels = p => ({ s: ridgeModelFor("dlS", p), r: ridgeModelFor("dlR", p) });
async function learnRidge(pref, p, L, final) {
  if (!S.db || !p || !L || !Array.isArray(L.f) || L.det == null || final == null) return; const id = pref + "_" + p.id, slot = Math.floor(Math.random() * SLOTS);
  await appendCapped(S.db.doc(`train/${id}_${slot}`), { profId: id }, { d: [{ f: L.f, det: Math.round(L.det * 100) / 100, y: final }], t: new Date().toISOString() }, PER_SLOT);
  const md = S.models[id]; S.newSince = S.newSince || {}; S.newSince[id] = (S.newSince[id] || 0) + 1;
  if (!md || Date.now() - new Date(md.trainedAt).getTime() > 6 * 3600e3 || S.newSince[id] >= 10) { S.newSince[id] = 0; trainRidge(pref, p, true).catch(() => {}); }
}
async function trainRidge(pref, p, silent) {
  if (!S.db || S.trainingTh) return; S.trainingTh = true;
  try { const id = pref + "_" + p.id, data = (await loadThExamples(id)).filter(e => Array.isArray(e.f) && e.f.length === LGB && typeof e.det === "number" && typeof e.y === "number").slice(-600);
    if (data.length < 12) { if (!silent) toast(`Butuh minimal 12 catatan, baru ada ${data.length}`); return; }
    const r = cvLIG(data, 4), w = ridgeFit(data), use = ligWins(r, data.length), pm = S.models[id], rd = v => Math.round(v * 100) / 100;
    await S.db.doc("models/" + id).set({ kind: "ridge", w, n: data.length, mae: rd(r.mae), maeDasar: rd(r.maeK), cv: 4, useModel: use, trainedAt: new Date().toISOString() });
    if (!pm || pm.useModel !== use) audit("model.update", { k: "model", id, label: p.name }, { aktif: [pm ? pm.useModel : null, use], contoh: data.length, selisih: rd(r.mae), dasar: rd(r.maeK), otomatis: true });
    if (!silent) toast(use ? "Koreksi diperbarui dan aktif" : "Model dilatih, tetapi belum terbukti lebih akurat dari metode dasar");
  } catch (e) { if (!silent) toast("Gagal melatih model"); } finally { S.trainingTh = false; renderDevices(); }
}
/* termometer kaca: koreksi belajar per alat dari nilai final operator */
function ligModelFor(p) { const m = p && S.models["lig_" + p.id]; return m && m.kind === "lig" && m.useModel && !p.modelOff && Array.isArray(m.w) ? m : null; }
async function learnLIG(p, L, final) {
  if (!S.db || !p || !L || !Array.isArray(L.f) || L.det == null || final == null) return; const id = "lig_" + p.id, slot = Math.floor(Math.random() * SLOTS);
  await appendCapped(S.db.doc(`train/${id}_${slot}`), { profId: id }, { d: [{ f: L.f, det: Math.round(L.det * 100) / 100, y: final }], t: new Date().toISOString() }, PER_SLOT);
  const md = S.models[id]; S.newSince = S.newSince || {}; S.newSince[id] = (S.newSince[id] || 0) + 1;
  if (!md || Date.now() - new Date(md.trainedAt).getTime() > 6 * 3600e3 || S.newSince[id] >= 10) { S.newSince[id] = 0; trainLIG(p, true).catch(() => {}); }
}
async function trainLIG(p, silent) {
  if (!S.db || S.trainingTh) return; S.trainingTh = true; if (!silent) { toast("Melatih koreksi termometer kaca…"); renderDevices(); }
  try { const id = "lig_" + p.id, data = (await loadThExamples(id)).filter(e => Array.isArray(e.f) && e.f.length === LGB && typeof e.det === "number" && typeof e.y === "number").slice(-600);
    if (data.length < 12) { if (!silent) toast(`Butuh minimal 12 catatan, baru ada ${data.length}`); return; }
    const r = cvLIG(data, 4), w = ridgeFit(data), use = ligWins(r, data.length), pm = S.models[id], rd = v => Math.round(v * 100) / 100;
    await S.db.doc("models/" + id).set({ kind: "lig", w, n: data.length, mae: rd(r.mae), maeDasar: rd(r.maeK), cv: 4, useModel: use, trainedAt: new Date().toISOString() });
    if (!pm || pm.useModel !== use) audit("model.update", { k: "model", id, label: p.name }, { aktif: [pm ? pm.useModel : null, use], contoh: data.length, selisih: rd(r.mae), dasar: rd(r.maeK), otomatis: true });
    if (!silent) toast(use ? "Koreksi termometer kaca diperbarui dan aktif" : "Model dilatih, tetapi belum terbukti lebih akurat dari metode dasar");
  } catch (e) { if (!silent) toast("Gagal melatih model"); } finally { S.trainingTh = false; renderDevices(); }
}
/* model belajar thermohygro: contoh = ciri tiap digit + angka final yang disetujui operator, per profil alat */
function thModelFor(p) { const m = p && S.models["th_" + p.id]; return m && m.kind === "thermo" && m.useModel && !p.modelOff && Array.isArray(m.W) && m.W.length === 10 ? m : null; }
async function loadThExamples(id) { const snap = await S.db.collection("train").where("profId", "==", id).limit(SLOTS).get(); return snap.docs.flatMap(d => (d.data().ex || []).flatMap(e => e.d || [])); }
async function learnThermo(p, TH, v) {
  if (!S.db || !p || !TH) return; const ex = [];
  for (const k of ["suhu", "rh"]) { const t = TH[k], val = v[k]; if (!t || val == null || !Array.isArray(t.feats)) continue; const sd = String(Math.abs(Math.trunc(val))); if (t.nInt !== sd.length) continue; // jumlah digit harus cocok agar label tidak salah pasang
    for (let i = 0; i < sd.length; i++) if (Array.isArray(t.feats[i]) && t.feats[i].length === THF) ex.push({ f: t.feats[i], y: +sd[i], r: t.rules[i] }); }
  if (!ex.length) return; const id = "th_" + p.id, slot = Math.floor(Math.random() * SLOTS);
  await appendCapped(S.db.doc(`train/${id}_${slot}`), { profId: id }, { d: ex, t: new Date().toISOString() }, PER_SLOT);
  const md = S.models[id]; S.newSince = S.newSince || {}; S.newSince[id] = (S.newSince[id] || 0) + 1;
  if (!md || Date.now() - new Date(md.trainedAt).getTime() > 6 * 3600e3 || S.newSince[id] >= 30) { S.newSince[id] = 0; trainThermo(p, true).catch(() => {}); }
}
async function trainThermo(p, silent) {
  if (p && p.kind === "lig") return trainLIG(p, silent);
  if (p && p.kind === "dial") { await trainRidge("dlS", p, silent); return trainRidge("dlR", p, true); }
  if (!S.db || S.trainingTh) return; S.trainingTh = true; if (!silent) { toast("Melatih model thermohygro…"); renderDevices(); }
  try {
    const id = "th_" + p.id, data = (await loadThExamples(id)).filter(e => Array.isArray(e.f) && e.f.length === THF && e.y >= 0 && e.y <= 9).slice(-1200);
    if (data.length < 60) { if (!silent) toast(`Butuh minimal 60 contoh angka, baru ada ${data.length}`); return; }
    const r = await cvTH(data, 4), full = await trainTH(data), use = thWins(r, data.length), pm = S.models[id], rd = v => Math.round(v * 1000) / 1000;
    await S.db.doc("models/" + id).set({ kind: "thermo", feat: "g4x7s7a1", W: full.W, n: data.length, akurasi: rd(r.accM), akurasiDasar: rd(r.accR), cv: 4, useModel: use, trainedAt: new Date().toISOString() });
    if (!pm || pm.useModel !== use) audit("model.update", { k: "model", id, label: p.name }, { aktif: [pm ? pm.useModel : null, use], contoh: data.length, akurasi: rd(r.accM), dasar: rd(r.accR), otomatis: true });
    if (!silent) toast(use ? "Model thermohygro diperbarui dan aktif" : "Model dilatih, tetapi belum terbukti lebih akurat dari metode dasar");
  } catch (e) { if (!silent) toast("Gagal melatih model"); }
  finally { S.trainingTh = false; renderDevices(); }
}
async function learnFrom(profId, U, value, metode) {
  const p = S.devices.gauge.find(x => x.id === profId); if (!p || p.learnLocked || value == null || !S.db || value < p.minVal || value > p.maxVal) return;
  const slot = Math.floor(Math.random() * SLOTS);
  const lab = labelIdx(U.ticksW ? { ...p, ticks: U.ticksW } : p, U, value);
  await appendCapped(S.db.doc(`train/${profId}_${slot}`), { profId }, { u: toB64(U.u), nA: U.nA, sw: U.sweepDeg, lab, tw: U.ticksW ? U.ticksW.map(x => Math.round(x * 1e5) / 1e5) : null, v: value, mt: metode || "", ri: p.rIn ?? 0.5, t: new Date().toISOString() }, PER_SLOT);
  const md = S.models[profId]; S.newSince = S.newSince || {}; S.newSince[profId] = (S.newSince[profId] || 0) + 1;
  if (!md || Date.now() - new Date(md.trainedAt).getTime() > 6 * 3600e3 || S.newSince[profId] >= 30) { S.newSince[profId] = 0; trainModel(p, true).catch(() => {}); } // latih ulang tiap 6 jam atau tiap 30 contoh baru
}
async function loadExamples(profId) {
  const snap = await S.db.collection("train").where("profId", "==", profId).limit(SLOTS).get();
  return snap.docs.flatMap(d => (d.data().ex || []).filter(e => e.u).map(e => ({ u: fromB64(e.u), nA: e.nA, sweepDeg: e.sw, v: e.v, lab: e.lab, tw: e.tw, mt: e.mt || "", ri: e.ri ?? 0.5 }))).filter(e => e.u.length === e.nA * J);
}
// validasi silang K-lipat: model dinilai pada contoh yang TIDAK dipakai melatihnya, dibandingkan dengan metode dasar pada contoh yang sama
async function cvCompare(data, p, K) {
  const rng = mulberry32(11), sh = data.slice(); for (let i = sh.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [sh[i], sh[j]] = [sh[j], sh[i]]; }
  const folds = Array.from({ length: K }, () => []); sh.forEach((e, i) => folds[i % K].push(e)); const step = p.step || 1; let eM = 0, eB = 0, tM = 0, tB = 0, n = 0;
  for (let k = 0; k < K; k++) { const m = await trainLR(folds.flatMap((f, j) => j === k ? [] : f));
    for (const ex of folds[k]) { const a = Math.abs(exValue(ex, m, p) - ex.v), c = Math.abs(exValue(ex, null, p) - ex.v); eM += a; eB += c; tM += a <= step ? 1 : 0; tB += c <= step ? 1 : 0; n++; } }
  return { mae: eM / n, maeK: eB / n, tol: tM / n, tolK: tB / n, n };
}
// model hanya dipakai bila terbukti lebih baik: MAE minimal 8% lebih kecil (20% bila contoh masih sedikit), atau sama baiknya tetapi lebih sering tepat
function modelWins(r, n, step) { if (r.maeK <= 0.25 * step) return r.mae < r.maeK; const need = n < 30 ? 0.8 : 0.92; return r.mae <= r.maeK * need || (r.mae <= r.maeK && r.tol >= r.tolK + 0.03); }
async function trainModel(p, silent) {
  if (!S.db || S.training || p.learnLocked) return; S.training = true; if (!silent) { toast("Melatih model…"); renderDevices(); }
  try {
    let exs = (await loadExamples(p.id)).filter(e => e.ri === (p.rIn ?? 0.5)).slice(-MAX_EXAMPLES); // hanya contoh dengan cincin pencarian jarum yang sama
    if (exs.length < 20) { if (!silent) toast(`Butuh minimal 20 contoh, baru ada ${exs.length}`); return; }
    const data = exs.map(e => ({ ...e, lab: e.lab ?? labelIdx(p, e, e.v) })).filter(e => e.lab >= 0 && e.lab < e.nA);
    const r = await cvCompare(data, p, 4), full = await trainLR(data), use = modelWins(r, data.length, p.step || 1), rd = (v, k) => Math.round(v * k) / k;
    const pm = S.models[p.id];
    await S.db.doc("models/" + p.id).set({ ...full, rIn: p.rIn ?? 0.5, n: data.length, mae: rd(r.mae, 100), maeKlasik: rd(r.maeK, 100), tol: rd(r.tol, 1000), tolKlasik: rd(r.tolK, 1000), cv: 4, useModel: use, trainedAt: new Date().toISOString() });
    if (!pm || pm.useModel !== use) audit("model.update", { k: "model", id: p.id, label: p.name }, { aktif: [pm ? pm.useModel : null, use], contoh: data.length, selisih: rd(r.mae, 100), dasar: rd(r.maeK, 100), otomatis: true });
    if (!silent) toast(use ? "Model diperbarui dan aktif" : "Model dilatih, tetapi belum terbukti lebih akurat dari metode dasar");
  } catch (e) { if (!silent) toast("Gagal melatih model"); }
  finally { S.training = false; renderDevices(); }
}

async function renderStorage() {
  const el = $("#storageBox"); if (!S.assets) { el.hidden = true; return; }
  try {
    const { usage: u } = await S.assets.list(), mb = b => (b / 1048576).toFixed(b < 10 * 1048576 ? 1 : 0);
    const pct = u.maxBytes ? u.bytes / u.maxBytes * 100 : 0, avg = u.files ? u.bytes / u.files : STORE_TARGET, left = u.maxBytes ? Math.floor((u.maxBytes - u.bytes) / avg) : null;
    el.hidden = false; el.className = "notice" + (pct >= 95 ? " oos" : pct >= 80 ? " warn" : "");
    el.innerHTML = `<b>Penyimpanan foto:</b> ${mb(u.bytes)} MB dari ${mb(u.maxBytes)} MB (${pct.toFixed(0)}%) · ${u.files} foto, rata-rata ${Math.round(avg / 1024)} KB per foto${left != null ? ` · cukup untuk sekitar ${left.toLocaleString("id-ID")} foto lagi` : ""}${u.maxFiles ? ` (batas jumlah ${u.maxFiles.toLocaleString("id-ID")} foto)` : ""}.${u.diskBebas != null ? ` Sisa disk server ${(u.diskBebas / 1073741824).toFixed(1)} GB.` : ""}${pct >= 80 ? ` <b>Ruang foto hampir penuh — minta IT menambah kuota. Foto tidak boleh dihapus sebelum masa simpannya berakhir. Bila penuh, catatan baru tidak bisa disimpan.</b>` : ""}${u.simpan ? storageSimpanHtml(u.simpan, u.maxBytes) : ""}`;
    if (u.simpan && (u.simpan.cukup === false || (u.simpan.periksa && !u.simpan.periksa.ok)) && pct < 95) el.className = "notice warn";
  } catch (e) { el.hidden = true; }
}
/* masa simpan foto bukti (server perusahaan, sejak v149): minimal 5 tahun, tanpa penghapusan otomatis; kuota dibandingkan dengan
   kebutuhan selama masa simpan; hasil pemeriksaan keutuhan bulanan (sidik SHA-256 setiap foto) */
function storageSimpanHtml(s, maxBytes) {
  const gb = b => (b / 1073741824).toLocaleString("id-ID", { maximumFractionDigits: b < 10 * 1073741824 ? 1 : 0 }), bln = ym => ym ? `${BULAN[+ym.slice(4, 6) - 1]} ${ym.slice(0, 4)}` : "-";
  const tgl = iso => { const d = new Date(iso); return isNaN(d) ? "-" : d.toLocaleString("id-ID", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }); };
  const habis = s.tertua ? `${BULAN[+s.tertua.slice(4, 6) - 1]} ${+s.tertua.slice(0, 4) + s.tahun}` : null;
  let t = `<br><b>Masa simpan foto:</b> ${s.tahun} tahun (CPOB 2024 butir 10.11) · tidak ada penghapusan otomatis${s.tertua ? ` · foto tertua ${bln(s.tertua)}, masa simpannya berakhir ${habis}` : ""}.`;
  if (s.perBulan != null) t += s.cukup ? ` Kuota ${gb(maxBytes)} GB <b>cukup</b> untuk menyimpan foto ${s.tahun} tahun (perkiraan butuh ${gb(s.butuh)} GB dengan laju ${(s.perBulan / 1048576).toFixed(0)} MB per bulan).`
    : ` <b>Kuota ${gb(maxBytes)} GB tidak cukup untuk menyimpan foto ${s.tahun} tahun</b> (perkiraan butuh ${gb(s.butuh)} GB dengan laju ${(s.perBulan / 1048576).toFixed(0)} MB per bulan; penuh dalam ±${Math.max(0, s.sisaBulan)} bulan) — minta IT menambah kuota (kuotaFotoGB di konfig.json).`;
  else t += " Perkiraan kebutuhan ruang tampil setelah satu bulan penuh pemakaian.";
  if (s.periksaBerjalan != null) t += ` <b>Pemeriksaan keutuhan foto sedang berjalan</b> (${s.periksaBerjalan.toLocaleString("id-ID")} foto diperiksa).`;
  else if (s.periksa) t += s.periksa.ok ? ` <b>Keutuhan foto:</b> diperiksa ${tgl(s.periksa.selesai)}, ${s.periksa.diperiksa.toLocaleString("id-ID")} foto utuh (cocok dengan sidiknya).`
    : ` <b>Keutuhan foto: ${s.periksa.nHilang} foto hilang, ${s.periksa.nBerubah} foto berubah</b> (pemeriksaan ${tgl(s.periksa.selesai)}) — minta IT memulihkannya dari cadangan; rinciannya di tab Log.`;
  else if (s.jadwal) t += ` Keutuhan foto diperiksa otomatis setiap tanggal ${s.jadwal.tanggal} pukul ${String(s.jadwal.jam).padStart(2, "0")}.00.`;
  return t;
}
