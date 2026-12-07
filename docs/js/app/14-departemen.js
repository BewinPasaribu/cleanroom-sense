/* CleanRoom Sense — pemisahan data per departemen
   Bagian 14 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ================= departemen: pemisahan data per departemen ================= */
function deptTable() { return { prod: { name: "Pharma & Non-Pharma", short: "Pharma/NP", recap: true, gauge: true }, rnd: { name: "R&D", short: "R&D", recap: false, gauge: false }, qc: { name: "QC", short: "QC", recap: false, gauge: true, divs: [{ id: "babp", short: "BABP", name: "Bahan Awal Bahan Pengemas" }, { id: "pjl", short: "PJ Lab", name: "Produk Jadi Lab" }, { id: "mikro", short: "Mikro", name: "Ruangan Uji Mikro" }] }, cos: { name: "Cosmetic", short: "Cosmetic", recap: false, gauge: true, divs: [{ id: "powder", short: "Powder", name: "Produksi Powder" }, { id: "liquid", short: "Liquid", name: "Produksi Liquid" }] }, wh: { name: "Warehouse", short: "Warehouse", recap: false, gauge: true, divs: [{ id: "gba", short: "GBA", name: "Gudang Bahan Awal" }, { id: "gpj", short: "GPJ", name: "Gudang Produk Jadi" }] } }; }
/* Magnehelic per departemen: bawaan dari tabel departemen, bisa diubah admin (tersimpan di config/dept*) */
function deptRecap() { if (curDept() !== "prod") return false; /* Rekap Tahunan CRS-F02 hanya dipakai Pharma & Non-Pharma */ const c = S.deptCfg; return c && typeof c.recap === "boolean" ? c.recap : deptTable()[curDept()].recap !== false; }
function deptGauge() { const c = S.deptCfg; return c && typeof c.gauge === "boolean" ? c.gauge : deptTable()[curDept()].gauge !== false; }
function applyGauge() {
  const on = deptGauge(), dn = deptTable()[curDept()].name; document.body.classList.toggle("no-gauge", !on); try { fillDivUI(); } catch (e) {}
  const rcOn = deptRecap(), cr = $("#dc-recap"); if (cr) cr.checked = rcOn; const nr = $("#dc-recap-note"); if (nr) nr.textContent = rcOn ? `Tombol "Excel Rekap Tahunan" tersedia di Riwayat untuk ${dn}.` : `Rekap tahunan tidak dibuat untuk ${dn}; yang diekspor hanya formulir CRS-F01.`; const rcd = $("#recapCard"); if (rcd) rcd.hidden = !rcOn;
  const isProd = curDept() === "prod", rr = $("#dc-recap"); if (rr) { const row = rr.closest(".dc-row"); if (row) row.hidden = !isProd; } const rn = $("#dc-recap-note"); if (rn) rn.hidden = !isProd;
  const sm = $("#deptCfgSum"); if (sm) sm.textContent = `Magnehelic ${on ? "aktif" : "tidak"}` + (isProd ? ` · Rekap tahunan ${rcOn ? "aktif" : "tidak"}` : "");
  const cb = $("#dc-gauge"); if (cb) cb.checked = on; const nt = $("#dc-gauge-note"); if (nt) nt.textContent = on ? `Ruangan ${dn} bisa diatur memakai Magnehelic: operator memotret tekanan pintu terbuka dan pintu tertutup.` : `Semua tampilan tekanan disembunyikan untuk ${dn}. Data tekanan lama tidak dihapus; centang lagi bila departemen ini memasang Magnehelic.`;
  try { renderGrid(); renderRoomsAdmin(); renderDevices(); if (S.roomId) openRoom(S.roomId); if (typeof renderHistory === "function") renderHistory(); } catch (e) {}
}
const DEPT_ALIAS = { cp: "cos", cl: "cos" }; // Cosmetic Powder + Cosmetic Liquid digabung menjadi Cosmetic
const deptKey = d => DEPT_ALIAS[d] || d;
function curDept() { if (!S.dept) { let d = null; try { d = deptKey(sessionStorage.getItem("gsense-dept") || localStorage.getItem("gsense-dept-last")); } catch (e) {} S.dept = deptTable()[d] ? d : "prod"; } return S.dept; }
function DCOL(n) { const d = curDept(); return d === "prod" ? n : n + "_" + d; }
function DCFG(n) { return "config/" + DCOL(n); }
function deptOf(op) { if (op && op.super === true) return "sys"; const k = op && deptKey(op.dkey); return k && deptTable()[k] ? k : "prod"; }
function hasSuper() { return opList().some(o => o.super === true && o.active !== false); }
function isSuperAcct(op) { return !!op && (op.super === true || (!hasSuper() && isAdminAcct(op) && deptOf(op) === "prod")); }
function setDept(d) { try { sessionStorage.setItem("gsense-dept", d); localStorage.setItem("gsense-dept-last", d); } catch (e) {} }
/* data milik departemen: dipasang ulang di tempat saat berpindah departemen (TANPA memuat ulang halaman) */
function bindDeptData() {
  if (!S.db) return; [S.unRooms, S.unDevs, S.unDeptCfg].forEach(f => { if (typeof f === "function") { try { f(); } catch (e) {} } });
  S.unDeptCfg = S.db.doc(DCFG("dept")).onSnapshot(s => { S.deptCfg = s.exists ? s.data() : null; applyGauge(); }, () => {});
  S.unRooms = S.db.doc(DCFG("rooms")).onSnapshot(s => { S.rooms = s.exists && Array.isArray(s.data().rooms) ? s.data().rooms : []; renderGrid(); renderRoomsAdmin(); renderDevices(); if (S.roomId && !room()) { S.roomId = null; $("#recForm").hidden = true; } }, () => {});
  S.unDevs = S.db.doc(DCFG("devices")).onSnapshot(s => { const d = s.exists ? s.data() : {}; S.devices = { thermo: Array.isArray(d.thermo) ? d.thermo : [], gauge: Array.isArray(d.gauge) ? d.gauge : [] }; renderDevices(); if (S.roomId) openRoom(S.roomId); }, () => {});
}
function switchDept(d) {
  if (!deptTable()[d] || d === curDept()) return false;
  setDept(d); S.dept = d; S.deptCfg = null; try { clearRoomForm(); } catch (e) {} document.body.classList.toggle("no-gauge", !deptGauge()); S.rooms = []; S.devices = { thermo: [], gauge: [] }; S.cur = {}; S.hist = {};
  if (S.roomId) { S.roomId = null; try { clearForm(); } catch (e) {} } $("#recForm").hidden = true;
  curMonthKey = ""; S.dashSoMonth = null; S.dashSo = null; AU.all = []; AU.key = null;
  bindDeptData(); if (S.db) { ensureCurMonth(); subscribeHist(); }
  renderDeptUI(); renderGrid(); renderRoomsAdmin(); renderDevices();
  if (S.op) { try { renderOperators(); } catch (e) {} showTab(document.body.dataset.tab || "dash"); if (roleOf(S.op) !== "operator") refreshSign(); }
  return true;
}
function deptOps() { const d = curDept(); return opList().filter(o => deptOf(o) === d); }
function opIcon(k) { const P = { up: '<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>', key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3M15 8l2 2"/>', adm: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/><path d="M9 12l2 2 4-4"/>', pow: '<path d="M12 3v9M6.4 6.4a8 8 0 1 0 11.2 0"/>', pen: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>' }; return `<svg viewBox="0 0 24 24" aria-hidden="true">${P[k] || ""}</svg>`; }
/* login: nama diketik (tanpa daftar nama); nama terakhir diingat di perangkat, password tidak pernah disimpan */
function setNotme(show) { const el = $("#lg-notme"); if (!el || el.hidden === !show) return; el.hidden = !show; requestAnimationFrame(() => { try { fitLogin(); } catch (e) {} }); } // tinggi kartu login ikut menyesuaikan
function normLogin(t) { return String(t || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim(); }
const nikKey = t => String(t == null ? "" : t).toUpperCase().replace(/[^0-9A-Z]/g, ""); // NIK: abaikan spasi, titik, strip
const loginKey = o => o && o.empNo ? String(o.empNo).trim() : (o && o.name) || ""; // yang diingat di perangkat: NIK, atau nama bila belum ada NIK
function resolveLoginId(t) {
  const raw = String(t || "").trim(), n = normLogin(t), k = nikKey(t); if (!n) return ""; const act = opList().filter(o => o.active !== false);
  const hit = act.find(o => o.id === raw) || (k && act.find(o => nikKey(o.empNo) === k)) || act.find(o => normLogin(o.name) === n); return hit ? hit.id : "";
}
if ($("#lg-notme")) $("#lg-notme").addEventListener("click", () => { remClear(true); if ($("#lg-rem")) $("#lg-rem").checked = false; remUI(); $("#lg-name").value = ""; try { localStorage.removeItem("gsense-last-name"); } catch (e) {} setNotme(false); $("#lg-name").focus(); });
if ($("#lg-name")) { $("#lg-name").addEventListener("input", () => { setNotme(!!$("#lg-name").value && !$("#lg-form").hidden); remUI(); }); $("#lg-name").addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); $("#lg-pw").focus(); } }); }


