/* CleanRoom Sense — dashboard & kehadiran online
   Bagian 10 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ================= dashboard Dept Head departemen berdivisi (Warehouse: GBA & GPJ) + notifikasi ================= */
const HD = { on: false, key: "", subs: [], so: {}, has: {}, ready: {}, months: [], told: false };
const hdSeenKey = () => "gs-hdseen-" + (S.op ? S.op.id : "") + "-" + curDept();
function hdSeen() { try { return localStorage.getItem(hdSeenKey()) || ""; } catch (e) { return ""; } }
function hdBadge(n) { const it = $("#mnav-ttd"); if (!it) return; let b = it.querySelector(".nbadge"); if (!b) { b = document.createElement("i"); b.className = "nbadge"; it.appendChild(b); } b.textContent = n > 9 ? "9+" : String(n); b.hidden = !n; b.title = n + " formulir menunggu tanda tangan Anda"; }
function hdBind() {
  const on = !!(S.db && S.op && roleOf(S.op) === "head" && deptDivs().length), months = lastMonths(6), key = on ? curDept() + "|" + S.op.id + "|" + months[0] : "";
  $("#headDash").hidden = !on; HD.on = on; if (key === HD.key) { if (on) hdRender(); return; }
  HD.subs.forEach(f => { try { f(); } catch (e) {} }); Object.assign(HD, { key, subs: [], so: {}, has: {}, ready: {}, months, told: false });
  if (!on) { hdBadge(0); return; }
  for (const m of months) for (const u of signUnits()) { const k = m + "|" + u.div;
    HD.subs.push(S.db.doc(DCOL("signoffs") + "/" + soKey(m, u.div)).onSnapshot(sn => { const prev = HD.so[k], now = sn.exists ? sn.data() : null; HD.so[k] = now;
      if (HD.ready[k] && now && now.spv && !now.head && !(prev && prev.spv)) toast(`SPV ${u.short} (${now.spv.name}) baru saja menandatangani formulir ${monthLabel(m)}. Menunggu tanda tangan Anda.`);
      HD.ready[k] = true; hdRender(); }, () => {})); }
  months.forEach(async m => { try { const q = await S.db.collection(DCOL("records")).where("month", "==", m).get(); HD.has[m] = new Set(q.docs.map(d => d.data().roomId)); hdRender(); } catch (e) {} });
  hdRender();
}
function hdRender() {
  if (!HD.on) return; const units = signUnits(), seen = hdSeen(), tbr = todayByRoom(), pm = lastMonths(1)[0], pend = [];
  HD.months.forEach(m => units.forEach(u => { const so = HD.so[m + "|" + u.div]; if (so && so.spv && !so.head) pend.push({ m, u, so }); }));
  pend.sort((a, b) => a.so.spv.at < b.so.spv.at ? 1 : -1); hdBadge(pend.length);
  const fresh = pend.filter(x => x.so.spv.at > seen).length, allReady = HD.months.every(m => units.every(u => HD.ready[m + "|" + u.div]));
  if (allReady && fresh && !HD.told) { HD.told = true; toast(`${fresh} formulir baru dari SPV menunggu tanda tangan Anda.`); }
  $("#hdTitle").textContent = `Persetujuan per divisi · ${deptTable()[curDept()].name}`; $("#hdSep").textContent = `Rincian ${deptTable()[curDept()].name}`;
  $("#hdSub").textContent = pend.length ? `${pend.length} formulir menunggu tanda tangan Anda${fresh ? ` · ${fresh} baru` : ""}. Setiap divisi ditandatangani terpisah.` : "Tidak ada formulir yang menunggu tanda tangan Anda. Setiap divisi ditandatangani terpisah.";
  $("#hdSeen").hidden = !fresh;
  const nd = S.rooms.filter(r => !roomDiv(r)).length;
  $("#hdNotes").innerHTML = pend.map(x => { const nw = x.so.spv.at > seen; return `<div class="hd-note${nw ? " new" : ""}"><div class="hd-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/></svg></div><div class="hd-nt"><b>SPV ${esc(x.u.short)} sudah menandatangani formulir ${esc(monthLabel(x.m))}</b><span>${esc(x.so.spv.name)} · ${esc(sigDate(x.so.spv.at))} · ${x.u.rooms.length} ruangan ${esc(x.u.name)}. Menunggu tanda tangan Anda.</span></div>${nw ? '<span class="pill info">Baru</span>' : "<span></span>"}<button class="btn primary" type="button" data-hd-sign="${esc(x.m)}" data-hd-div="${esc(x.u.div)}">Periksa &amp; tanda tangani</button></div>`; }).join("")
    + (nd ? `<div class="notice warn">${nd} ruangan belum punya divisi, jadi tidak ikut ditandatangani. Admin dapat mengaturnya di menu Ruangan.</div>` : "");
  $("#hdDivs").innerHTML = units.map(u => {
    let dn = 0, a = 0, x = 0; u.rooms.forEach(r => { const es = tbr[r.id]; if (!es) return; dn++; const st = dstat(es[es.length - 1]); if (st === "alert") a++; if (st === "action") x++; });
    const spvs = roleAccounts("spv").filter(o => o.div === u.div), so = HD.so[pm + "|" + u.div], hasPm = HD.has[pm] ? u.rooms.some(r => HD.has[pm].has(r.id)) : null;
    const step = (ok, lbl, who) => `<div class="hd-step"><span class="sgi ${ok ? "done" : "wait"}">${ok ? "✓" : "…"}</span><div><b>${lbl}</b><span class="small muted">${who}</span></div></div>`;
    const stat = !u.rooms.length ? `<div class="small muted">Belum ada ruangan di divisi ini. Atur di menu Ruangan.</div>` : hasPm === false && !so ? `<div class="small muted">Tidak ada catatan pada ${esc(monthLabel(pm))}.</div>`
      : step(so && so.spv, `SPV ${esc(u.short)}`, so && so.spv ? `${esc(so.spv.name)} · ${esc(sigDate(so.spv.at))}` : "menunggu tanda tangan SPV") + step(so && so.head, "Dept Head (Anda)", so && so.head ? esc(sigDate(so.head.at)) : so && so.spv ? "menunggu tanda tangan Anda" : "setelah SPV menandatangani");
    const btn = so && so.spv && !so.head ? `<button class="btn primary hd-go" type="button" data-hd-sign="${esc(pm)}" data-hd-div="${esc(u.div)}">Tanda tangani ${esc(u.short)}</button>` : "";
    return `<div class="dcard hd-div"><div class="hd-dh"><span class="dtag">${esc(u.short)}</span><b>${esc(u.name)}</b><span class="avstack">${spvs.slice(0, 3).map(o => avChipP(o.id, o.name, 24, isOnline(o.id))).join("")}</span></div>
      <div class="small muted hd-spv">${spvs.length ? "SPV: " + spvs.map(o => esc(o.name) + (isOnline(o.id) ? " (online)" : "")).join(", ") : "Belum ada akun SPV untuk divisi ini"}</div>
      <div class="hd-kpi"><div><span>Tercatat hari ini</span><b>${dn}<small> / ${u.rooms.length}</small></b></div><div class="${a ? "warn" : ""}"><span>Alert</span><b>${a}</b></div><div class="${x ? "bad" : ""}"><span>Action</span><b>${x}</b></div></div>
      <div class="hd-sgh">Formulir ${esc(monthLabel(pm))}</div>${stat}${btn}</div>`; }).join("");
  const cell = (m, u) => { const so = HD.so[m + "|" + u.div], has = HD.has[m] ? u.rooms.some(r => HD.has[m].has(r.id)) : null;
    if (so && so.head) return `<td><span class="hdc ok">✓ Lengkap</span></td>`; if (so && so.spv) return `<td><span class="hdc warn">SPV ✓ · menunggu Anda</span></td>`;
    if (has === false) return `<td><span class="hdc none">Tidak ada catatan</span></td>`; if (has === null) return `<td><span class="hdc none">…</span></td>`; return `<td><span class="hdc wait">Menunggu SPV</span></td>`; };
  $("#hdTbl").innerHTML = `<thead><tr><th>Bulan</th>${units.map(u => `<th>${esc(u.short)} · ${esc(u.name)}</th>`).join("")}</tr></thead><tbody>${HD.months.map(m => `<tr><td>${esc(monthLabel(m))}</td>${units.map(u => cell(m, u)).join("")}</tr>`).join("")}</tbody>`;
}
$("#headDash").addEventListener("click", async e => {
  const b = e.target.closest("[data-hd-sign]"); if (b) { showTab("ttd"); window.scrollTo(0, 0); await openSign(b.dataset.hdSign, b.dataset.hdDiv || ""); return; }
  if (e.target.closest("#hdSeen")) { try { localStorage.setItem(hdSeenKey(), new Date().toISOString()); } catch (er) {} HD.told = true; hdRender(); }
});
/* pilihan divisi di formulir ruangan & tambah operator */
function fillDivUI() {
  const dv = deptDivs(), on = !!dv.length, opts = `<option value="">— pilih divisi —</option>` + dv.map(d => `<option value="${d.id}">${esc(d.short)} · ${esc(d.name)}</option>`).join("");
  const rw = $("#r-div-wrap"); if (rw) { const cur = $("#r-div").value; rw.hidden = !on; $("#r-div").innerHTML = opts; $("#r-div").value = dv.some(d => d.id === cur) ? cur : ""; }
  const ow = $("#op-div-wrap"); if (ow) { const cur = $("#op-div").value; $("#op-div").innerHTML = opts; $("#op-div").value = dv.some(d => d.id === cur) ? cur : ""; ow.hidden = !(on && $("#op-role").value === "spv"); const f = document.querySelector(".opform"); if (f) f.classList.toggle("has-div", !ow.hidden); }
}
$("#op-role").addEventListener("change", fillDivUI);
/* ================= kehadiran (online): penanda hijau bagi yang sedang membuka aplikasi ================= */
/* denyut tiap 5 menit & hanya saat aplikasi terlihat — tiap denyut dibaca ulang oleh semua yang membuka aplikasi,
   denyut tiap menit menghabiskan kuota baca gratis harian (50.000) hanya dengan ±10 pengguna */
