/* CleanRoom Sense — kamera, zoom, pelurusan foto & pembacaan langsung
   Bagian 5 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ================= CAMERA + READER ================= */
const C = {};
const isOp = () => C.mode === "thermo" || C.mode === "gauge";
const isThermo = () => C.mode === "thermo" || C.mode === "cal-thermo";
function fitFrame() { const st = $("#stage").getBoundingClientRect(); let h = st.height, w = h * 3 / 4; if (w > st.width) { w = st.width; h = w * 4 / 3; } const f = $("#frame"); f.style.width = w + "px"; f.style.height = h + "px"; }
window.addEventListener("resize", () => { if (!$("#cam").hidden) fitFrame(); });
const setCtl = h => { $("#ctl").innerHTML = h; requestAnimationFrame(fitFrame); }; // isi panel berubah tinggi: ukuran foto disesuaikan agar tidak menutupi tulisan
if (window.ResizeObserver) new ResizeObserver(() => { if (!$("#cam").hidden) fitFrame(); }).observe($("#stage"));
const setMsg = m => { $("#camMsg").hidden = !m; $("#camMsg").textContent = m || ""; };

/* ===== mesin baca tanpa kalibrasi (Magnehelic): angka skala dibaca PaddleOCR (Apache-2.0) lewat ONNX Runtime (MIT), seluruhnya di perangkat.
   Aktif hanya bila berkasnya tersedia di samping aplikasi (folder ai/). Bila tidak ada/ gagal dimuat, alur lama tetap dipakai. ===== */
const AI = { st: (window.GS_AI || window.GSAKUN) ? "idle" : "off", base: (window.GS_AI && window.GS_AI.base) || "ai/", E: null, p: null, mb: 0, files: [["det.onnx", 4.6], ["rec.onnx", 10.4], ["keys.txt", 0.03]] };
const aiOn = () => AI.st !== "off" && AI.st !== "fail";
function aiScript(src) { return new Promise((ok, no) => { const el = document.createElement("script"); el.src = src; el.onload = () => ok(); el.onerror = () => no(new Error("gagal memuat " + src)); document.head.appendChild(el); }); }
async function aiBytes(url, on) { const r = await fetch(url); if (!r.ok) throw new Error("gagal memuat " + url); if (!r.body || !r.body.getReader) return new Uint8Array(await r.arrayBuffer());
  const rd = r.body.getReader(), chunks = []; let n = 0; for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); n += value.length; on(n); }
  const out = new Uint8Array(n); let o = 0; for (const c of chunks) { out.set(c, o); o += c.length; } return out; }
function aiLoad() { if (AI.st === "off") return Promise.resolve(); if (AI.p) return AI.p; AI.st = "loading";
  AI.p = (async () => { const b = AI.base; if (!window.ort) await aiScript(b + "ort.min.js"); if (!window.GSOCR) await aiScript(b + "gsocr.js"); if (!window.GSLCD) await aiScript(b + "gslcd.js").catch(() => {}); // pembaca layar LCD (tidak ada di folder ai/ lama: alur lama tetap jalan)
    window.ort.env.wasm.wasmPaths = b; window.ort.env.wasm.numThreads = 1; window.ort.env.wasm.proxy = false;
    const got = AI.files.map(() => 0), bufs = []; for (let i = 0; i < AI.files.length; i++) bufs.push(await aiBytes(b + AI.files[i][0], n => { got[i] = n; AI.mb = got.reduce((x, y) => x + y, 0) / 1048576; const el = $("#aiProg"); if (el) el.textContent = AI.mb.toFixed(0); }));
    AI.E = await window.GSOCR.create(window.ort, { det: bufs[0], rec: bufs[1], dict: new TextDecoder().decode(bufs[2]), options: { executionProviders: ["wasm"] } }); AI.st = "ready";
  })().catch(e => { AI.st = "fail"; AI.err = String(e && e.message || e); });
  return AI.p; }
async function aiGauge() { // baca foto Magnehelic dengan mesin baru; hasilnya menggantikan bacaan cara lama
  if (!aiOn() || !C.raw || C.mode !== "gauge") return; const raw = C.raw; C.ai = { busy: true }; renderReview();
  try { await aiLoad(); if (AI.st !== "ready") throw new Error(AI.err || "mesin baca tidak tersedia");
    const r = await window.GSOCR.readGauge(AI.E, { w: raw.width, h: raw.height, d: raw.data });
    if (C.raw !== raw || C.mode !== "gauge" || C.phase !== "review") return; // foto sudah diganti / kamera ditutup
    const k = aikApply("g", r.ok ? r.value : null, r.sure); // koreksi hasil belajar alat ini (bila terbukti lebih tepat)
    C.ai = { r, v0: r.ok ? r.value : null, kor: k.kor, hati: k.hati, n: k.n }; if (!C.res || !C.res.tapped) { C.res = r.ok ? { value: roundStep(k.v, aiStep()), conf: k.sure ? Math.max(0.5, r.conf) : Math.min(0.3, r.conf), ai: true, aiAng: r.geom.ang } : null; C.lastRead = null; }
  } catch (e) { if (C.raw === raw) C.ai = { fail: true }; }
  if (C.raw === raw && C.mode === "gauge" && C.phase === "review" && !C.manual) { renderReview(); pbCheck().catch(() => {}); } } // sedang isi manual: jangan hapus ketikan
const aiStep = () => (C.prof && C.prof.step) || 1;
/* thermohygro jarum & termometer kaca: angka skala dibaca mesin baru, tanpa kalibrasi (nilai dibulatkan ke angka bulat seperti cara lama) */
const aiThermoKind = () => C.mode === "thermo" && C.prof && (C.prof.kind === "dial" || C.prof.kind === "lig") ? C.prof.kind : null;
async function aiThermo() {
  const kind = aiThermoKind(); if (!aiOn() || !C.raw || !kind) return; const raw = C.raw; C.ai = { busy: true, kind }; renderReview();
  try { await aiLoad(); if (AI.st !== "ready") throw new Error(AI.err || "mesin baca tidak tersedia");
    const img = { w: raw.width, h: raw.height, d: raw.data }, r = kind === "dial" ? await window.GSOCR.readDial(AI.E, img) : await window.GSOCR.readGlass(AI.E, img);
    if (C.raw !== raw || C.mode !== "thermo" || C.phase !== "review") return; // foto sudah diganti / kamera ditutup
    const mk = (v, sure) => ({ value: v, intValue: Math.round(v), text: (Math.round(v * 10) / 10).toFixed(1), conf: sure ? 0.9 : 0.2, intConf: sure ? 0.9 : 0.2, ai: true });
    const kS = !r.ok ? null : kind === "dial" ? (r.t ? aikApply("dt", r.t.value, r.t.sure) : null) : aikApply("kt", r.value, r.sure), kR = r.ok && kind === "dial" && r.rh ? aikApply("dr", r.rh.value, r.rh.sure) : null; // koreksi hasil belajar alat ini
    C.ai = { r, kind, kor: { suhu: kS && kS.kor, rh: kR && kR.kor }, hati: !!((kS && kS.hati) || (kR && kR.hati)), n: kS && kS.n };
    C.res = !r.ok ? { suhu: null, rh: null } : { suhu: kS ? mk(kS.v, kS.sure) : null, rh: kR ? mk(kR.v, kR.sure) : null };
  } catch (e) { if (C.raw === raw) C.ai = { fail: true }; }
  if (C.raw === raw && C.mode === "thermo" && C.phase === "review" && !C.manual) { renderReview(); pbCheck().catch(() => {}); } }
/* thermohygro digital (layar LCD): selain pola tujuh-segmen pada kotak profil, angka dibaca pembaca tulisan (PaddleOCR, model yang sama dengan
   Magnehelic) di kotak profil dengan beberapa geseran & skala kecil, dan bila perlu di seluruh foto (ai/gslcd.js). Foto yang jaraknya sedikit
   berbeda dari foto kalibrasi tetap terbaca. Angka hanya ditawarkan bila banyak potongan sepakat atau kedua cara memberi angka yang sama;
   paling tinggi tetap "keyakinan sedang" dan operator wajib mencocokkan dengan layar di foto. Bila mesin ini tidak tersedia, alur lama dipakai. */
const lcdProf = p => !!p && (!p.kind || p.kind === "thermo") && p.id !== DEF_THERMO.id && !!(p.boxes && p.boxes.suhu);
const aiLcdOn = () => aiOn() && C.mode === "thermo" && lcdProf(C.prof);
async function aiLcd() {
  if (!aiLcdOn() || !C.raw) return; const raw = C.raw, res7 = C.res || {}; C.ai = { busy: true, kind: "lcd" }; renderReview();
  try { await aiLoad(); if (AI.st !== "ready" || !window.GSLCD) throw new Error(AI.err || "pembaca layar tidak tersedia");
    const L0 = room() ? lim(room()) : {}, lo = L0.tLo != null ? Math.max(-50, L0.tLo - 15) : -50, hi = L0.tHi != null ? Math.min(70, L0.tHi + 15) : 70;
    const r = await window.GSLCD.read(AI.E, { width: raw.width, height: raw.height, data: raw.data }, { rh: rhNeed(), prof: C.prof, tRange: [L0.tLo != null ? L0.tLo - 5 : 10, L0.tHi != null ? L0.tHi + 10 : 45] }); // rentang wajar dari batas ruangan: suhu ruang ber-AC selalu 2 digit
    if (C.raw !== raw || C.mode !== "thermo" || C.phase !== "review") return; // foto sudah diganti / kamera ditutup
    const pick = (o, s7, mn, mx) => { const v7 = s7 && s7.intValue != null && !s7.outRange ? s7.intValue : null;
      if (o && o.value >= mn && o.value <= mx) { const sama = v7 === o.value, c = o.yakin === "sedang" || sama ? 0.69 : 0.3;
        return { value: o.dec != null ? Number(o.value + "." + o.dec) : o.value, intValue: o.value, text: o.text.replace(",", "."), conf: c, intConf: c, dibatasi: true, ocr: true, sama, v7 }; }
      return v7 != null ? { ...s7, conf: 0.3, intConf: 0.3, dibatasi: true, ocr: false } : null; }; // pembaca tulisan tidak menemukan angka: bacaan pola saja tidak ditawarkan
    C.ai = { kind: "lcd", lcd: { ok: r.ok, ms: r.ms } };
    C.res = { suhu: pick(r.temp, res7.suhu, lo, hi), rh: rhNeed() ? pick(r.rh, res7.rh, 0, 100) : null };
  } catch (e) { if (C.raw === raw) C.ai = { fail: true, kind: "lcd" }; }
  if (C.raw === raw && C.mode === "thermo" && C.phase === "review" && !C.manual) { renderReview(); pbCheck().catch(() => {}); } }
function aiThermoSvg() { const a = C.ai, r = a && a.r; if (!r || !r.ok || !C.raw) return ""; const W = C.raw.width, H = C.raw.height, X = p => p[0] / W * 300, Y = p => p[1] / H * 400; let s = "";
  if (a.kind === "dial") { for (const [o, col] of [[r.t, "#FACC15"], [r.rh, "#5EEAD4"]]) if (o && o.sure) s += `<line x1="${X(o.c)}" y1="${Y(o.c)}" x2="${X(o.tip)}" y2="${Y(o.tip)}" stroke="${col}" stroke-width="3" stroke-linecap="round" vector-effect="non-scaling-stroke"/>`; }
  else if (r.sure) { for (const m of r.geom.marks) s += `<circle cx="${X(m.p)}" cy="${Y(m.p)}" r="3" fill="none" stroke="#5EEAD4" stroke-width="1.5"/>`; s += `<circle cx="${X(r.geom.end)}" cy="${Y(r.geom.end)}" r="6" fill="none" stroke="#FACC15" stroke-width="2.5"/>`; }
  return s; }
const aiGeom = () => C.mode === "gauge" && C.ai && C.ai.r && C.ai.r.ok ? C.ai.r : null;
async function openCam(mode, opts) {
  motionStart(); if (mode === "gauge" || (mode === "thermo" && opts.prof && (opts.prof.kind === "dial" || opts.prof.kind === "lig" || lcdProf(opts.prof)))) aiLoad();
  Object.keys(C).forEach(k => delete C[k]);
  Object.assign(C, { mode, prof: opts.prof, slot: opts.slot || null, taps: [], adjusted: false, manual: false, res: null });
  if (mode === "cal-gauge") C.taps = [];
  $("#cam").hidden = false; document.body.style.overflow = "hidden";
  requestAnimationFrame(fitFrame);
  await startLive();
}
function stopStream() { if (C.stream) C.stream.getTracks().forEach(t => t.stop()); C.stream = null; clearInterval(C.timer); $("#camVideo").srcObject = null; $("#camVideo").style.transform = ""; C.dz = 1; C.zoom = 1; }
function closeCam(keep) { stopStream(); if (!keep && C.url) URL.revokeObjectURL(C.url); $("#cam").hidden = true; document.body.style.overflow = ""; }

function stampLines(d) {
  const r = room(), days = ["Minggu","Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"];
  return [`${days[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth()+1)}/${d.getFullYear()}  ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())} ${tzName()}`,
    `${r ? roomLabel(r) : ""} · ${C.mode === "thermo" ? (C.prof && C.prof.kind === "led" ? "Controller LED" : "Thermohygrometer") : `Magnehelic · PINTU ${C.slot === "gOpen" ? "TERBUKA" : "TERTUTUP"}`}`, S.myName ? `Operator: ${S.myName}` : ""].filter(Boolean);
}
function tick() { $("#camLive").innerHTML = stampLines(new Date()).map((l, i) => i ? esc(l) : `<b>${esc(l)}</b>`).join("<br>"); }

async function startLive() {
  C.phase = "live"; C.res = null;
  $("#camImg").hidden = true; $("#camVideo").hidden = false; $("#camLive").hidden = !isOp(); setMsg("");
  drawOverlay();
  const hint = C.mode === "gauge" ? `Pintu ${C.slot === "gOpen" ? "TERBUKA" : "TERTUTUP"}. Arahkan ke Magnehelic, boleh dari bawah pintu dengan zoom. Tidak perlu pas di tengah dan HP boleh tegak atau miring: dial dicari dan foto diluruskan otomatis. Usahakan angka skala terbaca jelas.` : C.mode === "thermo" && C.prof && C.prof.kind === "lig" ? (aiOn() ? "Arahkan ke termometer kaca sampai angka 10, 20, 30 dan ujung cairan merah terlihat utuh. HP boleh tegak atau miring." : "Arahkan ke termometer kaca sampai skala dan cairan merah terlihat jelas (HP boleh tegak atau miring). Tidak harus pas: setelah foto, titik ujung skala bisa digeser.") : C.mode === "thermo" && C.prof && C.prof.kind === "led" ? "Foto kedua controller sekaligus dari depan: kiri suhu, kanan RH. Hanya angka merah yang dibaca. Pakai zoom sampai angka merah cukup besar, dan hindari silau." : C.mode === "thermo" ? "Foto dari depan dan tegak. Pakai zoom (atau cubit layar) sampai angka pada layar alat memenuhi bingkai. Suhu baris IN dan RH dibaca otomatis." : C.mode === "gauge" ? "Paskan busur putus-putus ke garis skala: titik hijau di angka 0, titik merah di angka maksimum." : C.mode === "cal-thermo" ? "Foto layar thermohygro dari depan, tegak lurus." : "Foto gauge dari depan, tegak lurus, seluruh skala terlihat dan terang.";
  // kamera live diblokir di tampilan ini: langsung buka kamera perangkat (harus sinkron dari ketukan pengguna)
  if (S.liveBlocked || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) { S.liveBlocked = true; liveFallback(); $("#camFile").click(); return; }
  try {
    C.stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1920 } }, audio: false });
    $("#camVideo").srcObject = C.stream;
    setCtl(`<p class="hint" style="margin-top:0">${hint}</p><div class="camtools" id="camTools"></div><div class="btns"><button class="btn" data-act="cancel">Batal</button><button class="shutter" data-act="shoot" aria-label="Ambil foto"></button><span class="sp"></span></div>`);
    camToolsInit();
    if (isOp()) { tick(); C.timer = setInterval(tick, 1000); }
  } catch (e) { S.liveBlocked = true; liveFallback(); }
}
function liveFallback() {
  $("#camVideo").hidden = true; $("#camLive").hidden = true; $("#boxes").innerHTML = ""; $("#ov").innerHTML = "";
  const what = C.mode === "thermo" || C.mode === "cal-thermo" ? "thermohygro" : C.mode === "gauge" ? `magnehelic saat PINTU ${C.slot === "gOpen" ? "TERBUKA" : "TERTUTUP"}` : "gauge";
  setMsg(`Kamera HP akan terbuka. Foto ${what} dari depan dan tegak, alat di tengah dan memenuhi sebagian besar layar. Timestamp dicetak dan angka dibaca otomatis setelah foto diambil.`);
  setCtl(`<div class="btns"><button class="btn" data-act="cancel">Batal</button><button class="btn primary" data-act="native">Buka kamera</button></div>`);
}

