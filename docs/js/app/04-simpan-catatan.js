/* CleanRoom Sense — validasi nilai, batas Alert/Action, simpan catatan
   Bagian 4 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ================= validation & save ================= */
const minutesBetween = (a, b) => Math.abs(new Date(a) - new Date(b)) / 60000;
function specLines(r) {
  const L = lim(r), t = [];
  const range = L.tLo != null && L.tHi != null ? `${L.tLo}–${L.tHi} °C` : L.tHi != null ? `≤ ${L.tHi} °C` : L.tLo != null ? `≥ ${L.tLo} °C` : "tanpa batas";
  t.suhu = `Spek ${range}${L.tAlert != null ? ` · Alert ≥${L.tAlert}` : ""}${L.tAct != null ? ` · Action ≥${L.tAct}` : ""}`;
  t.rh = L.rhOn ? (L.rhAct != null ? `Maks ${L.rhAct}%${L.rhAlert != null ? ` · Alert ≥${L.rhAlert}` : ""}` : "Tanpa batas") : "Tidak dicatat di formulir";
  t.dpOpen = "Saat pintu dibuka ± 0 Pa";
  t.dpClosed = L.dpAct != null ? `Min ≥${L.dpAct} Pa${L.dpAlert != null ? ` · Alert ≤${L.dpAlert}` : ""} · Action ≤${L.dpAct}` : "Tanpa batas";
  return t;
}
function collect() {
  const r = room(), dp = hasDp(r), L = lim(r), val = k => S.vals[k] ? S.vals[k].v : null;
  const v = { suhu: val("suhu"), rh: L.rhOn ? val("rh") : null, dpOpen: dp ? val("dpOpen") : null, dpClosed: dp ? val("dpClosed") : null };
  const lv = r ? levels(r, v) : {}, status = worst(lv), flags = [], errors = [];
  if (v.suhu !== null && (v.suhu < -40 || v.suhu > 60)) errors.push("Nilai suhu IN tidak wajar. Foto ulang atau isi manual.");
  if (v.rh !== null && (v.rh < 0 || v.rh > 100)) errors.push("RH harus di antara 0–100%. Foto ulang atau isi manual.");
  for (const k of ["dpOpen", "dpClosed"]) if (v[k] !== null && Math.abs(v[k]) > 500) errors.push("Nilai tekanan tidak wajar (lebih dari 500 Pa).");
  const keys = ["suhu", "rh", "dpOpen", "dpClosed"];
  const manual = keys.filter(k => S.vals[k]?.m === "manual"), low = keys.filter(k => S.vals[k]?.m === "otomatis" && S.vals[k].c < 0.4);
  if (manual.length) flags.push("Sebagian nilai diisi manual. Tulis alasannya di catatan.");
  if (low.length) flags.push("Keyakinan pembacaan rendah. Cocokkan angka dengan foto.");
  if (dp && v.dpOpen != null && v.dpClosed != null && v.dpOpen >= v.dpClosed) flags.push("Tekanan pintu terbuka ≥ pintu tertutup: kemungkinan foto tertukar. Periksa label pada foto.");
  else if (dp && v.dpOpen != null && v.dpOpen > 2) flags.push("Saat pintu terbuka, tekanan seharusnya sekitar 0 Pa. Pastikan pintu benar-benar terbuka saat difoto.");
  const times = SLOTS_PH.filter(k => (k === "thermo" || dp) && S.photos[k]).map(k => S.photos[k].time).sort();
  if (times.length > 1 && minutesBetween(times[0], times[times.length - 1]) > TOL_MIN) flags.push(`Jarak waktu antarfoto lebih dari ${TOL_MIN} menit.`);
  const tT = S.photos.thermo?.time;
  if (tT && !inWindow(tT)) flags.push("Foto di luar jam pemantauan 11.00–14.00 WIB. Catatan ini hanya masuk formulir bila tidak ada catatan lain di jam tersebut.");
  const e = r && todayByRoom()[r.id];
  if (e && tT && e.some(x => x.type !== "libur" && minutesBetween(x.waktu, tT) < DUP_MIN)) flags.push(`Ruangan ini sudah dicatat dalam ${DUP_MIN} menit terakhir. Pastikan bukan catatan ganda.`);
  return { r, v, lv, status, flags, errors, dp, manual, L };
}
function evaluate() {
  const { r, lv, status, flags, errors, manual } = collect(), sp = r ? specLines(r) : {};
  for (const k of ["suhu", "rh", "dpOpen", "dpClosed"]) { const el = $("#ro-" + k); el.classList.toggle("oos", lv[k] === "action"); el.classList.toggle("alert", lv[k] === "alert"); el.querySelector(".spec").textContent = sp[k] || ""; }
  const NM = { suhu: "suhu", rh: "RH", dpClosed: "tekanan pintu tertutup" };
  let h = "";
  if (errors.length) h += `<div class="notice oos"><ul>${errors.map(x => `<li>${esc(x)}</li>`).join("")}</ul></div>`;
  const act = Object.keys(lv).filter(k => lv[k] === "action"), alr = Object.keys(lv).filter(k => lv[k] === "alert");
  if (act.length) h += `<div class="notice oos"><b>Action Limit:</b> ${act.map(k => NM[k]).join(", ")}. Segera laporkan melalui Non Conformance dan hentikan proses. Tulis No. NC / tindakan di catatan.</div>`;
  if (alr.length) h += `<div class="notice warn"><b>Alert Limit:</b> ${alr.map(k => NM[k]).join(", ")}. Laporkan melalui Non Conformance (proses tetap berjalan). Tulis No. NC di catatan.</div>`;
  if (flags.length) h += `<div class="notice warn"><b>Perlu diperiksa</b><ul>${flags.map(f => `<li>${esc(f)}</li>`).join("")}</ul></div>`;
  $("#flags").innerHTML = h;
  $("#noteLbl").textContent = status !== "ok" ? "No. NC / tindakan (wajib karena Alert/Action)" : manual.length ? "Alasan isi manual (wajib)" : "Catatan (opsional)";
}
$("#in-note").addEventListener("input", evaluate);