const HB_MS = MODE_SERVER ? 300000 : 60000, ONLINE_MS = MODE_SERVER ? 660000 : 150000; let hbTimer = null, hbId = null, hbLast = 0;
S.presence = {};
const isOnline = id => { const t = S.presence[id]; return typeof t === "number" && Math.abs(Date.now() - t) <= ONLINE_MS; };
const presSig = () => roleAccounts("spv").concat(roleAccounts("head")).map(o => isOnline(o.id) ? o.id : "").join("|");
async function beat(force) { if (!S.op || !S.db) return; if (document.visibilityState === "hidden") return; const now = Date.now(); if (!force && now - hbLast < HB_MS * 0.8) return; hbLast = now; try { await S.db.doc("presence/" + S.op.id).set({ t: now }); } catch (e) {} }
function startPresence() { stopPresence(false); if (!S.op || !S.db) return; hbId = S.op.id; S.presence[hbId] = Date.now(); beat(true); hbTimer = setInterval(() => beat(), HB_MS); }
function dropPresence(id) { if (!id || !S.db) return; delete S.presence[id]; try { Promise.resolve(S.db.doc("presence/" + id).delete()).catch(() => {}); } catch (e) {} }
function stopPresence(remove) { if (hbTimer) { clearInterval(hbTimer); hbTimer = null; } const id = hbId; hbId = null; if (remove) dropPresence(id); }
function refreshPresence() { if (!S.op || presSig() === S.presSig) return; if (!$("#v-dash").hidden) { drawDashSign(); if (HD.on) hdRender(); } }
setInterval(refreshPresence, 30000);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible" && Date.now() - hbLast > 60000) beat(true); });
window.addEventListener("pageshow", () => beat());
window.addEventListener("pagehide", () => dropPresence(hbId));
$("#dashGo").addEventListener("click", () => showTab($("#dashGo").dataset.to || "catat"));
$("#dashAttn").addEventListener("click", e => { const b = e.target.closest("[data-dash-room]"); if (!b) return; showTab("catat"); openRoom(b.dataset.dashRoom); });
{ const __rg = renderGrid; renderGrid = function () { __rg.apply(this, arguments); if (S.op && !$("#v-dash").hidden) renderDash(); }; }
$("#su-go").addEventListener("click", async () => {
  const name = $("#su-name").value.trim(), pw = $("#su-pw").value, st = $("#lg-status");
  if (!S.canEdit || !S.db) return;
  if (!name) { st.textContent = "Isi nama."; return; } if (pw.length < MIN_PW) { st.textContent = `Password minimal ${MIN_PW} karakter.`; return; }
  $("#su-go").disabled = true; st.textContent = "Membuat akun…";
  try { const id = "o" + uid8(); if (MODE_SERVER) { await window.GSAKUN.bootstrap(id, { name, empNo: "", dkey: curDept(), active: true, parafV: 0, admin: true, createdAt: new Date().toISOString() }, pw, ["n:" + normLogin(name)]); S.adaAkun = true; S.canEdit = false; renderLogin(); } else { await S.db.doc("cred/" + id).set(await makeCred(pw, false)); await S.db.doc("operators/" + id).set({ name, empNo: "", dkey: curDept(), active: true, parafV: 0, admin: true, createdAt: new Date().toISOString() }); } $("#lg-name").value = name; setNotme(true); audit("account.create", { k: "operator", id, label: name }, { peran: "operator", admin: true, pertama: true }, { id, name, role: "operator" }); $("#su-pw").value = ""; st.textContent = "Akun dibuat. Silakan masuk."; }
  catch (e) { st.textContent = "Gagal membuat akun. Pastikan Anda Editor atau Pemilik aplikasi."; } finally { $("#su-go").disabled = false; }
});
function ah(el, hidden) { if (hidden) el.setAttribute("aria-hidden", "true"); else el.removeAttribute("aria-hidden"); }
function setPane(mode) { // "login" | "setpw" | "forgot": kartu login bergeser seperti overlay
  const forced = mode !== "login";
  $("#login-card").classList.toggle("forced", forced); $("#lg-side").classList.toggle("forced", forced); $("#lg-side").classList.toggle("mode-forgot", mode === "forgot");
  ah($(".lg-pane-login"), mode !== "login"); ah($(".lg-pane-setpw"), mode !== "setpw"); ah($(".lg-pane-forgot"), mode !== "forgot");
}
function genTempPw() { const A = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789", r = crypto.getRandomValues(new Uint8Array(8)); return Array.from(r, v => A[v % A.length]).join(""); }
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); toast("Disalin"); }
  catch (e) { const ta = document.createElement("textarea"); ta.value = t; ta.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); toast("Disalin"); } catch (e2) { toast("Tidak bisa menyalin, catat manual"); } ta.remove(); }
}
/* ikon unduh (awan + panah, beranimasi) di semua tombol ekspor; animasi diputar ulang saat disentuh/diarahkan */
const DL_ICON = '<svg class="dlico" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path fill="none" stroke="currentColor" stroke-dasharray="60" stroke-dashoffset="0" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M7 19h11c2.21 0 4 -1.79 4 -4c0 -2.21 -1.79 -4 -4 -4h-1v-1c0 -2.76 -2.24 -5 -5 -5c-2.42 0 -4.44 1.72 -4.9 4h-0.1c-2.76 0 -5 2.24 -5 5c0 2.76 2.24 5 5 5Z"><animate fill="freeze" attributeName="stroke-dashoffset" dur="0.6s" values="60;0"/></path><path fill="currentColor" d="M10.5 10h3v3h2.5l-4 4l-4 -4h2.5Z"><animate fill="freeze" attributeName="d" begin="0.6s" dur="0.4s" keyTimes="0;0.4;1" values="M10.5 10h3v0h2.5l-4 0l-4 0h2.5Z;M10.5 10h3v0h2.5l-4 4l-4 -4h2.5Z;M10.5 10h3v3h2.5l-4 4l-4 -4h2.5Z"/></path></svg>';
function addDlIcons() {
  ["#xlsxBtn", "#pdfBtn", "#csvBtn", "#recapBtn", "#sg-pdf", "#sg-xlsx", "#logXlsx"].forEach(q => { const b = document.querySelector(q); if (!b || b.querySelector(".dlico")) return;
    b.insertAdjacentHTML("afterbegin", DL_ICON); b.classList.add("dlbtn"); const svg = b.querySelector(".dlico");
    const replay = () => { try { if (!matchMedia("(prefers-reduced-motion: reduce)").matches) svg.setCurrentTime(0); } catch (e) {} };
    b.addEventListener("pointerenter", replay); b.addEventListener("focus", replay); b.addEventListener("click", replay); });
}
addDlIcons();
// ikon diputar ulang juga saat halaman Riwayat / Log / Tanda tangan dibuka
document.addEventListener("click", e => { const g = e.target.closest("[data-go]"); if (g && /riwayat|log|ttd/.test(g.dataset.go)) setTimeout(() => document.querySelectorAll(".dlbtn .dlico").forEach(v => { try { v.setCurrentTime(0); } catch (er) {} }), 60); });
/* tombol mata: tampilkan / sembunyikan isi kolom password */
function addEyes() {
  const eye = on => on ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3l18 18"/><path d="M10.6 6.1A10 10 0 0 1 12 6c5 0 8.5 4 9.5 6a12 12 0 0 1-2.6 3.4M6.5 7.6C4.5 9 3.1 10.8 2.5 12c1 2 4.5 6 9.5 6 1.6 0 3-.4 4.3-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>' : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 12C3.5 10 7 6 12 6s8.5 4 9.5 6c-1 2-4.5 6-9.5 6s-8.5-4-9.5-6z"/><circle cx="12" cy="12" r="3"/></svg>';
  document.querySelectorAll('input[type="password"]').forEach(inp => { if (inp.parentElement.classList.contains("pwbox")) return;
    const box = document.createElement("span"); box.className = "pwbox"; inp.parentNode.insertBefore(box, inp); box.appendChild(inp);
    const b = document.createElement("button"); b.type = "button"; b.className = "pweye"; b.setAttribute("aria-label", "Tampilkan password"); b.innerHTML = eye(false); box.appendChild(b);
    inp._pwReset = () => { inp.type = "password"; b.innerHTML = eye(false); b.classList.remove("on"); b.setAttribute("aria-label", "Tampilkan password"); };
    b.addEventListener("click", () => { const show = inp.type === "password"; inp.type = show ? "text" : "password"; b.innerHTML = eye(show); b.setAttribute("aria-label", show ? "Sembunyikan password" : "Tampilkan password"); b.classList.toggle("on", show); inp.focus({ preventScroll: true }); });
  });
}
addEyes();
// password yang sedang ditampilkan disembunyikan lagi saat keluar atau pindah layar
function hidePwText() { document.querySelectorAll(".pwbox input").forEach(i => { if (i._pwReset) i._pwReset(); }); }
function openForgot() { setPane("forgot"); setTimeout(() => $("#fg-back").focus({ preventScroll: true }), 550); }
function closeForgot() { setPane("login"); $("#lg-status").textContent = ""; setTimeout(() => $("#lg-pw").focus({ preventScroll: true }), 550); }
$("#lg-forgot").addEventListener("click", openForgot); $("#fg-back").addEventListener("click", closeForgot);
document.addEventListener("keydown", e => { if (e.key === "Escape" && $("#lg-side").classList.contains("mode-forgot")) closeForgot(); });
/* ---- reset password dari tab Operator ---- */
let rpId = null;
function openRp(id) {
  const o = S.ops[id]; if (!o) return; rpId = id; $("#rp-title").textContent = "Reset password: " + o.name; $("#rp-pw").value = $("#op-defpw").value; $("#rp-status").textContent = "";
  $("#rp-form").hidden = false; $("#rp-done").hidden = true; $("#rpDlg").showModal(); setTimeout(() => $("#rp-pw").focus(), 50);
}
$("#rp-gen").addEventListener("click", () => { $("#rp-pw").value = genTempPw(); });
$("#rp-pw").addEventListener("keydown", e => { if (e.key === "Enter") $("#rp-go").click(); });
$("#rp-cancel").addEventListener("click", () => $("#rpDlg").close());
$("#rp-close").addEventListener("click", () => $("#rpDlg").close());
$("#rp-copy").addEventListener("click", () => copyText($("#rp-shown").textContent));
$("#rp-go").addEventListener("click", async () => {
  const pw = $("#rp-pw").value, st = $("#rp-status"); if (!rpId || !S.db) return;
  if (pw.length < MIN_PW) { st.textContent = `Password sementara minimal ${MIN_PW} karakter.`; $("#rp-pw").focus(); return; }
  $("#rp-go").disabled = true; st.textContent = "Menyimpan…";
  try { if (MODE_SERVER) { const o = S.ops[rpId] || {}; await window.GSAKUN.setPassword(rpId, pw, true); await window.GSAKUN.syncLogin(rpId, "n:" + normLogin(o.name), o.empNo ? "k:" + nikKey(o.empNo) : "", []); } else await S.db.doc("cred/" + rpId).set(await makeCred(pw, true)); S.fails[rpId] = { n: 0, until: 0 }; audit("account.reset_pw", { k: "operator", id: rpId, label: (S.ops[rpId] || {}).name || rpId }, {});
    $("#rp-who").textContent = (S.ops[rpId] || {}).name || ""; $("#rp-shown").textContent = pw; $("#rp-form").hidden = true; $("#rp-done").hidden = false; }
  catch (e) { st.textContent = "Gagal mereset password. Pastikan Anda Editor atau Pemilik aplikasi."; } finally { $("#rp-go").disabled = false; }
});
$("#rpDlg").addEventListener("close", () => { $("#rp-shown").textContent = ""; $("#rp-pw").value = ""; rpId = null; });
/* ---- kartu login: tinggi mengikuti isi panel terpanjang; foto dipusatkan ke papan nama ---- */
const SRC_AR = 1000 / 342, LOGO_C = 0.5; // rasio foto sumber; pusat perkiraan lambang di gambar latar (fraksi lebar foto)
function photoX(boxW, boxH, winFrac) { // posisi-x latar (%) agar jendela tampil memusatkan papan nama, untuk ukuran kotak apa pun
  const r = Math.max(boxW, boxH * SRC_AR) / boxW; if (r <= 1.001) return 50;
  const lo = LOGO_C - winFrac / r / 2, slack = 1 - 1 / r; return Math.max(0, Math.min(100, 100 * lo / slack));
}
let fitRaf = 0;
function fitLogin() {
  const card = $("#login-card"); if (!card || $("#login").hidden) return;
  card.classList.add("measure");
  const need = Math.ceil(Math.max(...$$(".lg-pane", card).map(p => p.offsetHeight)));
  card.classList.remove("measure");
  const mobile = matchMedia("(max-width:739px)").matches, W = card.clientWidth;
  card.style.setProperty("--fh", need + "px"); { const over = Math.max(0, ...$$(".lg-pane", card).filter(p => p.getAttribute("aria-hidden") !== "true").map(p => p.scrollHeight - p.clientHeight)); if (over > 0) card.style.setProperty("--fh", (need + over) + "px"); }
  const x = mobile ? photoX(W, 2 * (parseFloat(getComputedStyle($(".lg-brand")).height) || 160), 1) : photoX(W, Math.max(420, need), 0.5);
  card.style.setProperty("--px", x.toFixed(1) + "%");
}
const fitLoginSoon = () => { cancelAnimationFrame(fitRaf); fitRaf = requestAnimationFrame(fitLogin); };
window.addEventListener("resize", fitLoginSoon); window.addEventListener("orientationchange", fitLoginSoon);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(fitLoginSoon);
new MutationObserver(fitLoginSoon).observe($("#login"), { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
fitLoginSoon();
let pwForced = false;
function openPw(forced) {
  pwForced = !!forced; $("#pwTitle").textContent = forced ? "Buat password baru" : "Ganti password";
  $("#pwHint").textContent = forced ? "Anda masuk dengan password sementara. Buat password baru sebelum melanjutkan." : ""; $("#pwOldRow").hidden = !!forced; $("#pw-cancel").hidden = !!forced;
  for (const x of ["#pw-old", "#pw-new", "#pw-new2"]) $(x).value = ""; $("#pw-status").textContent = ""; $("#pwDlg").showModal();
}
$("#pwDlg").addEventListener("cancel", e => { if (pwForced) e.preventDefault(); });
$("#pw-cancel").addEventListener("click", () => $("#pwDlg").close());
$("#pwBtn").addEventListener("click", () => openPw(false));
$("#pw-ok").addEventListener("click", async () => {
  const st = $("#pw-status"), n1 = $("#pw-new").value, n2 = $("#pw-new2").value;
  if (!S.op || !S.db) return;
  if (n1.length < MIN_PW) { st.textContent = `Password minimal ${MIN_PW} karakter.`; return; }
  if (n1 !== n2) { st.textContent = "Kedua password baru tidak sama."; return; }
  if (n1.toLowerCase() === (S.op.name || "").toLowerCase()) { st.textContent = "Password tidak boleh sama dengan nama."; return; }
  $("#pw-ok").disabled = true; st.textContent = "Menyimpan…";
  try {
    if (MODE_SERVER) { const old = $("#pw-old").value; if (!pwForced && !(await window.GSAKUN.reauth(old))) { st.textContent = "Password saat ini salah."; return; }
      if (!pwForced && n1 === old) { st.textContent = "Password baru harus berbeda dari yang lama."; return; }
      const wasF = pwForced; await window.GSAKUN.changeMyPassword(S.op.id, n1); pwForced = false; toast("Password diganti"); audit("account.pw_change", { k: "operator", id: S.op.id, label: S.op.name }, { wajib: !!wasF }); $("#pwDlg").close(); return; }
    const ref = S.db.doc("cred/" + S.op.id), sn = await ref.get(), cur = sn.exists ? sn.data() : null;
    if (!pwForced && !(await checkPw(cur, $("#pw-old").value))) { st.textContent = "Password saat ini salah."; return; }
    if (await checkPw(cur, n1)) { st.textContent = "Password baru harus berbeda dari yang lama."; return; }
    const wasForced = pwForced; await ref.set(await makeCred(n1, false)); pwForced = false; toast("Password diganti"); audit("account.pw_change", { k: "operator", id: S.op.id, label: S.op.name }, { wajib: !!wasForced }); $("#pwDlg").close();
  } catch (e) { st.textContent = "Gagal menyimpan. Coba lagi."; } finally { $("#pw-ok").disabled = false; }
});

/* ---- tab Operator (admin) ---- */
function renderOperators() {
  $("#opLegacy").hidden = adminStrict();
  $("#opList").innerHTML = deptOps().slice().sort((a, b) => (a.active === false) - (b.active === false)).map(o => { const off = o.active === false, me = S.op && S.op.id === o.id, rl = roleOf(o), strict = adminStrict(), sup = !!(S.op && isSuperAcct(S.op));
    const admBtn = (strict ? !(me && o.admin) : me) ? `<button class="btn opbtn" data-adm="${esc(o.id)}" type="button">${opIcon("adm")}${o.admin ? "Cabut admin" : "Jadikan admin"}</button>` : "";
    const roleSel = off ? "" : `<label class="opsel"><span>Peran</span><select data-role="${esc(o.id)}" aria-label="Peran ${esc(o.name)}" ${me || off ? "disabled" : ""}>${["operator", "spv", "head"].map(r => `<option value="${r}" ${rl === r ? "selected" : ""}>${ROLE_LBL[r]}</option>`).join("")}</select></label>`;
    const dvs = deptDivs(), divSel = !off && rl === "spv" && dvs.length ? `<label class="opsel"><span>Divisi SPV</span><select data-div="${esc(o.id)}" aria-label="Divisi ${esc(o.name)}"><option value="">— pilih divisi —</option>${dvs.map(d => `<option value="${d.id}" ${o.div === d.id ? "selected" : ""}>${esc(d.short)} · ${esc(d.name)}</option>`).join("")}</select></label>` : "";
    const dkSel = !off && sup && !me ? `<label class="opsel"><span>Departemen</span><select data-dk="${esc(o.id)}" aria-label="Departemen ${esc(o.name)}" ${off ? "disabled" : ""}>${[...Object.entries(deptTable()), ["sys", { name: "Super admin" }]].map(([k, v]) => `<option value="${k}" ${deptOf(o) === k ? "selected" : ""}>${esc(v.name)}</option>`).join("")}</select></label>` : "";
    const meta = off ? [o.empNo ? "NIK " + esc(o.empNo) : "", `<span class="pfst off">Akun nonaktif: tidak bisa login. Aktifkan dulu untuk mengubah data.</span>`].filter(Boolean).join(" · ") : [o.empNo ? "NIK " + esc(o.empNo) : `<span class="pfst">NIK belum diisi: login masih memakai nama</span>`, o.parafV ? `<span class="pfst ok">paraf versi ${o.parafV}</span>` : `<span class="pfst">paraf belum diunggah</span>`].filter(Boolean).join(" · ");
    return `<div class="item opc${o.active === false ? " off" : ""}"><div class="opc-pf pfthumb${b64ok(o.thumb) ? "" : " none"}">${b64ok(o.thumb) ? `<img alt="Paraf ${esc(o.name)}" src="data:image/png;base64,${o.thumb}">` : `<span class="pfph">${opIcon("pen")}<small>Paraf</small></span>`}</div>`
      + `<div class="opc-who"><div class="opc-name"><b>${esc(o.name)}</b>${me ? ' <span class="tag">Anda</span>' : ""}${rl !== "operator" ? ` <span class="tag ok">${ROLE_LBL[rl]}${rl === "spv" && divOf(o.div) ? " " + esc(divOf(o.div).short) : ""}</span>` : ""}${rl === "spv" && deptDivs().length && !divOf(o.div) ? ' <span class="tag warn">divisi belum diatur</span>' : ""}${o.admin ? ' <span class="tag ok">Admin</span>' : ""}${o.active === false ? ' <span class="tag">nonaktif</span>' : ""}</div><div class="opc-meta">${meta}</div></div>`
      + `<div class="opc-ctl">${off ? "" : `<label class="opsel opnik"><span>NIK (login)</span><input type="text" inputmode="text" data-nik="${esc(o.id)}" value="${esc(o.empNo || "")}" placeholder="Isi NIK" autocomplete="off" aria-label="NIK ${esc(o.name)}"></label>`}${roleSel}${divSel}${dkSel}</div>`
      + (off ? `<div class="opc-act"><button class="btn opbtn act-on" data-tg="${esc(o.id)}" type="button">${opIcon("pow")}Aktifkan kembali</button></div></div>`
        : `<div class="opc-act"><button class="btn opbtn" data-pf="${esc(o.id)}" type="button">${opIcon("up")}Unggah paraf</button><button class="btn opbtn" data-rpw="${esc(o.id)}" type="button">${opIcon("key")}Reset password</button>${admBtn}<button class="btn opbtn danger" data-tg="${esc(o.id)}" type="button">${opIcon("pow")}Nonaktifkan</button></div></div>`); }).join("") || `<div class="empty">Belum ada operator.</div>`;
}
$("#opList").addEventListener("change", async e => {
  const dk = e.target.closest("[data-dk]"); if (dk) { if ((S.ops[dk.dataset.dk] || {}).active === false) { toast("Akun nonaktif. Aktifkan dulu untuk mengubahnya."); renderOperators(); return; } await moveDept(dk.dataset.dk, dk.value); return; }
  const nk = e.target.closest("[data-nik]"); if (nk) { const id = nk.dataset.nik, o = S.ops[id] || {}, v = nk.value.trim(), k = nikKey(v), was = o.empNo || "";
    if (v === was) return; if (!k) { toast("NIK tidak boleh kosong"); nk.value = was; return; }
    const other = opList().find(x => x.id !== id && nikKey(x.empNo) === k); if (other) { toast(`NIK ${v} sudah dipakai ${other.name}`); nk.value = was; return; }
    try { await S.db.doc("operators/" + id).update({ empNo: v }); if (MODE_SERVER) await window.GSAKUN.syncLogin(id, "n:" + normLogin(o.name), v ? "k:" + nikKey(v) : "", was ? ["k:" + nikKey(was)] : []); toast(`NIK ${o.name} disimpan: ${v}`); audit("account.nik", { k: "operator", id, label: o.name || id }, { nik: [was || "-", v] }); } catch (err) { toast("Gagal menyimpan NIK"); nk.value = was; } return; }
  const dvs = e.target.closest("[data-div]"); if (dvs) { const id = dvs.dataset.div, o = S.ops[id] || {}, was = divOf(o.div), now = divOf(dvs.value);
    try { await S.db.doc("operators/" + id).update({ div: dvs.value || null }); toast(now ? `${o.name} menjadi SPV ${now.short}` : "Divisi dikosongkan"); audit("account.div", { k: "operator", id, label: o.name || id }, { divisi: [was ? was.short : "-", now ? now.short : "-"] }); } catch (err) { toast("Gagal mengubah divisi"); renderOperators(); } return; }
  const sel = e.target.closest("[data-role]"); if (!sel) return; const id = sel.dataset.role; if (S.op && id === S.op.id) return; if ((S.ops[id] || {}).active === false) { toast("Akun nonaktif. Aktifkan dulu untuk mengubahnya."); renderOperators(); return; }
  const was = roleOf(S.ops[id] || {}), nm = (S.ops[id] || {}).name || id;
  try { await S.db.doc("operators/" + id).update({ role: sel.value }); toast("Peran diubah"); audit("account.role", { k: "operator", id, label: nm }, { peran: [was, sel.value] }); } catch (err) { toast("Gagal mengubah peran"); renderOperators(); }
});
["#op-defpw", "#op-name", "#op-no"].forEach(q => { const e = $(q); if (e) e.addEventListener("input", () => e.removeAttribute("aria-invalid")); });
function opMsg(el, text, kind) {
  $("#opStatus").textContent = kind === "err" ? text : "";
  if (el) { el.textContent = text; el.className = "opadd-msg" + (kind ? " " + kind : ""); }
  if (kind === "err") toast(text);
}
async function addOperators(items, msgEl) {
  const pw = $("#op-defpw").value, T = deptTable(), dn = T[curDept()].name;
  $("#op-defpw").removeAttribute("aria-invalid"); $("#op-name").removeAttribute("aria-invalid");
  if (pw.length < MIN_PW) { opMsg(msgEl, `Isi dulu password awal (minimal ${MIN_PW} karakter) di kotak "Password awal akun baru" di atas.`, "err"); $("#op-defpw").setAttribute("aria-invalid", "true"); $("#op-defpw").focus(); return false; }
  { const named = items.filter(x => normLogin(x.name)), noNik = named.filter(x => !nikKey(x.empNo));
    if (noNik.length) { opMsg(msgEl, noNik.length === 1 ? `Isi NIK untuk "${noNik[0].name.trim()}". NIK dipakai untuk login.` : `NIK belum diisi untuk: ${noNik.map(x => x.name.trim()).join(", ")}. NIK dipakai untuk login.`, "err"); if (msgEl === $("#opAddMsg")) { $("#op-no").setAttribute("aria-invalid", "true"); $("#op-no").focus(); } return false; }
    const nOwn = new Map(opList().filter(o => nikKey(o.empNo)).map(o => [nikKey(o.empNo), o])), nSeen = new Set();
    for (const x of named) { const k = nikKey(x.empNo); if (nOwn.has(k) || nSeen.has(k)) { opMsg(msgEl, `NIK ${String(x.empNo).trim()} sudah dipakai ${nOwn.has(k) ? nOwn.get(k).name : "baris lain di daftar ini"}. Setiap karyawan harus punya NIK berbeda.`, "err"); if (msgEl === $("#opAddMsg")) { $("#op-no").setAttribute("aria-invalid", "true"); $("#op-no").focus(); } return false; } nSeen.add(k); } }
  const owner = new Map(opList().map(o => [normLogin(o.name), o])), seen = new Set(), fresh = [], dup = [];
  for (const x of items) { const k = normLogin(x.name); if (!k) continue; if (owner.has(k) || seen.has(k)) { dup.push({ name: x.name.trim(), o: owner.get(k) }); continue; } seen.add(k); fresh.push({ ...x, name: x.name.trim().replace(/\s+/g, " ") }); }
  const where = d => d.o ? (d.o.super === true ? "super admin" : "akun di " + (T[deptOf(d.o)] || T.prod).name) : "baris lain di daftar ini";
  if (!fresh.length) {
    opMsg(msgEl, dup.length === 1 ? `Nama "${dup[0].name}" sudah dipakai ${where(dup[0])}. Nama dipakai untuk login, jadi harus berbeda; tambahkan nama belakang atau inisial.` : dup.length ? `Semua nama sudah terdaftar: ${dup.map(d => d.name).join(", ")}.` : "Isi nama karyawan dulu.", "err");
    if (msgEl === $("#opAddMsg")) { $("#op-name").setAttribute("aria-invalid", "true"); $("#op-name").focus(); } return false;
  }
  try {
    for (let i = 0; i < fresh.length; i++) { const x = fresh[i], id = "o" + uid8(); opMsg(msgEl, `Menyimpan ${i + 1}/${fresh.length}…`, "");
      if (MODE_SERVER) await window.GSAKUN.setPassword(id, pw, true); else await S.db.doc("cred/" + id).set(await makeCred(pw, true)); await S.db.doc("operators/" + id).set({ name: x.name, empNo: String(x.empNo || "").trim(), dkey: curDept(), role: x.role === "spv" || x.role === "head" ? x.role : "operator", ...(x.role === "spv" && divOf(x.div) ? { div: x.div } : {}), active: true, parafV: 0, createdAt: new Date().toISOString() }); if (MODE_SERVER) await window.GSAKUN.syncLogin(id, "n:" + normLogin(x.name), x.empNo ? "k:" + nikKey(x.empNo) : "", []); audit("account.create", { k: "operator", id, label: x.name }, { peran: x.role === "spv" || x.role === "head" ? x.role : "operator" }); }
    const what = fresh.length === 1 ? `"${fresh[0].name}" ditambahkan ke ${dn}` : `${fresh.length} karyawan ditambahkan ke ${dn}`;
    opMsg(msgEl, what + ". Password awal wajib diganti saat login pertama." + (dup.length ? ` Dilewati karena sudah terdaftar: ${dup.map(d => d.name).join(", ")}.` : ""), "ok"); toast(what); return true;
  } catch (e) { opMsg(msgEl, "Gagal menyimpan ke penyimpanan data. Muat ulang halaman lalu coba lagi; bila tetap gagal, pastikan Anda pemilik aplikasi.", "err"); return false; }
}
$("#opAdd").addEventListener("click", async () => { const name = $("#op-name").value.trim(); if (!name) { opMsg($("#opAddMsg"), "Isi nama karyawan dulu.", "err"); $("#op-name").setAttribute("aria-invalid", "true"); $("#op-name").focus(); return; } if ($("#op-role").value === "spv" && deptDivs().length && !$("#op-div").value) { opMsg($("#opAddMsg"), "Pilih divisi SPV (" + deptDivs().map(d => d.short).join(" / ") + ").", "err"); $("#op-div").focus(); return; } if (await addOperators([{ name, empNo: $("#op-no").value.trim(), role: $("#op-role").value, div: $("#op-div").value }], $("#opAddMsg"))) for (const x of ["#op-name", "#op-no"]) $(x).value = ""; });
/* fitur "Tambah banyak operator sekaligus" dihapus atas permintaan admin */
$("#opList").addEventListener("click", async e => {
  { const h = e.target.closest("[data-pf],[data-rpw],[data-adm]"); if (h) { const o = S.ops[h.dataset.pf || h.dataset.rpw || h.dataset.adm]; if (o && o.active === false) { toast("Akun nonaktif. Aktifkan dulu untuk mengubahnya."); return; } } }
  const pf = e.target.closest("[data-pf]"), rp = e.target.closest("[data-rpw]"), tg = e.target.closest("[data-tg]"), ad = e.target.closest("[data-adm]"), st = $("#opStatus");
  if (pf) { openPf(pf.dataset.pf); return; }
  if (ad) { const id = ad.dataset.adm, o = S.ops[id], me = S.op && S.op.id === id, to = !o.admin;
    if (!to && me) { toast("Tidak bisa mencabut admin dari akun sendiri"); return; }
    const actAdm = x => x.admin === true && x.active !== false;
    if (!to && actAdm(o) && Object.values(S.ops).filter(actAdm).length <= 1) { toast("Minimal harus ada satu akun admin aktif"); return; }
    if (to && !adminStrict() && !me) { st.textContent = "Tandai akun Anda sendiri sebagai admin terlebih dahulu."; return; }
    try { await S.db.doc("operators/" + id).update({ admin: to }); audit("account.admin", { k: "operator", id, label: o.name }, { admin: [!!o.admin, to] }); st.textContent = ""; toast(to ? `${o.name} dijadikan admin` : `Admin dicabut dari ${o.name}`); } catch (err) { st.textContent = "Gagal mengubah status admin. Pastikan Anda Editor atau Pemilik aplikasi."; } return; }
  if (rp) { openRp(rp.dataset.rpw); return; }
  if (tg) { const id = tg.dataset.tg; if (S.op && id === S.op.id) { toast("Tidak bisa menonaktifkan akun sendiri"); return; }
    const wasA = S.ops[id].active !== false, nmA = S.ops[id].name;
    try { await S.db.doc("operators/" + id).update({ active: !wasA }); audit("account.active", { k: "operator", id, label: nmA }, { aktif: [wasA, !wasA] }); } catch (err) { toast("Gagal mengubah status"); } }
});

/* ---- spesimen paraf: bersihkan latar, pratinjau, setujui ---- */
function cleanSignature(img, sens, gain) {
  sens = sens || 1; gain = gain || 1;
  const { width: w, height: h, data: d } = img, n = w * h, L = new Float32Array(n);
  for (let i = 0; i < n; i++) L[i] = (d[i * 4] * 299 + d[i * 4 + 1] * 587 + d[i * 4 + 2] * 114) / 1000;
  const pct = (arr, p) => Float32Array.from(arr).sort()[Math.floor(arr.length * p)], bg = pct(L, 0.9), dark = pct(L, 0.005);
  if (bg - dark < 35) return null; // hampir tidak ada tinta
  const bgC = [0, 1, 2].map(c => { const v = new Float32Array(n); for (let i = 0; i < n; i++) v[i] = d[i * 4 + c]; return pct(v, 0.9); });
  const floor = 0.08 / sens, A = new Float32Array(n), raws = new Float32Array(n); let sr = 0, sg = 0, sb = 0, sw = 0;
  for (let i = 0; i < n; i++) {
    const raw = clamp((bg - L[i]) / (bg - dark), 0, 1); raws[i] = raw;
    if (raw > 0.6) { sr += d[i * 4]; sg += d[i * 4 + 1]; sb += d[i * 4 + 2]; sw++; }
    A[i] = clamp(clamp((raw - floor) / (1 - floor), 0, 1) * gain, 0, 1);
  }
  const mean = sw ? [sr / sw, sg / sw, sb / sw] : [30, 30, 120]; let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (A[y * w + x] > 0.05) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  if (x1 < 0) return null;
  const pad = Math.max(2, Math.round(Math.max(w, h) * 0.02)); x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const ow = x1 - x0 + 1, oh = y1 - y0 + 1, out = new Uint8ClampedArray(ow * oh * 4);
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) {
    const i = (y + y0) * w + x + x0, o = (y * ow + x) * 4, raw = raws[i];
    for (let c = 0; c < 3; c++) out[o + c] = raw > 0.12 ? clamp((d[i * 4 + c] - (1 - raw) * bgC[c]) / raw, 0, 255) : mean[c]; // piksel = a*tinta + (1-a)*kertas
    out[o + 3] = Math.round(A[i] * 255);
  }
  return { width: ow, height: oh, data: out };
}
const PF = { opId: null, src: null, origB64: null, gain: 1.2, full: null };
const mkCanvas = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
function openPf(id) {
  const o = S.ops[id]; if (!o) return; if (o.active === false) { toast("Akun nonaktif. Aktifkan dulu untuk mengubahnya."); return; }
  Object.assign(PF, { opId: id, src: null, origB64: null, full: null, gain: 1.2 });
  $("#pf-title").textContent = "Spesimen paraf: " + o.name; $("#pf-file").value = ""; $("#pf-prev").hidden = true; $("#pf-save").disabled = true; $("#pf-ok").checked = false;
  $("#pf-gain").value = "1.2"; $("#pf-gainv").textContent = "1.2"; $("#pf-status").textContent = ""; $("#pfDlg").showModal();
}
$("#pf-file").addEventListener("change", async () => {
  const f = $("#pf-file").files[0]; if (!f) return;
  try {
    const bmp = await createImageBitmap(f, { imageOrientation: "from-image" }), m = Math.max(bmp.width, bmp.height), k = m < 260 ? Math.min(6, Math.ceil(260 / m)) : Math.min(1, 900 / m);
    const c = mkCanvas(bmp.width * k, bmp.height * k), cx = c.getContext("2d", { willReadFrequently: true });
    cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = "high"; cx.fillStyle = "#fff"; cx.fillRect(0, 0, c.width, c.height); cx.drawImage(bmp, 0, 0, c.width, c.height);
    const so = Math.min(1, 400 / m), o = mkCanvas(bmp.width * so, bmp.height * so), ox = o.getContext("2d"); ox.fillStyle = "#fff"; ox.fillRect(0, 0, o.width, o.height); ox.drawImage(bmp, 0, 0, o.width, o.height);
    PF.src = cx.getImageData(0, 0, c.width, c.height); PF.origB64 = o.toDataURL("image/jpeg", 0.85).split(",")[1]; $("#pf-orig").src = "data:image/jpeg;base64," + PF.origB64; $("#pf-ok").checked = false; renderPf();
  } catch (e) { $("#pf-status").textContent = "Gambar tidak dapat dibuka. Gunakan file JPG atau PNG."; }
});
function renderPf() {
  if (!PF.src) return; const r = cleanSignature(PF.src, 1, PF.gain);
  if (!r) { PF.full = null; $("#pf-prev").hidden = true; $("#pf-save").disabled = true; $("#pf-status").textContent = "Tinta paraf tidak terdeteksi. Pastikan gambar berisi paraf pada latar terang."; return; }
  $("#pf-status").textContent = "";
  const c = mkCanvas(r.width, r.height); c.getContext("2d").putImageData(new ImageData(r.data, r.width, r.height), 0, 0);
  const sc = Math.min(1, 120 / r.height), f = mkCanvas(r.width * sc, r.height * sc), fx = f.getContext("2d"); fx.imageSmoothingQuality = "high"; fx.drawImage(c, 0, 0, f.width, f.height);
  const t = mkCanvas(30 * f.width / f.height, 30), tx = t.getContext("2d"); tx.imageSmoothingQuality = "high"; tx.drawImage(f, 0, 0, t.width, t.height);
  PF.full = { png: f.toDataURL("image/png").split(",")[1], w: f.width, h: f.height, thumb: t.toDataURL("image/png").split(",")[1] };
  const url = "data:image/png;base64," + PF.full.png; $("#pf-clean").src = url; $("#pf-cell").src = url; $("#pf-prev").hidden = false; $("#pf-save").disabled = !$("#pf-ok").checked;
}
$("#pf-gain").addEventListener("input", () => { PF.gain = Number($("#pf-gain").value); $("#pf-gainv").textContent = PF.gain.toFixed(1); renderPf(); });
$("#pf-ok").addEventListener("change", () => { $("#pf-save").disabled = !(PF.full && $("#pf-ok").checked); });
$("#pf-cancel").addEventListener("click", () => $("#pfDlg").close());
async function commitParaf(id, full, origB64, gain, meta) {
  const o = S.ops[id]; if (!o || !S.op) throw new Error("no operator"); if (o.active === false) throw new Error("akun nonaktif"); let v = (o.parafV || 0) + 1;
  while ((await S.db.doc(`parafs/${id}_${v}`).get()).exists) v++; // versi lama tidak pernah ditimpa, walau dua admin mengunggah bersamaan
  await S.db.doc(`parafs/${id}_${v}`).set({ opId: id, v, png: full.png, w: full.w, h: full.h, asli: origB64 || "", gain: gain || 1, at: new Date().toISOString(), byId: S.op.id, byName: S.op.name });
  await S.db.doc("operators/" + id).update({ parafV: v, thumb: full.thumb }); audit("paraf.upload", { k: "operator", id, label: o.name }, { versi: v, ...(meta || {}) }); return v;
}
$("#pf-save").addEventListener("click", async () => {
  if (!PF.full || !PF.opId) return; $("#pf-save").disabled = true; $("#pf-status").textContent = "Menyimpan…";
  try { const v = await commitParaf(PF.opId, PF.full, PF.origB64, PF.gain); toast(`Paraf ${S.ops[PF.opId].name} versi ${v} aktif`); $("#pfDlg").close(); }
  catch (e) { $("#pf-status").textContent = "Gagal menyimpan. Pastikan Anda Editor atau Pemilik aplikasi."; $("#pf-save").disabled = false; }
});