function stamp(ctx, c, d) {
  const lines = stampLines(d), fam = '"SoraE","Sora",Arial,sans-serif'; let fs = Math.max(16, Math.round(c.width * 0.028));
  const widest = () => Math.max(...lines.map((t, i) => { ctx.font = `${i ? 500 : 600} ${fs}px ${fam}`; return ctx.measureText ? ctx.measureText(t).width : 0; }));
  for (let k = 0; k < 8 && fs > 11 && widest() > c.width - fs * 1.4; k++) fs = Math.max(11, Math.floor(fs * 0.92)); // baris panjang (nama ruang + operator) tidak boleh terpotong di tepi foto
  const lh = Math.round(fs * 1.35), py = Math.round(fs * 0.6), bh = lines.length * lh + py * 2;
  ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(0, c.height - bh, c.width, bh);
  ctx.fillStyle = "#fff"; ctx.textBaseline = "top";
  lines.forEach((t, i) => { ctx.font = `${i ? 500 : 600} ${fs}px ${fam}`; ctx.fillText(t, Math.round(fs * 0.7), c.height - bh + py + i * lh); });
}
async function capture(src, sw, sh, dz) {
  const a = 3 / 4; let cw = sw, ch = sh, x = 0, y = 0;
  if (sw / sh > a) { cw = sh * a; x = (sw - cw) / 2; } else { ch = sw / a; y = (sh - ch) / 2; }
  if (dz > 1) { x += cw * (1 - 1 / dz) / 2; y += ch * (1 - 1 / dz) / 2; cw /= dz; ch /= dz; } // zoom digital: ambil bagian tengah
  const s = Math.min(1, 1200 / cw), c = document.createElement("canvas");
  c.width = Math.round(cw * s); c.height = Math.round(ch * s);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  const tl = isOp() && C.tilt != null && Math.abs(C.tilt) >= 4 ? C.tilt : 0; // HP miring: foto diluruskan memakai sensor gravitasi
  if (tl) { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, c.width, c.height); ctx.save(); ctx.translate(c.width / 2, c.height / 2); ctx.rotate(tl * Math.PI / 180); const k = Math.abs(tl) > 45 ? c.width / c.height : 1; ctx.scale(k, k); ctx.drawImage(src, x, y, cw, ch, -c.width / 2, -c.height / 2, c.width, c.height); ctx.restore(); }
  else ctx.drawImage(src, x, y, cw, ch, 0, 0, c.width, c.height);
  C.tiltApplied = tl;
  const raw = ctx.getImageData(0, 0, c.width, c.height), d = new Date();
  if (isOp()) stamp(ctx, c, d);
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85));
  return { raw, blob, time: isoLocal(d) };
}
async function enterReview(cap) {
  stopStream(); setMsg("");
  Object.assign(C, { raw: cap.raw, blob: cap.blob, time: cap.time, phase: "review", adjusted: false, manual: false });
  if (C.url) URL.revokeObjectURL(C.url); C.url = URL.createObjectURL(cap.blob);
  $("#camImg").src = C.url; $("#camImg").hidden = false; $("#camVideo").hidden = true; $("#camLive").hidden = true;
  if (C.mode === "cal-gauge") { C.taps = []; C.occFrame = null; C.baseGeom = null; C.lastRead = null; }
  C.ligLine = C.mode === "thermo" && C.prof && C.prof.kind === "lig" && C.prof.boxes && C.prof.boxes.skala ? boxToLine(C.prof.boxes.skala) : null;
  C.pb = null; runRead(); renderReview(); camScan(); if (C.mode === "gauge") aiGauge(); else if (aiThermoKind()) aiThermo(); else if (aiLcdOn()) aiLcd(); else if (C.mode === "thermo" && aiOn()) pbCheck().catch(() => {}); // thermohygro digital: AI pemeriksa (bila sudah disetujui) memeriksa bacaan profil
}

function runRead() {
  if (!C.raw) return;
  if (isThermo() && C.prof.kind === "dial") { const L0 = C.mode === "thermo" && room() ? lim(room()) : {}, mn = L0.tLo != null ? L0.tLo - 15 : -60, mx = L0.tHi != null ? L0.tHi + 15 : 120, md = dialModels(C.prof);
    let st = readDial(C.raw, C.prof.suhu, md.s); if (st && st.intValue != null && (st.intValue < mn || st.intValue > mx)) st = { ...st, intConf: 0, conf: 0, outRange: true };
    let hu = rhNeed() ? readDial(C.raw, C.prof.rh, md.r) : null; if (hu && hu.intValue != null && (hu.intValue < 0 || hu.intValue > 100)) hu = { ...hu, intConf: 0, conf: 0, outRange: true };
    C.res = { suhu: st, rh: hu }; }
  else if (C.mode === "thermo" && C.prof && C.prof.kind === "led") { // controller LED: angka merah dibaca langsung, tanpa kalibrasi
    const raw = C.raw, W = raw.width, H = raw.height, L0 = room() ? lim(room()) : {}, mn = L0.tLo != null ? L0.tLo - 15 : -60, mx = L0.tHi != null ? L0.tHi + 15 : 120;
    let r = null; try { r = GSLED.read({ width: W, height: H, data: raw.data, small: (w, h) => { if (w === W && h === H) return raw.data; const a = document.createElement("canvas"); a.width = W; a.height = H; a.getContext("2d").putImageData(raw, 0, 0); const b = document.createElement("canvas"); b.width = w; b.height = h; const g = b.getContext("2d", { willReadFrequently: true }); g.drawImage(a, 0, 0, w, h); return g.getImageData(0, 0, w, h).data; } }); } catch (e) { r = null; }
    C.led = r && r.ok ? r : null; C.ledPesan = r && !r.ok ? r.pesan : null;
    // pengaman sama dengan layar digital: tidak pernah "keyakinan tinggi", operator wajib mencocokkan dengan foto
    const mk = (o, lo, hi) => { if (!o) return null; const c = o.yakin === "sedang" ? 0.69 : 0.45, q = { value: o.value, intValue: o.intValue, text: o.text, conf: c, intConf: c, dibatasi: true, led: true }; return o.intValue < lo || o.intValue > hi ? { ...q, intConf: 0, conf: 0, outRange: true } : q; };
    C.res = C.led ? { suhu: mk(C.led.suhu, mn, mx), rh: rhNeed() ? mk(C.led.rh, 0, 100) : null } : { suhu: null, rh: null }; }
  else if (isThermo() && C.prof.kind === "lig") { const L0 = C.mode === "thermo" && room() ? lim(room()) : {}, mn = L0.tLo != null ? L0.tLo - 15 : -60, mx = L0.tHi != null ? L0.tHi + 15 : 120;
    let r = C.mode === "thermo" && C.ligLine ? readLIGLine(C.raw, C.ligLine, C.prof.vMin, C.prof.vMax, ligModelFor(C.prof)) : readLIG(C.raw, C.prof.boxes.skala, C.prof.vMin, C.prof.vMax, ligModelFor(C.prof)); if (r && r.intValue != null && (r.intValue < mn || r.intValue > mx)) r = { ...r, intConf: 0, conf: 0, outRange: true }; C.res = { suhu: r, rh: null }; }
  else if (isThermo()) { const b = C.prof.boxes, tm = thModelFor(C.prof), L0 = lim(room()), neg = (L0.tHi != null && L0.tHi <= 0) || (L0.tLo != null && L0.tLo < 0); C.res = { suhu: readBest(C.raw, { ...b.suhu, thModel: tm, allowNeg: neg, min: C.mode === "thermo" && L0.tLo != null ? Math.max(-50, L0.tLo - 15) : -50, max: C.mode === "thermo" && L0.tHi != null ? Math.min(70, L0.tHi + 15) : 70 }, C.prof.slant), rh: rhNeed() ? readBest(C.raw, { ...b.rh, thModel: tm, min: 0, max: 100 }, C.prof.slant) : null };
    const smn = C.mode === "thermo" && L0.tLo != null ? Math.max(-50, L0.tLo - 15) : -50, smx = C.mode === "thermo" && L0.tHi != null ? Math.min(70, L0.tHi + 15) : 70;
    for (const [k, lo, hi] of [["suhu", smn, smx], ["rh", 0, 100]]) { const r = C.res[k]; if (r && r.intValue != null && (r.intValue < lo || r.intValue > hi)) C.res[k] = { ...r, intConf: 0, conf: 0, outRange: true }; } // mis. "781 °C": bukan bacaan
    for (const k of ["suhu", "rh"]) { const r = C.res[k]; if (r && r.intValue != null && !r.outRange) C.res[k] = { ...r, intConf: Math.min(r.intConf ?? 0, 0.69), conf: Math.min(r.conf ?? 0, 0.69), dibatasi: true }; } // pengaman: bacaan layar digital belum cukup andal (layar bercelah, jarak foto berbeda), jadi tidak pernah "keyakinan tinggi" dan operator wajib mencocokkan
    C.uncal = C.mode === "thermo" && !!C.prof && C.prof.id === DEF_THERMO.id; if (C.uncal) C.res = { suhu: null, rh: null }; } // alat belum dikalibrasi: jangan menebak dari posisi bawaan
  else if (C.mode === "gauge") { if (!C.res || !C.res.tapped) { C.res = C.prof ? readGauge(C.raw, C.prof) : null; C.lastRead = C.res; } }
  else if (C.mode === "cal-gauge") { C.res = C.prof.zeroAng != null && C.taps.length === 3 ? readGauge(C.raw, C.prof) : null; C.lastRead = C.res; }
}

/* ---- kamera lebih mudah: zoom (tombol & cubit), lampu, dan memilih bingkai paling tajam ---- */
const ZOOMS = [1, 1.5, 2, 3];
function camTrack() { return C.stream && C.stream.getVideoTracks()[0]; }
function camCaps() { try { const t = camTrack(); return t && t.getCapabilities ? t.getCapabilities() : {}; } catch (e) { return {}; } }
function camToolsInit() {
  const el = $("#camTools"); if (!el) return; const cp = camCaps(); C.zoom = 1; C.dz = 1; C.torch = false;
  el.innerHTML = `<div class="zgrp" role="group" aria-label="Perbesar">${ZOOMS.map(z => `<button class="zbtn${z === 1 ? " on" : ""}" data-act="zoom" data-z="${z}" type="button">${z}×</button>`).join("")}</div>`
    + (cp.torch ? `<button class="zbtn tbtn" data-act="torch" type="button" aria-label="Lampu">${'<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>'}</button>` : "");
}
async function camZoom(z) {
  z = clamp(z || 1, 1, 4); C.zoom = z; const t = camTrack(), cp = camCaps(), v = $("#camVideo");
  if (cp.zoom && cp.zoom.max > 1) { // zoom kamera asli (lebih tajam)
    const hz = clamp(cp.zoom.min * z, cp.zoom.min, cp.zoom.max); try { await t.applyConstraints({ advanced: [{ zoom: hz }] }); C.dz = 1; v.style.transform = ""; } catch (e) { C.dz = z; v.style.transform = `scale(${z})`; }
  } else { C.dz = z; v.style.transform = z > 1 ? `scale(${z})` : ""; } // zoom digital: tampilan & foto dipotong di tengah
  $$("#camTools .zbtn[data-z]").forEach(b => b.classList.toggle("on", Math.abs(+b.dataset.z - z) < 0.01));
}
async function camTorch() { const t = camTrack(); if (!t) return; C.torch = !C.torch; try { await t.applyConstraints({ advanced: [{ torch: C.torch }] }); } catch (e) { C.torch = false; } const b = $("#camTools .tbtn"); if (b) b.classList.toggle("on", C.torch); }
// cubit dua jari di area kamera untuk zoom
{ const pts = new Map(); let d0 = 0, z0 = 1;
  const st = () => $("#stage");
  document.addEventListener("pointerdown", e => { if (C.phase !== "live" || !e.target.closest("#stage")) return; pts.set(e.pointerId, e); if (pts.size === 2) { const [a, b] = [...pts.values()]; d0 = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); z0 = C.zoom || 1; } });
  document.addEventListener("pointermove", e => { if (!pts.has(e.pointerId) || C.phase !== "live") return; pts.set(e.pointerId, e); if (pts.size === 2 && d0 > 20) { const [a, b] = [...pts.values()], d = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY); camZoom(Math.round(z0 * d / d0 * 10) / 10); } });
  const end = e => { pts.delete(e.pointerId); if (pts.size < 2) d0 = 0; };
  document.addEventListener("pointerup", end); document.addEventListener("pointercancel", end); }
// beberapa bingkai diambil berturut-turut, yang paling tajam dipakai (mengurangi foto goyang/buram)
async function sharpestFrame(v) {
  const a = 3 / 4, sw = v.videoWidth, sh = v.videoHeight, dz = C.dz || 1; let cw = sw, ch = sh, x = 0, y = 0;
  if (sw / sh > a) { cw = sh * a; x = (sw - cw) / 2; } else { ch = sw / a; y = (sh - ch) / 2; }
  if (dz > 1) { x += cw * (1 - 1 / dz) / 2; y += ch * (1 - 1 / dz) / 2; cw /= dz; ch /= dz; }
  const W = Math.round(Math.min(1200, cw)), H = Math.round(W * ch / cw); let best = null, bestS = -1;
  setMsg("Tahan HP sebentar…");
  try {
    for (let i = 0; i < 4; i++) {
      if (i) await new Promise(r => setTimeout(r, 110));
      const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(v, x, y, cw, ch, 0, 0, W, H);
      const sx = Math.round(W * 0.2), sy = Math.round(H * 0.2), w = Math.round(W * 0.6), h = Math.round(H * 0.6), d = g.getImageData(sx, sy, w, h).data; let sum = 0, sum2 = 0, n = 0;
      for (let yy = 1; yy < h - 1; yy += 2) for (let xx = 1; xx < w - 1; xx += 2) { const k = (yy * w + xx) * 4, L = q => d[q] * 0.3 + d[q + 1] * 0.59 + d[q + 2] * 0.11;
        const lap = 4 * L(k) - L(k - 4) - L(k + 4) - L(k - w * 4) - L(k + w * 4); sum += lap; sum2 += lap * lap; n++; }
      const s = n ? sum2 / n - (sum / n) ** 2 : 0; if (s > bestS) { bestS = s; best = c; }
    }
  } catch (e) { best = null; } finally { setMsg(""); }
  return best;
}
/* ---- termometer kaca: garis skala dengan dua titik ujung (vMin & vMax), bisa digeser di foto & boleh miring ---- */
const boxToLine = b => ({ a: { x: b.x, y: b.y + b.h / 2 }, b: { x: b.x + b.w, y: b.y + b.h / 2 }, t: b.h });
function readLIGLine(img, L, vMin, vMax, model) { // ambil potongan miring di sepanjang garis, lalu baca seperti kotak lurus
  const W = img.width, H = img.height, ax = L.a.x * W, ay = L.a.y * H, bx = L.b.x * W, by = L.b.y * H, len = Math.round(Math.hypot(bx - ax, by - ay)); if (len < 8) return null;
  const ux = (bx - ax) / len, uy = (by - ay) / len, th = Math.max(6, Math.round(L.t * H)), d = img.data, out = new Uint8ClampedArray(len * th * 4);
  for (let j = 0; j < th; j++) { const o = j - th / 2; for (let i = 0; i < len; i++) { const x = Math.round(ax + ux * i - uy * o), y = Math.round(ay + uy * i + ux * o), k = (j * len + i) * 4;
    if (x < 0 || y < 0 || x >= W || y >= H) { out[k] = out[k + 1] = out[k + 2] = 0; } else { const q = (y * W + x) * 4; out[k] = d[q]; out[k + 1] = d[q + 1]; out[k + 2] = d[q + 2]; } out[k + 3] = 255; } }
  return readLIG({ width: len, height: th, data: out }, { x: 0, y: 0, w: 1, h: 1 }, vMin, vMax, model);
}
function ligSvg() { const L = C.ligLine; if (!L) return ""; const [x1, y1, x2, y2] = [L.a.x * 300, L.a.y * 400, L.b.x * 300, L.b.y * 400], r = C.res && C.res.suhu, f = r && r.det != null ? (r.det - C.prof.vMin) / (C.prof.vMax - C.prof.vMin) : null;
  return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#5EEAD4" stroke-width="${Math.max(2, L.t * 400)}" stroke-opacity=".22" stroke-linecap="round"/><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#5EEAD4" stroke-width="1.6"/>`
    + (f != null && f >= 0 && f <= 1 ? `<circle cx="${x1 + (x2 - x1) * f}" cy="${y1 + (y2 - y1) * f}" r="5" fill="#F4BF3F" stroke="#111" stroke-width="1.2"/>` : ""); }
