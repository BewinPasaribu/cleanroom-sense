/* CleanRoom Sense — riwayat, ekspor Excel/PDF/CSV, rekap tahunan
   Bagian 8 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ================= history ================= */
function histRows() { const rf = $("#f-room").value; return entriesOf(S.hist).filter(e => !rf || e.roomId === rf); }
async function renderHistory() {
  if (S.histLoading) { histSkeleton(); return; }
  const rows = histRows().sort((a, b) => (b.waktu || "").localeCompare(a.waktu || ""));
  const hk = ($("#f-month").value || "") + "|" + ($("#f-room").value || ""); if (S.histKey !== hk) { S.histKey = hk; S.histLimit = 60; } const lim = S.histLimit || 60;
  const stOf = r => r.type === "libur" ? "libur" : r.status === "oos" ? "action" : (r.status || "ok");
  const actN = rows.filter(r => stOf(r) === "action").length, alN = rows.filter(r => stOf(r) === "alert").length, manN = rows.filter(r => Object.values(r.baca || {}).some(x => x && x.metode === "manual")).length;
  $("#histSummary").textContent = rows.length ? `${rows.length} catatan · ${actN} Action · ${alN} Alert · ${manN} berisi nilai manual${rows.length > lim ? ` · menampilkan ${lim} terbaru` : ""}` : "";
  let names = {};
  if (S.user && rows.length) { try { const ids = [...new Set(rows.map(r => r.userId).filter(Boolean))]; if (ids.length) names = await S.user.profiles(ids); } catch (e) {} }
  const cell = (r, k, lvk, lbl, unit) => { const v = k === "dpClosed" ? (r.dpClosed ?? r.dp) : r[k], l = r.lv?.[lvk || k], nil = r.type === "libur" || v == null; return `<td class="num c-v ${l === "action" || r.oos?.includes(k) ? "bad" : ""}${nil ? " nil" : ""}" data-l="${lbl}" data-u="${unit}">${nil ? "–" : String(Math.trunc(v))}</td>`; };
  $("#histBody").innerHTML = rows.length ? rows.slice(0, lim).map(r => {
    const th = Object.entries(r.foto || {}).map(([k, id]) => `<button data-photo="${esc(id)}" data-cap="${esc(r.roomName)} · ${esc(PHOTO_LBL[k] || k)}" aria-label="Lihat foto ${esc(PHOTO_LBL[k] || k)}"><img ${MODE_SERVER ? `data-foto-id="${esc(id)}"` : `src="/_blob/${esc(id)}"`} alt="" loading="lazy"></button>`).join("");
    const st = stOf(r), mets = Object.values(r.baca || {}).filter(x => x && x.metode);
    const tag = st === "libur" ? `<span class="tag">Libur</span>` : `<span class="tag ${st === "action" ? "oos" : st === "alert" ? "alert" : "ok"}">${st === "action" ? "Action" : st === "alert" ? "Alert" : "Sesuai"}</span>${!inWindow(r.waktu) ? ` <span class="tag">Di luar 11–14</span>` : ""}${mets.some(x => x.metode === "manual") ? ` <span class="tag man">Manual</span>` : mets.some(x => x.metode === "disesuaikan") ? ` <span class="tag">Disesuaikan</span>` : ""}`;
    const who = r.operatorName || (r.userId ? ((names[r.userId] && names[r.userId].name) || "Seseorang") : "–");
    return `<tr><td class="c-time">${esc(fmtTime(r.waktu))}</td><td class="c-room">${esc((r.noRuang ? r.noRuang + " · " : "") + r.roomName)}</td>${cell(r, "suhu", null, "Suhu", "°C")}${cell(r, "rh", null, "RH", "%")}${deptGauge() ? cell(r, "dpOpen", null, "Pintu buka", "Pa") + cell(r, "dpClosed", null, "Pintu tutup", "Pa") : ""}<td class="c-st">${tag}</td><td class="c-foto">${th ? `<div class="thumbs">${th}</div>` : `<span class="nil">–</span>`}</td><td class="c-who">${who !== "–" ? `<span class="whoc">${avChip(r.operatorId, who, 20)}<span>${esc(who)}</span></span>` : "–"}</td><td class="c-ket">${esc(r.catatan || "")}</td></tr>`;
  }).join("") : `<tr><td colspan="10" class="empty">Belum ada catatan untuk bulan ini.</td></tr>`;
  { const more = $("#histMore"); if (more) { more.hidden = rows.length <= lim; if (rows.length > lim) $("#histMoreBtn").textContent = `Tampilkan ${Math.min(60, rows.length - lim)} lagi (sisa ${rows.length - lim})`; } }
}
document.querySelectorAll("details.fold").forEach(d => { d.open = innerWidth >= 700; }); if ($("#deptCfgFold")) $("#deptCfgFold").open = false; // ringkasannya sudah tampil di judul
/* cari + muat bertahap untuk daftar admin (hanya menyembunyikan baris; data tidak berubah) */
function listFilter(listSel, inputSel, moreSel, btnSel, step) {
  const st = { lim: step }, lim = () => innerWidth < 1280 ? st.lim : 1e9;
  const apply = () => { const q = ($(inputSel).value || "").trim().toLowerCase(), items = [...$(listSel).querySelectorAll(":scope > .item")]; let shown = 0, match = 0;
    items.forEach(it => { const hit = !q || it.textContent.toLowerCase().includes(q); if (hit) match++; const show = hit && (!!q || shown < lim()); it.hidden = !show; if (show) shown++; });
    const more = $(moreSel); more.hidden = !!q || match <= lim(); if (!more.hidden) $(btnSel).textContent = `Tampilkan ${Math.min(step, match - lim())} lagi (sisa ${match - lim()})`; };
  $(inputSel).addEventListener("input", () => { st.lim = step; apply(); }); $(btnSel).addEventListener("click", () => { st.lim += step; apply(); });
  new MutationObserver(apply).observe($(listSel), { childList: true }); apply();
}
listFilter("#roomList", "#roomListSearch", "#roomMore", "#roomMoreBtn", 15);
function syncRoomGroups() { // judul kelompok divisi ikut tersembunyi bila semua kartunya tersaring
  const q = ($("#roomListSearch").value || "").trim(), items = [...$("#roomList").querySelectorAll(":scope > .item")];
  $$("#roomList .rm-grp").forEach(h => { const k = h.dataset.grph, vis = items.some(it => it.dataset.grp === k && !it.hidden); h.hidden = !vis && (!!q || items.some(it => it.dataset.grp === k)); });
  $$("#roomList .rm-grp-empty").forEach(e => { e.hidden = !!q; const h = $("#roomList").querySelector(`.rm-grp[data-grph="${e.dataset.grpe}"]`); if (h && !q) h.hidden = false; });
}
$("#roomListSearch").addEventListener("input", () => setTimeout(syncRoomGroups, 0)); $("#roomMoreBtn").addEventListener("click", () => setTimeout(syncRoomGroups, 0)); listFilter("#opList", "#opListSearch", "#opMore", "#opMoreBtn", 10);
$("#histMoreBtn").addEventListener("click", () => { S.histLimit = (S.histLimit || 60) + 60; renderHistory(); });
$("#f-room").addEventListener("change", renderHistory);
$("#f-month").addEventListener("change", subscribeHist);
$("#histBody").addEventListener("click", async e => { const b = e.target.closest("[data-photo]"); if (!b) return; $("#lbImg").src = MODE_SERVER ? (await window.GSAKUN.photoUrl(b.dataset.photo) || "") : "/_blob/" + b.dataset.photo; $("#lbCap").textContent = b.dataset.cap; $("#lightbox").showModal(); });
$("#lbClose").addEventListener("click", () => $("#lightbox").close());
function subscribeHist() {
  if (!S.db) return; if (S.unsubHist) S.unsubHist(); S.hist = {}; S.histLoading = true; renderHistory();
  S.unsubHist = S.db.collection(DCOL("records")).where("month", "==", $("#f-month").value).onSnapshot(s => { S.hist = {}; s.docs.forEach(d => S.hist[d.id] = cleanRec(d.data())); S.histLoading = false; renderHistory(); }, () => { S.histLoading = false; renderHistory(); $("#histSummary").textContent = "Riwayat tidak dapat dimuat saat ini."; });
}
$("#csvBtn").addEventListener("click", async () => {
  const rows = histRows().sort((a, b) => (a.waktu || "").localeCompare(b.waktu || ""));
  if (!rows.length) { toast("Tidak ada data untuk diunduh"); return; }
    const q = s => { let v = String(s ?? ""); if (typeof s === "string" && /^[=+\-@\t\r]/.test(v)) v = "'" + v; return `"${v.replace(/"/g, '""')}"`; }, mt = (r, k) => r.baca?.[k]?.metode || ""; // teks diawali = + - @ dinetralkan agar tidak dijalankan sebagai rumus di Excel
  const head = ["Waktu_foto_thermohygro", "Waktu_pintu_terbuka", "Waktu_pintu_tertutup", "No_Ruangan", "Ruangan", "Jenis", "Operator", "Suhu_IN_C", "RH_pct", "DP_pintu_terbuka_Pa", "DP_pintu_tertutup_Pa", "Metode_suhu", "Metode_RH", "Metode_DP_terbuka", "Metode_DP_tertutup", "Status", "Peringatan", "Catatan", "Dicatat_pada"];
  const lines = [head.join(",")].concat(rows.map(r => [r.waktu, r.waktuBuka, r.waktuTutup, r.noRuang, r.roomName, r.type || "catat", r.operatorName, r.suhu, r.rh, r.dpOpen, r.dpClosed ?? r.dp, mt(r, "suhu"), mt(r, "rh"), mt(r, "dpOpen"), mt(r, "dpClosed"), r.status, (r.flags || []).join(" | "), r.catatan, r.dibuat].map(q).join(",")));
  if (!S.downloads) { toast("Unduhan tidak tersedia di tampilan ini"); return; }
  try { await S.downloads.save({ filename: `pemantauan_${$("#f-month").value}.csv`, data: "\ufeff" + lines.join("\r\n") }); } catch (e) { if (e && e.code === "unavailable") $("#csvBtn").hidden = true; }
});