// kompres salinan foto untuk arsip (pembacaan & latihan model tetap memakai resolusi penuh di memori)
// v144: target ~20 KB (lebar 600 px) — angka layar, jarum Magnehelic dan foto jauh tetap terbaca; ruang simpan ±40% lebih hemat
const STORE_TARGET = 20 * 1024;
async function compressForStorage(blob) {
  let bmp; try { bmp = await createImageBitmap(blob); } catch (e) { return { blob, type: blob.type || "image/jpeg" }; }
  const enc = (c, type, q) => new Promise(r => c.toBlob(b => r(b), type, q));
  let best = null;
  for (const maxW of [600, 540]) {
    const s = Math.min(1, maxW / bmp.width), c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    const ctx = c.getContext("2d"); ctx.imageSmoothingQuality = "high"; ctx.drawImage(bmp, 0, 0, c.width, c.height);
    for (const q of [0.5, 0.42, 0.36, 0.3]) {
      let b = await enc(c, "image/webp", q);
      if (!b || b.type !== "image/webp") b = await enc(c, "image/jpeg", q); // HP tanpa dukungan WebP
      if (b && (!best || b.size < best.blob.size)) best = { blob: b, type: b.type };
      if (b && b.size <= STORE_TARGET) return best;
    }
  }
  return best || { blob, type: blob.type || "image/jpeg" };
}
const CLOCK_MAX_SKEW = 5 * 60 * 1000;
const APP_TZ_MIN = -420; /* WIB (UTC+7): jam di formulir CRS-F01 memakai waktu setempat pabrik */
async function clockGuard(st) { // waktu catatan memakai jam perangkat: tolak bila berbeda > 5 menit dari jam server
  if (new Date().getTimezoneOffset() !== APP_TZ_MIN) { const z = -new Date().getTimezoneOffset() / 60; st.textContent = `Zona waktu HP bukan WIB (sekarang UTC${z >= 0 ? "+" : ""}${z}). Atur Tanggal & Waktu ke otomatis / Asia/Jakarta, lalu foto ulang.`; audit("record.tz_reject", { k: "ruangan", id: S.roomId || "", label: room() ? roomLabel(room()) : "" }, { zona: "UTC" + (z >= 0 ? "+" : "") + z }); return null; }
  const tn = await trustedNow();
  if (tn.src === "server" && tn.skew > CLOCK_MAX_SKEW) { st.textContent = `Jam perangkat berbeda ${Math.round(tn.skew / 60000)} menit dari jam server. Perbaiki tanggal & jam HP (atur otomatis), lalu foto ulang.`; audit("record.clock_reject", { k: "ruangan", id: S.roomId || "", label: room() ? roomLabel(room()) : "" }, { selisih_menit: Math.round(tn.skew / 60000), jam_perangkat: isoLocal(new Date()), jam_server: isoLocal(tn.t) }); return null; }
  return { src: tn.src, skewS: Math.round(tn.skew / 1000) };
}
async function appendEntry(entry) {
  entry.ms = Date.now(); /* jam pembuatan (milidetik); diperiksa server: tidak boleh beda >30 menit dari jam server */
  const month = entry.waktu.slice(0, 7), ref = S.db.doc(`${DCOL("records")}/${entry.roomId}_${month.replace("-", "")}`); if (typeof ref.append === "function") { await ref.append("entries", entry, { roomId: entry.roomId, month }); return; } const _r0 = ref /* koleksi catatan departemen yang sedang dikelola (records, records_qc, ...) */, holder = S.uid || "anon-" + uid8();
  for (let i = 0; i < 6; i++) {
    const got = await ref.acquire({ holder, ttlMs: 15000 });
    if (!got.acquired) { await new Promise(r => setTimeout(r, 600 + Math.random() * 900)); continue; }
    const snap = await ref.get(), d = snap.exists ? snap.data() : {};
    const entries = Array.isArray(d.entries) ? d.entries.slice() : []; entries.push(entry);
    await ref.set({ roomId: entry.roomId, month, entries }); return;
  }
  throw { code: "busy" };
}
$("#saveBtn").addEventListener("click", async () => {
  const st = $("#saveStatus");
  if (!S.db) { st.textContent = "Penyimpanan tidak tersedia di tampilan ini."; return; }
  if (!S.op) { st.textContent = "Masuk terlebih dahulu."; return; }
  const { r, v, lv, status, flags, errors, dp, manual, L } = collect(), note = $("#in-note").value.trim();
  if (!r) { st.textContent = "Pilih ruangan terlebih dahulu."; return; }
  if (!S.photos.thermo) { st.textContent = "Ambil foto thermohygrometer terlebih dahulu."; return; }
  if (dp) { const miss = ["gOpen", "gClosed"].filter(k => !S.photos[k]); if (miss.length) { st.textContent = "Lengkapi foto: " + miss.map(k => PHOTO_LBL[k].toLowerCase()).join(", ") + "."; return; } }
  if (v.suhu === null || (L.rhOn && !(thermoProf(r) || {}).noRh && v.rh === null) || (dp && (v.dpOpen === null || v.dpClosed === null))) { st.textContent = "Nilai belum lengkap."; return; }
  if (errors.length) { st.textContent = "Perbaiki nilai yang tidak wajar sebelum menyimpan."; return; }
  if ((status !== "ok" || manual.length) && !note) { st.textContent = status !== "ok" ? "Hasil berada pada Alert/Action Limit. Isi No. NC / tindakan di catatan." : "Isi alasan pengisian manual di kolom catatan."; $("#in-note").focus(); return; }
  $("#saveBtn").disabled = true; st.textContent = "Memeriksa jam…";
  const jam = await clockGuard(st); if (!jam) { $("#saveBtn").disabled = false; return; }
  if (Math.abs(Date.now() - new Date(S.photos.thermo.time).getTime()) > 30 * 60 * 1000) { st.textContent = "Foto thermohygro diambil lebih dari 30 menit lalu. Foto ulang agar waktu catatan sesuai."; $("#saveBtn").disabled = false; return; }
  try {
    const foto = {}, fotoKB = {};
    if (S.assets) for (const k of SLOTS_PH) if (S.photos[k] && (k === "thermo" || dp)) {
      st.textContent = "Mengompres & mengunggah foto…";
      const c = await compressForStorage(S.photos[k].blob);
      foto[k] = (await S.assets.upload(c.blob, { type: c.type })).id; fotoKB[k] = Math.round(c.blob.size / 1024);
    }
    st.textContent = "Menyimpan…";
    const meta = k => S.vals[k] ? { metode: S.vals[k].m, keyakinan: S.vals[k].c ?? null, terbaca: S.vals[k].auto ?? null, ...(S.vals[k].mesin != null ? { mesin: S.vals[k].mesin } : {}) } : null; // mesin = angka mesin baca sebelum koreksi hasil belajar
    await appendEntry({
      id: uid8() + uid8(), type: "catat", roomId: r.id, roomName: r.name, noRuang: r.noRuang || "",
      operatorId: S.op.id, operatorName: S.op.name, parafV: (S.ops[S.op.id] && S.ops[S.op.id].parafV) || null,
      waktu: S.photos.thermo.time, waktuBuka: dp ? S.photos.gOpen.time : null, waktuTutup: dp ? S.photos.gClosed.time : null,
      suhu: v.suhu, rh: v.rh, rhOn: L.rhOn, dpOpen: v.dpOpen, dpClosed: v.dpClosed, dp: v.dpClosed,
      status, lv, flags, catatan: note, foto, fotoKB,
      latih: (() => { const o = {}; for (const k of SLOTS_PH) if (foto[k] && S.latih && S.latih[k]) o[k] = S.latih[k]; return Object.keys(o).length ? o : null; })(),
      baca: { suhu: meta("suhu"), rh: meta("rh"), dpOpen: dp ? { ...meta("dpOpen"), olehModel: !!S.photos.gOpen?.byModel } : null, dpClosed: dp ? { ...meta("dpClosed"), olehModel: !!S.photos.gClosed?.byModel } : null, profilThermo: S.photos.thermo.profId || null, profilGauge: dp ? (S.photos.gClosed.profId || null) : null },
      spek: { std: r.std || null, ...L, hasDp: dp }, jam, userId: S.uid || null, dibuat: new Date().toISOString()
    });
    if (dp) for (const [pk, vk] of [["gOpen", "dpOpen"], ["gClosed", "dpClosed"]]) if (S.photos[pk]?.U && S.photos[pk].profId) learnFrom(S.photos[pk].profId, S.photos[pk].U, v[vk], S.vals[vk]?.m).catch(() => {});
    if (S.thTH) { const tp = S.devices.thermo.find(x => x.id === S.thTH.prof); if (tp) learnThermo(tp, S.thTH.TH, { suhu: v.suhu, rh: v.rh }).catch(() => {}); S.thTH = null; }
    if (S.dialTH) { const dp2 = S.devices.thermo.find(x => x.id === S.dialTH.prof); if (dp2) { if (S.dialTH.s && v.suhu != null) learnRidge("dlS", dp2, S.dialTH.s, v.suhu).catch(() => {}); if (S.dialTH.r && v.rh != null) learnRidge("dlR", dp2, S.dialTH.r, v.rh).catch(() => {}); } S.dialTH = null; }
    if (S.ligTH) { const lp = S.devices.thermo.find(x => x.id === S.ligTH.prof); if (lp && v.suhu != null) learnLIG(lp, S.ligTH, v.suhu).catch(() => {}); S.ligTH = null; }
    if (S.aiEx) { const it = []; if (dp) for (const [pk, vk] of [["gOpen", "dpOpen"], ["gClosed", "dpClosed"]]) if (S.aiEx[pk] && v[vk] != null) it.push([S.aiEx[pk], v[vk]]);
      const th = S.aiEx.thermo; if (th) { if (th.suhu && v.suhu != null) it.push([th.suhu, v.suhu]); if (th.rh && v.rh != null) it.push([th.rh, v.rh]); }
      (async () => { for (const [e, t] of it) { try { await learnAI(e.ch, r.id, e.v, t, e.s, e.k); } catch (err) {} } })(); S.aiEx = {}; }
    toast(`${roomLabel(r)} tersimpan`);
    st.textContent = S.assets ? "" : "Tersimpan tanpa foto: akun ini tidak punya izin menyimpan foto di halaman ini.";
    clearForm(); S.roomId = null; $("#recForm").hidden = true; renderGrid(); fxSaved(r.id); window.scrollTo({ top: 0 });
  } catch (e) {
    const c = e && e.code;
    st.textContent = c === "busy" ? "Data ruangan sedang disimpan pengguna lain. Coba simpan lagi." : c === "quota_exceeded" ? "Kapasitas penyimpanan penuh. Hubungi pemilik aplikasi." : (c === "kuota-penuh" || c === "disk-penuh") ? "Ruang foto di server penuh, catatan BELUM tersimpan. Segera hubungi admin/IT, lalu catat di formulir kertas sementara." : (c === "invalid_argument" || c === "permission-denied") ? "Tidak diizinkan menyimpan. Muat ulang aplikasi (mungkin ada versi baru), lalu coba lagi." : "Gagal menyimpan. Periksa koneksi lalu coba lagi.";
  } finally { $("#saveBtn").disabled = false; }
});
$("#liburBtn").addEventListener("click", async () => {
  const r = room(); if (!r || !S.db || !S.op) return;
  const why = $("#in-note").value.trim(), st = $("#saveStatus");
  if (!why) { st.textContent = "Tulis alasan libur di kolom catatan (misal: hari libur nasional, ruangan tidak beroperasi), lalu tekan Tandai libur lagi."; $("#in-note").focus(); return; }
  const jam = await clockGuard(st); if (!jam) return;
  if (!await askConfirm(`Tandai ${roomLabel(r)} LIBUR untuk hari ini (${fmtTime(isoLocal(new Date())).slice(0, 10)})? Di formulir, kolom nilai diisi "-" dan Keterangan "Libur".`)) return;
  try {
    await appendEntry({ id: uid8() + uid8(), type: "libur", roomId: r.id, roomName: r.name, noRuang: r.noRuang || "", operatorId: S.op.id, operatorName: S.op.name, waktu: isoLocal(new Date()), status: "libur", catatan: why, jam, userId: S.uid || null, dibuat: new Date().toISOString() });
    audit("record.libur", { k: "ruangan", id: r.id, label: roomLabel(r) }, { tanggal: isoLocal(new Date()).slice(0, 10), alasan: why });
    toast(`${roomLabel(r)} ditandai libur`); clearForm(); S.roomId = null; $("#recForm").hidden = true; renderGrid();
  } catch (e) { toast("Gagal menyimpan. Coba lagi."); }
});
function clearForm() {
  SLOTS_PH.forEach(k => { if (S.photos[k]?.url) URL.revokeObjectURL(S.photos[k].url); S.photos[k] = null; renderShot(k); });
  S.vals = { suhu: null, rh: null, dpOpen: null, dpClosed: null }; S.aiEx = {}; S.latih = {}; $("#in-note").value = ""; $("#saveStatus").textContent = ""; $("#flags").innerHTML = ""; renderVals();
}