function ligHandles() { const L = C.ligLine; if (!L) return ""; return ["a", "b"].map(k => `<div class="lgh" data-lgh="${k}" style="left:${L[k].x * 100}%;top:${L[k].y * 100}%"><span>${k === "a" ? C.prof.vMin : C.prof.vMax}</span></div>`).join(""); }
$("#boxes").addEventListener("pointerdown", e => { const h = e.target.closest(".lgh"); if (!h || !C.ligLine) return; e.preventDefault(); e.stopPropagation(); const k = h.dataset.lgh, fr = $("#frame").getBoundingClientRect(); h.setPointerCapture(e.pointerId);
  const mv = ev => { C.ligLine[k] = { x: clamp((ev.clientX - fr.left) / fr.width, 0, 1), y: clamp((ev.clientY - fr.top) / fr.height, 0, 1) }; h.style.left = C.ligLine[k].x * 100 + "%"; h.style.top = C.ligLine[k].y * 100 + "%"; $("#ov").innerHTML = ligSvg(); };
  const up = () => { h.removeEventListener("pointermove", mv); h.removeEventListener("pointerup", up); h.removeEventListener("pointercancel", up); C.adjusted = true; runRead(); renderReview(); };
  h.addEventListener("pointermove", mv); h.addEventListener("pointerup", up); h.addEventListener("pointercancel", up); }, true);
function thermoGuide() { // pemandu bidik netral (tanpa kotak Suhu/RH): bingkai sudut di sekitar area angka pada layar alat
  if (C.prof && C.prof.kind === "led") return camCorners("Foto kedua controller · kiri suhu, kanan RH");
  const b = editBoxes(), ks = Object.keys(b); if (!ks.length) return camCorners("Arahkan ke layar alat");
  const x0 = Math.max(.03, Math.min(...ks.map(k => b[k].x)) - .05), y0 = Math.max(.1, Math.min(...ks.map(k => b[k].y)) - .04), x1 = Math.min(.97, Math.max(...ks.map(k => b[k].x + b[k].w)) + .05), y1 = Math.min(.97, Math.max(...ks.map(k => b[k].y + b[k].h)) + .04);
  const X0 = x0 * 300, Y0 = y0 * 400, X1 = x1 * 300, Y1 = y1 * 400, c = (x, y, dx, dy) => `<path d="M${x} ${y + dy * 20}V${y}H${x + dx * 20}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".9"/>`;
  return c(X0, Y0, 1, 1) + c(X1, Y0, -1, 1) + c(X0, Y1, 1, -1) + c(X1, Y1, -1, -1) + `<text x="150" y="${Math.max(16, Y0 - 9)}" text-anchor="middle" class="g-lbl" style="font-size:11px;fill:#fff;paint-order:stroke;stroke:#0008;stroke-width:3px">Paskan angka layar alat di dalam bingkai</text>`; }
function camCorners(txt) { const c = (x, y, dx, dy) => `<path d="M${x} ${y + dy * 26}V${y}H${x + dx * 26}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" opacity=".85"/>`;
  return c(22, 22, 1, 1) + c(278, 22, -1, 1) + c(22, 378, 1, -1) + c(278, 378, -1, -1) + `<text x="150" y="46" text-anchor="middle" class="g-lbl" style="font-size:11px;fill:#fff;paint-order:stroke;stroke:#0008;stroke-width:3px">${esc(txt)}</text>`; }
/* ---- sensor gravitasi: berapa derajat HP dimiringkan saat memotret ---- */
const MOT = { on: false, gx: 0, gy: 0, t: 0, flip: null };
function motionStart() {
  if (MOT.on) return; MOT.on = true; if (MOT.h) window.removeEventListener("devicemotion", MOT.h);
  const h = MOT.h = e => { const a = e.accelerationIncludingGravity; if (!a || a.x == null || a.y == null) return; MOT.gx = MOT.t ? MOT.gx * 0.7 + a.x * 0.3 : a.x; MOT.gy = MOT.t ? MOT.gy * 0.7 + a.y * 0.3 : a.y; MOT.t = Date.now();
    if (Math.abs(MOT.gy) > 6 && Math.abs(MOT.gx) < 4) MOT.flip = MOT.gy < 0; }; // saat HP tegak: arah "atas" menentukan tanda sumbu (iOS terbalik dari Android)
  window.addEventListener("devicemotion", h); // Android & browser lain: langsung
  try { if (typeof DeviceMotionEvent !== "undefined" && typeof DeviceMotionEvent.requestPermission === "function") DeviceMotionEvent.requestPermission().then(r => { if (r !== "granted") MOT.on = false; }).catch(() => { MOT.on = false; }); } catch (e) {} // iOS: minta izin sensor gerak
}
function camTilt() { // derajat searah jarum jam yang perlu diputar agar foto tegak; null bila tidak diketahui
  if (!MOT.t || Date.now() - MOT.t > 2000) return null; let gx = MOT.gx, gy = MOT.gy;
  const flip = MOT.flip != null ? MOT.flip : /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (flip) { gx = -gx; gy = -gy; } if (Math.hypot(gx, gy) < 4) return null; // HP hampir datar (memotret ke atas/bawah): tidak dikoreksi
  const sa = (screen.orientation && typeof screen.orientation.angle === "number") ? screen.orientation.angle : (typeof window.orientation === "number" ? window.orientation : 0);
  let t = Math.atan2(-gx, gy) * 180 / Math.PI + sa; t = ((t + 540) % 360) - 180; return Math.round(t);
}
/* ---- putar foto 90° (HP dipegang miring/menyamping) ---- */
async function rotateCapture(dir) {
  if (!C.raw) return; const W = C.raw.width, H = C.raw.height, src = document.createElement("canvas"); src.width = W; src.height = H; src.getContext("2d").putImageData(C.raw, 0, 0);
  const c = document.createElement("canvas"); c.width = W; c.height = H; const g = c.getContext("2d", { willReadFrequently: true }); g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
  const s = Math.min(W / H, H / W) <= 1 ? Math.min(W / H, H / W) : 1; // foto diputar dimuat utuh ke bingkai 3:4
  g.save(); g.translate(W / 2, H / 2); g.rotate(dir * Math.PI / 2); g.scale(Math.max(s, W / H), Math.max(s, W / H)); g.drawImage(src, -W / 2, -H / 2); g.restore();
  const raw = g.getImageData(0, 0, W, H), d = new Date(C.time); if (isOp()) stamp(g, c, isNaN(d) ? new Date() : d);
  const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.85)); C.raw = raw; C.blob = blob; if (C.url) URL.revokeObjectURL(C.url); C.url = URL.createObjectURL(blob); $("#camImg").src = C.url;
  if (C.mode === "gauge" && C.res) C.res = null; runRead(); renderReview(); if (C.mode === "gauge") aiGauge(); else if (aiThermoKind()) aiThermo();
}
{ const __rr = renderReview; renderReview = function () { __rr.apply(this, arguments);
    if (!isOp() || C.phase !== "review") return; const ctl = $("#ctl");
    if (C.mode === "thermo" && C.prof && C.prof.kind === "lig" && !(aiOn() && C.ai && !C.ai.fail)) { const h = ctl.querySelector(".hint"); if (h) h.textContent = `Geser titik ${C.prof.vMin} dan ${C.prof.vMax} ke garis skala di foto (boleh miring). Titik kuning = ujung cairan merah yang terbaca.`; }
    if (C.tiltApplied && !ctl.querySelector(".tiltnote")) ctl.insertAdjacentHTML("afterbegin", `<p class="hint tiltnote" style="margin:0 0 6px">HP miring ${Math.abs(C.tiltApplied)}°: foto sudah diluruskan otomatis.</p>`);
    if (!ctl.querySelector(".rotbar")) ctl.insertAdjacentHTML("afterbegin", `<div class="camtools rotbar"><button class="zbtn tbtn" type="button" data-act="rot" data-d="-1" aria-label="Putar ke kiri">⟲ Putar</button><button class="zbtn tbtn" type="button" data-act="rot" data-d="1" aria-label="Putar ke kanan">Putar ⟳</button></div>`); }; }
