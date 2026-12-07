/* CleanRoom Sense — tema, avatar, log aktivitas
   Bagian 12 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ================= tema tampilan: Terang (bawaan) / Gelap / Otomatis (ikut perangkat) ================= */
const THEMES = ["light", "dark", "auto"], THEME_LBL = { light: "Terang", dark: "Gelap", auto: "Otomatis" };
function applyTheme(m, save) { if (!THEMES.includes(m)) m = "light"; document.documentElement.setAttribute("data-app-theme", m); $("#mnavThemeLbl").textContent = "Tema: " + THEME_LBL[m]; if (save) { try { localStorage.setItem("gsense-theme", m); } catch (e) {} } }
$("#mnavTheme").addEventListener("click", () => themeSwitch(THEMES[(THEMES.indexOf(document.documentElement.getAttribute("data-app-theme") || "light") + 1) % THEMES.length]));
applyTheme(document.documentElement.getAttribute("data-app-theme") || "light", false);
/* ================= avatar akun ================= */
const AV_STAGE = 240, AV_OUT = 160, AV_THUMB = 56, AV = { bmp: null, zoom: 1, px: .5, py: .5 };
S.myAvatar = null;
function initialsOf(n) { return String(n || "?").split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join(""); }
function paintAvatar() {
  const img = $("#sbAvatarImg"), has = !!(S.op && S.myAvatar);
  img.hidden = !has; if (has) img.src = "data:image/jpeg;base64," + S.myAvatar; else img.removeAttribute("src");
  $("#sbAvatarTxt").hidden = has;
}
// tata letak potongan persegi: foto selalu menutup penuh kotak; px/py = posisi geser 0..1 (0,5 = tengah)
function avatarLayout(iw, ih, size, zoom, px, py) {
  const s = Math.max(size / iw, size / ih) * zoom, dw = iw * s, dh = ih * s, cl = v => Math.min(1, Math.max(0, v));
  return { dw, dh, ox: -(dw - size) * cl(px), oy: -(dh - size) * cl(py), slackX: Math.max(0, dw - size), slackY: Math.max(0, dh - size) };
}
async function loadMyAvatar() {
  if (!S.op || !S.db) return; const id = S.op.id;
  try { const sn = await S.db.doc("avatars/" + id).get(); if (S.op && S.op.id === id) { S.myAvatar = sn.exists ? b64ok(sn.data().img) : null; paintAvatar(); refreshChips(); setTimeout(ensureMyThumb, 1800); } } catch (e) {}
}
async function saveAvatar(b64, thumb) {
  if (!S.op || !S.db) throw new Error("tidak ada sesi");
  const id = S.op.id, at = new Date().toISOString();
  await S.db.doc("avatars/" + id).set({ img: b64, at });
  if (thumb) { await S.db.doc("avthumb/" + id).set({ t: thumb, at }); S.thumbs[id] = thumb; }
  S.myAvatar = b64; paintAvatar(); refreshChips();
}
async function deleteAvatar() {
  if (!S.op || !S.db) throw new Error("tidak ada sesi");
  const id = S.op.id; await S.db.doc("avatars/" + id).delete(); try { await S.db.doc("avthumb/" + id).delete(); } catch (e) {}
  delete S.thumbs[id]; S.myAvatar = null; paintAvatar(); refreshChips();
}
function refreshChips() { if (!S.op) return; renderGrid(); fillFormHead(); if (!$("#v-dash").hidden) renderDash(); if (!$("#v-riwayat").hidden) renderHistory(); }
function thumbFromB64(b64) { // avatar lama (tanpa thumbnail): buat thumbnail dari gambar tersimpan
  return new Promise((res, rej) => { const im = new Image(); im.onload = () => { const c = document.createElement("canvas"); c.width = c.height = AV_THUMB; c.getContext("2d").drawImage(im, 0, 0, AV_THUMB, AV_THUMB); res(c.toDataURL("image/jpeg", 0.8).split(",")[1]); }; im.onerror = rej; im.src = "data:image/jpeg;base64," + b64; });
}
async function ensureMyThumb() {
  if (!S.op || !S.db || !S.myAvatar || S.thumbs[S.op.id]) return; const id = S.op.id;
  try { const t = await thumbFromB64(S.myAvatar); if (S.op && S.op.id === id && !S.thumbs[id]) { await S.db.doc("avthumb/" + id).set({ t, at: new Date().toISOString() }); S.thumbs[id] = t; refreshChips(); } } catch (e) {}
}
function openAv() {
  if (!S.op) return;
  Object.assign(AV, { bmp: null, zoom: 1, px: .5, py: .5 });
  $("#av-zoom").value = "1"; $("#av-zoomv").textContent = "1.0×"; $("#avCtl").hidden = true; $("#av-status").textContent = ""; $("#av-save").disabled = true; $("#av-file").value = ""; $("#avCanvas").hidden = true;
  const has = !!S.myAvatar; $("#avImg").hidden = !has; if (has) $("#avImg").src = "data:image/jpeg;base64," + S.myAvatar; else $("#avImg").removeAttribute("src");
  $("#avInit").hidden = has; $("#avInit").textContent = initialsOf(S.op.name); $("#av-del").hidden = !has;
  $("#avDlg").showModal();
}
function drawAv() {
  const cv = $("#avCanvas"), b = AV.bmp; if (!b) return; const ctx = cv.getContext("2d"); if (!ctx) return;
  const L = avatarLayout(b.width, b.height, AV_STAGE, AV.zoom, AV.px, AV.py);
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, AV_STAGE, AV_STAGE); ctx.imageSmoothingQuality = "high"; ctx.drawImage(b, L.ox, L.oy, L.dw, L.dh);
}
function renderAvatarB64(size, q) { // 160x160 (kartu profil) dan 56x56 (thumbnail di catatan), latar putih bila foto transparan
  size = size || AV_OUT; const c = document.createElement("canvas"); c.width = c.height = size; const x = c.getContext("2d"), k = size / AV_STAGE, L = avatarLayout(AV.bmp.width, AV.bmp.height, AV_STAGE, AV.zoom, AV.px, AV.py);
  x.fillStyle = "#fff"; x.fillRect(0, 0, size, size); x.imageSmoothingQuality = "high"; x.drawImage(AV.bmp, L.ox * k, L.oy * k, L.dw * k, L.dh * k);
  return c.toDataURL("image/jpeg", q || 0.86).split(",")[1];
}
$("#av-pick").addEventListener("click", () => $("#av-file").click());
$("#av-file").addEventListener("change", async () => {
  const f = $("#av-file").files[0]; if (!f) return; const st = $("#av-status"); st.textContent = "";
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" }); if (AV.bmp && AV.bmp.close) AV.bmp.close();
    Object.assign(AV, { bmp, zoom: 1, px: .5, py: .5 }); $("#av-zoom").value = "1"; $("#av-zoomv").textContent = "1.0×";
    $("#avImg").hidden = true; $("#avInit").hidden = true; $("#avCanvas").hidden = false; $("#avCtl").hidden = false; $("#av-save").disabled = false; drawAv();
  } catch (e) { st.textContent = "Foto tidak dapat dibuka. Gunakan file JPG atau PNG."; }
});
$("#av-zoom").addEventListener("input", () => { AV.zoom = Number($("#av-zoom").value); $("#av-zoomv").textContent = AV.zoom.toFixed(1) + "×"; drawAv(); });
{ // geser dengan jari/mouse, atau tombol panah
  let drag = null; const cv = $("#avCanvas");
  cv.addEventListener("pointerdown", e => { if (!AV.bmp) return; try { cv.setPointerCapture(e.pointerId); } catch (x) {} drag = { x: e.clientX, y: e.clientY, px: AV.px, py: AV.py }; });
  cv.addEventListener("pointermove", e => {
    if (!drag || !AV.bmp) return; const L = avatarLayout(AV.bmp.width, AV.bmp.height, AV_STAGE, AV.zoom, AV.px, AV.py), k = AV_STAGE / (cv.getBoundingClientRect().width || AV_STAGE), cl = v => Math.min(1, Math.max(0, v));
    AV.px = L.slackX ? cl(drag.px - (e.clientX - drag.x) * k / L.slackX) : .5; AV.py = L.slackY ? cl(drag.py - (e.clientY - drag.y) * k / L.slackY) : .5; drawAv();
  });
  const end = () => { drag = null; }; cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  cv.addEventListener("keydown", e => { if (!AV.bmp) return; const d = { ArrowLeft: [-.05, 0], ArrowRight: [.05, 0], ArrowUp: [0, -.05], ArrowDown: [0, .05] }[e.key]; if (!d) return; e.preventDefault();
    AV.px = Math.min(1, Math.max(0, AV.px + d[0])); AV.py = Math.min(1, Math.max(0, AV.py + d[1])); drawAv(); });
}
$("#av-save").addEventListener("click", async () => {
  const st = $("#av-status"); if (!AV.bmp) return; $("#av-save").disabled = true; st.textContent = "Menyimpan…";
  try { await saveAvatar(renderAvatarB64(AV_OUT, 0.86), renderAvatarB64(AV_THUMB, 0.8)); toast("Avatar disimpan"); $("#avDlg").close(); }
  catch (e) { st.textContent = "Gagal menyimpan avatar. Pastikan akun Anda punya akses tulis (Contributor)."; $("#av-save").disabled = false; }
});
$("#av-del").addEventListener("click", async () => {
  if (!await askConfirm("Hapus avatar dan kembali memakai inisial?")) return;
  try { await deleteAvatar(); toast("Avatar dihapus"); $("#avDlg").close(); } catch (e) { $("#av-status").textContent = "Gagal menghapus avatar. Coba lagi."; }
});
$("#av-cancel").addEventListener("click", () => $("#avDlg").close());
$("#avDlg").addEventListener("close", () => { if (AV.bmp && AV.bmp.close) AV.bmp.close(); AV.bmp = null; });
$("#sbAvatar").addEventListener("click", () => { closeMnav(); openAv(); });
$("#mnavAv").addEventListener("click", () => setTimeout(() => { closeMnav(); openAv(); }, 120));