/* ================= ekspor CRS-F01 (Excel & PDF dari formulir asli) ================= */
const BULAN = ["Januari", "Februari", "Maret", "April", "Mei", "Juni", "Juli", "Agustus", "September", "Oktober", "November", "Desember"];
const loadScript = src => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error("gagal memuat " + src)); document.head.appendChild(s); });
const tplBytes = async id => { const el = $("#" + id), t = el.textContent.trim(); if (t) return Uint8Array.from(atob(t), c => c.charCodeAt(0)); const r = await fetch(el.dataset.src); if (!r.ok) throw new Error("template " + id); return new Uint8Array(await r.arrayBuffer()); };
const exportRooms = () => { const rf = $("#f-room").value; return rf ? S.rooms.filter(r => r.id === rf) : S.rooms.slice(); };
function pickDay(list) { // catatan yang masuk formulir untuk satu ruangan pada satu tanggal
  const rec = list.filter(e => e.type !== "libur"), lib = list.find(e => e.type === "libur");
  if (!rec.length) return lib ? { libur: true, note: lib.catatan } : null;
  const inW = rec.filter(e => inWindow(e.waktu)), pool = (inW.length ? inW : rec).sort((a, b) => a.waktu.localeCompare(b.waktu));
  return { e: pool[pool.length - 1], outside: !inW.length };
}
function formRows(room, month, hist = S.hist) {
  const [y, m] = month.split("-").map(Number), nd = new Date(y, m, 0).getDate(), td = today(), L = lim(room), by = {};
  entriesOf(hist).filter(e => e.roomId === room.id && (e.waktu || "").startsWith(month)).forEach(e => (by[+e.waktu.slice(8, 10)] = by[+e.waktu.slice(8, 10)] || []).push(e));
  const dash = { jam: "-", suhu: "-", rh: "-", open: "-", closed: "-", paraf: "", ket: "" }, rows = {};
  for (let d = 1; d <= nd; d++) {
    const ds = `${month}-${pad(d)}`, p = by[d] ? pickDay(by[d]) : null;
    if (!p) { rows[d] = ds <= td ? { ...dash } : null; continue; }
    if (p.libur) { rows[d] = { ...dash, ket: "Libur" }; continue; }
    const e = p.e, st = e.status === "oos" ? "action" : e.status;
    rows[d] = { jam: e.waktu.slice(11, 16).replace(":", "."), suhu: intOr(e.suhu), rh: (e.rhOn != null ? e.rhOn : L.rhOn) ? intOr(e.rh) : "-", open: intOr(e.dpOpen), closed: intOr(e.dpClosed ?? e.dp), paraf: "", lvl: st, parafRef: e.operatorId && e.parafV ? e.operatorId + "_" + e.parafV : null,
      ket: [st === "action" ? "Action" : st === "alert" ? "Alert" : "", p.outside ? "Di luar jam 11-14" : "", e.catatan || ""].filter(Boolean).join("; ") };
  }
  return rows;
}
const headParts = (room, month) => { const [y, m] = month.split("-").map(Number); return { name: room.name, no: room.noRuang || "-", bulan: BULAN[m - 1], tahun: String(y) }; };
const fileScope = ck => { const r = ck ? ck.rooms : exportRooms(); return r.length === 1 ? (r[0].noRuang || r[0].name).replace(/[^\w.-]+/g, "_") : "Semua_Ruangan"; };
async function saveFile(filename, blob) {
  if (!S.downloads) { toast("Unduhan tidak tersedia di tampilan ini"); return; }
  try { await S.downloads.save({ filename, data: blob }); } catch (e) { if (e?.code !== "cancelled") toast("Gagal menyimpan file"); }
}
async function loadParafs(rowsList, extra) { // ambil gambar paraf (versi yang berlaku saat catatan dibuat) untuk baris yang diekspor
  const refs = new Set(extra || []); rowsList.forEach(rows => Object.values(rows).forEach(v => v && v.parafRef && refs.add(v.parafRef)));
  S.pfCache = S.pfCache || {}; const out = {};
  for (const ref of refs) { if (!S.pfCache[ref]) { try { const sn = await S.db.doc("parafs/" + ref).get(); if (sn.exists) S.pfCache[ref] = sn.data(); } catch (e) {} } if (S.pfCache[ref]) out[ref] = S.pfCache[ref]; }
  return out;
}
function placeParaf(ws, imgId, pd, side, rr) { // tempel gambar di tengah sel Paraf (J:K kiri, AC:AD kanan)
  const cols = side === "L" ? [10, 11] : [29, 30], px = i => Math.round((ws.getColumn(i).width || 8.43) * 7), cellW = px(cols[0]) + px(cols[1]);
  const cellH = (ws.getRow(rr).height || 14.1) * 96 / 72; let h = Math.min(cellH - 3, 20), w = h * pd.w / pd.h;
  if (w > cellW - 4) { w = cellW - 4; h = w * pd.h / pd.w; }
  let offX = (cellW - w) / 2, c = cols[0]; while (offX > px(c) && c < cols[1]) { offX -= px(c); c++; }
  ws.addImage(imgId, { tl: { nativeCol: c - 1, nativeColOff: Math.round(offX * 9525), nativeRow: rr - 1, nativeRowOff: Math.round((cellH - h) / 2 * 9525) }, ext: { width: w, height: h }, editAs: "oneCell" });
}
function exportCheck() {
  const month = $("#f-month").value, rooms = exportRooms();
  if (!month) { toast("Pilih bulan"); return null; } if (!rooms.length) { toast("Belum ada ruangan"); return null; }
  return { month, rooms };
}
// waktu tanda tangan dicetak menurut WIB (Asia/Jakarta)
function jkt(t) { const p = {}, d = new Date(t); if (isNaN(d)) return { day: "??", month: "00", year: "????" }; new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Jakarta", day: "2-digit", month: "2-digit", year: "numeric" }).formatToParts(d).forEach(x => p[x.type] = x.value); return p; }
const sigDate = t => { const p = jkt(t); return p.year === "????" ? "(tanggal tidak sah)" : `${p.day} ${BULAN[+p.month - 1]} ${p.year}`; };
const jktMonth = t => { const p = jkt(t); return `${p.year}-${p.month}`; };
/* ---- divisi: satu departemen, beberapa SPV (Warehouse: GBA & GPJ), Dept Head tetap satu. Tanda tangan per divisi ---- */
function deptDivs(d) { const t = deptTable()[d || curDept()]; return t && Array.isArray(t.divs) ? t.divs : []; }
const divOf = (id, d) => deptDivs(d).find(x => x.id === id) || null;
const roomDiv = (r, d) => r && divOf(r.div, d) ? r.div : "";
const soKey = (month, div) => div ? month + "__" + div : month;
function signUnits(rooms, d) { rooms = rooms || S.rooms; const dv = deptDivs(d); return dv.length ? dv.map(x => ({ div: x.id, name: x.name, short: x.short, rooms: rooms.filter(r => r.div === x.id) })) : [{ div: "", name: "", short: "", rooms: rooms.slice() }]; }
const histOf = (hist, ids) => { const k = new Set(ids), o = {}; for (const [id, v] of Object.entries(hist || {})) if (v && k.has(v.roomId)) o[id] = v; return o; };
const soHash = (hist, so, ids) => { const r = so && Array.isArray(so.roomIds) ? so.roomIds : ids; return r ? monthHash(histOf(hist, r)) : monthHash(hist); };
async function loadSignoff(month, div) { try { const sn = await S.db.doc(DCOL("signoffs") + "/" + soKey(month, div)).get(); return sn.exists ? sn.data() : null; } catch (e) { return null; } }
async function loadSOs(month) { const units = signUnits(), by = {}, dv = deptDivs().length; await Promise.all(units.map(async u => { by[u.div] = await loadSignoff(month, u.div); })); return { units, by, of: r => by[dv ? roomDiv(r) : ""] || null }; }
const sigRefs = so => so ? ["spv", "head"].filter(k => so[k]).map(k => so[k].opId + "_" + so[k].parafV) : [];
const allSigRefs = SOM => [...new Set(Object.values(SOM.by).flatMap(sigRefs))];
// sidik jari data satu bulan (semua ruangan): dipakai untuk mendeteksi perubahan setelah ditandatangani
async function monthHash(hist) {
  const rows = entriesOf(hist).map(e => ({ id: e.id || "", r: e.roomId || "", w: e.waktu || "", t: e.type || "catat", s: e.suhu ?? null, h: e.rh ?? null, o: e.dpOpen ?? null, c: e.dpClosed ?? e.dp ?? null, st: e.status ?? null, n: e.catatan || "", op: e.operatorId || "", pv: e.parafV ?? null }))
    .sort((a, b) => (a.id + a.r + a.w).localeCompare(b.id + b.r + b.w));
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(rows)));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, "0")).join("");
}
function auditExport(ck, fmt, notes) { audit("export.run", { k: "bulan", id: ck.month, label: monthLabel(ck.month) }, { format: fmt, ruangan: ck.rooms.length === S.rooms.length ? "semua" : ck.rooms.map(roomLabel).join(", ").slice(0, 120), peringatan: notes || "" }); }
async function sha256hex(str) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(String(str))); return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, "0")).join(""); }
async function parafHashes(refs) { // sidik gambar paraf saat ini di penyimpanan; null bila dokumennya tidak ada
  const out = {}; for (const ref of refs) { try { const sn = await S.db.doc("parafs/" + ref).get(); out[ref] = sn.exists && sn.data().png ? await sha256hex(sn.data().png) : null; } catch (e) { out[ref] = null; } } return out;
}
async function parafChanged(map) { const refs = Object.keys(map).filter(k => map[k]); if (!refs.length) return []; const now = await parafHashes(refs); return refs.filter(k => now[k] !== map[k]); }
const monthParafRefs = hist => [...new Set(entriesOf(hist).filter(e => e.operatorId && e.parafV).map(e => e.operatorId + "_" + e.parafV))].sort();
async function exportNotes(month, hist, SOM, miss) {
  const n = []; if (miss.n) n.push(`${miss.n} baris tanpa gambar paraf (operator belum punya spesimen, atau catatan dibuat sebelum ada login).`); let sealed = false;
  for (const u of SOM.units) { const SO = SOM.by[u.div]; if (!SO) continue; const tag = u.div ? u.short + ": " : "";
    if (SO.dataHash && (await soHash(hist, SO, u.div ? u.rooms.map(r => r.id) : null)) !== SO.dataHash) n.push(tag + "Peringatan: data bulan ini berubah setelah ditandatangani.");
    const exp = { ...(SO.pf || {}) }; for (const k of ["spv", "head"]) if (SO[k] && SO[k].pfHash) exp[SO[k].opId + "_" + SO[k].parafV] = SO[k].pfHash;
    const chg = await parafChanged(exp); if (chg.length) n.push(`${tag}Peringatan: gambar paraf berubah setelah ditandatangani (${chg.length} paraf).`);
    if (SO.logSeal && !sealed) { sealed = true; const cur = await auditDigest(month); if (cur && (cur.h !== SO.logSeal.h || cur.n !== SO.logSeal.n)) n.push("Peringatan: log aktivitas bulan ini berubah setelah ditandatangani."); } }
  if (deptDivs().length) { const un = SOM.units.flatMap(u => u.rooms).length, all = S.rooms.length; if (all > un) n.push(`${all - un} ruangan belum punya divisi, jadi formulirnya tanpa tanda tangan SPV/Dept Head.`); }
  return n.join(" ");
}
/* ================= rekap tahunan Suhu / RH / Tekanan (form CRS-F02): diisi dari catatan ================= */
const REKAP_BULAN = ["JANUARI", "FEBRUARI", "MARET", "APRIL", "MEI", "JUNI", "JULI", "AGUSTUS", "SEPTEMBER", "OKTOBER", "NOVEMBER", "DESEMBER"];
// "PR 01", "PR. 1", "pr1 " -> "PR1"; "PR 14B" -> "PR14B" (titik, spasi, strip, dan nol di depan angka diabaikan)
const recapKey = v => { const t = String(v == null ? "" : v).toUpperCase().replace(/[\s.\-_]/g, ""), m = t.match(/^([A-Z]+)0*(\d+)([A-Z]*)$/); return m ? m[1] + m[2] + m[3] : t; };
const cellText = c => { const v = c.value; return v == null ? "" : typeof v === "object" ? (v.richText ? v.richText.map(x => x.text).join("") : v.result != null ? String(v.result) : v.text != null ? String(v.text) : "") : String(v); };
function recapLayout(ws) { // baris judul kolom ruangan, kolom tiap nomor ruangan, awal tiap blok bulan, baris "Tahun"
  let hdr = 0, best = 0; for (let r = 5; r <= 20; r++) { let n = 0; for (let c = 3; c <= 45; c++) if (/^PR/i.test(cellText(ws.getCell(r, c)).trim())) n++; if (n > best) { best = n; hdr = r; } }
  const cols = {}; for (let c = 3; c <= 45; c++) { const t = cellText(ws.getCell(hdr, c)).trim(); if (/^PR/i.test(t)) { const k = recapKey(t); if (!(k in cols)) cols[k] = c; } }
  const starts = []; for (let r = hdr + 1; r <= ws.rowCount; r++) if (cellText(ws.getCell(r, 2)).trim().toUpperCase() === "BULAN") starts.push(r);
  let yearRow = 0; for (let r = 1; r < hdr; r++) if (/^tahun/i.test(cellText(ws.getCell(r, 2)).trim())) yearRow = r;
  return { hdr, cols, starts, yearRow };
}
function recapExtend(ws, starts) { // form hanya memuat sebagian bulan: lengkapi sampai 12 blok, mengulang gaya blok yang ada
  const out = starts.slice(), base = starts.length;
  while (base && out.length < 12) { const src = starts[out.length % base], dst = out[out.length - 1] + 33;
    ws.mergeCells(dst, 3, dst, 42); // gabung DULU, baru salin gaya: penggabungan menyeragamkan gaya sel, sehingga garis tiap sel harus diterapkan sesudahnya
    for (let i = 0; i < 32; i++) { const sr = ws.getRow(src + i), dr = ws.getRow(dst + i); if (sr.height) dr.height = sr.height; for (let c = 1; c <= 44; c++) dr.getCell(c).style = JSON.parse(JSON.stringify(sr.getCell(c).style || {})); }
    ws.getCell(dst, 2).value = "BULAN"; for (let d = 1; d <= 31; d++) ws.getCell(dst + d, 2).value = d; out.push(dst); }
  return out;
}
function recapDayRows(ws, st, next) { const map = {}, end = next ? next - 1 : st + 33; for (let r = st + 1; r <= end; r++) { const n = parseInt(cellText(ws.getCell(r, 2)), 10); if (n >= 1 && n <= 31 && !(n in map)) map[n] = r; } return map; }
// satu angka per tanggal, dari catatan yang sama dengan formulir harian; hari libur ditulis "L"; kosong/tak diukur = dibiarkan kosong
const recapValue = (kind, row) => { if (row.ket === "Libur") return "L"; const v = kind === "suhu" ? row.suhu : kind === "rh" ? row.rh : row.closed, n = typeof v === "number" ? v : parseFloat(v); return Number.isFinite(n) ? n : null; };
const RECAP_BIRU = { type: "pattern", pattern: "solid", fgColor: { argb: "FFCCFFFF" } }, RECAP_PUTIH = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFFFF" } };
// satu tanggal dianggap libur bila ruangan berstatus Libur lebih banyak daripada yang tercatat bekerja pada hari itu (hanya dari catatan di aplikasi)
function recapHolidays(rooms, ym, rowsOf) {
  const out = new Set(); if (!ym) return out; const [y, m] = ym.split("-").map(Number), nd = new Date(y, m, 0).getDate();
  for (let d = 1; d <= nd; d++) { let lib = 0, rec = 0; for (const room of rooms) { const row = rowsOf(room, ym)[d]; if (!row) continue; if (row.ket === "Libur") lib++; else if (Number.isFinite(parseFloat(row.suhu))) rec++; } if (lib > 0 && lib > rec) out.add(d); }
  return out;
}
// warna biru lama (tetap, buatan tangan) dihapus dari semua baris tanggal; biru hanya untuk tanggal libur di bulan berjalan
function recapPaint(ws, st, next, holidays, days) {
  const end = next ? next - 1 : st + 33;
  for (let r = st + 1; r <= end; r++) for (let c = 2; c <= 42; c++) { const cell = ws.getCell(r, c), f = cell.fill; if (f && f.type === "pattern" && f.fgColor && f.fgColor.argb === "FFCCFFFF") cell.fill = RECAP_PUTIH; }
  if (holidays) for (const d of holidays) { const rr = days[d]; if (rr) for (let c = 2; c <= 42; c++) ws.getCell(rr, c).fill = RECAP_BIRU; }
}
async function exportRecap(year, st) {
  if (!deptRecap()) { st.textContent = "Rekap tahunan tidak dipakai di departemen ini."; return; }
  try {
    if (!window.ExcelJS) await loadScript("vendor/exceljs.min.js?v=7e49da6858");
    const histM = {}; for (let m = 1; m <= 12; m++) { const ym = `${year}-${pad(m)}`; st.textContent = `Mengambil data ${m}/12…`; await tickUI(); const snap = await S.db.collection(DCOL("records")).where("month", "==", ym).get(), h = {}; snap.docs.forEach(d => h[d.id] = d.data()); histM[ym] = h; }
    st.textContent = "Mengisi form rekap…"; await tickUI();
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(await tplBytes("tpl-rekap"));
    const byKey = new Map(), dupes = [], noNo = []; for (const r of sortRooms(S.rooms)) { if (!r.noRuang) { noNo.push(r); continue; } const k = recapKey(r.noRuang); if (byKey.has(k)) dupes.push(r); else byKey.set(k, r); }
    const cache = new Map(), rowsOf = (room, ym) => { const key = room.id + "|" + ym; if (!cache.has(key)) cache.set(key, formRows(room, ym, histM[ym])); return cache.get(key); };
    const sheets = []; for (const ws of wb.worksheets) {
      const nm = ws.name.toUpperCase(), kind = /SUHU/.test(nm) ? "suhu" : /RH|KELEMBAB/.test(nm) ? "rh" : /TEKANAN/.test(nm) ? "dp" : null; if (!kind) continue;
      const lay = recapLayout(ws); if (!lay.hdr || !lay.starts.length) continue; const starts = recapExtend(ws, lay.starts); if (lay.yearRow) ws.getCell(lay.yearRow, 4).value = year; sheets.push({ ws, kind, lay, starts }); }
    const t = today(), curIdx = t.slice(0, 4) === String(year) ? parseInt(t.slice(5, 7), 10) - 1 : -1, curYm = curIdx >= 0 ? `${year}-${pad(curIdx + 1)}` : null;
    const holidays = recapHolidays([...byKey].filter(([k]) => sheets.some(s => s.lay.cols[k])).map(([, r]) => r), curYm, rowsOf);
    const used = new Set(), filled = new Set(); let cells = 0;
    for (const { ws, kind, lay, starts } of sheets) {
      starts.slice(0, 12).forEach((st0, i) => { ws.getCell(st0, 3).value = REKAP_BULAN[i]; const days = recapDayRows(ws, st0, starts[i + 1]), ym = `${year}-${pad(i + 1)}`;
        for (const [k, room] of byKey) { const col = lay.cols[k]; if (!col) continue; used.add(k); const rows = rowsOf(room, ym);
          for (const dd of Object.keys(rows)) { const d = +dd, rr = days[d], row = rows[d]; if (!rr || !row) continue; const v = recapValue(kind, row); if (v !== null) { ws.getCell(rr, col).value = v; cells++; filled.add(k); } } }
        recapPaint(ws, st0, starts[i + 1], i === curIdx ? holidays : null, days); });
    }
    const unmatched = [...byKey].filter(([k]) => !used.has(k)).map(([, r]) => roomLabel(r)), buf = await wb.xlsx.writeBuffer();
    await saveFile(`Rekap_Suhu_RH_Tekanan_${year}.xlsx`, new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    const notes = []; if (curYm) notes.push(holidays.size ? `Tanggal libur ${REKAP_BULAN[curIdx].toLowerCase()} diberi warna biru: ${[...holidays].join(", ")}.` : `Belum ada tanggal libur tercatat untuk ${REKAP_BULAN[curIdx].toLowerCase()}, jadi belum ada baris berwarna biru.`);
    if (unmatched.length) notes.push(`Tidak punya kolom di form rekap (tidak ikut terisi): ${unmatched.slice(0, 8).join(", ")}${unmatched.length > 8 ? ` dan ${unmatched.length - 8} lainnya` : ""}.`);
    if (noNo.length) notes.push(`${noNo.length} ruangan tanpa No Ruangan tidak bisa dicocokkan.`); if (dupes.length) notes.push(`No Ruangan kembar setelah disamakan (${dupes.map(roomLabel).slice(0, 3).join(", ")}): hanya yang pertama dipakai.`);
    st.textContent = `Rekap ${year} dibuat: ${filled.size} ruangan terisi (${cells} sel di 3 sheet). ` + notes.join(" ");
    audit("export.run", { k: "tahun", id: String(year), label: "Rekap " + year }, { format: "rekap-xlsx", ruangan: filled.size, tanpaKolom: unmatched.join(", ").slice(0, 160) });
  } catch (e) { st.textContent = "Gagal membuat rekap. Coba lagi."; }
}
$("#f-year").value = new Date().getFullYear();
$("#recapBtn").addEventListener("click", () => { if (!deptRecap()) return;
  const y = parseInt($("#f-year").value, 10), st = $("#recapStatus"); if (!(y >= 2000 && y <= 2100)) { st.textContent = "Isi tahun yang benar, misalnya 2026."; return; }
  if (!S.db || !S.rooms.length) { st.textContent = "Belum ada ruangan."; return; } st.textContent = "Menyiapkan rekap…"; $("#recapBtn").disabled = true; exportRecap(y, st).finally(() => { $("#recapBtn").disabled = false; });
});
// tinta biru (navy) seperti tulisan tangan di form: jam isi (mis. 11.31) dan angka suhu/RH/tekanan; tanda "-" dan keterangan tetap hitam
const isInk = (i, val) => (i === 0 && /^\d{1,2}[.:]\d{2}$/.test(val)) || (i >= 1 && i <= 4 && /^-?\d+$/.test(val));
async function exportXlsx(ck, hist, st) {
  try {
    if (!window.ExcelJS) await loadScript("vendor/exceljs.min.js?v=7e49da6858");
    const buf = await tplBytes("tpl-xlsx"), out = new ExcelJS.Workbook(), used = new Set(), SOM = await loadSOs(ck.month);
    const PFD = await loadParafs(ck.rooms.map(r => formRows(r, ck.month, hist)), allSigRefs(SOM)), imgIds = new Map(), miss = { n: 0 };
    const imgOf = (ref, pd) => { let iid = imgIds.get(ref); if (iid == null) { iid = out.addImage({ base64: pd.png, extension: "png" }); imgIds.set(ref, iid); } return iid; };
    const logoIds = new Map(), yieldUI = () => new Promise(r => setTimeout(r, 0)); let doneN = 0;
    for (const room of ck.rooms) { const SO = SOM.of(room); // tanda tangan divisi ruangan ini (atau satu-satunya bila tanpa divisi)
      st.textContent = `Menyiapkan sheet ${++doneN} dari ${ck.rooms.length}…`; await yieldUI();
      const t = new ExcelJS.Workbook(); await t.xlsx.load(buf); const src = t.worksheets[0];
      const styles = []; src.eachRow({ includeEmpty: true }, (row, r) => row.eachCell({ includeEmpty: true }, (c, ci) => styles.push([r, ci, JSON.stringify(c.style || {})])));
      // nama sheet = nomor ruangan (mis. "PR 01"); aturan Excel: maks 31 karakter, tanpa []:*?/\ , tidak diawali/diakhiri tanda petik, bukan "History"; nama kembar diberi angka
      let base = (room.noRuang || room.name).replace(/[\[\]:*?\/\\]/g, " ").replace(/^['\s]+|['\s]+$/g, "").slice(0, 28).trim() || "Ruang"; if (base.toLowerCase() === "history") base += " 1";
      let nm = base, i = 2; while (used.has(nm.toLowerCase())) nm = base.slice(0, 26) + " " + i++; used.add(nm.toLowerCase());
      const ps = JSON.parse(JSON.stringify(src.pageSetup)), ws = out.addWorksheet(nm);
      ws.model = Object.assign(src.model, { mergeCells: src.model.merges, name: nm });
      ws.pageSetup = Object.assign({}, ps, { orientation: "landscape", paperSize: 9, fitToPage: true, fitToWidth: 1, fitToHeight: 0 }); ws.pageSetup.margins = ps.margins;
      for (const im of src.getImages()) { let id = logoIds.get(im.imageId); if (id == null) { const md = t.getImage(im.imageId); id = out.addImage({ buffer: md.buffer, extension: md.extension }); logoIds.set(im.imageId, id); } ws.addImage(id, im.range); }
      for (const [r, ci, st] of styles) ws.getCell(r, ci).style = JSON.parse(st); // sel gabungan menimpa garis sel di sebelahnya saat disalin; kembalikan dari formulir asli
      const h = headParts(room, ck.month);
      ws.getCell("A12").value = `Ruangan : ${h.name}      No Ruangan : ${h.no}                                    Bulan : ${h.bulan}      Tahun : ${h.tahun}`;
      const rows = formRows(room, ck.month, hist);
      for (const [d, v] of Object.entries(rows)) { if (!v) continue; const day = +d, left = day <= 16, rr = left ? 14 + day : day - 2;
        const cols = left ? ["C", "D", "F", "H", "I", "J", "L"] : ["O", "R", "U", "Y", "AA", "AC", "AE"];
        [v.jam, v.suhu, v.rh, v.open, v.closed, v.paraf, v.ket].forEach((val, i) => { if (val === "") return; const c = ws.getCell(cols[i] + rr);
          c.value = /^-?\d+$/.test(val) ? Number(val) : val; c.style = Object.assign(JSON.parse(JSON.stringify(c.style || {})), { font: { name: "Times New Roman", size: i === 6 ? 7 : 9, ...(isInk(i, val) ? { color: { argb: "FF002060" } } : {}) }, alignment: { horizontal: "center", vertical: "middle", shrinkToFit: i === 6 } }); });
        if (v.jam !== "-") { const pd = v.parafRef && PFD[v.parafRef]; if (pd) placeParaf(ws, imgOf(v.parafRef, pd), pd, left ? "L" : "R", rr); else miss.n++; } }
      if (SO && (SO.spv || SO.head)) { // blok tanda tangan: gambar, lalu nama & tanggal, di atas tulisan jabatan
        ws.getRow(31).height = 68;
        for (const [k, b] of [["spv", { col: 0, cell: "A31" }], ["head", { col: 28, cell: "AC31" }]]) {
          const g = SO[k]; if (!g) continue; const c = ws.getCell(b.cell), f0 = { ...(c.font || { name: "Times New Roman", size: 8 }) };
          const orig = String(c.value && c.value.richText ? c.value.richText.map(x => x.text).join("") : c.value || ""), lines = orig.split(/\n+/).map(x => x.trim()).filter(Boolean);
          const label = lines[0] || (k === "spv" ? "Diperiksa Oleh," : "Diketahui Oleh,"), jab = lines[lines.length - 1] || (k === "spv" ? "(Officer/Supervisor)" : "(Departemen Head)");
          c.value = { richText: [{ text: label + "\n\n\n", font: f0 }, { text: g.name + "\n", font: { ...f0, bold: true } }, { text: sigDate(g.at) + "\n", font: { ...f0, bold: false } }, { text: jab, font: f0 }] };
          const ref = g.opId + "_" + g.parafV, pd = PFD[ref];
          if (pd) { const hpx = 14.5 * 96 / 72, wpx = hpx * pd.w / pd.h; let nc = b.col, off = 8;
            if (k === "head") { const cw = [29, 30, 31, 32].map(i => Math.round((ws.getColumn(i).width || 8.43) * 7)); off = (cw.reduce((a, c) => a + c, 0) - wpx) / 2; nc = 28; for (let j = 0; j < 3 && off > cw[j]; j++) { off -= cw[j]; nc++; } }
            ws.addImage(imgOf(ref, pd), { tl: { nativeCol: nc, nativeColOff: Math.round(off * 9525), nativeRow: 30, nativeRowOff: Math.round(11.2 * 96 / 72 * 9525) }, ext: { width: wpx, height: hpx }, editAs: "oneCell" }); }
        }
      }
    }
    const data = await out.xlsx.writeBuffer();
    await saveFile(`CRS-F01_${fileScope(ck)}_${ck.month}.xlsx`, new Blob([data], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    st.textContent = await exportNotes(ck.month, hist, SOM, miss); auditExport(ck, "xlsx", st.textContent);
  } catch (e) { st.textContent = "Gagal membuat Excel. Coba lagi."; }
}
async function exportPdf(ck, hist, st) {
  try {
    if (!window.PDFLib) await loadScript("vendor/pdf-lib.min.js?v=0f9a5cad07");
    const { PDFDocument, StandardFonts, rgb } = PDFLib, tpl = await PDFDocument.load(await tplBytes("tpl-pdf")), out = await PDFDocument.create(), SOM = await loadSOs(ck.month);
    const font = await out.embedFont(StandardFonts.TimesRoman), bold = await out.embedFont(StandardFonts.TimesRomanBold), H = 595.3039, NAVY = rgb(0, 32 / 255, 96 / 255);
    const PFD = await loadParafs(ck.rooms.map(r => formRows(r, ck.month, hist)), allSigRefs(SOM)), pimgs = new Map(), miss = { n: 0 };
    const imgOf = async (ref, pd) => { let im = pimgs.get(ref); if (!im) { im = await out.embedPng(fromB64(pd.png)); pimgs.set(ref, im); } return im; };
    // posisi sel diukur dari halaman formulir asli (satuan pt, dari atas)
    const X = { L: [50.4, 70.9, 122.8, 174.7, 237.7, 267.7, 310.8, 350.1, 402.6], R: [402.6, 428.2, 475.0, 526.8, 591.1, 625.4, 663.5, 702.8, 761.5] };
    const Y = [255.8, 281.1, 291.2, 301.3, 311.4, 321.5, 331.7, 341.2, 351.3, 361.4, 371.6, 381.7, 391.8, 401.9, 411.5, 421.6, 431.7, 441.8];
    const clean = t => String(t).replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "");
    const fit = (text, f, size, maxW) => { let t = clean(text), sz = size; while (sz > 4.5 && f.widthOfTextAtSize(t, sz) > maxW) sz -= 0.5; while (t.length > 1 && f.widthOfTextAtSize(t, sz) > maxW) t = t.slice(0, -2) + "."; return { t, sz }; };
    const yieldUI = () => new Promise(r => setTimeout(r, 0)); let doneN = 0;
    for (const room of ck.rooms) { const SO = SOM.of(room); // tanda tangan divisi ruangan ini (atau satu-satunya bila tanpa divisi)
      st.textContent = `Menyiapkan halaman ${++doneN} dari ${ck.rooms.length}…`; await yieldUI();
      const [pg] = await out.copyPages(tpl, [0]); out.addPage(pg);
      const h = headParts(room, ck.month);
      for (const [x0, x1, txt] of [[92.1, 268, h.name], [318.6, 376, h.no], [467.6, 521, h.bulan], [551.4, 614, h.tahun]]) {
        pg.drawRectangle({ x: x0, y: H - 254.2, width: x1 - x0, height: 10.2, color: rgb(1, 1, 1) });
        const f = fit(txt, bold, 10, x1 - x0 - 2); pg.drawText(f.t, { x: x0 + 1, y: H - 252.2, size: f.sz, font: bold });
      }
      const rows = formRows(room, ck.month, hist);
      for (const [d, v] of Object.entries(rows)) { if (!v) continue; const day = +d, left = day <= 16, xs = left ? X.L : X.R, ri = left ? day : day - 16, top = Y[ri], bot = Y[ri + 1];
        [v.jam, v.suhu, v.rh, v.open, v.closed, v.paraf, v.ket].forEach((val, i) => { if (val === "") return; const x0 = xs[i + 1], x1 = xs[i + 2], f = fit(val, font, i === 6 ? 7 : 8, x1 - x0 - 3);
          pg.drawText(f.t, { x: (x0 + x1) / 2 - font.widthOfTextAtSize(f.t, f.sz) / 2, y: H - (top + bot) / 2 - f.sz * 0.35, size: f.sz, font, color: isInk(i, val) ? NAVY : rgb(0, 0, 0) }); });
        if (v.jam !== "-") { const pd = v.parafRef && PFD[v.parafRef];
          if (pd) { const im = await imgOf(v.parafRef, pd), x0 = xs[6], x1 = xs[7]; let hh = bot - top - 2.4, ww = hh * pd.w / pd.h; if (ww > x1 - x0 - 3) { ww = x1 - x0 - 3; hh = ww * pd.h / pd.w; }
            pg.drawImage(im, { x: (x0 + x1) / 2 - ww / 2, y: H - (top + bot) / 2 - hh / 2, width: ww, height: hh }); } else miss.n++; } }
      if (SO) for (const k of ["spv", "head"]) { // blok tanda tangan: gambar di ruang kosong, nama & tanggal di bawah tulisan jabatan
        const g = SO[k]; if (!g) continue; const isL = k === "spv", x0 = 51.1, cx = 712.5, ref = g.opId + "_" + g.parafV, pd = PFD[ref]; // SPV rata kiri, Dept Head rata tengah (mengikuti tulisan di formulir asli)
        if (pd) { const im = await imgOf(ref, pd), hh = 8.4, ww = hh * pd.w / pd.h; pg.drawImage(im, { x: isL ? x0 + 4 : cx - ww / 2, y: H - 449.9 - hh, width: ww, height: hh }); }
        const nm = fit(g.name, bold, 5.6, 72), dt = fit(sigDate(g.at), font, 5.2, 72), wn = bold.widthOfTextAtSize(nm.t, nm.sz), wd = font.widthOfTextAtSize(dt.t, dt.sz);
        pg.drawText(nm.t, { x: isL ? x0 : cx - wn / 2, y: H - 463.6, size: nm.sz, font: bold }); pg.drawText(dt.t, { x: isL ? x0 : cx - wd / 2, y: H - 468.3, size: dt.sz, font });
      }
    }
    const bytes = await out.save();
    await saveFile(`CRS-F01_${fileScope(ck)}_${ck.month}.pdf`, new Blob([bytes], { type: "application/pdf" }));
    st.textContent = await exportNotes(ck.month, hist, SOM, miss); auditExport(ck, "pdf", st.textContent);
  } catch (e) { st.textContent = "Gagal membuat PDF. Coba lagi."; }
}
$("#xlsxBtn").addEventListener("click", () => { const ck = exportCheck(); if (!ck) return; const st = $("#exportStatus"); st.textContent = "Menyiapkan Excel…"; exportXlsx(ck, S.hist, st); });
$("#pdfBtn").addEventListener("click", () => { const ck = exportCheck(); if (!ck) return; const st = $("#exportStatus"); st.textContent = "Menyiapkan PDF…"; exportPdf(ck, S.hist, st); });