/* overlay drawing */
const dialSeq = p => p && p.noRh ? DIAL_SEQ.slice(4) : DIAL_SEQ; // alat jarum "hanya suhu": cukup 4 ketukan
const DIAL_SEQ = [["rh", "P"], ["rh", "A"], ["rh", "M"], ["rh", "B"], ["suhu", "P"], ["suhu", "A"], ["suhu", "M"], ["suhu", "B"]];
const DIAL_LBL = { rh: { P: "poros jarum ATAS (RH)", A: "garis nilai terendah RH (mis. 10)", M: "garis nilai tengah RH (mis. 50)", B: "garis nilai tertinggi RH (mis. 100)" }, suhu: { P: "poros jarum BAWAH (suhu)", A: "garis nilai terendah suhu (mis. -20)", M: "garis nilai tengah suhu (mis. 20)", B: "garis nilai tertinggi suhu (mis. 50)" } };
function dialSvg() { const p = C.prof, o = [], pt = q => [q.x * 300, q.y * 400];
  for (const [k, col] of [["rh", "#2563EB"], ["suhu", "#DC2626"]]) { const sc = p[k]; if (!sc || (k === "rh" && p.noRh)) continue; const r = C.res && C.res[k];
    if (r && r.Q && sc.P) { const [x1, y1] = pt(sc.P), [x2, y2] = pt(r.Q); o.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${col}" stroke-width="2.4" stroke-linecap="round" opacity=".9"/>`); }
    if (C.mode === "cal-thermo") for (const key of ["P", "A", "M", "B"]) if (sc[key]) { const [x, y] = pt(sc[key]); o.push(`<circle cx="${x}" cy="${y}" r="${key === "P" ? 4 : 3}" fill="${col}" stroke="#fff" stroke-width="1.2"/>`); } }
  return o.join(""); }
function drawOverlay() {
  const ov = $("#ov"); let s = "";
  if (C.mode === "thermo" && C.phase === "review" && C.ai && (C.ai.busy || C.ai.r)) { $("#boxes").innerHTML = ""; ov.innerHTML = aiThermoSvg(); return; } // mesin baru: garis jarum / ujung cairan, tanpa tanda cara lama
  if (isThermo() && C.prof && C.prof.kind === "dial") { $("#boxes").innerHTML = ""; ov.innerHTML = dialSvg(); return; } // thermohygro jarum: garis jarum terdeteksi (biru RH, merah suhu)
  const calBox = C.mode === "cal-gauge" && C.phase === "review" && C.taps.length === 3 && C.occFrame;
  if (C.mode === "thermo" && C.prof && C.prof.kind === "lig") { $("#boxes").innerHTML = C.phase === "review" ? ligHandles() : ""; ov.innerHTML = C.phase === "review" ? ligSvg() : camCorners("Arahkan ke termometer · skala dipaskan setelah foto"); return; }
  if (C.mode === "thermo") { $("#boxes").innerHTML = ""; ov.innerHTML = C.phase === "live" ? thermoGuide() : ""; return; } // operator: tanpa kotak baca; AI membaca baris IN & RH sendiri
  if (isThermo() && C.phase === "live") { $("#boxes").innerHTML = ""; ov.innerHTML = camCorners(C.prof && C.prof.kind === "lig" ? "Arahkan ke termometer · skala diatur setelah foto" : "Arahkan ke layar alat · posisi angka diatur setelah foto"); return; } // kalibrasi: saat membidik tanpa kotak, cukup bingkai sudut
  if (isThermo()) renderBoxes(true); else if (calBox) renderBoxes(true); else $("#boxes").innerHTML = "";
  const AG = C.phase === "review" ? aiGeom() : null;
  if (AG) { const g = AG.geom, W = C.raw.width, H = C.raw.height, P = (a, k) => [(g.cx + g.R * k * Math.sin(a)) / W * 300, (g.cy - g.R * k * Math.cos(a)) / H * 400]; // garis skala (kelipatan 10) & jarum dari mesin baru
    for (let v = 0; v <= 60; v += 10) { const a = (v - 30) * g.k * Math.PI / 180 + g.rot, [x1, y1] = P(a, 0.86), [x2, y2] = P(a, 0.93); s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#5EEAD4" stroke-width="1.6" stroke-linecap="round"/>`; }
    if (C.res && C.res.aiAng != null) { const [x1, y1] = P(C.res.aiAng, 0.35), [x2, y2] = P(C.res.aiAng, 0.97); s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="g-n"/>`; }
    ov.innerHTML = s; return; }
  if (C.mode === "gauge" && C.ai && (C.ai.busy || C.ai.r)) { ov.innerHTML = ""; return; } // mesin baru aktif: jangan gambar tanda cara lama
  if (C.mode === "gauge" || C.mode === "cal-gauge") {
    const p = C.prof;
    const hasGeom = p && p.zeroAng != null && (C.phase === "review" && (C.mode === "gauge" || C.taps.length === 3));
    if (hasGeom) {
      const L = C.lastRead, G = C.phase === "review" && L?.c ? { cx: L.c.x, cy: L.c.y, r: L.R, ry: L.Ry } : { cx: p.cx, cy: p.cy, r: p.r, ry: p.r };
      const cx = G.cx * 300, cy = G.cy * 400, R = G.r * 300, Ry = G.ry * 300, sw = cwDiff(p.zeroAng, p.maxAng);
      const rt = L && C.phase === "review" ? (L.rot || 0) : 0, pt = (a, k = 1) => [cx + Math.cos(a) * R * k, cy + Math.sin(a) * Ry * k], [zx, zy] = pt(p.zeroAng + rt), [mx, my] = pt(p.maxAng + rt);
      s += `<path d="M${zx} ${zy} A${R} ${Ry} 0 ${sw > Math.PI ? 1 : 0} 1 ${mx} ${my}" class="${C.mode === "gauge" ? "g-dial g-det" : "g-dial"}"/>`;
      if (C.phase === "review" && (L?.ticksW || p.ticks)) (L?.ticksW || p.ticks).forEach(t => { const [tx, ty] = pt(p.zeroAng + (L?.rot || 0) + t); s += `<circle cx="${tx}" cy="${ty}" r="1.6" class="g-t"/>`; });
      s += `<circle cx="${zx}" cy="${zy}" r="5" class="g-z"/><circle cx="${mx}" cy="${my}" r="5" class="g-m"/><text x="${zx - 18}" y="${zy - 8}" class="g-lbl">${p.minVal}</text><text x="${mx + 4}" y="${my - 8}" class="g-lbl">${p.maxVal}</text>`;
      if (C.phase === "review" && C.res && C.res.ang != null) {
        const [x1, y1] = pt(C.res.ang, p.rIn ?? 0.5), [x2, y2] = pt(C.res.ang, 1.02);
        s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" class="g-n"/>`;
      }
    } else if (C.mode === "gauge") { if (C.phase === "live") s += camCorners("Dial dicari otomatis"); } // tanpa lingkaran pemandu: tidak perlu pas
    else if (C.phase === "live") s += camCorners("Arahkan ke Magnehelic · titik skala diketuk setelah foto"); // kalibrasi: tanpa lingkaran pemandu
    if (C.mode === "cal-gauge" && C.phase === "review") C.taps.forEach((t, i) => { s += `<circle cx="${t.x * 300}" cy="${t.y * 400}" r="5" class="${["g-z", "g-t", "g-m"][i]}"/>`; });
  }
  ov.innerHTML = s;
}
/* RH dibaca hanya bila profil alat bukan "hanya suhu" dan (saat mencatat) ruangan memang mencatat RH */
const rhNeed = () => !(C.prof && C.prof.noRh) && (C.mode !== "thermo" || !room() || lim(room()).rhOn !== false);
const editBoxes = () => isThermo() ? (C.prof.kind === "dial" || C.prof.kind === "led" ? {} : C.prof.kind === "lig" ? { skala: C.prof.boxes.skala } : rhNeed() ? C.prof.boxes : { suhu: C.prof.boxes.suhu }) : (C.occFrame ? { occ: C.occFrame } : {});
document.addEventListener("change", e => { if (e.target && e.target.id === "cal-dnorh" && C.prof && C.prof.kind === "dial") { C.prof.noRh = e.target.checked; C.dialStep = 0; C.prof.calibrated = false; const rv = $("#dialRhVals"); if (rv) rv.hidden = C.prof.noRh; runRead(); drawOverlay(); renderCalOut(); } });
document.addEventListener("click", e => { if (e.target && e.target.id === "dialReset" && C.prof && C.prof.kind === "dial") { C.dialStep = 0; C.prof.calibrated = false; runRead(); drawOverlay(); renderCalOut(); } });
document.addEventListener("change", e => { if (e.target && e.target.id === "cal-norh" && C.prof) { C.prof.noRh = e.target.checked; runRead(); drawOverlay(); try { renderCalOut(); } catch (err) {} } });
function renderBoxes(editable) {
  const bx = editBoxes();
  $("#boxes").innerHTML = Object.keys(bx).map(k => {
    const b = bx[k], r = C.res && C.res[k === "skala" ? "suhu" : k], lbl = k === "occ" ? "Area tertutup label (diabaikan)" : (k === "suhu" ? "Suhu IN" : k === "skala" ? `Skala ${C.prof.vMin}…${C.prof.vMax} °C` : "RH") + (C.phase === "review" ? " · " + (r ? (r.intValue != null ? r.intValue : r.text) : "tidak terbaca") : "");
    return `<div class="box ${editable ? "ed" : ""}" data-box="${k}" style="left:${b.x * 100}%;top:${b.y * 100}%;width:${b.w * 100}%;height:${b.h * 100}%"><span class="blabel">${esc(lbl)}</span>${editable ? '<i class="handle" data-handle></i>' : ""}</div>`;
  }).join("");
}
$("#boxes").addEventListener("pointerdown", e => {
  const el = e.target.closest(".box.ed"); if (!el) return;
  e.preventDefault();
  const k = el.dataset.box, b = editBoxes()[k], fr = $("#frame").getBoundingClientRect(), st = { x: e.clientX, y: e.clientY, b: { ...b } }, rs = !!e.target.closest("[data-handle]");
  el.setPointerCapture(e.pointerId);
  const mv = ev => { const dx = (ev.clientX - st.x) / fr.width, dy = (ev.clientY - st.y) / fr.height;
    if (rs) { b.w = clamp(st.b.w + dx, .06, 1 - b.x); b.h = clamp(st.b.h + dy, .03, 1 - b.y); } else { b.x = clamp(st.b.x + dx, 0, 1 - b.w); b.y = clamp(st.b.y + dy, 0, 1 - b.h); }
    Object.assign(el.style, { left: b.x * 100 + "%", top: b.y * 100 + "%", width: b.w * 100 + "%", height: b.h * 100 + "%" }); };
  const up = () => { el.removeEventListener("pointermove", mv); el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up); C.adjusted = true; if (k === "occ") { C.prof.occ = frameToOcc(C.prof, C.occFrame); if (C.baseGeom) { Object.assign(C.prof, C.baseGeom); calTicks(); } } runRead(); renderReview(); };
  el.addEventListener("pointermove", mv); el.addEventListener("pointerup", up); el.addEventListener("pointercancel", up);
});
$("#frame").addEventListener("click", e => { // kalibrasi thermohygro jarum: 8 ketukan berurutan
  if (C.phase !== "review" || C.mode !== "cal-thermo" || !C.prof || C.prof.kind !== "dial") return; const seq = dialSeq(C.prof); if ((C.dialStep || 0) >= seq.length) return;
  const fr = $("#frame").getBoundingClientRect(), p = { x: (e.clientX - fr.left) / fr.width, y: (e.clientY - fr.top) / fr.height }, [k, key] = seq[C.dialStep || 0];
  C.prof[k] = { ...(C.prof[k] || {}), [key]: p }; C.dialStep = (C.dialStep || 0) + 1; if (C.dialStep >= seq.length) C.prof.calibrated = true; runRead(); drawOverlay(); renderCalOut();
});
$("#frame").addEventListener("click", e => {
  if (C.phase !== "review" || !(C.mode === "gauge" || C.mode === "cal-gauge") || e.target.closest(".box")) return;
  const fr = $("#frame").getBoundingClientRect(), p = { x: (e.clientX - fr.left) / fr.width, y: (e.clientY - fr.top) / fr.height };
  if (C.mode === "cal-gauge") {
    if (C.taps.length >= 3) return; C.taps.push(p);
    if (C.taps.length === 3) {
      const g = circle3(C.taps[0], C.taps[1], C.taps[2]);
      if (!g || cwDiff(g.zeroAng, g.midAng) >= cwDiff(g.zeroAng, g.maxAng) || g.r > 2) { toast("Titik tidak membentuk busur skala. Ketuk ulang: nol, tengah, maksimum."); C.taps = []; renderReview(); return; }
      Object.assign(C.prof, { cx: g.cx, cy: g.cy, r: g.r, zeroAng: g.zeroAng, maxAng: g.maxAng, rIn: C.prof.rIn ?? 0.5, rOut: 1.0 });
      C.baseGeom = { cx: g.cx, cy: g.cy, r: g.r, zeroAng: g.zeroAng, maxAng: g.maxAng };
      if (!C.prof.occ) C.prof.occ = { ...DEF_OCC };
      C.occFrame = occToFrame(C.prof, C.prof.occ); calTicks(); runRead();
    }
    renderReview();
  } else if (aiGeom()) { const r = aiGeom(), g = r.geom, px = p.x * C.raw.width, py = p.y * C.raw.height;
    C.res = { value: roundStep(r.valueAt(px, py), aiStep()), conf: 1, tapped: true, ai: true, aiAng: Math.atan2(px - g.cx, -(py - g.cy)) }; C.adjusted = true; renderReview();
  } else if (C.prof) {
    const c0 = C.lastRead?.c || { x: C.prof.cx, y: C.prof.cy };
    const ky = (C.lastRead?.R || 1) / (C.lastRead?.Ry || C.lastRead?.R || 1);
    const ang = Math.atan2((p.y - c0.y) * 4 * ky, (p.x - c0.x) * 3), sw = cwDiff(C.prof.zeroAng, C.prof.maxAng);
    let a = cwDiff(C.prof.zeroAng + (C.lastRead?.rot || 0), ang); if (a >= TAU - 1e-9) a = 0; if (a > sw) a = (a - sw < TAU - a) ? sw : 0;
    C.res = { value: gaugeValue(C.lastRead?.ticksW ? { ...C.prof, ticks: C.lastRead.ticksW } : C.prof, a), ang: C.prof.zeroAng + (C.lastRead?.rot || 0) + a, conf: 1, tapped: true, c: c0, R: C.lastRead?.R, Ry: C.lastRead?.Ry }; C.adjusted = true; renderReview();
  }
});