/* ================= log aktivitas (jejak audit) ================= */
const AUDIT_ACT = {
  "room.add": ["Ruangan", "Ruangan ditambahkan", "info"], "room.update": ["Ruangan", "Pengaturan ruangan diubah", "warn"], "room.delete": ["Ruangan", "Ruangan dihapus", "bad"],
  "account.create": ["Akun", "Akun dibuat", "info"], "account.div": ["Akun", "Divisi SPV diubah", "warn"], "account.nik": ["Akun", "NIK diubah", "warn"], "account.role": ["Akun", "Peran diubah", "warn"], "account.dept": ["Akun", "Departemen dipindah", "warn"], "dept.gauge": ["Departemen", "Pengaturan Magnehelic departemen diubah", "warn"], "dept.recap": ["Departemen", "Pengaturan Rekap Tahunan departemen diubah", "warn"], "account.admin": ["Akun", "Status admin diubah", "warn"], "account.active": ["Akun", "Akun diaktifkan / dinonaktifkan", "warn"], "account.reset_pw": ["Akun", "Password direset admin", "warn"], "account.pw_change": ["Akun", "Password diganti sendiri", ""],
  "paraf.upload": ["Paraf", "Spesimen paraf diunggah", "info"], "paraf.import": ["Paraf", "Spesimen paraf diimpor dari PDF", "info"],
  "signoff.sign": ["Tanda tangan", "Bulan ditandatangani", "ok"], "signoff.reject": ["Tanda tangan", "Penandatanganan ditolak", "bad"],
  "login.fail": ["Login", "Login gagal", ""], "login.remember": ["Login", "Login diingat di perangkat", "info"], "login.lock": ["Login", "Akun terkunci sementara", "bad"],
  "device.add": ["Alat & AI", "Profil alat ditambahkan", "info"], "device.update": ["Alat & AI", "Profil alat diubah", "warn"], "device.delete": ["Alat & AI", "Profil alat dihapus", "bad"],
  "model.setting": ["Alat & AI", "Pengaturan model AI diubah", "warn"], "ai.export": ["Alat & AI", "Kumpulan foto latihan diunduh", "info"], "ai.latih": ["Alat & AI", "AI pemeriksa dilatih & diuji", "info"], "ai.setujui": ["Alat & AI", "AI pemeriksa versi baru disetujui", "warn"], "ai.tolak": ["Alat & AI", "Hasil latihan AI pemeriksa ditolak", "info"], "ai.kembalikan": ["Alat & AI", "AI pemeriksa dikembalikan ke versi sebelumnya", "warn"], "model.update": ["Alat & AI", "Model AI diperbarui", "info"], "model.reset": ["Alat & AI", "Model AI direset", "bad"],
  "export.run": ["Ekspor", "Berkas diekspor", ""], "audit.mismatch": ["Log", "Segel log tidak cocok", "bad"],
  "foto.periksa": ["Log", "Keutuhan foto bukti diperiksa", "info"], "foto.bermasalah": ["Log", "Foto bukti hilang atau berubah", "bad"],
};
const AUDIT_CATS = ["Ruangan", "Akun", "Paraf", "Tanda tangan", "Login", "Alat & AI", "Ekspor", "Log"];
const AUDIT_KEY = { hasil: "Hasil", sidikBaru: "Sidik baru", hilang: "Foto hilang", berubah: "Foto berubah", berlaku: "Berlaku", nik: "NIK", divisi: "Divisi", div: "Divisi", sumber: "Sumber", jumlah: "Jumlah", gagal: "Gagal", tanpaKolom: "Tanpa kolom di form rekap", name: "Nama", noRuang: "No Ruangan", std: "Standar", tLo: "Suhu min", tHi: "Suhu maks", tAlert: "Alert suhu", tAct: "Action suhu", rhOn: "RH dipakai", rhAlert: "Alert RH", rhAct: "Action RH", hasDp: "Magnehelic", dpAlert: "Alert tekanan", dpAct: "Action tekanan", tprof: "Profil thermo", gprof: "Profil gauge",
  peran: "Peran", admin: "Admin", aktif: "Aktif", versi: "Versi", percobaan: "Percobaan ke", sebab: "Sebab", format: "Format", ruangan: "Ruangan", peringatan: "Peringatan", learnLocked: "Belajar dikunci", modelOff: "Model dimatikan", jenis: "Jenis", contoh: "Contoh latihan", selisih: "Selisih model (Pa)", dasar: "Selisih metode dasar (Pa)", selisihMesin: "Selisih mesin baca", selisihKoreksi: "Selisih setelah koreksi", koreksi: "Koreksi", hatiHati: "Mode hati-hati", salahSaatYakin: "Salah saat yakin", otomatis: "Otomatis", wajib: "Wajib ganti", pertama: "Akun pertama", slant: "Kemiringan", step: "Langkah", minVal: "Nilai min", maxVal: "Nilai maks" };