if ($("#dc-recap")) $("#dc-recap").addEventListener("change", async e => { if (curDept() !== "prod") { e.target.checked = false; return; }
  const v = e.target.checked, dn = deptTable()[curDept()].name;
  if (!S.op || !isAdminAcct(S.op)) { e.target.checked = !v; return; }
  const ok = await askConfirm(v ? `Aktifkan Rekap Tahunan untuk ${dn}? Tombol "Excel Rekap Tahunan" akan tersedia di Riwayat.` : `Matikan Rekap Tahunan untuk ${dn}? Tombol "Excel Rekap Tahunan" disembunyikan; ekspor formulir CRS-F01 tetap ada.`, v ? "Ya, aktifkan" : "Ya, matikan");
  if (!ok) { e.target.checked = !v; return; }
  try { await S.db.doc(DCFG("dept")).set({ ...(S.deptCfg || {}), recap: v, at: new Date().toISOString(), byName: S.op.name }); S.deptCfg = { ...(S.deptCfg || {}), recap: v }; applyGauge(); audit("dept.recap", { k: "departemen", id: curDept(), label: dn }, { rekap: [!v, v] }); toast(v ? `Rekap Tahunan diaktifkan untuk ${dn}` : `Rekap Tahunan dimatikan untuk ${dn}`); }
  catch (err) { e.target.checked = !v; toast("Gagal menyimpan pengaturan departemen"); }
});
if ($("#dc-gauge")) $("#dc-gauge").addEventListener("change", async e => {
  const v = e.target.checked, dn = deptTable()[curDept()].name;
  if (!S.op || !isAdminAcct(S.op)) { e.target.checked = !v; return; }
  const ok = await askConfirm(v ? `Aktifkan Magnehelic untuk ${dn}? Ruangan bisa diatur memakai Magnehelic dan kolom tekanan tampil lagi.` : `Sembunyikan semua fitur Magnehelic untuk ${dn}? Form ruangan, tab Alat, dan Riwayat tidak lagi menampilkan tekanan. Data lama tidak dihapus.`, v ? "Ya, aktifkan" : "Ya, sembunyikan");
  if (!ok) { e.target.checked = !v; return; }
  try { await S.db.doc(DCFG("dept")).set({ ...(S.deptCfg || {}), gauge: v, at: new Date().toISOString(), byName: S.op.name }); S.deptCfg = { ...(S.deptCfg || {}), gauge: v }; applyGauge(); audit("dept.gauge", { k: "departemen", id: curDept(), label: dn }, { magnehelic: [!v, v] }); toast(v ? `Magnehelic diaktifkan untuk ${dn}` : `Fitur Magnehelic disembunyikan untuk ${dn}`); }
  catch (err) { e.target.checked = !v; toast("Gagal menyimpan pengaturan departemen"); }
});
function fillDeptSelects() { const n = deptTable()[curDept()].name; ["#op-dkey-lbl", "#op-bulk-dkey-lbl"].forEach(q => { const el = $(q); if (el) el.textContent = n; }); }
async function moveDept(id, to) {
  const T = { ...deptTable(), sys: { name: "Super admin (tanpa departemen)" } }, o = S.ops[id], self = S.op && id === S.op.id;
  if (!o || !S.op || !isSuperAcct(S.op) || !T[to] || (self && !(to === "sys" && !hasSuper()))) return; const from = deptOf(o); if (from === to) return;
  const msg = to === "sys" ? `Jadikan ${o.name} super admin? Akun ini tidak lagi milik departemen mana pun dan tidak muncul di daftar karyawan.` : `Pindahkan ${o.name} dari ${T[from].name} ke ${T[to].name}? Akun ini akan melihat data ${T[to].name} saat login.`;
  if (!await askConfirm(msg)) { renderOperators(); return; }
  const upd = to === "sys" ? { super: true, admin: true, dkey: "sys" } : { super: false, dkey: to };
  try { await S.db.doc("operators/" + id).update(upd); if (self) { Object.assign(S.op, upd); renderDeptUI(); } toast(to === "sys" ? `${o.name} kini super admin` : `${o.name} dipindah ke ${T[to].name}`); audit("account.dept", { k: "operator", id, label: o.name }, { departemen: [T[from].name, T[to].name] }); } catch (e) { toast("Gagal memindahkan"); renderOperators(); }
}
function renderSuperList() {
  const box = $("#superList"); if (!box) return; if (!S.op || !isSuperAcct(S.op)) { box.innerHTML = ""; return; }
  const sup = opList().filter(o => o.super === true), T = deptTable();
  box.innerHTML = `<div class="rcard superbox"><div class="rhead"><h3>Super admin (tanpa departemen)</h3></div>` + (sup.length ? sup.map(o => `<div class="item"><div><b>${esc(o.name)}</b>${S.op.id === o.id ? ' <span class="tag ok">Anda</span>' : ""}<div class="lim">Mengelola semua departemen · tidak muncul di daftar karyawan</div></div>${S.op.id === o.id ? "" : `<div><select data-dk="${esc(o.id)}" aria-label="Status ${esc(o.name)}">${[["sys", "Tetap super admin"], ...Object.entries(T).map(([k, v]) => [k, "Kembalikan ke " + v.name])].map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join("")}</select></div>`}</div>`).join("")
    : `<p class="small muted">Belum ada super admin. Sementara ini admin ${esc(T.prod.name)} bertindak sebagai super admin. Jadikan akun Anda super admin agar tidak lagi terikat ke departemen mana pun.</p><button class="btn primary" id="makeMeSuper" type="button">Jadikan saya super admin</button>`) + `</div>`;
}
renderOperators = (orig => function () { const r = orig.apply(this, arguments); try { renderSuperList(); } catch (e) {} return r; })(renderOperators);
if ($("#superList")) $("#superList").addEventListener("click", e => { if (e.target.closest("#makeMeSuper") && S.op) moveDept(S.op.id, "sys"); });
if ($("#superList")) $("#superList").addEventListener("change", e => { const dk = e.target.closest("[data-dk]"); if (dk) moveDept(dk.dataset.dk, dk.value); });
function renderDeptUI() {
  fillDeptSelects();
  const box = $("#sbDept"), T = deptTable(), d = curDept(), rc = $("#recapCard"); if (rc) rc.hidden = !deptRecap(); if (!box) return;
  if (S.op && isSuperAcct(S.op)) { box.innerHTML = `<label for="deptSel">Kelola departemen</label><select id="deptSel">${Object.entries(T).map(([k, v]) => `<option value="${k}"${k === d ? " selected" : ""}>${esc(v.name)}</option>`).join("")}</select>`; $("#deptSel").addEventListener("change", e => { const v = e.target.value; if (switchDept(v)) toast(`Mengelola ${deptTable()[v].name}`); }); }
  else box.innerHTML = `<span class="sb-dept-chip">${esc(T[d].name)}</span>`;
  box.hidden = !S.op;
}
renderDeptUI();
if (window.GS_TEST === true) window.__gs = { evHash, LT_CH, latihInfo, ltCollect, ltPhotoBytes, aiLoad, ltZip, ltSummary, AIP, aipLoad, aipMaju, aipCiri, aipRender: () => aipRender(true), AIP_DEMO, pbCheck, pbInput, AIK, aikEval, aikApply, aikId, learnAI, trainAI, C, readLIG, readLIGLine, boxToLine, rotateCapture, drawOverlay, MOT, camTilt, readDial, DEF_DIAL, learnRidge, trainRidge, learnLIG, trainLIG, ligModelFor, learnThermo, trainThermo, thModelFor, loadThExamples, S, renderDash, renderVals, renderGrid, camScan, fxSaved, subscribeHist, renderLog, switchDept, curDept, formRows, deptGauge, deptRecap, exportRecap, DCOL, DCFG, deptOf, deptOps, isSuperAcct }; // kait khusus alat uji (tidak aktif di aplikasi)