/* review controls */
const MIN_CONF = 0.4; // di bawah ini ("keyakinan rendah") bacaan tidak ditawarkan; operator foto ulang atau isi manual
const okRead = r => !!r && r.intValue != null && !r.outRange && (r.intConf == null || r.intConf >= MIN_CONF);
const okGauge = r => !!r && r.value != null && (r.tapped || r.conf == null || r.conf >= MIN_CONF);
const confEm = r => r && r.value != null && r.conf != null && !r.tapped ? `<em class="c-${confWord(r.conf)}">keyakinan ${confWord(r.conf)}</em>` : "";
const fmtV = r => r && r.value != null ? Number(r.value).toFixed(1) : "—";
function renderReview() {
  drawOverlay();
  const m = C.mode;
  if (m === "thermo") {
    const aiT = aiOn() && aiThermoKind() && C.ai && !C.ai.fail ? C.ai : null, busyT = !!(aiT && aiT.busy), aiL = aiLcdOn() && C.ai && C.ai.kind === "lcd" && !C.ai.fail ? C.ai : null, busyL = !!(aiL && aiL.busy);
    const ok = !busyT && !busyL && okRead(C.res?.suhu) && (!rhNeed() || okRead(C.res?.rh)); // ruangan/alat "hanya suhu": RH tidak disyaratkan
    const aiHintT = !aiT ? null : busyT ? (AI.st === "ready" ? "AI sedang membaca foto…" : `Menyiapkan mesin baca (unduh sekali, <span id="aiProg">${AI.mb.toFixed(0)}</span> dari ±15 MB)…`)
      : (aiT.hati ? "<b>Alat di ruangan ini beberapa kali salah dibaca, jadi AI meminta Anda memastikan.</b> " : "") + (ok ? aikNote(aiT.kor && aiT.kor.suhu, "°C", aiT.n) + (aiT.kind === "dial" ? `Garis kuning menunjukkan jarum suhu${rhNeed() ? ", garis hijau jarum RH" : ""}. Cocokkan dengan foto. Jika keliru, foto ulang atau pilih Isi manual.` : "Lingkaran kuning menandai ujung cairan merah. Cocokkan dengan foto. Jika keliru, foto ulang atau pilih Isi manual.")
      : (aiT.kind === "dial" ? "<b>Foto ini tidak terbaca dengan yakin.</b> Foto ulang lebih dekat, dari depan, dan hindari pantulan lampu, atau pilih Isi manual." : "<b>Foto ini tidak terbaca dengan yakin.</b> Foto ulang lebih dekat sampai angka 10, 20, 30 dan ujung cairan merah terlihat utuh, atau pilih Isi manual."));
    const iv = r => okRead(r) ? `<b>${r.intValue}</b>${r.text !== String(r.intValue) ? `<em style="color:#B9C6C4">terbaca ${esc(r.text)}</em>` : ""}${confEm({ value: r.intValue, conf: r.intConf })}` : "<b>—</b>";
    setCtl(`<div class="vals"><div><small>${aiThermoKind() ? "Suhu °C" : C.prof && C.prof.kind === "led" ? "Suhu °C (angka depan koma)" : "Suhu IN °C (angka depan koma)"}</small>${iv(C.res?.suhu)}</div>${rhNeed() ? `<div><small>RH %</small>${iv(C.res?.rh)}</div>` : ""}</div>
      ${C.pb && C.pb.note && C.pb.note.length ? `<p class="hint pb-note"><b>AI pemeriksa:</b> ${C.pb.note.map(esc).join(" ")}</p>` : ""}
      <p class="hint">${aiHintT != null ? aiHintT : aiL ? (busyL ? (AI.st === "ready" ? "AI sedang membaca layar…" : `Menyiapkan mesin baca (unduh sekali, <span id="aiProg">${AI.mb.toFixed(0)}</span> dari ±15 MB)…`) : ok ? `<b>Wajib cocokkan dengan layar di foto sebelum menyimpan.</b> ${C.res?.suhu?.sama && (!rhNeed() || C.res?.rh?.sama) ? "Angka dibaca dua cara (pola layar dan pembaca tulisan) dan hasilnya sama. " : ""}Suhu diambil dari baris IN (bukan OUT). Jika tidak sama, pilih Isi manual dan ketik angka yang benar.` : "<b>Foto ini tidak terbaca dengan yakin.</b> Foto ulang lebih dekat dan tegak sampai angka layar memenuhi bingkai, hindari pantulan lampu, atau pilih Isi manual.") : C.prof && C.prof.kind === "led" ? (ok ? "<b>Wajib cocokkan dengan layar controller di foto sebelum menyimpan.</b> Angka merah kiri = suhu, kanan = RH; yang dicatat hanya angka depan koma. Jika tidak sama, pilih Isi manual dan ketik angka yang benar." : `<b>Foto ini tidak terbaca dengan yakin.</b> ${esc(C.ledPesan || "Foto ulang kedua controller dari depan, angka merah utuh dan tidak silau.")} Atau pilih Isi manual.`) : C.uncal ? "<b>Alat ini belum dikalibrasi oleh admin</b>, jadi belum bisa dibaca otomatis. Pilih Isi manual." : ok && C.res?.suhu?.dibatasi ? "<b>Wajib cocokkan dengan layar di foto sebelum menyimpan.</b> Pembacaan otomatis thermohygro digital masih disempurnakan, jadi angkanya bisa keliru. Suhu diambil dari baris IN (bukan OUT). Jika tidak sama, pilih Isi manual dan ketik angka yang benar." : ok ? "Suhu dibaca otomatis dari baris IN (bukan OUT). Cocokkan dengan layar di foto. Jika keliru, foto ulang lebih dekat dan tegak, atau pilih Isi manual." : "<b>Foto ini tidak terbaca dengan yakin.</b> Foto ulang lebih dekat dan tegak, atau pilih Isi manual."}</p>
      <div class="grid" id="manBox" ${C.manual ? "" : "hidden"}><div><label for="mn-suhu">${aiThermoKind() ? "Suhu °C" : "Suhu IN °C"}</label><input id="mn-suhu" type="number" step="1" inputmode="numeric" placeholder="tanpa koma"></div><div${rhNeed() ? "" : " hidden"}><label for="mn-rh">RH %</label><input id="mn-rh" type="number" step="1" inputmode="numeric" placeholder="tanpa koma"></div></div>
      <div class="btns"><button class="btn" data-act="retake">Foto ulang</button>${C.manual ? "" : `<button class="btn" data-act="manual">Isi manual</button>`}<button class="btn primary" data-act="use" ${ok || C.manual ? "" : "disabled"}>${C.manual ? "Pakai nilai manual" : "Pakai hasil"}</button></div>`);
  } else if (m === "gauge") {
    const ai = aiOn() ? (C.ai || {}) : {}, busy = !!ai.busy, hasReader = !!C.prof || (aiOn() && !ai.fail), ok = okGauge(C.res) && !busy, unsure = !ok && !busy && C.res?.value != null;
    const aiHint = busy ? (AI.st === "ready" ? "AI sedang membaca foto…" : `Menyiapkan mesin baca (unduh sekali, <span id="aiProg">${AI.mb.toFixed(0)}</span> dari ±15 MB)…`)
      : ai.r ? (ai.r.ok ? `${ai.hati ? "<b>Magnehelic di ruangan ini beberapa kali salah dibaca, jadi AI meminta Anda memastikan.</b> " : ""}${ok ? aikNote(ai.kor, "Pa", ai.n) : ""}${unsure ? "<b>Jarum tidak terbaca dengan yakin.</b> Ketuk ujung jarum pada foto, foto ulang lebih dekat, atau pilih Isi manual. " : ""}Garis kuning menunjukkan jarum yang terbaca. Cocokkan dengan foto. Jika keliru, ketuk ujung jarum pada foto.` : "<b>Angka skala (10–60) tidak terlihat jelas.</b> Foto ulang lebih dekat atau zoom, atau pilih Isi manual.") : null;
    setCtl(`<div class="vals"><div><small>Tekanan Pa · pintu ${C.slot === "gOpen" ? "TERBUKA" : "TERTUTUP"}</small><b>${ok ? fmtV(C.res) : "—"}</b>${ok ? confEm(C.res) : ""}</div></div>
      ${C.pb && C.pb.note && C.pb.note.length ? `<p class="hint pb-note"><b>AI pemeriksa:</b> ${C.pb.note.map(esc).join(" ")}</p>` : ""}
      <p class="hint">${aiHint != null ? aiHint : C.prof ? `${C.lastRead && C.lastRead.far ? `<b>Foto terlalu jauh:</b> garis skala tidak terbedakan. Zoom lebih dekat atau foto ulang. ` : ""}${unsure ? "<b>Jarum tidak terbaca dengan yakin.</b> Ketuk ujung jarum pada foto, foto ulang, atau pilih Isi manual. " : ""}Garis kuning menunjukkan jarum yang terbaca${C.lastRead ? (C.lastRead.byModel ? ` (model belajar, ${S.models[C.prof.id].n} contoh)` : " (metode dasar)") : ""}. Jika keliru, ketuk ujung jarum pada foto.` : "Profil pengukur tekanan belum dikalibrasi, isi nilai secara manual."}</p>
      <div class="grid" id="manBox" ${C.manual || !hasReader ? "" : "hidden"}><div><label for="mn-dp">Tekanan Pa</label><input id="mn-dp" type="number" step="0.5" inputmode="decimal"></div></div>
      <div class="btns"><button class="btn" data-act="retake">Foto ulang</button>${C.manual || !hasReader ? "" : `<button class="btn" data-act="manual">Isi manual</button>`}<button class="btn primary" data-act="use" ${ok || C.manual || !hasReader ? "" : "disabled"}>${C.manual || !hasReader ? "Pakai nilai manual" : "Pakai hasil"}</button></div>`);
    if (!hasReader) C.manual = true;
  } else if (m === "cal-thermo") {
    const p = C.prof;
    if (p.kind === "dial" && C.dialFor !== p) { C.dialFor = p; C.dialStep = 0; }
    setCtl(`${p.kind === "dial" ? `<div class="tone-group" data-tone="warning" style="margin:0 0 8px"><label class="tone-opt" for="cal-dnorh"><input type="checkbox" id="cal-dnorh" ${p.noRh ? "checked" : ""}><span class="tone-dot" aria-hidden="true"></span><span class="tone-tx"><b>Alat ini hanya untuk suhu</b><small>Jarum RH tidak dibaca</small></span></label></div><p class="hint" style="margin-top:0" id="dialHint"></p><div class="grid"><div id="dialRhVals" ${p.noRh ? "hidden" : ""}><label>RH: nilai garis terendah / tengah / tertinggi (%)</label><div class="tri"><input data-f="rhA" type="number" step="1" value="${p.rh.vA}" aria-label="RH terendah"><input data-f="rhM" type="number" step="1" value="${p.rh.vM}" aria-label="RH tengah"><input data-f="rhB" type="number" step="1" value="${p.rh.vB}" aria-label="RH tertinggi"></div></div><div><label>Suhu: nilai garis terendah / tengah / tertinggi (°C)</label><div class="tri"><input data-f="sA" type="number" step="1" value="${p.suhu.vA}" aria-label="Suhu terendah"><input data-f="sM" type="number" step="1" value="${p.suhu.vM}" aria-label="Suhu tengah"><input data-f="sB" type="number" step="1" value="${p.suhu.vB}" aria-label="Suhu tertinggi"></div></div></div><div class="btns" style="margin:0 0 8px"><button class="btn" type="button" id="dialReset">Ulang titik</button></div>` : p.kind === "lig" ? `<p class="hint" style="margin-top:0">Termometer kaca: paskan kotak "Skala" dengan tepi KIRI tepat di garis angka paling kiri (mis. -20) dan tepi KANAN tepat di garis angka paling kanan (mis. 30). Tinggi kotak harus menutupi garis merah. Hasil baca uji tampil langsung.</p><div class="grid"><div><label for="cf-vmin">Nilai garis di tepi kiri kotak (°C)</label><input id="cf-vmin" data-f="vMin" type="number" step="1" value="${p.vMin}"></div><div><label for="cf-vmax">Nilai garis di tepi kanan kotak (°C)</label><input id="cf-vmax" data-f="vMax" type="number" step="1" value="${p.vMax}"></div></div>` : `<label class="check" style="margin:0 0 10px"><input type="checkbox" id="cal-norh" ${p.noRh ? "checked" : ""}><span>Alat ini hanya untuk suhu (RH tidak dibaca)</span></label><p class="hint" style="margin-top:0">Kotak "Suhu IN" untuk baris atas (IN), bukan OUT. Geser dan ubah ukuran kotak hingga pas menutupi angka (tanpa °C, %, atau tulisan IN). Hasil baca uji tampil langsung.</p>`}
      <div class="vals" id="calOut"></div>
      <div class="grid">
        <div><label for="cf-name">Nama profil</label><input id="cf-name" data-f="name" type="text" value="${esc(p.name)}"></div>
        <div><label for="cf-slant">Kemiringan angka: <span id="slantV">${p.slant}°</span></label><input id="cf-slant" data-f="slant" type="range" min="0" max="16" step="1" value="${p.slant}"></div>
        <div><label for="cf-ds">Desimal suhu</label><select id="cf-ds" data-f="decS"><option value="1" ${((p.boxes || {}).suhu || {}).dec == 1 ? "selected" : ""}>1 (mis. 22.4)</option><option value="0" ${((p.boxes || {}).suhu || {}).dec == 0 ? "selected" : ""}>0 (mis. 22)</option></select></div>
        <div><label for="cf-dr">Desimal RH</label><select id="cf-dr" data-f="decR"><option value="0" ${((p.boxes || {}).rh || {}).dec == 0 ? "selected" : ""}>0 (mis. 55)</option><option value="1" ${((p.boxes || {}).rh || {}).dec == 1 ? "selected" : ""}>1 (mis. 55.2)</option></select></div>
      </div>
      <div class="btns"><button class="btn" data-act="retake">Foto ulang</button><button class="btn" data-act="cancel">Batal</button><button class="btn primary" data-act="savecal">Simpan profil</button></div>`);
    renderCalOut();
  } else if (m === "cal-gauge") {
    const p = C.prof, steps = ["Ketuk garis skala nol.", `Ketuk garis skala tengah (misal ${(p.minVal + p.maxVal) / 2} pada skala ${p.minVal}–${p.maxVal}).`, "Ketuk garis skala maksimum.", `Titik lengkap. ${C.tickInfo ? `Terdeteksi ${C.tickInfo.found} dari ${C.tickInfo.n + 1} garis skala (titik biru harus tepat di garis). ` : ""}Geser kotak ke label yang menutupi dial, lalu periksa garis kuning tepat di jarum.`];
    setCtl(`<p class="hint" style="margin-top:0"><b>Langkah ${Math.min(C.taps.length + 1, 3)}/3:</b> ${steps[C.taps.length]}</p>
      <div class="vals" id="calOut"></div>
      <div class="grid">
        <div><label for="cg-name">Nama profil</label><input id="cg-name" data-f="name" type="text" value="${esc(p.name)}"></div>
        <div><label for="cg-min">Nilai skala nol (Pa)</label><input id="cg-min" data-f="minVal" type="number" step="0.5" value="${p.minVal}"></div>
        <div><label for="cg-max">Nilai skala maks (Pa)</label><input id="cg-max" data-f="maxVal" type="number" step="0.5" value="${p.maxVal}"></div>
        <div><label for="cg-step">Nilai per garis skala (Pa)</label><input id="cg-step" data-f="step" type="number" step="0.1" min="0.1" value="${p.step}"></div>
        <div><label for="cg-nd">Warna jarum</label><select id="cg-nd" data-f="needle"><option value="red" ${p.needle === "red" ? "selected" : ""}>Merah</option><option value="dark" ${p.needle !== "red" ? "selected" : ""}>Hitam / gelap</option></select></div>
        <div><label for="cg-tip">Bagian jarum yang terlihat</label><select id="cg-tip" data-f="tipOnly"><option value="0" ${(p.rIn ?? 0.5) < 0.7 ? "selected" : ""}>Seluruh jarum</option><option value="1" ${(p.rIn ?? 0.5) >= 0.7 ? "selected" : ""}>Hanya ujung dekat skala (tertutup label/stiker)</option></select></div>
      </div>
      <div class="btns">${C.taps.length === 3 ? `<button class="btn" data-act="occ">${C.occFrame ? "Tanpa area tertutup" : "Tandai area tertutup"}</button>` : ""}<button class="btn" data-act="resettaps">Ulang titik</button><button class="btn" data-act="retake">Foto ulang</button><button class="btn" data-act="cancel">Batal</button><button class="btn primary" data-act="savecal" ${C.taps.length === 3 ? "" : "disabled"}>Simpan profil</button></div>`);
    renderCalOut();
  }
}
function calTicks() { // deteksi garis skala pada foto kalibrasi; hasilnya ditampilkan sebagai titik untuk diperiksa
  const p = C.prof; delete p.ticks; const r = detectTicks(C.raw, p);
  p.zeroAng += r.shift; p.maxAng = p.zeroAng + r.ticks[r.ticks.length - 1]; p.ticks = r.ticks; C.tickInfo = r;
  const L = locateDial(C.raw), W = C.raw.width, H = C.raw.height; // simpan letak skala terhadap bingkai dial: foto berikutnya boleh dari jauh / di-zoom / miring
  const Lm = L ? (L.r + (L.ry || L.r)) / 2 : 0;
  if (L) p.loc = { dx: Math.round((p.cx * W - L.cx) / Lm * 1e4) / 1e4, dy: Math.round((p.cy * H - L.cy) / Lm * 1e4) / 1e4, k: Math.round(p.r * W / Lm * 1e4) / 1e4 }; else delete p.loc;
}
function renderCalOut() {
  const el = $("#calOut"); if (!el) return;
  if (C.mode === "cal-thermo") { const iv = r => r && r.intValue != null ? `<b>${r.intValue}</b><em style="color:#B9C6C4">terbaca ${esc(r.text)}</em>${confEm({ value: r.intValue, conf: r.intConf })}` : "<b>—</b>";
    if (C.prof && C.prof.kind === "dial") { const h = $("#dialHint"), n = C.dialStep || 0, sq = dialSeq(C.prof); if (h) h.textContent = n >= sq.length ? (C.prof.noRh ? "Keempat titik sudah diketuk. Periksa garis jarum suhu (merah) di foto, lalu simpan." : "Kedelapan titik sudah diketuk. Periksa garis jarum biru (RH) dan merah (suhu) di foto, lalu simpan.") : `Ketuk ${n + 1}/${sq.length} pada foto: ${C.prof.noRh && sq[n][1] === "P" ? "poros jarum suhu (biasanya di tengah dial)" : DIAL_LBL[sq[n][0]][sq[n][1]]}.`; }
    if (C.prof && (C.prof.kind === "lig" || C.prof.kind === "dial")) ["#cf-slant", "#cf-ds", "#cf-dr"].forEach(q => { const e = $(q); if (e && e.closest("div")) e.closest("div").hidden = true; }); // kemiringan & desimal tidak dipakai termometer kaca
    el.innerHTML = `<div><small>Uji baca suhu${C.prof && C.prof.kind === "lig" ? "" : " IN"}</small>${iv(C.res?.suhu)}</div>${C.prof && (C.prof.kind === "lig" || (C.prof.kind === "dial" && C.prof.noRh)) ? "" : `<div><small>Uji baca RH</small>${iv(C.res?.rh)}</div>`}`; }
  else el.innerHTML = `<div><small>Uji baca tekanan Pa</small><b>${fmtV(C.res)}</b>${confEm(C.res)}</div>`;
}
$("#ctl").addEventListener("input", e => {
  const f = e.target.dataset.f; if (!f) return; const p = C.prof, v = e.target.value;
  if (f === "name") { p.name = v; return; }
  if (f === "slant") { p.slant = Number(v); $("#slantV").textContent = v + "°"; }
  if (f === "decS" && p.boxes && p.boxes.suhu) p.boxes.suhu.dec = Number(v);
  if (f === "decR" && p.boxes && p.boxes.rh) p.boxes.rh.dec = Number(v);
  if (["minVal", "maxVal", "step", "vMin", "vMax"].includes(f)) p[f] = num(v) ?? p[f];   if (p.kind === "dial" && ["rhA", "rhM", "rhB"].includes(f)) p.rh["v" + f.slice(2)] = num(v) ?? p.rh["v" + f.slice(2)];   if (p.kind === "dial" && ["sA", "sM", "sB"].includes(f)) p.suhu["v" + f.slice(1)] = num(v) ?? p.suhu["v" + f.slice(1)];
  if (f === "needle") p.needle = v;   if (f === "tipOnly") p.rIn = v === "1" ? 0.8 : 0.5;
  runRead(); if (isThermo()) renderBoxes(true); else drawOverlay(); renderCalOut();
});
$("#ctl").addEventListener("click", async e => {
  const b = e.target.closest("[data-act]"); if (!b) return;
  const act = b.dataset.act;
  if (act === "cancel") closeCam(false);
  else if (act === "shoot") { const v = $("#camVideo"); if (!v.videoWidth || C.shooting) return; C.shooting = true; C.tilt = camTilt(); try { const best = await sharpestFrame(v); enterReview(best ? await capture(best, best.width, best.height, 1) : await capture(v, v.videoWidth, v.videoHeight, C.dz || 1)); } finally { C.shooting = false; } }
  else if (act === "zoom") { camZoom(+b.dataset.z); }
  else if (act === "rot") { rotateCapture(+b.dataset.d); }
  else if (act === "torch") { camTorch(); }
  else if (act === "native") $("#camFile").click();
  else if (act === "retake") { if (C.url) URL.revokeObjectURL(C.url); C.url = null; C.raw = null; C.taps = []; startLive(); }
  else if (act === "manual") { C.manual = true; renderReview(); $("#manBox input")?.focus(); }
  else if (act === "resettaps") { C.taps = []; C.res = null; C.occFrame = null; C.baseGeom = null; C.lastRead = null; delete C.prof.ticks; renderReview(); }
  else if (act === "occ") { if (C.occFrame) { C.occFrame = null; C.prof.occ = null; } else { C.prof.occ = { ...DEF_OCC }; C.occFrame = occToFrame(C.prof, C.prof.occ); } if (C.baseGeom) { Object.assign(C.prof, C.baseGeom); calTicks(); } runRead(); renderReview(); }
  else if (act === "use") useResult();
  else if (act === "savecal") saveCalibration();
});
$("#camFile").addEventListener("cancel", () => { if (C.phase === "live") closeCam(false); });
/* foto untuk catatan harus baru diambil: tanggal asli foto (EXIF) atau tanggal berkas diperiksa, agar foto lama dari galeri tidak bisa dipakai ulang */
function exifDate(buf) {
  try { const v = new DataView(buf); if (v.getUint16(0) !== 0xFFD8) return null; let o = 2;
    while (o + 4 < v.byteLength) { const m = v.getUint16(o), len = v.getUint16(o + 2); if (m === 0xFFE1 && v.getUint32(o + 4) === 0x45786966) { const t = o + 10, le = v.getUint16(t) === 0x4949, u16 = x => v.getUint16(x, le), u32 = x => v.getUint32(x, le);
        const str = (off, n) => { let r = ""; for (let i = 0; i < n - 1 && t + off + i < v.byteLength; i++) r += String.fromCharCode(v.getUint8(t + off + i)); return r; };
        const scan = (ifd, want) => { const n = u16(t + ifd), out = {}; for (let i = 0; i < n; i++) { const e = t + ifd + 2 + i * 12, tag = u16(e); if (want.includes(tag)) out[tag] = tag === 0x8769 ? u32(e + 8) : str(u32(e + 8), u32(e + 4)); } return out; };
        const i0 = scan(u32(t + 4), [0x0132, 0x8769]), ex = i0[0x8769] ? scan(i0[0x8769], [0x9003]) : {}, s = ex[0x9003] || i0[0x0132];
        const m2 = s && /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(s); return m2 ? new Date(+m2[1], +m2[2] - 1, +m2[3], +m2[4], +m2[5], +m2[6]) : null; }
      if ((m & 0xFF00) !== 0xFF00 || m === 0xFFDA) break; o += 2 + len; } } catch (e) {} return null;
}
async function photoAgeMin(f) { // menit sejak foto diambil (positif = lama); null bila tidak diketahui
  let d = null; try { d = exifDate(await f.slice(0, 131072).arrayBuffer()); } catch (e) {}
  if (!d && f.lastModified > Date.UTC(2020, 0, 1)) { const age = (Date.now() - f.lastModified) / 60000; return age > 60 ? age : null; }
  return d && !isNaN(d) ? (Date.now() - d.getTime()) / 60000 : null;
}
const ageTxt = m => m >= 2880 ? Math.round(m / 1440) + " hari" : m >= 120 ? Math.round(m / 60) + " jam" : Math.round(m) + " menit";
$("#camFile").addEventListener("change", async () => {
  const f = $("#camFile").files[0]; $("#camFile").value = ""; if (!f) return;
  if (isOp()) { const age = await photoAgeMin(f); if (age != null && Math.abs(age) > 15) { toast(age > 0 ? `Foto ini diambil ${ageTxt(age)} lalu. Untuk catatan, ambil foto baru sekarang (bukan dari galeri).` : "Tanggal foto ini tidak sesuai jam HP. Ambil foto baru sekarang."); audit("record.old_photo", { k: "ruangan", id: S.roomId || "", label: room() ? roomLabel(room()) : "" }, { umur_menit: Math.round(age) }); return; } }
  try { const bmp = await createImageBitmap(f, { imageOrientation: "from-image" }); if (C.mode) { $("#cam").hidden = false; document.body.style.overflow = "hidden"; requestAnimationFrame(fitFrame); } enterReview(await capture(bmp, bmp.width, bmp.height)); } // foto masuk: jendela kamera dipastikan tampil (bisa tertutup bila pemilih berkas sempat dibatalkan)
  catch (e) { toast("Foto tidak dapat dibuka. Ambil ulang."); }
});
document.addEventListener("keydown", e => { if (e.key === "Escape" && !$("#cam").hidden) closeCam(false); });