const AUDIT_WHY = { password_salah: "password salah", tanpa_spesimen: "belum ada spesimen paraf", jam_beda: "jam perangkat berbeda > 5 menit dari server", bulan_berjalan: "bulan belum berakhir", spesimen_hilang: "gambar spesimen paraf tidak ditemukan", sudah_spv: "sudah ditandatangani SPV", spv_belum: "SPV belum menandatangani", sudah_head: "sudah ditandatangani Dept Head", data_berubah: "data berubah setelah SPV menandatangani", paraf_berubah: "gambar paraf berubah setelah SPV menandatangani" };
function canon(v) { if (v === null || v === undefined) return "null"; if (typeof v !== "object") return JSON.stringify(v); if (Array.isArray(v)) return "[" + v.map(canon).join(",") + "]"; return "{" + Object.keys(v).sort().map(k => JSON.stringify(k) + ":" + canon(v[k])).join(",") + "}"; }
const evBody = e => canon([e.t, e.by, e.act, e.obj, e.det]);
const evHash = e => sha256hex(evBody(e));
S.auditQ = []; S.auditFail = false;
async function audit(act, obj, det, by) { // catat satu kejadian; tidak pernah membuat tindakan utama gagal
  if (!S.db) return;
  try {
    const d = new Date(), loc = isoLocal(d), who = by || (S.op ? { id: S.op.id, name: S.op.name || "", role: roleOf(S.op) } : { id: "", name: "", role: null });
    const ev = { id: d.toISOString().replace(/\D/g, "") + "_" + uid8().slice(0, 4), t: d.toISOString(), day: loc.slice(0, 10), month: loc.slice(0, 7), by: who, act, obj: obj || {}, det: det || {} };
    ev.h = await evHash(ev); S.auditQ.push({ ev, tries: 0, col: DCOL("audit") }); return flushAudit();
  } catch (e) {}
}
async function flushAudit() { // gagal simpan -> tetap di antrean dan dicoba lagi (tiap menit, atau saat kejadian berikutnya)
  if (S.auditBusy || !S.db) return; S.auditBusy = true;
  try { if (MODE_SERVER) { const keep = []; for (const it of S.auditQ.splice(0)) { try { await S.db.doc((it.col || DCOL("audit")) + "/" + it.ev.id).set(it.ev); S.auditFail = false; } catch (e) { it.tries++; S.auditFail = true; if (e && e.code === "unavailable") { keep.push(it); continue; } if (it.tries < 30) keep.push(it); } } S.auditQ.push(...keep); return; }
    while (S.auditQ.length) { const it = S.auditQ[0]; try { await S.db.doc(DCOL("audit") + "/" + it.ev.id).set(it.ev); S.auditQ.shift(); S.auditFail = false; } catch (e) { it.tries++; S.auditFail = true; break; } } } finally { S.auditBusy = false; }
}
setInterval(() => { if (S.auditQ.length) flushAudit(); }, 60000);
const asV = v => v === undefined ? null : (v !== null && typeof v === "object" ? "(diubah)" : v);
function diffObj(a, b) { const out = {}; for (const k of new Set([...Object.keys(a || {}), ...Object.keys(b || {})])) { const x = a ? a[k] : undefined, y = b ? b[k] : undefined; if (canon(x) !== canon(y)) out[k] = [asV(x), asV(y)]; } return out; }
const pickRoom = r => { const o = {}; for (const k of ["name", "noRuang", "std", "tLo", "tHi", "tAlert", "tAct", "rhOn", "rhAlert", "rhAct", "hasDp", "dpAlert", "dpAct"]) if (r[k] !== undefined && r[k] !== null) o[k] = r[k]; return o; };
function auditRooms(prev, next) {
  const pm = new Map(prev.map(r => [r.id, r])), nm = new Map(next.map(r => [r.id, r]));
  for (const r of next) { const o = pm.get(r.id), obj = { k: "ruangan", id: r.id, label: roomLabel(r) }; if (!o) audit("room.add", obj, pickRoom(r)); else { const d = diffObj(o, r); if (Object.keys(d).length) audit("room.update", obj, d); } }
  for (const r of prev) if (!nm.has(r.id)) audit("room.delete", { k: "ruangan", id: r.id, label: roomLabel(r) }, pickRoom(r));
}
function auditDevices(prev, next) {
  for (const kind of ["thermo", "gauge"]) {
    const pm = new Map((prev[kind] || []).map(p => [p.id, p])), nm = new Map((next[kind] || []).map(p => [p.id, p]));
    for (const p of next[kind] || []) { const o = pm.get(p.id), obj = { k: kind, id: p.id, label: p.name };
      if (!o) audit("device.add", obj, { jenis: kind }); else { const d = diffObj(o, p), ks = Object.keys(d); if (ks.length) audit(ks.every(k => k === "learnLocked" || k === "modelOff") ? "model.setting" : "device.update", obj, d); } }
    for (const p of prev[kind] || []) if (!nm.has(p.id)) audit("device.delete", { k: kind, id: p.id, label: p.name }, { jenis: kind });
  }
}
// segel: sidik semua kejadian satu bulan; disimpan saat SPV menandatangani, dicocokkan lagi saat ekspor dan di tab Log
async function auditDigest(month) {
  try { const snap = await S.db.collection(DCOL("audit")).where("month", "==", month).get(), ev = snap.docs.map(d => d.data()).sort((a, b) => a.t < b.t ? -1 : a.t > b.t ? 1 : a.id < b.id ? -1 : 1);
    return { n: ev.length, h: await sha256hex(ev.map(e => e.h).join(",")) }; } catch (e) { return null; }
}
const AU = { all: [], bad: new Set() };
const auV = v => v === null || v === undefined ? "–" : v === true ? "ya" : v === false ? "tidak" : str(v);
const BADK = new Set(["__proto__", "constructor", "prototype", "toString", "valueOf", "toJSON", "toLocaleString", "hasOwnProperty", "isPrototypeOf", "propertyIsEnumerable"]);
const safeDeep = v => Array.isArray(v) ? v.map(safeDeep) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter(([k]) => !BADK.has(k)).map(([k, x]) => [k, safeDeep(x)])) : v; // log dari penyimpanan: kunci yang merusak objek dibuang
const keyLbl = k => AUDIT_KEY[k] || k;
const valLbl = (k, v) => k === "sebab" ? (AUDIT_WHY[v] || v) : auV(v);
function detText(det) { return Object.entries(det || {}).map(([k, v]) => Array.isArray(v) && v.length === 2 ? `${keyLbl(k)}: ${valLbl(k, v[0])} → ${valLbl(k, v[1])}` : `${keyLbl(k)}: ${valLbl(k, v)}`).join("; "); }
function detHtml(det) { return Object.entries(det || {}).map(([k, v]) => Array.isArray(v) && v.length === 2 ? `<span class="df"><b>${esc(keyLbl(k))}</b>${esc(valLbl(k, v[0]))}<i>→</i>${esc(valLbl(k, v[1]))}</span>` : `<span class="df"><b>${esc(keyLbl(k))}</b>${esc(valLbl(k, v))}</span>`).join(""); }
const actInfo = a => AUDIT_ACT[a] || ["Lainnya", a || "?", ""];
$("#au-cat").innerHTML = `<option value="">Semua kategori</option>` + AUDIT_CATS.map(c => `<option>${esc(c)}</option>`).join("");
async function renderLog() {
  if (!S.db || !S.op || !isAdminAcct(S.op)) return;
  const m = $("#au-month").value || isoLocal(new Date()).slice(0, 7); $("#au-month").value = m; syncAuPer(); $("#logStatus").textContent = "Memuat…"; logSkeleton();
  try { const snap = await S.db.collection(DCOL("audit")).where("month", "==", m).get(); AU.all = snap.docs.map(d => safeDeep(d.data())).sort((a, b) => a.t < b.t ? 1 : a.t > b.t ? -1 : a.id < b.id ? 1 : -1); }
  catch (e) { $("#logStatus").textContent = "Gagal memuat log."; $("#logBody").innerHTML = ""; return; }
  const cur = $("#au-who").value, ppl = new Map(); AU.all.forEach(e => { const b = e.by || {}; if (b.id || b.name) ppl.set(b.id || b.name, b.name || b.id); });
  $("#au-who").innerHTML = `<option value="">Semua pelaku</option>` + [...ppl].sort((a, b) => String(a[1]).localeCompare(String(b[1]), "id")).map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join(""); if (ppl.has(cur)) $("#au-who").value = cur;
  $("#logStatus").textContent = S.auditFail ? `${S.auditQ.length} kejadian belum tersimpan; dicoba lagi otomatis.` : ""; drawLog(); updateSeal(m);
}
function auFiltered() {
  const cat = $("#au-cat").value, who = $("#au-who").value, q = ($("#au-q").value || "").trim().toLowerCase();
  return AU.all.filter(e => { const i = actInfo(e.act), b = e.by || {}; if (cat && i[0] !== cat) return false; if (who && (b.id || b.name) !== who) return false;
    return !q || `${i[0]} ${i[1]} ${(e.obj && e.obj.label) || ""} ${b.name || ""} ${detText(e.det)}`.toLowerCase().includes(q); });
}
function drawLog() {
  const rows = auFiltered(), cap = 500, all = rows.slice(0, cap), lk = [$("#au-month").value, $("#au-cat").value, $("#au-who").value, ($("#au-q").value || "").trim()].join("|");
  const STEP = innerWidth < 700 ? 30 : 60; if (AU.key !== lk) { AU.key = lk; AU.lim = STEP; } const shown = all.slice(0, AU.lim || STEP);
  $("#logCount").textContent = `${rows.length} kejadian${rows.length > cap ? ` (menampilkan ${cap} terbaru)` : ""}`;
  $("#logBody").innerHTML = shown.length ? shown.map(e => { const i = actInfo(e.act), b = e.by || {};
    return `<tr data-ev="${esc(e.id)}"><td class="c-time">${esc(fmtTime(isoLocal(new Date(e.t))))}</td><td class="c-who"><span class="whoc">${avChip(b.id, b.name || b.id, 20)}<span>${esc(b.name || b.id || "–")}${b.role ? `<small class="muted"> · ${esc(ROLE_LBL[b.role] || b.role)}</small>` : ""}</span></span></td><td class="c-act"><span class="ab ${i[2]}">${esc(i[1])}</span></td><td class="c-obj">${esc((e.obj && e.obj.label) || "–")}</td><td class="c-det">${detHtml(e.det)}</td><td class="hk"></td></tr>`; }).join("")
    : `<tr><td colspan="6" class="muted emptyrow" style="text-align:center;padding:22px">Tidak ada kejadian pada pilihan ini.</td></tr>`;
  { const more = $("#logMore"); if (more) { more.hidden = all.length <= shown.length; if (!more.hidden) $("#logMoreBtn").textContent = `Tampilkan ${Math.min(STEP, all.length - shown.length)} lagi (sisa ${all.length - shown.length})`; } }
  verifyRows(all);
}
$("#logMoreBtn").addEventListener("click", () => { AU.lim = (AU.lim || 60) + (innerWidth < 700 ? 30 : 60); drawLog(); });
async function verifyRows(list) {
  const bad = new Set(); await Promise.all(list.map(async e => { if (!e.h || (await evHash(e)) !== e.h) bad.add(e.id); })); AU.bad = bad;
  const rows = new Map([...$("#logBody").rows].map(r => [r.dataset.ev, r]));
  for (const e of list) { const td = rows.get(e.id) && rows.get(e.id).querySelector(".hk"); if (td) { const b = bad.has(e.id); td.textContent = b ? "⚠" : "✓"; td.title = b ? "Isi kejadian tidak cocok dengan sidiknya: kemungkinan diubah" : "Utuh"; td.className = "hk " + (b ? "badk" : "okk"); } }
}
async function sealStatus(m) { // {state: "belum"|"lama"|"cocok"|"beda", seal, cur}
  let so = null; try { const SOM = await loadSOs(m); so = Object.values(SOM.by).filter(x => x && x.spv).sort((a, b) => a.spv.at < b.spv.at ? -1 : 1)[0] || null; } catch (e) {}
  if (!so || !so.spv) return { state: "belum" }; if (!so.logSeal) return { state: "lama" };
  const cur = await auditDigest(m); return { state: cur && cur.h === so.logSeal.h && cur.n === so.logSeal.n ? "cocok" : "beda", seal: so.logSeal, cur };
}
async function updateSeal(m) {
  const box = $("#logSeal"), r = await sealStatus(m), lbl = monthLabel(m); box.hidden = false; box.className = "notice";
  if (r.state === "belum") box.textContent = `${lbl} belum ditandatangani SPV, jadi log bulan ini belum disegel.`;
  else if (r.state === "lama") box.textContent = `${lbl} ditandatangani sebelum fitur segel log ada, jadi log bulan ini belum disegel.`;
  else if (r.state === "cocok") box.textContent = `Segel log ${lbl} cocok: ${r.seal.n} kejadian sama seperti saat SPV menandatangani.`;
  else { box.className = "notice oos"; box.textContent = `PERINGATAN: log ${lbl} berubah sejak SPV menandatangani (saat itu ${r.seal.n} kejadian, sekarang ${r.cur ? r.cur.n : "?"}).`;
    S.sealWarned = S.sealWarned || new Set(); if (!S.sealWarned.has(m)) { S.sealWarned.add(m); audit("audit.mismatch", { k: "bulan", id: m, label: lbl }, { sebelum: r.seal.n, sekarang: r.cur ? r.cur.n : null }); } }
}
async function verifyLog() {
  const st = $("#logStatus"), m = $("#au-month").value; if (!m) return; st.textContent = "Memeriksa…";
  let bad = 0; for (const e of AU.all) if (!e.h || (await evHash(e)) !== e.h) bad++;
  const r = await sealStatus(m), seal = r.state === "cocok" ? "segel bulan ini cocok" : r.state === "beda" ? "SEGEL BULAN INI TIDAK COCOK" : "bulan ini belum disegel";
  st.textContent = bad ? `${bad} dari ${AU.all.length} kejadian tidak cocok dengan sidiknya (kemungkinan diubah); ${seal}.` : `Semua ${AU.all.length} kejadian utuh; ${seal}.`; await updateSeal(m);
}
async function exportLog() {
  const rows = auFiltered().slice().reverse(), st = $("#logStatus"), m = $("#au-month").value; if (!rows.length) { st.textContent = "Tidak ada kejadian untuk diekspor."; return; }
  st.textContent = "Menyiapkan Excel…";
  try {
    if (!window.ExcelJS) await loadScript("vendor/exceljs.min.js?v=7e49da6858");
    const wb = new ExcelJS.Workbook(), ws = wb.addWorksheet("Log aktivitas"); ws.columns = [{ header: "Waktu", key: "w", width: 18 }, { header: "Pelaku", key: "p", width: 26 }, { header: "Peran", key: "r", width: 16 }, { header: "Kategori", key: "c", width: 14 }, { header: "Kejadian", key: "k", width: 32 }, { header: "Objek", key: "o", width: 32 }, { header: "Rincian", key: "d", width: 80 }, { header: "Keutuhan", key: "h", width: 11 }];
    for (const e of rows) { const i = actInfo(e.act), b = e.by || {}; ws.addRow({ w: fmtTime(isoLocal(new Date(e.t))), p: b.name || b.id || "", r: b.role ? (ROLE_LBL[b.role] || b.role) : "", c: i[0], k: i[1], o: (e.obj && e.obj.label) || "", d: detText(e.det), h: (!e.h || (await evHash(e)) !== e.h) ? "TIDAK COCOK" : "utuh" }); }
    ws.getRow(1).font = { bold: true }; ws.views = [{ state: "frozen", ySplit: 1 }]; ws.autoFilter = { from: "A1", to: "H1" };
    await saveFile(`Log_Aktivitas_${m}.xlsx`, new Blob([await wb.xlsx.writeBuffer()], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" })); st.textContent = `${rows.length} kejadian diekspor.`;
    audit("export.run", { k: "bulan", id: m, label: monthLabel(m) }, { format: "log-xlsx", jumlah: rows.length });
  } catch (e) { st.textContent = "Gagal membuat Excel. Coba lagi."; }
}
/* periode log: pilihan Tahun + Bulan (nilai tetap disimpan di #au-month sebagai YYYY-MM) */
const AU_BLN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
function syncAuPer() { const ys = $("#au-year"), ms = $("#au-mon"); if (!ys || !ms) return;
  const now = isoLocal(new Date()).slice(0, 7), cy = +now.slice(0, 4), cm = +now.slice(5, 7), v = $("#au-month").value || now, y = +v.slice(0, 4), m = +v.slice(5, 7);
  const y0 = Math.min(2025, y); ys.innerHTML = Array.from({ length: cy - y0 + 1 }, (_, i) => cy - i).map(t => `<option value="${t}">${t}</option>`).join(""); ys.value = String(y);
  ms.innerHTML = AU_BLN.map((n, i) => `<option value="${String(i + 1).padStart(2, "0")}"${y === cy && i + 1 > cm ? " disabled" : ""}>${n}</option>`).join(""); ms.value = String(m).padStart(2, "0"); }
function setAuPer() { const now = isoLocal(new Date()).slice(0, 7); let v = $("#au-year").value + "-" + $("#au-mon").value; if (v > now) v = now; // bulan yang belum datang tidak bisa dipilih
  $("#au-month").value = v; syncAuPer(); renderLog(); }
$("#au-year").addEventListener("change", setAuPer); $("#au-mon").addEventListener("change", setAuPer);
$("#au-month").addEventListener("change", renderLog); $("#au-cat").addEventListener("change", drawLog); $("#au-who").addEventListener("change", drawLog);
{ let tq = 0; $("#au-q").addEventListener("input", () => { clearTimeout(tq); tq = setTimeout(drawLog, 200); }); }
$("#logVerify").addEventListener("click", verifyLog); $("#logXlsx").addEventListener("click", exportLog);

/* ---- data bulan berjalan: pindah langganan otomatis saat bulan berganti; segarkan tampilan saat tanggal berganti ---- */
let curMonthSub = null, curMonthKey = "", curDayKey = "";
function ensureCurMonth() {
  if (!S.db) return; const m = today().slice(0, 7), d = today();
  if (m !== curMonthKey) {
    curMonthKey = m; if (typeof curMonthSub === "function") { try { curMonthSub(); } catch (e) {} }
    S.cur = {}; S.curReady = false; curMonthSub = S.db.collection(DCOL("records")).where("month", "==", m).onSnapshot(s => { S.cur = {}; s.docs.forEach(x => S.cur[x.id] = cleanRec(x.data())); S.curReady = true; renderGrid(); if (S.op && !$("#v-dash").hidden) renderDash(); }, () => { S.curReady = true; });
  }
  if (d !== curDayKey) { const first = !curDayKey; curDayKey = d; if (!first && S.op) { renderGrid(); if (!$("#v-dash").hidden) renderDash(); } }
}
setInterval(ensureCurMonth, 15000);