function useResult() {
  const k = C.mode, method = C.manual ? "manual" : (C.adjusted ? "disesuaikan" : "otomatis");
  let key = k;
  if (k === "thermo") {
    let s, h;
    const needRh = rhNeed(); // ruangan/alat "hanya suhu": RH tidak diminta & tidak disimpan
    if (C.manual) { s = num($("#mn-suhu").value); h = needRh ? num($("#mn-rh").value) : null; if (s === null || (needRh && h === null)) { toast(needRh ? "Isi suhu dan RH" : "Isi suhu"); return; } s = Math.trunc(s); h = h === null ? null : Math.trunc(h); }
    else { s = C.res.suhu.intValue; h = needRh && C.res.rh ? C.res.rh.intValue : null; }
    S.vals.suhu = { v: s, m: method, c: C.manual ? null : C.res.suhu.intConf, auto: C.res?.suhu?.text ?? null, ...(C.ai?.kor?.suhu != null && C.ai.r?.ok ? { mesin: Math.round((C.ai.kind === "dial" ? C.ai.r.t.value : C.ai.r.value) * 10) / 10 } : {}) };
    S.thTH = null; if (C.raw && C.prof && C.prof.boxes) { const TH = {}; for (const k of ["suhu", "rh"]) { if (k === "rh" && !needRh) continue; const bb = C.prof.boxes[k]; if (!bb) continue; const rr = readSeg(C.raw, { ...bb, feat: 1 }, C.prof.slant || 0); if (rr) TH[k] = { feats: rr.feats, rules: rr.rules, nInt: rr.nInt }; } S.thTH = { prof: C.prof.id, TH }; } // ciri digit untuk contoh latihan
    S.dialTH = C.prof && C.prof.kind === "dial" ? { prof: C.prof.id, s: C.res?.suhu?.det != null ? { f: C.res.suhu.feats, det: C.res.suhu.det } : null, r: C.res?.rh?.det != null ? { f: C.res.rh.feats, det: C.res.rh.det } : null } : null; // contoh latihan thermohygro jarum
    S.ligTH = C.prof && C.prof.kind === "lig" && C.res?.suhu?.det != null ? { prof: C.prof.id, f: C.res.suhu.feats, det: C.res.suhu.det } : null; // contoh latihan termometer kaca
    { const a = C.ai, r0 = a && (a.kind === "dial" || a.kind === "lig") && a.r; S.aiEx = S.aiEx || {}; S.aiEx.thermo = r0 && r0.ok ? (a.kind === "dial" ? { suhu: r0.t ? { ch: "dt", v: r0.t.value, s: !!r0.t.sure, k: !C.manual && a.kor && a.kor.suhu != null ? 1 : 0 } : null, rh: r0.rh ? { ch: "dr", v: r0.rh.value, s: !!r0.rh.sure, k: !C.manual && a.kor && a.kor.rh != null ? 1 : 0 } : null } : { suhu: { ch: "kt", v: r0.value, s: !!r0.sure, k: !C.manual && a.kor && a.kor.suhu != null ? 1 : 0 }, rh: null }) : null; } // contoh belajar mesin baca tanpa kalibrasi
    S.vals.rh = needRh ? { v: h, m: method, c: C.manual || !C.res.rh ? null : C.res.rh.intConf, auto: C.res?.rh?.text ?? null } : null;
  } else if (k === "gauge") {
    let v; if (C.manual) { v = num($("#mn-dp").value); if (v === null) { toast("Isi nilai tekanan"); return; } } else v = C.res.value;
    S.vals[C.slot === "gOpen" ? "dpOpen" : "dpClosed"] = { v, m: method, c: C.manual ? null : (C.res.tapped ? null : C.res.conf), auto: C.lastRead && C.lastRead.value != null ? C.lastRead.value : (C.res && !C.res.tapped ? C.res.value : null), ...(C.ai?.kor != null && C.ai.v0 != null ? { mesin: Math.round(C.ai.v0 * 10) / 10 } : {}) };
    S.aiEx = S.aiEx || {}; S.aiEx[C.slot] = C.ai && C.ai.r && C.ai.r.ok ? { ch: "g", v: C.ai.r.value, s: !!C.ai.r.sure, k: C.ai.kor != null && !C.manual && !C.res.tapped ? 1 : 0 } : null; // contoh belajar mesin baca tanpa kalibrasi
    key = C.slot;
  }
  S.latih = S.latih || {}; try { S.latih[key] = latihInfo(); } catch (e) { S.latih[key] = null; } // kotak area alat, angka AI utama & ringkasan gambar untuk foto latihan
  const prev = S.photos[key]; if (prev?.url) URL.revokeObjectURL(prev.url);
  S.photos[key] = { blob: C.blob, url: C.url, time: C.time, profId: C.prof?.id || null, U: k === "gauge" ? (C.lastRead?.U ? Object.assign(C.lastRead.U, { ticksW: C.lastRead.ticksW }) : null) : null, byModel: k === "gauge" ? !!C.lastRead?.byModel : false };
  closeCam(true); renderShot(key); renderVals(); evaluate();
}

/* ================= foto latihan & AI pemeriksa =================
   1) Setiap catatan menyimpan, per jenis bacaan: kotak area alat pada foto, angka AI utama, status yakin, dan ringkasan gambar
      (1024 angka 0..255, field latih.<foto>.ch.<saluran>.m). Itulah "foto latihan".
   2) Server perusahaan melatih AI pemeriksa dari foto latihan yang formulirnya sudah ditandatangani SPV, setiap bulan, lalu
      mengujinya dengan foto terbaru yang tidak ikut latihan (server/ai-pemeriksa.mjs). Versi yang lulus baru dipakai setelah
      disetujui super admin (password). Super admin bisa menolak, atau kembali ke versi sebelumnya.
   3) AI pemeriksa tidak pernah menyimpan angka sendiri: ia memeriksa angka AI utama (mode "cek") dan, bila lulus syarat lebih
      ketat, mengusulkan angka saat AI utama ragu (mode "isi"); operator tetap memastikan dengan foto. */
const LT_CH = { g: { label: "Tekanan · Magnehelic", unit: "Pa", min: 0, max: 60, olah: "polar" }, dt: { label: "Suhu · thermohygro jarum", unit: "°C", min: -20, max: 50, olah: "polar" },
  dr: { label: "RH · thermohygro jarum", unit: "%", min: 0, max: 100, olah: "polar" }, kt: { label: "Suhu · termometer kaca", unit: "°C", min: -20, max: 30, olah: "kotak" },
  ds: { label: "Suhu · thermohygro digital", unit: "°C", min: -20, max: 60, olah: "kotak" }, dh: { label: "RH · thermohygro digital", unit: "%", min: 0, max: 100, olah: "kotak" },
  ls: { label: "Suhu · controller LED", unit: "°C", min: -20, max: 60, olah: "kotak" }, lh: { label: "RH · controller LED", unit: "%", min: 0, max: 100, olah: "kotak" } };
const LT_IN = 32; // ringkasan gambar: 1024 angka abu-abu 0..1 (32×32 sel, atau 16 jarak × 64 sudut untuk alat berjarum)
const ltR = v => Math.round(v * 1e4) / 1e4, lt1 = v => v == null || !isFinite(v) ? null : Math.round(v * 10) / 10;
const ltSq = (cx, cy, r, W, H) => [ltR(Math.max(0, (cx - r) / W)), ltR(Math.max(0, (cy - r) / H)), ltR(Math.min(1, (cx + r) / W)), ltR(Math.min(1, (cy + r) / H))];
const ltMid = (W, H) => ltSq(W / 2, H / 2, 0.4 * Math.min(W, H), W, H); // perkiraan: alat di tengah bingkai bidik
const ltPad = (b, p) => [ltR(Math.max(0, b.x - p * b.w)), ltR(Math.max(0, b.y - p * b.h)), ltR(Math.min(1, b.x + b.w * (1 + p))), ltR(Math.min(1, b.y + b.h * (1 + p)))];
const ltNum = x => typeof x === "number" ? x : (x == null || x === "" ? null : (isFinite(+String(x).replace(",", ".")) ? +String(x).replace(",", ".") : null));
function ltRingkas(info) { // tambahkan ringkasan gambar (bahan latihan AI pemeriksa) per jenis bacaan
  if (!info || !C.raw) return info; for (const [ch, it] of Object.entries(info.ch)) { try { it.m = ltB64(ltU8(pbInput(C.raw, it.kotak, LT_CH[ch].olah))); } catch (e) {} } return info; }
function latihInfo() { // dipanggil saat operator menekan Pakai hasil / Pakai nilai manual
  if (!C.raw) return null; const W = C.raw.width, H = C.raw.height, a = C.ai, r = a && a.r && a.r.ok ? a.r : null;
  if (C.mode === "gauge") { const g = r && r.geom; return ltRingkas({ alat: "g", ch: { g: { kotak: g ? ltSq(g.cx, g.cy, g.R * 1.15, W, H) : ltMid(W, H), sumber: g ? "mesin" : "perkiraan", mesin: r ? lt1(r.value) : null, yakin: !!(r && r.sure) } } }); }
  if (C.mode !== "thermo") return null; const kind = kindOf(C.prof), o = {}, needRh = rhNeed();
  if (kind === "dial") { for (const [ch, q] of [["dt", r && r.t], ["dr", r && r.rh]]) { if (ch === "dr" && !needRh) continue; const R = q && q.c && q.tip ? Math.hypot(q.tip[0] - q.c[0], q.tip[1] - q.c[1]) * 1.3 : 0;
      o[ch] = { kotak: R > 4 ? ltSq(q.c[0], q.c[1], R, W, H) : ltMid(W, H), sumber: R > 4 ? "mesin" : "perkiraan", mesin: q ? lt1(q.value) : null, yakin: !!(q && q.sure) }; } }
  else if (kind === "lig") { const g = r && r.geom, pts = g ? [g.a, g.b, g.end].filter(p => Array.isArray(p)) : []; let kotak, sumber = "mesin";
    if (pts.length >= 2) { const m = 0.08 * Math.max(W, H), xs = pts.map(p => p[0]), ys = pts.map(p => p[1]); kotak = [ltR(Math.max(0, (Math.min(...xs) - m) / W)), ltR(Math.max(0, (Math.min(...ys) - m) / H)), ltR(Math.min(1, (Math.max(...xs) + m) / W)), ltR(Math.min(1, (Math.max(...ys) + m) / H))]; }
    else if (C.prof && C.prof.boxes && C.prof.boxes.skala) { kotak = ltPad(C.prof.boxes.skala, 0.3); sumber = "profil"; } else { kotak = ltMid(W, H); sumber = "perkiraan"; }
    o.kt = { kotak, sumber, mesin: r ? lt1(r.value) : null, yakin: !!(r && r.sure) }; }
  else if (kind === "led") { const res = C.res || {}; // kotak = baris angka merah yang ditemukan pembaca LED
    for (const [ch, k] of [["ls", "suhu"], ["lh", "rh"]]) { if (k === "rh" && !needRh) continue; const bacaan = C.led && C.led[k], q = res[k]; let kotak, sumber = "mesin";
      if (bacaan && bacaan.box) { const [x0, y0, x1, y1] = bacaan.box, px = 0.15 * (x1 - x0), py = 0.15 * (y1 - y0); kotak = [ltR(Math.max(0, (x0 - px) / W)), ltR(Math.max(0, (y0 - py) / H)), ltR(Math.min(1, (x1 + px) / W)), ltR(Math.min(1, (y1 + py) / H))]; } else { kotak = ltMid(W, H); sumber = "perkiraan"; }
      o[ch] = { kotak, sumber, mesin: q ? lt1(q.value) : null, yakin: !!(q && (q.intConf ?? q.conf ?? 0) >= 0.5) }; } }
  else { const bx = (C.prof && C.prof.boxes) || {}, res = C.res || {};
    for (const [ch, k] of [["ds", "suhu"], ["dh", "rh"]]) { if (k === "rh" && !needRh) continue; if (!bx[k]) continue; const q = res[k];
      o[ch] = { kotak: ltPad(bx[k], 0.15), sumber: "profil", mesin: q ? lt1(ltNum(q.value ?? q.text)) : null, yakin: !!(q && (q.intConf ?? q.conf ?? 0) >= 0.5) }; } }
  return ltRingkas(Object.keys(o).length ? { alat: kind, ch: o } : null);
}
function pbInput(raw, kotak, olah) { // kotak → 1024 angka 0..1 (ringkasan gambar untuk foto latihan & AI pemeriksa)
  const W = raw.width, H = raw.height, d = raw.data, gr = i => (0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]) / 255, out = new Float32Array(LT_IN * LT_IN);
  const x0 = kotak[0] * W, y0 = kotak[1] * H, x1 = kotak[2] * W, y1 = kotak[3] * H;
  if (olah === "polar") { const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, R = Math.min(x1 - x0, y1 - y0) / 2 / 1.15; // 16 jarak × 64 sudut, searah jarum jam dari atas
    for (let i = 0; i < 16; i++) { const r = R * (0.2 + 0.75 * (i + 0.5) / 16); for (let j = 0; j < 64; j++) { const t = 2 * Math.PI * (j + 0.5) / 64, x = Math.floor(cx + r * Math.sin(t)), y = Math.floor(cy - r * Math.cos(t)); out[i * 64 + j] = x >= 0 && x < W && y >= 0 && y < H ? Math.fround(gr(y * W + x)) : 0; } }
    return out; }
  const N = LT_IN, k = [...Array(N + 1).keys()], cl = (v, a, b) => Math.min(Math.max(v, a), b);
  const ya = k.slice(0, N).map(i => cl(Math.floor(y0 + (y1 - y0) * i / N), 0, H - 1)), yb = ya.map((v, i) => Math.min(Math.max(Math.floor(y0 + (y1 - y0) * (i + 1) / N), v + 1), H));
  const xa = k.slice(0, N).map(i => cl(Math.floor(x0 + (x1 - x0) * i / N), 0, W - 1)), xb = xa.map((v, i) => Math.min(Math.max(Math.floor(x0 + (x1 - x0) * (i + 1) / N), v + 1), W));
  const ry0 = Math.min(...ya), ry1 = Math.max(...yb), rx0 = Math.min(...xa), rx1 = Math.max(...xb), w = rx1 - rx0, ii = new Float64Array((w + 1) * (ry1 - ry0 + 1)); // citra integral hanya di area kotak
  for (let y = ry0; y < ry1; y++) { let row = 0; for (let x = rx0; x < rx1; x++) { row += Math.fround(gr(y * W + x)); ii[(y - ry0 + 1) * (w + 1) + (x - rx0 + 1)] = ii[(y - ry0) * (w + 1) + (x - rx0 + 1)] + row; } }
  const I = (y, x) => ii[(y - ry0) * (w + 1) + (x - rx0)];
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) out[i * N + j] = (I(yb[i], xb[j]) - I(ya[i], xb[j]) - I(yb[i], xa[j]) + I(ya[i], xa[j])) / ((yb[i] - ya[i]) * (xb[j] - xa[j]));
  return out; }
/* ---- AI pemeriksa: model aktif diambil dari server (versi yang lulus ujian DAN disetujui super admin) ----
   Tanpa server perusahaan (versi demo) atau sebelum ada versi yang disetujui: tidak ada AI pemeriksa, aplikasi berjalan seperti biasa. */
const AIP = { st: "idle", cfg: null };
function aipDec(b64) { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Float32Array(u.buffer); }
async function aipLoad(paksa) { if (AIP.st === "loading") return AIP.p; if (AIP.st === "ready" && !paksa) return; AIP.st = "loading";
  AIP.p = (async () => { try { const r = await fetch("api/ai-pemeriksa/aktif", { credentials: "same-origin", cache: "no-store" }); if (!r.ok) throw 0; const j = await r.json();
      if (!j || !j.versi || !j.saluran) AIP.cfg = null; else { const sal = {}; for (const [ch, c] of Object.entries(j.saluran)) if (LT_CH[ch] && Array.isArray(c.lapis)) sal[ch] = { ...c, L: c.lapis.map(l => ({ nIn: l.nIn, nOut: l.nOut, w: aipDec(l.w), b: aipDec(l.b) })) }; AIP.cfg = { versi: j.versi, saluran: sal }; }
    } catch (e) { AIP.cfg = null; } AIP.st = "ready"; })();
  return AIP.p; }
function aipCiri(x, olah) { if (olah !== "polar") return x; const o = new Float32Array(128); // sama persis dengan ciri() di server/ai-pemeriksa.mjs
  for (let j = 0; j < 64; j++) { let s = 0, mn = 1; for (let i = 0; i < 16; i++) { const v = x[i * 64 + j]; s += v; if (v < mn) mn = v; } o[j] = s / 16; o[64 + j] = mn; } return o; }
function aipMaju(L, x) { let a = x; for (let i = 0; i < L.length; i++) { const l = L[i], o = new Float32Array(l.nOut); // sama persis dengan maju() di server
    for (let j = 0; j < l.nOut; j++) { let s = l.b[j]; const off = j * l.nIn; for (let k = 0; k < l.nIn; k++) s += l.w[off + k] * a[k]; o[j] = i < L.length - 1 && s < 0 ? 0 : s; } a = o; } return a[0]; }
const ltU8 = x => { const u = new Uint8Array(x.length); for (let i = 0; i < x.length; i++) u[i] = Math.round(Math.min(1, Math.max(0, x[i])) * 255); return u; };
const ltB64 = u => { let s = ""; for (let i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return btoa(s); };
async function pbRead(ch, kotak) { // angka dari AI pemeriksa, atau null
  if (!C.raw || !kotak) return null; await aipLoad(); const c = AIP.cfg && AIP.cfg.saluran[ch]; if (!c || !c.L) return null;
  try { const u = ltU8(pbInput(C.raw, kotak, c.olah || LT_CH[ch].olah)), x = new Float32Array(u.length); for (let i = 0; i < u.length; i++) x[i] = u[i] / 255; // sama dengan bahan latihan (0..255)
    const y = aipMaju(c.L, aipCiri(x, c.olah || LT_CH[ch].olah)), v = c.min + Math.min(1.2, Math.max(-0.2, y)) * (c.max - c.min); return isFinite(v) ? Math.round(v * 10) / 10 : null; } catch (e) { return null; } }
async function pbCheck() { // dipanggil sesudah pembaca utama selesai; memeriksa/mengusulkan, tidak pernah menyimpan
  const raw = C.raw; if (!raw) return; await aipLoad(); if (!AIP.cfg) return; const info = latihInfo(); if (!info) return; const hasil = {};
  for (const [ch, it] of Object.entries(info.ch)) { const v = await pbRead(ch, it.kotak); if (C.raw !== raw) return; if (v != null) hasil[ch] = v; }
  if (!Object.keys(hasil).length) return; C.pb = { v: hasil, note: [] };
  const cfg = AIP.cfg.saluran, fx = x => String(Math.round(x * 10) / 10).replace(".", ","), lbl = ch => LT_CH[ch] ? LT_CH[ch].label.split(" · ")[0] : ch;
  const slot = (ch, getRes, setRes) => { const c = cfg[ch], v = hasil[ch]; if (!c || v == null) return; const cur = getRes();
    if (cur && cur.v != null && cur.sure) { if (Math.abs(v - cur.v) > (c.tol || 1)) { setRes({ sure: false }); C.pb.note.push(`${lbl(ch)}: AI pemeriksa membaca ${fx(v)}, berbeda dari ${fx(cur.v)}. Pastikan angka sesuai foto.`); } }
    else if (c.mode === "isi" && (!cur || cur.v == null || !cur.sure)) { setRes({ v, sure: false, isi: true }); C.pb.note.push(`${lbl(ch)}: diusulkan AI pemeriksa ${fx(v)} karena AI utama ragu. Pastikan angka sesuai foto.`); } };
  if (C.mode === "gauge" && !C.res?.tapped) slot("g", () => C.res ? { v: C.res.value, sure: (C.res.conf || 0) >= 0.5 } : null,
    o => { if (o.v != null) C.res = { value: roundStep(o.v, aiStep()), conf: 0.3, ai: true, pb: true }; else if (C.res) C.res.conf = Math.min(0.3, C.res.conf || 0); });
  if (C.mode === "thermo") for (const [ch, k] of [["dt", "suhu"], ["kt", "suhu"], ["ds", "suhu"], ["ls", "suhu"], ["dr", "rh"], ["dh", "rh"], ["lh", "rh"]]) if (info.ch[ch]) slot(ch, () => C.res && C.res[k] ? { v: C.res[k].value, sure: (C.res[k].intConf ?? C.res[k].conf ?? 0) >= 0.5 } : null,
    o => { C.res = C.res || {}; if (o.v != null) C.res[k] = { value: o.v, intValue: Math.round(o.v), text: (Math.round(o.v * 10) / 10).toFixed(1), conf: 0.3, intConf: 0.3, ai: true, pb: true }; else if (C.res[k]) { C.res[k].conf = Math.min(0.3, C.res[k].conf ?? 0); C.res[k].intConf = Math.min(0.3, C.res[k].intConf ?? 0); } });
  if (C.raw === raw && C.phase === "review" && !C.manual) renderReview();
}
/* ---- foto latihan: hitung & unduh ZIP ---- */
const LT_CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const ltCrc = b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = LT_CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function ltZip(files) { // ZIP tanpa kompresi (foto JPEG sudah terkompres); files: [{name, data: Uint8Array}]
  const enc = new TextEncoder(), parts = [], cen = []; let off = 0; const d = new Date(), dt = ((d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1)) & 0xFFFF, dd = (((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate()) & 0xFFFF;
  for (const f of files) { const nm = enc.encode(f.name), crc = ltCrc(f.data), h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true); h.setUint16(10, dt, true); h.setUint16(12, dd, true); h.setUint32(14, crc, true); h.setUint32(18, f.data.length, true); h.setUint32(22, f.data.length, true); h.setUint16(26, nm.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), nm, f.data);
    const c = new DataView(new ArrayBuffer(46)); c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true); c.setUint16(12, dt, true); c.setUint16(14, dd, true); c.setUint32(16, crc, true); c.setUint32(20, f.data.length, true); c.setUint32(24, f.data.length, true); c.setUint16(28, nm.length, true); c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), nm); off += 30 + nm.length + f.data.length; }
  const cs = cen.reduce((n, p) => n + p.length, 0), e = new DataView(new ArrayBuffer(22)); e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, cs, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type: "application/zip" }); }
const ltMonths = (a, b) => { const out = []; let [y, m] = a.split("-").map(Number); const [yb, mb] = b.split("-").map(Number); while ((y < yb || (y === yb && m <= mb)) && out.length < 36) { out.push(`${y}-${pad(m)}`); m++; if (m > 12) { m = 1; y++; } } return out; };
async function ltCollect(dari, sampai, st) { // kumpulkan contoh latih dari catatan departemen aktif
  const months = ltMonths(dari, sampai), out = [], dv = deptDivs().length;
  for (let i = 0; i < months.length; i++) { const ym = months[i]; if (st) { st.textContent = `Membaca catatan ${i + 1}/${months.length} bulan…`; await tickUI(); }
    const snap = await S.db.collection(DCOL("records")).where("month", "==", ym).get(), so = {}; const soOf = async div => { if (!(div in so)) so[div] = await loadSignoff(ym, div); return so[div]; };
    for (const doc of snap.docs) { const d = doc.data(), r = S.rooms.find(x => x.id === d.roomId); for (const e of (d.entries || [])) { if (!e || e.type !== "catat" || !e.foto) continue;
      const div = dv && r ? roomDiv(r) : "", s = await soOf(div), ok = !!(s && s.spv), L = e.latih || {}, bc = e.baca || {};
      const add = (slot, ch, nilai, metaK, pakai) => { const fid = e.foto[slot]; if (!fid || nilai == null || !isFinite(nilai)) return; const li = L[slot] && L[slot].ch && L[slot].ch[ch];
        let kotak = li ? li.kotak : null, sumber = li ? li.sumber : null; if (!kotak && pakai) { kotak = pakai; sumber = "profil"; }
        const mesin = li && li.mesin != null ? li.mesin : (bc[metaK] && (bc[metaK].mesin ?? ltNum(bc[metaK].terbaca)));
        out.push({ id: `${e.id}_${ch}`, foto: fid, ch, nilai, mesin: mesin ?? null, yakin: li ? !!li.yakin : null, dikoreksi: mesin != null ? Math.abs(mesin - nilai) >= (ch === "g" ? 1 : 1) : null,
          metode: bc[metaK] ? bc[metaK].metode || null : null, terverifikasi: ok, ruangan: e.roomName || "", roomId: e.roomId, dept: curDept(), div, waktu: e.waktu, kotak, sumber: sumber || "perkiraan" }); };
      const tp = r ? thermoProf(r) : null, kind = (L.thermo && L.thermo.alat) || kindOf(tp), bx = (tp && tp.boxes) || {};
      if (kind === "dial") { add("thermo", "dt", e.suhu, "suhu"); if (e.rhOn !== false) add("thermo", "dr", e.rh, "rh"); }
      else if (kind === "lig") add("thermo", "kt", e.suhu, "suhu", bx.skala ? ltPad(bx.skala, 0.3) : null);
      else if (kind === "led") { add("thermo", "ls", e.suhu, "suhu"); if (e.rhOn !== false) add("thermo", "lh", e.rh, "rh"); }
      else { add("thermo", "ds", e.suhu, "suhu", bx.suhu ? ltPad(bx.suhu, 0.15) : null); if (e.rhOn !== false) add("thermo", "dh", e.rh, "rh", bx.rh ? ltPad(bx.rh, 0.15) : null); }
      add("gOpen", "g", e.dpOpen, "dpOpen"); add("gClosed", "g", e.dpClosed, "dpClosed"); } } }
  return out; }
function ltSummary(rows) { const by = {}; for (const x of rows) { const b = by[x.ch] = by[x.ch] || { n: 0, ver: 0, kor: 0, man: 0, kot: 0 }; b.n++; if (x.terverifikasi) b.ver++; if (x.dikoreksi) b.kor++; if (x.metode === "manual") b.man++; if (x.sumber === "mesin" || x.sumber === "profil") b.kot++; } return by; }
function ltRender(rows) { const by = ltSummary(rows), chs = Object.keys(LT_CH).filter(c => by[c]);
  $("#ltList").innerHTML = chs.map(c => { const b = by[c]; return `<div class="item"><div><b>${esc(LT_CH[c].label)}</b><div class="lim">${b.n} contoh foto · ${b.ver} terverifikasi SPV · ${b.kor} dikoreksi operator · ${b.man} isi manual · ${b.kot} dengan kotak area alat</div></div></div>`; }).join("")
    || `<div class="empty">Belum ada catatan berfoto pada rentang bulan ini.</div>`; }
/* ---- halaman Alat: AI pemeriksa (status, setujui/tolak, kembalikan, latih sekarang) ---- */
const AIP_ST = { menunggu: ["Menunggu persetujuan", "warn"], aktif: ["Sedang dipakai", "ok"], diganti: ["Pernah dipakai", ""], "tidak lulus": ["Tidak lulus ujian", ""], ditolak: ["Ditolak super admin", ""], dikembalikan: ["Dihentikan (dikembalikan)", ""], kedaluwarsa: ["Digantikan hasil latihan yang lebih baru", ""] };
const aipPct = v => v == null ? "-" : Math.round(v * 100) + "%", aipFx = v => v == null ? "-" : String(Math.round(v * 10) / 10).replace(".", ",");
const aipWkt = v => { const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})/.exec(v || ""); return m ? `${+m[3]} ${["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"][+m[2] - 1]} ${m[1]} ${m[4]}.${m[5]}` : v; };
function aipBaris(ch, r) { const L = LT_CH[ch] || { label: ch, unit: "" }, m = r.metrik;
  if (r.putusan !== "lulus") return `<li><b>${esc(L.label)}</b>: ${esc(r.putusan === "dilewati" ? "belum dilatih" : "tidak lulus")}. ${esc(r.alasan || "")}</li>`;
  const bawa = r.dibawa ? ` <i>Tetap memakai model versi ${esc(aipWkt(r.dibawa))} yang sudah disetujui sebelumnya (latihan kali ini: ${esc(r.hasilKiniPutusan === "dilewati" ? "belum cukup foto" : "tidak lulus")}).</i>` : "";
  return `<li><b>${esc(L.label)}</b>: lulus.${bawa} Diuji dengan ${r.uji} foto yang belum pernah dilihatnya: membaca benar ${aipPct(m.pemeriksaBenar)} (selisih rata-rata ${aipFx(m.galatPemeriksa)} ${esc(L.unit)}); menangkap ${aipPct(m.salahTertangkap)} angka AI utama yang salah; keliru menandai ${aipPct(m.alarmPalsu)} angka yang sudah benar. ${r.mode === "isi" ? "Boleh mengusulkan angka saat AI utama ragu." : "Hanya memeriksa."}</li>`; }
async function aipPost(jalur, isi) { const r = await fetch("api/ai-pemeriksa/" + jalur, { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(isi || {}) });
  let j = {}; try { j = await r.json(); } catch (e) {} if (!r.ok) { const e = new Error(j.pesan || j.code || "gagal"); e.code = j.code; throw e; } return j; }
/* ---- PERAGAAN (hanya di hosting uji coba *.web.app): tampilan AI pemeriksa dengan data CONTOH untuk presentasi.
   Tidak menyimpan apa pun, tidak mengirim apa pun ke server, tidak mengubah bacaan (AIP.cfg tidak disentuh). Di server perusahaan tidak pernah muncul. */
const aipDemoOn = () => window.GS_AIP_DEMO === true || (window.GS_AIP_DEMO !== false && /\.web\.app$/.test(location.hostname));
const AIP_DEMO = { st: null };
const aipDemoVer = (id, status) => ({ versi: id, status, sumber: "jadwal", lulus: ["g"], saluran: { g: { putusan: "lulus", uji: 60, mode: "cek", metrik: { pemeriksaBenar: 0.82, galatPemeriksa: 0.9, salahTertangkap: 0.9, alarmPalsu: 0.04 } }, dt: { putusan: "dilewati", alasan: "Foto latihan belum cukup." } } });
function aipDemoStat() { if (!AIP_DEMO.st) AIP_DEMO.st = { tersedia: true, demo: true, berjalan: false, aktif: null, jadwal: { tanggal: 1, jam: 2 }, minLatih: 200,
    jumlah: { g: { total: 410, terverifikasi: 300 }, dt: { total: 120, terverifikasi: 90 } }, versi: [aipDemoVer("20270201-0200", "menunggu")] };
  AIP_DEMO.st.kelola = isSuperAcct(S.op); return AIP_DEMO.st; }
function aipDemoAksi(aksi) { const st = AIP_DEMO.st, ver = st.versi, now = new Date(), who = { name: (S.op && S.op.name) || "super admin" };
  const tunggu = ver.find(v => v.status === "menunggu"), aktif = ver.find(v => v.status === "aktif");
  if (aksi === "setujui" && tunggu) { if (aktif) aktif.status = "diganti"; tunggu.status = "aktif"; tunggu.disetujui = who; tunggu.sebelumnya = aktif ? aktif.versi : null; st.aktif = tunggu.versi; return "Peragaan: AI pemeriksa versi ini mulai dipakai (contoh, tidak ada yang berubah)."; }
  if (aksi === "tolak" && tunggu) { tunggu.status = "ditolak"; return "Peragaan: hasil latihan ditolak (contoh)."; }
  if (aksi === "kembalikan" && aktif) { aktif.status = "dikembalikan"; const lama = aktif.sebelumnya && ver.find(v => v.versi === aktif.sebelumnya); if (lama) lama.status = "aktif"; st.aktif = lama ? lama.versi : null; return "Peragaan: dikembalikan ke versi sebelumnya (contoh)."; }
  return ""; }
async function aipRender(paksa) { const box = $("#aipBox"); if (!box) return; const seq = AIP.seq = (AIP.seq || 0) + 1; if (paksa) AIP.paksaTunda = true;
  let s = null; try { const r = await fetch("api/ai-pemeriksa/status", { credentials: "same-origin", cache: "no-store" }); if (r.ok) s = await r.json(); } catch (e) {}
  if (seq !== AIP.seq) return; // ada tampilan yang lebih baru
  // jangan menimpa password yang sedang diketik atau pesan hasil (mis. "Password salah") karena pembaruan data di latar
  if (!AIP.paksaTunda) { const pwEl = box.querySelector("#aip-pw"), stEl = box.querySelector("#aipStatus"); if ((pwEl && pwEl.value) || (stEl && stEl.textContent.trim()) || box.contains(document.activeElement)) return; }
  AIP.paksaTunda = false;
  if ((!s || !s.tersedia) && aipDemoOn()) s = aipDemoStat();
  AIP.demoView = !!(s && s.demo);
  if (!s || !s.tersedia) { box.innerHTML = `<p class="lim">AI pemeriksa berlatih di server perusahaan, jadi baru tersedia setelah aplikasi dipasang di sana. Foto latihan tetap terkumpul dari setiap catatan sejak sekarang.</p>`; return; }
  const J = s.jumlah || {}, ver = s.versi || [], aktif = ver.find(v => v.status === "aktif"), tunggu = ver.find(v => v.status === "menunggu"), adm = AIP.kelola = s.kelola === true; // hanya super admin (server yang menentukan): AI pemeriksa berlaku di semua departemen
  const foto = Object.keys(LT_CH).filter(ch => J[ch] && J[ch].total).map(ch => `<li>${esc(LT_CH[ch].label)}: <b>${J[ch].terverifikasi}</b> foto siap dipakai (dari ${J[ch].total}; formulir yang belum ditandatangani SPV menunggu)${J[ch].terverifikasi < s.minLatih ? ` · perlu ±${Math.ceil(s.minLatih / 0.8) - J[ch].terverifikasi} lagi sebelum bisa berlatih` : ""}</li>`).join("")
    || `<li>Belum ada foto latihan. Setiap catatan baru dengan foto alat otomatis menjadi foto latihan.</li>`;
  const pw = id => `<div class="field aip-pw"><label for="${id}">Password Anda (sebagai tanda persetujuan)</label><input id="${id}" type="password" autocomplete="current-password"></div>`;
  box.innerHTML = `${s.demo ? `<p class="aip-demo"><b>Peragaan · data contoh.</b> AI pemeriksa berlatih di server perusahaan, jadi baru tersedia setelah aplikasi dipasang di sana. Tampilan di bawah memakai angka contoh untuk memperlihatkan cara kerjanya; tombolnya bisa dicoba, tetapi tidak menyimpan dan tidak mengubah apa pun.</p>` : ""}
    <p class="lim">${s.berjalan ? "<b>Sedang berlatih…</b> Hasilnya muncul di sini setelah selesai (beberapa menit)." : s.jadwal ? `Berlatih otomatis setiap tanggal ${s.jadwal.tanggal} pukul ${String(s.jadwal.jam).padStart(2, "0")}.00 WIB, lalu diuji. Yang lulus menunggu persetujuan super admin.` : "Latihan terjadwal dimatikan di pengaturan server; tim IT dapat menyalakannya kembali."}</p>
    <h4 class="aip-h">Foto latihan</h4><ul class="aip-l">${foto}</ul>
    <h4 class="aip-h">Yang sedang dipakai</h4>
    ${aktif ? `<p>Versi <b>${esc(aipWkt(aktif.versi))}</b>, disetujui ${esc(aktif.disetujui ? aktif.disetujui.name : "-")}.</p><ul class="aip-l">${(aktif.lulus || []).map(ch => aipBaris(ch, aktif.saluran[ch])).join("")}</ul>` : `<p class="lim">Belum ada AI pemeriksa yang dipakai. Foto tetap dibaca AI utama seperti biasa.</p>`}
    ${tunggu ? `<div class="aip-tunggu"><h4 class="aip-h">Hasil latihan baru: menunggu persetujuan</h4><p>Versi <b>${esc(aipWkt(tunggu.versi))}</b> (${tunggu.sumber === "jadwal" ? "latihan terjadwal" : "latihan oleh " + esc(tunggu.oleh ? tunggu.oleh.name : "admin")}).</p><ul class="aip-l">${Object.entries(tunggu.saluran).map(([ch, r]) => aipBaris(ch, r)).join("")}</ul>
      ${adm ? `${pw("aip-pw")}<div class="lt-act"><button class="btn primary" data-aip="setujui" data-versi="${esc(tunggu.versi)}" type="button">Setujui &amp; pakai</button><button class="btn" data-aip="tolak" data-versi="${esc(tunggu.versi)}" type="button">Tolak</button></div>` : `<p class="lim">Hanya super admin yang dapat menyetujui.</p>`}</div>` : ""}
    ${adm && aktif ? `${!tunggu ? pw("aip-pw") : ""}<div class="lt-act"><button class="btn" data-aip="kembalikan" type="button">Kembalikan ke versi sebelumnya</button></div>` : ""}
    ${!adm && S.canEdit ? `<p class="lim">Menyetujui, menolak, dan mengembalikan AI pemeriksa hanya bisa dilakukan super admin, karena AI pemeriksa berlaku untuk semua departemen.</p>` : ""}
    <p class="lim" id="aipStatus" role="status"></p>
    ${ver.length ? `<details class="aip-riwayat"><summary>Riwayat latihan (${ver.length})</summary><ul class="aip-l">${ver.map(v => `<li>${esc(aipWkt(v.versi))} · ${esc((AIP_ST[v.status] || [v.status])[0])}${v.lulus && v.lulus.length ? " · " + v.lulus.map(c => esc(LT_CH[c] ? LT_CH[c].label : c)).join(", ") : ""}</li>`).join("")}</ul></details>` : ""}`;
  clearTimeout(AIP.poll); if (s.berjalan && !s.demo) AIP.poll = setTimeout(() => { if ($("#aipBox") && !$("#v-alat").hidden) aipRender(); }, 5000);
}
if ($("#aipBox")) $("#aipBox").addEventListener("click", async e => { const b = e.target.closest("[data-aip]"); if (!b || !AIP.kelola) return; const aksi = b.dataset.aip, st = $("#aipStatus");
  if (AIP.demoView && AIP_DEMO.st) { // peragaan: tanpa server, tanpa penyimpanan, tanpa log
    { const pwEl = $("#aip-pw"); if (!pwEl || !pwEl.value) { st.textContent = "Masukkan password Anda dulu."; if (pwEl) pwEl.focus(); return; } }
    if (aksi === "kembalikan" && !await askConfirm("Peragaan: hentikan AI pemeriksa versi ini dan kembali ke versi sebelumnya?")) return;
    const msg = aipDemoAksi(aksi); await aipRender(true); const st2 = $("#aipStatus"); if (st2) st2.textContent = msg; if (msg) toast(msg); return; }
  try {
    const pwEl = $("#aip-pw"), pw = pwEl ? pwEl.value : "";
    if (!pw) { st.textContent = "Masukkan password Anda dulu."; if (pwEl) pwEl.focus(); return; }
    if (aksi === "kembalikan" && !await askConfirm("Hentikan AI pemeriksa versi ini dan kembali ke versi sebelumnya?")) return;
    st.textContent = "Memeriksa password…"; b.disabled = true;
    if (!(MODE_SERVER && await window.GSAKUN.reauth(pw))) { st.textContent = "Password salah."; b.disabled = false; return; }
    await aipPost(aksi, { versi: b.dataset.versi || "" });
    toast(aksi === "setujui" ? "AI pemeriksa versi baru mulai dipakai" : aksi === "tolak" ? "Hasil latihan ditolak" : "Dikembalikan ke versi sebelumnya");
    await aipLoad(true); aipRender(true);
  } catch (err) { st.textContent = err.code === "busy" ? "Latihan sedang berjalan." : err.code === "super-only" ? "Hanya super admin yang dapat melakukan ini." : err.code === "requires-recent-login" ? "Masukkan password lagi." : "Gagal: " + (err.message || "coba lagi"); b.disabled = false; }
});
function ltInit() { const a = $("#lt-dari"), b = $("#lt-sampai"); if (!a || a.value) return; const now = new Date(), y = now.getFullYear(), m = now.getMonth() + 1; b.value = `${y}-${pad(m)}`; const p = new Date(y, m - 12, 1); a.value = `${p.getFullYear()}-${pad(p.getMonth() + 1)}`; }
async function ltPhotoBytes(id) { const u = MODE_SERVER ? await window.GSAKUN.photoUrl(id) : "/_blob/" + id; if (!u) throw new Error("foto tidak ditemukan"); const r = await fetch(u); if (!r.ok) throw new Error("foto tidak terbaca"); return new Uint8Array(await r.arrayBuffer()); }
if ($("#ltHitung")) $("#ltHitung").addEventListener("click", async () => { const st = $("#ltStatus"), a = $("#lt-dari").value, b = $("#lt-sampai").value; if (!S.canEdit || !S.db) return; if (!a || !b || a > b) { st.textContent = "Pilih rentang bulan yang benar."; return; }
  try { const rows = await ltCollect(a, b, st); S.ltRows = { a, b, rows }; ltRender(rows); st.textContent = `${rows.length} contoh foto pada ${ltMonths(a, b).length} bulan.`; } catch (e) { st.textContent = "Gagal membaca catatan. Periksa koneksi lalu coba lagi."; } });
if ($("#ltEkspor")) $("#ltEkspor").addEventListener("click", async () => { const st = $("#ltStatus"), a = $("#lt-dari").value, b = $("#lt-sampai").value, btn = $("#ltEkspor"); if (!S.canEdit || !S.db) return; if (!a || !b || a > b) { st.textContent = "Pilih rentang bulan yang benar."; return; }
  btn.disabled = true;
  try { const rows = S.ltRows && S.ltRows.a === a && S.ltRows.b === b ? S.ltRows.rows : await ltCollect(a, b, st); if (!rows.length) { st.textContent = "Tidak ada contoh untuk diekspor."; return; }
    const files = [], seen = new Map(), enc = new TextEncoder(); let gagal = 0, i = 0;
    for (const x of rows) { if (!seen.has(x.foto)) { i++; if (i % 5 === 1) { st.textContent = `Mengambil foto ${i}…`; await tickUI(); } try { const by = await ltPhotoBytes(x.foto), ext = by[0] === 0xFF && by[1] === 0xD8 ? "jpg" : by[0] === 0x52 && by[1] === 0x49 && by[8] === 0x57 ? "webp" : by[0] === 0x89 && by[1] === 0x50 ? "png" : "bin", nm = `foto/${x.foto.replace(/^foto\//, "").replace(/\.\w+$/, "").replace(/[^\w.-]/g, "_")}.${ext}`; files.push({ name: nm, data: by }); seen.set(x.foto, nm); } catch (e) { seen.set(x.foto, null); gagal++; } } }
    const keep = rows.filter(x => seen.get(x.foto)).map(x => ({ ...x, foto: seen.get(x.foto) })), by = ltSummary(keep);
    const info = { aplikasi: "CleanRoom Sense", versi: (document.querySelector('meta[name="gsense-version"]') || {}).content || "", dibuat: new Date().toISOString(), oleh: S.op ? S.op.name : "", departemen: curDept(), rentang: [a, b], ukuranMasukan: LT_IN, saluran: LT_CH, jumlah: by, fotoGagal: gagal,
      catatan: "nilai = angka akhir yang disimpan operator; mesin = angka pembaca utama; kotak = [x0,y0,x1,y1] relatif terhadap lebar & tinggi foto; terverifikasi = formulir bulan itu sudah ditandatangani SPV." };
    files.unshift({ name: "info.json", data: enc.encode(JSON.stringify(info, null, 1)) }, { name: "manifest.jsonl", data: enc.encode(keep.map(x => JSON.stringify(x)).join("\n") + "\n") });
    const blob = ltZip(files), nm = `gsense-data-latih_${curDept()}_${a}_${b}.zip`; await saveFile(nm, blob);
    audit("ai.export", { k: "ai", id: "foto-latihan", label: "Kumpulan foto latihan AI" }, { rentang: `${a} s.d. ${b}`, contoh: keep.length, foto: seen.size - gagal, gagal });
    st.textContent = `${keep.length} contoh (${seen.size - gagal} foto) diekspor ke ${nm}.${gagal ? ` ${gagal} foto tidak bisa diambil.` : ""}`; ltRender(keep);
  } catch (e) { st.textContent = "Ekspor gagal. Periksa koneksi lalu coba lagi."; } finally { btn.disabled = false; } });

