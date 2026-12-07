/* CleanRoom Sense — login, sesi, password, operator, paraf
   Bagian 9 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ================= operator: login, sesi, paraf ================= */
function persistFails() { // jumlah gagal login & masa kunci disimpan di perangkat agar tidak hilang saat halaman dimuat ulang
  let o = {}; try { o = JSON.parse(localStorage.getItem("gsense-fails") || "{}") || {}; } catch (e) {}
  const save = t => { try { localStorage.setItem("gsense-fails", JSON.stringify(t)); } catch (e) {} };
  return new Proxy(o, { set(t, k, v) { t[k] = v; save(t); return true; } });
}
const MODE_SERVER = !!window.GSAKUN; /* mode server: ada js/penghubung-server.js */
const PBK_ITER = 120000, IDLE_MS = 15 * 60 * 1000, MIN_PW = 6, SESS_KEY = "pm_sess", wrapEl = document.querySelector(".wrap");
Object.assign(S, { ops: {}, op: null, opsReady: false, last: Date.now(), fails: persistFails() });
// admin = akun yang ditandai Admin di tab Operator. Selama BELUM ada akun bertanda Admin (data lama), akun berperan Operator yang dibuka oleh pemilik/editor halaman pratinjau dianggap admin (mode peralihan).
function adminStrict() { return Object.values(S.ops).some(o => o && o.active !== false && o.admin === true); }
function isAdminAcct(op) { if (!op) return false; return adminStrict() ? op.admin === true : (roleOf(op) === "operator" && !!S.canEdit); }
const roleOf = o => o && (o.role === "spv" || o.role === "head") ? o.role : "operator";
const ROLE_LBL = { operator: "Operator", spv: "SPV / Officer", head: "Dept Head" };
const opList = () => Object.entries(S.ops).map(([id, o]) => ({ ...o, id })).sort((a, b) => (a.name || "").localeCompare(b.name || "", "id"));
async function pbkdf2(pw, salt, iter) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(pw), "PBKDF2", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations: iter || PBK_ITER }, key, 256));
}
async function makeCred(pw, mustChange) { const salt = crypto.getRandomValues(new Uint8Array(16)); return { salt: toB64(salt), hash: toB64(await pbkdf2(pw, salt)), iter: PBK_ITER, mustChange: !!mustChange, changedAt: new Date().toISOString() }; }
async function checkPw(cred, pw) {
  if (!cred || !cred.salt || !cred.hash) return false;
  const h = toB64(await pbkdf2(pw, fromB64(cred.salt), cred.iter)); let d = h.length ^ cred.hash.length;
  for (let i = 0; i < h.length; i++) d |= h.charCodeAt(i) ^ (cred.hash.charCodeAt(i) || 0);
  return d === 0;
}
function renderLogin() {
  const act = opList().filter(o => o.active !== false), inp = $("#lg-name");
  if (!inp.value) { let last = ""; try { last = localStorage.getItem("gsense-last-name") || ""; } catch (e) {} if (last && (MODE_SERVER || resolveLoginId(last))) { inp.value = last; if (!S.lgFocused && document.activeElement !== $("#lg-pw")) { S.lgFocused = true; setTimeout(() => { if (!$("#lg-form").hidden) $("#lg-pw").focus({ preventScroll: true }); }, 400); } } }
  setNotme(!!inp.value && !$("#lg-form").hidden); remUI();
  const none = MODE_SERVER ? S.adaAkun === false : S.opsReady && !opList().length;
  if (MODE_SERVER) { $("#lg-form").hidden = S.adaAkun !== true; $("#lg-setup").hidden = !(none && S.canEdit); $("#lg-forgot").hidden = $("#lg-form").hidden;
    $("#lg-sub").textContent = S.adaAkun == null ? "Menghubungkan ke server…" : none ? (S.canEdit ? "Belum ada akun. Buat akun pertama untuk memulai." : "Belum ada akun operator. Hubungi admin aplikasi.") : ""; return; }
  $("#lg-form").hidden = !S.opsReady || none || !act.length; $("#lg-setup").hidden = !(none && S.canEdit); $("#lg-forgot").hidden = $("#lg-form").hidden;
  $("#lg-sub").textContent = !S.db && S.opsReady === false && S.dbChecked ? "Penyimpanan tidak tersedia di tampilan ini." : !S.opsReady ? "Memuat daftar operator…" : none ? (S.canEdit ? "Belum ada akun. Buat akun pertama untuk memulai." : "Belum ada akun operator. Hubungi admin aplikasi.") : !act.length ? "Tidak ada akun aktif. Hubungi admin aplikasi." : "";
}
function applyAuth() {
  if (MODE_SERVER) { const ce = S.op ? (S.op.admin === true || S.op.super === true) : S.adaAkun === false; window.GSAKUN.setAdmin(S.op ? ce : null); if (ce !== S.canEdit) { S.canEdit = ce; try { renderRoomsAdmin(); renderDevices(); } catch (e) {} } }
  const on = !!S.op, role = on ? roleOf(S.op) : "operator", signer = role !== "operator", adm = on && isAdminAcct(S.op);
  $("#login").hidden = on; wrapEl.hidden = !on; $("#acct").hidden = !on;
  $$("nav.tabs button, #mnavList [data-tab]").forEach(b => { b.hidden = !on || !tabAllowed(b.dataset.tab); });
  $$("#mnavList .sb-group").forEach(g => g.hidden = ![...g.querySelectorAll("[data-tab]")].some(x => !x.hidden));
  const whoText = on ? `Masuk sebagai ${S.op.name}${signer ? " (" + ROLE_LBL[role] + (adm ? ", admin" : "") + ")" : adm ? " (admin)" : ""}` : "";
  $("#whoami").textContent = whoText; $("#mnav").hidden = !on; $("#mnavWho").textContent = whoText;
  $("#sbName").textContent = on ? S.op.name : ""; $("#mnavWho").textContent = on ? (signer ? ROLE_LBL[role] + (adm ? " · Admin" : "") : adm ? "Admin" : "Operator") : "";
  $("#sbAvatarTxt").textContent = on ? initialsOf(S.op.name) : ""; paintAvatar();
  if (on) { const cur = ($$("section.view").find(v => !v.hidden) || {}).id; if (cur && !tabAllowed(cur.slice(2))) showTab("dash"); }
  if (!on) closeMnav();
  if (!on) renderLogin();
}
function saveSess() { try { sessionStorage.setItem(SESS_KEY, JSON.stringify({ id: S.op.id, t: S.last })); } catch (e) {} }
function finishLogin() {
  ensureCurMonth(); startPresence(); applyAuth(); renderDeptUI(); loadMyAvatar(); const signer = roleOf(S.op) !== "operator"; renderGrid(); showTab("dash"); if (signer) refreshSign();
}
function showForcedPw() {
  $("#lgpw-whoami").textContent = S.op.name; $("#lgpw-new").value = ""; $("#lgpw-new2").value = ""; $("#lgpw-status").textContent = "";
  setPane("setpw"); $(".lg-pane-login").setAttribute("aria-hidden", "true"); $(".lg-pane-setpw").removeAttribute("aria-hidden");
  setTimeout(() => $("#lgpw-new").focus({ preventScroll: true }), 550);
}
function cancelForcedPw() {
  if (MODE_SERVER) window.GSAKUN.signOut();
  S.op = null; S.myName = ""; try { sessionStorage.removeItem(SESS_KEY); } catch (e) {}
  setPane("login"); $(".lg-pane-login").removeAttribute("aria-hidden"); $(".lg-pane-setpw").setAttribute("aria-hidden", "true");
  $("#lgpw-new").value = ""; $("#lgpw-new2").value = ""; $("#lgpw-status").textContent = ""; renderLogin();
}
function startSession(op, forceChange) {
  S.op = op; S.myName = op.name; S.last = Date.now(); saveSess();
  if (forceChange) { showForcedPw(); return; }
  finishLogin();
}
$("#lgpw-cancel").addEventListener("click", cancelForcedPw);
$("#lgpw-go").addEventListener("click", async () => {
  const st = $("#lgpw-status"), n1 = $("#lgpw-new").value, n2 = $("#lgpw-new2").value;
  if (!S.op || !S.db) return;
  if (n1.length < MIN_PW) { st.textContent = `Password minimal ${MIN_PW} karakter.`; return; }
  if (n1 !== n2) { st.textContent = "Kedua password baru tidak sama."; return; }
  if (n1.toLowerCase() === (S.op.name || "").toLowerCase()) { st.textContent = "Password tidak boleh sama dengan nama."; return; }
  $("#lgpw-go").disabled = true; st.textContent = "Menyimpan…";
  try {
    if (MODE_SERVER) { if (n1 === S.pwSementara) { st.textContent = "Password baru harus berbeda dari password sementara."; return; }
      await window.GSAKUN.changeMyPassword(S.op.id, n1); S.pwSementara = null; await audit("account.pw_change", { k: "operator", id: S.op.id, label: S.op.name }, { wajib: true }); window.GSAKUN.signOut(); } else {
    const ref = S.db.doc("cred/" + S.op.id), sn = await ref.get(), cur = sn.exists ? sn.data() : null;
    if (await checkPw(cur, n1)) { st.textContent = "Password baru harus berbeda dari password sementara."; return; }
    await ref.set(await makeCred(n1, false)); audit("account.pw_change", { k: "operator", id: S.op.id, label: S.op.name }, { wajib: true }); }
    const doneId = S.op.id;
    try { sessionStorage.removeItem(SESS_KEY); } catch (e2) {}
    S.op = null; applyAuth();
    setPane("login");
    $(".lg-pane-login").removeAttribute("aria-hidden"); $(".lg-pane-setpw").setAttribute("aria-hidden", "true");
    if (resolveLoginId($("#lg-name").value) !== doneId) $("#lg-name").value = loginKey(S.ops[doneId]) || doneId; /* tetap pakai yang diketik (nama atau NIK) */ $("#lg-pw").value = "";
    $("#lg-status").textContent = "Password baru tersimpan. Silakan masuk dengan password baru Anda.";
    toast("Password disimpan");
    setTimeout(() => $("#lg-pw").focus(), 550);
  } catch (e) { st.textContent = "Gagal menyimpan. Coba lagi."; } finally { $("#lgpw-go").disabled = false; }
});
$("#lgpw-new").addEventListener("keydown", e => { if (e.key === "Enter") $("#lgpw-go").click(); });
$("#lgpw-new2").addEventListener("keydown", e => { if (e.key === "Enter") $("#lgpw-go").click(); });
function logout(msg) {
  if (MODE_SERVER) { const r = remGet(); if (!(r && S.op && r.opId === S.op.id)) setTimeout(() => window.GSAKUN.signOut(), 700); }
  welcomeHide(true); try { hidePwText(); } catch (e) {}
  if (!$("#cam").hidden) closeCam(false);
  clearForm(); S.roomId = null; $("#recForm").hidden = true;
  stopPresence(true); S.op = null; S.myName = ""; try { sessionStorage.removeItem(SESS_KEY); } catch (e) {}
  try { supUnbind(); } catch (e) {} try { hdBind(); } catch (e) {} AU.all = []; AU.key = null; // data akun sebelumnya tidak ikut ke akun berikutnya
  setPane("login"); $(".lg-pane-login").removeAttribute("aria-hidden"); $(".lg-pane-setpw").setAttribute("aria-hidden", "true");
  for (const d of ["#pwDlg", "#pfDlg", "#avDlg", "#rpDlg"]) if ($(d).open) $(d).close();
  S.myAvatar = null; applyAuth(); $("#lg-pw").value = ""; $("#lg-status").textContent = msg || ""; renderGrid();
}
let lastBump = 0;
function bumpActive() { if (!S.op) return; const n = Date.now(); if (n - lastBump < 3000) return; lastBump = n; S.last = n; saveSess(); }
["click", "keydown", "touchstart", "change", "input"].forEach(ev => document.addEventListener(ev, bumpActive, true));
function idleCheck() { if (S.op && Date.now() - S.last > IDLE_MS) logout("Sesi berakhir karena tidak ada aktivitas. Silakan masuk kembali."); }
setInterval(idleCheck, 15000);
async function resumeSession() {
  if (S.op) return;
  try {
    const s = JSON.parse(sessionStorage.getItem(SESS_KEY) || "null");
    if (!s || Date.now() - s.t > IDLE_MS || !S.ops[s.id] || S.ops[s.id].active === false) return;
    if (MODE_SERVER) { const a = await window.GSAKUN.acct(s.id); if (!a || a.mustChange || a.uid !== window.GSAKUN.uid) return; } else { const cr = await S.db.doc("cred/" + s.id).get(); if (!cr.exists || cr.data().mustChange) return; }
    const rop = { ...S.ops[s.id], id: s.id };
    if (deptOf(rop) !== curDept() && !isSuperAcct(rop)) switchDept(deptOf(rop));
    let wl = false; try { wl = sessionStorage.getItem("gsense-welcome") === "1"; sessionStorage.removeItem("gsense-welcome"); } catch (e) {}
    if (!S.op) { if (wl) showWelcome(rop); startSession(rop, false); }
  } catch (e) {}
}
/* ================= layar sambutan setelah login ================= */
const WEL = Object.assign({ enabled: true, ms: 3400 }, window.GS_WELCOME || {});
const welS = { el: null, timers: [], key: null };
function welcomeHide(instant) {
  document.documentElement.classList.remove("wl-open"); welS.timers.forEach(clearTimeout); welS.timers = []; if (welS.key) { document.removeEventListener("keydown", welS.key); welS.key = null; }
  const el = welS.el; welS.el = null; if (!el) return;
  if (instant) { el.remove(); return; }
  el.classList.add("out"); setTimeout(() => el.remove(), 620);
  if (DI.pend) { DI.pend = false; if (!$("#v-dash").hidden) dashIntro(); }
}
async function showWelcome(op) {
  if (!WEL.enabled) return; welcomeHide(true);
  const calm = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches), ms = WEL.ms; /* sama di HP & laptop: cincin berputar dulu, lalu centang */
  const role = roleOf(op), nm = op.name || "", tag = (op.super === true ? "Super admin" : ROLE_LBL[role] + (isAdminAcct(op) ? " · Admin" : "")) + " · " + deptTable()[curDept()].short;
  const el = document.createElement("div"); el.id = "welcome"; el.className = "wl"; el.setAttribute("role", "status"); el.setAttribute("aria-live", "polite");
  el.innerHTML = `<div class="wl-blob wl-b1" aria-hidden="true"></div><div class="wl-blob wl-b2" aria-hidden="true"></div>
    <svg class="gs-mark wl-logo" viewBox="0 0 68.58 48.30" aria-hidden="true" focusable="false"><use href="#gsMark"/></svg>
    <div class="wl-stage" aria-hidden="true"><i class="wl-ticks"></i><i class="wl-hours"></i><i class="wl-track"></i><i class="wl-rip"></i><i class="wl-rip r2"></i><i class="wl-spin"><svg class="wl-svg" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="wlArcG" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#F4BF3F" stop-opacity="0"/><stop offset=".55" stop-color="#F4BF3F" stop-opacity=".25"/><stop offset="1" stop-color="#F4BF3F"/></linearGradient></defs><g><path d="M50 97A47 47 0 0 1 3 50A47 47 0 0 1 50 3" fill="none" stroke="url(#wlArcG)" stroke-width="3.2" stroke-linecap="round"/><circle cx="50" cy="3" r="3.4" fill="#FFF7E6" stroke="rgba(244,191,63,.75)" stroke-width="1.4"/><animateTransform attributeName="transform" type="rotate" from="0 50 50" to="360 50 50" dur="1.7s" repeatCount="indefinite"/></g></svg></i><i class="wl-full"></i>
      <div class="wl-av" style="--h:${hueOf(op.id || nm)}"><span>${esc(initialsOf(nm))}</span></div>
      <span class="wl-badge"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.2 4.2L19 7"/></svg></span></div>
    <div class="wl-text"><div class="wl-hi">Selamat datang</div> <h2 class="wl-ttl"><span>Tim</span> <span>Cleanroom</span></h2> <div class="wl-who">${esc(nm)}</div> <div class="wl-role">${esc(tag)}</div></div>
    <div class="wl-hint">Ketuk untuk lanjut</div>`;
  document.body.appendChild(el); welS.el = el; document.documentElement.classList.add("wl-open");
  const skip = () => welcomeHide(); el.addEventListener("click", skip);
  welS.key = e => { if (e.key === "Escape" || e.key === "Enter" || e.key === " ") skip(); }; document.addEventListener("keydown", welS.key);
  let img = null;
  try { img = await Promise.race([S.db.doc("avatars/" + op.id).get().then(sn => sn.exists ? (sn.data().img || null) : null), new Promise(r => setTimeout(() => r(null), 700))]); } catch (e) {}
  if (welS.el !== el) return;
  if (img) { const im = new Image(); im.alt = ""; im.src = "data:image/jpeg;base64," + img; try { await im.decode(); } catch (e) {} if (welS.el !== el) return; el.querySelector(".wl-av").appendChild(im); }
  el.classList.add("go");
  welS.timers.push(setTimeout(() => el.querySelector(".wl-stage").classList.add("done"), Math.max(500, ms - 900)), setTimeout(() => welcomeHide(), ms));
}
/* ---- ingat login di perangkat: yang disimpan kunci acak khusus perangkat (bukan password), berlaku 30 hari ----
   batal sendiri bila password diganti/direset, akun dinonaktifkan, atau pemilik menekan "Bukan Anda? Ganti akun" */
const REM_KEY = "gsense-remember", REM_DAYS = 30;
const b64u = a => toB64(a).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
function remGetServer() { try { const r = JSON.parse(localStorage.getItem(REM_KEY) || "null"); return r && r.srv && r.opId ? r : null; } catch (e) { return null; } }
function remGet() { if (MODE_SERVER) return remGetServer(); try { const r = JSON.parse(localStorage.getItem(REM_KEY) || "null"); return r && r.tid && r.tok && r.opId ? r : null; } catch (e) { return null; } }
async function remClear(delDb) { if (MODE_SERVER) { try { localStorage.removeItem(REM_KEY); } catch (e) {} if (delDb) await window.GSAKUN.signOut(); return; } const r = remGet(); try { localStorage.removeItem(REM_KEY); } catch (e) {} if (delDb && r && S.db) { try { await S.db.doc("devtok/" + r.tid).delete(); } catch (e) {} } }
async function remSave(op, cred) {
  const tok = b64u(crypto.getRandomValues(new Uint8Array(32))), tid = "t" + b64u(crypto.getRandomValues(new Uint8Array(12))), old = remGet();
  await S.db.doc("devtok/" + tid).set({ opId: op.id, h: await sha256hex(tok), pwAt: cred.changedAt || "", at: new Date().toISOString(), exp: Date.now() + REM_DAYS * 864e5, dev: String(navigator.userAgent || "").slice(0, 140) });
  try { localStorage.setItem(REM_KEY, JSON.stringify({ tid, tok, opId: op.id })); } catch (e) {}
  if (old && old.tid !== tid) { try { await S.db.doc("devtok/" + old.tid).delete(); } catch (e) {} }
}
async function remCheck(r) { // kunci perangkat sah -> data password akun (untuk dicocokkan tanggal gantinya)
  const sn = await S.db.doc("devtok/" + r.tid).get(); if (!sn.exists) return null; const d = sn.data(), op = S.ops[r.opId];
  if (d.opId !== r.opId || !op || op.active === false || !(d.exp > Date.now()) || d.h !== await sha256hex(r.tok)) return null;
  const cs = await S.db.doc("cred/" + r.opId).get(), cred = cs.exists ? cs.data() : null;
  return cred && !cred.mustChange && (cred.changedAt || "") === (d.pwAt || "") ? cred : null;
}
function remUI() { const r = remGet(), inp = $("#lg-name"), on = !!(r && inp && inp.value && (MODE_SERVER ? (normLogin(inp.value) === r.n || (!!r.k && nikKey(inp.value) === r.k)) : resolveLoginId(inp.value) === r.opId)), pw = $("#lg-pw");
  if (pw) { pw.placeholder = on ? "•••••••• tersimpan di perangkat ini" : ""; pw.classList.toggle("remembered", on); } if (on && $("#lg-rem")) $("#lg-rem").checked = true; return on; }
const waitOps = (id, ms) => new Promise(res => { const t0 = Date.now(), f = () => { if (S.opsReady && S.ops[id]) return res(S.ops[id]); if (Date.now() - t0 > (ms || 12000)) return res(null); setTimeout(f, 120); }; f(); });
async function doLoginServer() {
  const st = $("#lg-status"), typed = $("#lg-name").value, pw = $("#lg-pw").value, G = window.GSAKUN, nk = normLogin(typed), kk = nikKey(typed);
  const enter = async (id, mustChange) => {
    let a = null; try { a = await G.acct(id); } catch (e) { if (!/permission/.test(e && e.code || "")) throw e; } // ditolak server: akun nonaktif / sudah diganti
    const op = S.ops[id];
    if (!op || op.active === false || !a || a.uid !== G.uid) { const r0 = remGet(); if (r0 && r0.opId === id) { try { localStorage.removeItem(REM_KEY); } catch (e) {} remUI(); } await G.signOut(); st.textContent = "Nama/NIK atau password salah."; return false; }
    const remember = typed.trim().replace(/\s+/g, " "); try { localStorage.setItem("gsense-last-name", remember); } catch (e) {} $("#lg-name").value = remember; st.textContent = "";
    const od = deptOf(op); if (od !== curDept() && !isSuperAcct({ ...op, id })) switchDept(od);
    if (G.release) G.release(); // data departemen baru dibuka setelah departemen akun dipilih
    if (!a.mustChange) showWelcome({ ...op, id });
    startSession({ ...op, id }, !!a.mustChange); return true;
  };
  { const r = remGet(); if (!pw && r && (nk === r.n || (r.k && kk === r.k))) { $("#lg-go").disabled = true; st.textContent = "Memeriksa…";
      try { await G.ready; const mine = G.uid ? await G.myOp() : null;
        let ok0 = true; if (mine === r.opId) { try { await G.acct(r.opId); } catch (e) { if (/permission/.test(e && e.code || "")) ok0 = false; else throw e; } } // akun dinonaktifkan/direset sejak diingat
        if (mine !== r.opId || !ok0 || G.authAgeMs() > REM_DAYS * 864e5) { await remClear(true); remUI(); st.textContent = "Login yang diingat di perangkat ini sudah tidak berlaku (password diganti, direset, atau lewat 30 hari). Masukkan password Anda."; $("#lg-pw").focus(); return; }
        if (!(await waitOps(r.opId))) { st.textContent = "Gagal memuat data akun. Periksa koneksi lalu coba lagi."; return; }
        S.fails[r.opId] = { n: 0, until: 0 }; await enter(r.opId, false); return;
      } catch (e) { st.textContent = "Gagal masuk. Periksa koneksi lalu coba lagi."; return; } finally { $("#lg-go").disabled = false; } } }
  if (!typed.trim() || !pw) { st.textContent = "Isi nama atau NIK, dan password."; return; }
  $("#lg-go").disabled = true; st.textContent = "Memeriksa…";
  try {
    const hit = await G.resolve(["k:" + kk, "n:" + nk]), id = hit ? hit.op : "k:" + (kk || nk);
    const f = S.fails[id] || { n: 0, until: 0 }, now = Date.now();
    if (f.until > now) { st.textContent = `Terlalu banyak percobaan. Tunggu ${Math.ceil((f.until - now) / 1000)} detik.`; return; }
    const res = hit ? await G.signIn(hit.email, pw, $("#lg-rem").checked) : { ok: false, code: "user-not-found" };
    if (!res.ok) { f.n++; if (f.n >= 5 || res.code === "too-many-requests") f.until = now + Math.min(300, 30 * 2 ** Math.max(0, f.n - 5)) * 1000; S.fails[id] = f;
      st.textContent = res.code === "network-request-failed" ? "Tidak dapat terhubung ke server. Periksa koneksi internet." : res.code === "too-many-requests" ? "Terlalu banyak percobaan. Tunggu sebentar lalu coba lagi." : "Nama/NIK atau password salah.";
      if (res.code !== "network-request-failed") audit(f.n >= 5 ? "login.lock" : "login.fail", { k: "operator", id, label: id }, { percobaan: f.n }, { id, name: id, role: null }); return; }
    S.fails[id] = { n: 0, until: 0 }; $("#lg-pw").value = "";
    let a = null; try { a = await G.acct(id); } catch (e) { if (/permission/.test(e && e.code || "")) { await G.signOut(); st.textContent = "Akun ini nonaktif atau sudah diganti admin. Hubungi admin aplikasi."; return; } throw e; }
    if (!(await waitOps(id))) { await G.signOut(); st.textContent = "Gagal memuat data akun. Periksa koneksi lalu coba lagi."; return; }
    { const o0 = S.ops[id], od0 = deptOf(o0); if (od0 !== curDept() && !isSuperAcct({ ...o0, id })) switchDept(od0); if (G.release) G.release(); } // departemen akun dulu: log aktivitas & data masuk ke departemen yang benar
    S.pwSementara = a && a.mustChange ? pw : null;
    if ($("#lg-rem").checked && a && !a.mustChange) { try { localStorage.setItem(REM_KEY, JSON.stringify({ srv: 1, opId: id, n: normLogin(S.ops[id].name), k: S.ops[id].empNo ? nikKey(S.ops[id].empNo) : "", at: Date.now() })); } catch (e) {} audit("login.remember", { k: "operator", id, label: S.ops[id].name }, { berlaku: REM_DAYS + " hari" }, { id, name: S.ops[id].name, role: roleOf(S.ops[id]) }); }
    else if (!$("#lg-rem").checked) { const r0 = remGet(); if (r0 && r0.opId === id) { try { localStorage.removeItem(REM_KEY); } catch (e) {} } }
    await enter(id, a && a.mustChange);
  } catch (e) { st.textContent = "Gagal masuk. Periksa koneksi lalu coba lagi."; } finally { $("#lg-go").disabled = false; }
}
async function doLogin() {
  if (MODE_SERVER) return doLoginServer();
  const st = $("#lg-status"), typed = $("#lg-name").value, id = resolveLoginId(typed), pw = $("#lg-pw").value;
  if (!S.db) { st.textContent = "Penyimpanan tidak tersedia di tampilan ini."; return; }
  { const r = remGet(); if (!pw && r && id && id === r.opId) { // masuk dengan kunci perangkat, tanpa mengetik password
      $("#lg-go").disabled = true; st.textContent = "Memeriksa…";
      try { const cred = await remCheck(r);
        if (!cred) { await remClear(true); remUI(); st.textContent = "Login yang diingat di perangkat ini sudah tidak berlaku (password diganti, direset, atau lewat 30 hari). Masukkan password Anda."; $("#lg-pw").focus(); return; }
        const op = S.ops[id]; S.fails[id] = { n: 0, until: 0 }; try { localStorage.setItem("gsense-last-name", typed.trim().replace(/\s+/g, " ")); } catch (e) {} st.textContent = "";
        const od = deptOf(op); if (od !== curDept() && !isSuperAcct({ ...op, id })) switchDept(od);
        showWelcome({ ...op, id }); startSession({ ...op, id }, false); return;
      } catch (e) { st.textContent = "Gagal masuk. Periksa koneksi lalu coba lagi."; return; } finally { $("#lg-go").disabled = false; } } }
  if (!typed.trim() || !pw) { st.textContent = "Isi nama atau NIK, dan password."; return; }
  if (!id) { st.textContent = "Nama/NIK atau password salah."; $("#lg-pw").value = ""; return; }
  const f = S.fails[id] || { n: 0, until: 0 }, now = Date.now();
  if (f.until > now) { st.textContent = `Terlalu banyak percobaan. Tunggu ${Math.ceil((f.until - now) / 1000)} detik.`; return; }
  $("#lg-go").disabled = true; st.textContent = "Memeriksa…";
  try {
    const sn = await S.db.doc("cred/" + id).get(), cred = sn.exists ? sn.data() : null, op = S.ops[id];
    if (!op || op.active === false || !(await checkPw(cred, pw))) { f.n++; if (f.n >= 5) f.until = now + Math.min(300, 30 * 2 ** (f.n - 5)) * 1000; S.fails[id] = f; st.textContent = "Nama/NIK atau password salah."; const wf = { id, name: (op && op.name) || id, role: null }; audit(f.n >= 5 ? "login.lock" : "login.fail", { k: "operator", id, label: wf.name }, { percobaan: f.n }, wf); return; }
    S.fails[id] = { n: 0, until: 0 }; $("#lg-pw").value = "";
    if ($("#lg-rem").checked && !cred.mustChange) { try { await remSave({ ...op, id }, cred); audit("login.remember", { k: "operator", id, label: op.name }, { berlaku: REM_DAYS + " hari" }, { id, name: op.name, role: roleOf(op) }); } catch (e) {} }
    else if (!$("#lg-rem").checked) { const r0 = remGet(); if (r0 && r0.opId === id) await remClear(true); } const remember = typed.trim().replace(/\s+/g, " "); try { localStorage.setItem("gsense-last-name", remember); } catch (e) {} $("#lg-name").value = remember; st.textContent = "";
    const od = deptOf(op);
    if (od !== curDept() && !isSuperAcct({ ...op, id })) switchDept(od);
    if (!cred.mustChange) showWelcome({ ...op, id });
    startSession({ ...op, id }, !!cred.mustChange);
  } catch (e) { st.textContent = "Gagal masuk. Periksa koneksi lalu coba lagi."; } finally { $("#lg-go").disabled = false; }
}
$("#lg-go").addEventListener("click", doLogin);
$("#lg-pw").addEventListener("keydown", e => { if (e.key === "Enter") doLogin(); });
$("#outBtn").addEventListener("click", () => logout(""));
/* ---- sidebar: navigasi utama (PC: selalu tampil; HP/tablet: laci geser) ---- */
function sbOpen(v) { $("#mnav").classList.toggle("open", v); $("#sbBackdrop").classList.toggle("show", v); $("#mnavBtn").setAttribute("aria-expanded", String(v)); }
function closeMnav() { sbOpen(false); }
$("#mnavBtn").addEventListener("click", e => { e.stopPropagation(); sbOpen(!$("#mnav").classList.contains("open")); });
$("#sbBackdrop").addEventListener("click", closeMnav);
window.addEventListener("click", e => { if (!e.target.closest("#mnav") && !e.target.closest("#mnavBtn")) closeMnav(); });
document.addEventListener("keydown", e => { if (e.key === "Escape" && $("#mnav").classList.contains("open")) closeMnav(); });
function mnavRipple(el, evt) {
  const r = el.getBoundingClientRect(), size = Math.max(r.width, r.height) * 1.6;
  const cx = (evt.clientX || (r.left + r.width / 2)) - r.left - size / 2, cy = (evt.clientY || (r.top + r.height / 2)) - r.top - size / 2;
  const span = document.createElement("span");
  span.className = "mri"; span.style.width = span.style.height = size + "px"; span.style.left = cx + "px"; span.style.top = cy + "px";
  el.appendChild(span); span.addEventListener("animationend", () => span.remove());
}
$("#mnav").addEventListener("click", e => { const it = e.target.closest(".mnav-item"); if (it && !it.hidden) mnavRipple(it, e); });
$("#mnav").addEventListener("keydown", e => { const it = e.target.closest(".mnav-item"); if (it && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); it.click(); } });
$("#mnavList").addEventListener("click", e => {
  const li = e.target.closest("[data-go]"); if (!li || li.hidden) return;
  const go = li.dataset.go;
  setTimeout(() => { showTab(go); if (go === "alat") renderStorage(); closeMnav(); }, 120);
});
$("#mnavPw").addEventListener("click", () => setTimeout(() => { closeMnav(); openPw(false); }, 120));
$("#mnavOut").addEventListener("click", () => setTimeout(() => { closeMnav(); logout(""); }, 120));

/* ---- dashboard: ringkasan dari data bulan berjalan ---- */
const dstat = e => e.type === "libur" ? "libur" : e.status === "oos" ? "action" : e.status == null ? "ok" : ["ok", "alert", "action"].includes(e.status) ? e.status : "alert"; // nilai asing dari database tidak pernah masuk ke HTML
const DICON = {
  room: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 21V9l9-6 9 6v12" stroke-linejoin="round"/><path d="M9 21v-7h6v7" stroke-linejoin="round"/></svg>',
  alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3l9.5 17h-19z" stroke-linejoin="round"/><path d="M12 10v4" stroke-linecap="round"/><circle cx="12" cy="17" r=".9" fill="currentColor"/></svg>',
  action: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M8 8l8 8M16 8l-8 8" stroke-linecap="round"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
function renderDash() {
  if (!S.op || !$("#v-dash")) return;
  const td = today(), byRoom = todayByRoom(), rooms = S.rooms, n = rooms.length, signer = roleOf(S.op) !== "operator";
  const all = entriesOf(S.cur), rec = all.filter(e => e.type !== "libur"), recT = rec.filter(e => (e.waktu || "").startsWith(td));
  const done = rooms.filter(r => byRoom[r.id]).length, cnt = (list, st) => list.filter(e => dstat(e) === st).length;
  const inW = rec.filter(e => inWindow(e.waktu)).length, pctW = rec.length ? Math.round(inW / rec.length * 100) : null;
  const hr = new Date().getHours(), sapa = hr < 11 ? "pagi" : hr < 15 ? "siang" : hr < 18 ? "sore" : "malam", nama = (S.op.name || "").trim().split(/\s+/)[0] || "";
  $("#dashDate").textContent = `Selamat ${sapa}, ${nama}`;
  $("#dashHello").textContent = `${new Date().toLocaleDateString("id-ID", { weekday: "long", day: "numeric", month: "long", year: "numeric" })} · ringkasan pemantauan ${n} ruangan`;
  $("#dashGo").textContent = "Mulai catat"; $("#dashGo").dataset.to = "catat";
  const pct = n ? Math.round(done / n * 100) : 0;
  $("#dashKpi").innerHTML = `
    <div class="kpi hero"><div class="ktop"><div><div class="kl">Tercatat hari ini</div><div class="kv">${done}<small> / ${n}</small></div></div><div class="kring" role="img" aria-label="${pct}% ruangan sudah tercatat"><svg viewBox="0 0 64 64" aria-hidden="true"><g class="kr-ticks">${Array.from({ length: 12 }, (_, i) => `<line x1="32" y1="3.5" x2="32" y2="${i % 3 ? 7 : 9.5}" transform="rotate(${i * 30} 32 32)"/>`).join("")}</g><circle class="kr-track" cx="32" cy="32" r="22"/><circle class="kr-arc" cx="32" cy="32" r="22" pathLength="100" stroke-dasharray="${pct} 100" transform="rotate(-90 32 32)"/></svg><b>${pct}<small>%</small></b></div></div><div class="ks">${n - done > 0 ? `${n - done} ruangan belum dicatat` : n ? "Semua ruangan sudah dicatat" : "Belum ada ruangan"}</div></div>
    <div class="kpi warn"><div class="ktop"><div><div class="kl">Alert hari ini</div><div class="kv">${cnt(recT, "alert")}</div></div><div class="ki">${DICON.alert}</div></div><div class="ks">${cnt(rec, "alert")} Alert bulan ini</div></div>
    <div class="kpi bad"><div class="ktop"><div><div class="kl">Action hari ini</div><div class="kv">${cnt(recT, "action")}</div></div><div class="ki">${DICON.action}</div></div><div class="ks">${cnt(rec, "action")} Action bulan ini</div></div>
    <div class="kpi good"><div class="ktop"><div><div class="kl">Tepat jam 11.00–14.00</div><div class="kv">${pctW == null ? "–" : pctW + "<small>%</small>"}</div></div><div class="ki">${DICON.clock}</div></div><div class="ks">${rec.length ? `${rec.length - inW} dari ${rec.length} catatan di luar jam` : "Belum ada catatan bulan ini"}</div></div>`;
  // tren harian (batang bertumpuk)
  const day = +td.slice(8, 10), days = [];
  for (let d = 1; d <= day; d++) { const ds = td.slice(0, 8) + pad(d), L = rec.filter(e => (e.waktu || "").startsWith(ds)); days.push({ d, ok: cnt(L, "ok"), alert: cnt(L, "alert"), action: cnt(L, "action") }); }
  const cw = Math.round(($("#dashTrend") && $("#dashTrend").clientWidth) || 0); S.dashW = cw;
  const W = Math.max(260, cw || 720), H = W < 420 ? 200 : W < 620 ? 220 : 230, pl = 34, pb = 26, pt = 10, pw = W - pl - 10, ph = H - pb - pt;
  const mx = Math.max(1, ...days.map(x => x.ok + x.alert + x.action)), step = Math.max(1, Math.ceil(mx / 4)), ymax = step * 4;
  let g = ""; for (let k = 0; k <= 4; k++) { const y = pt + ph - ph * k / 4; g += `<line x1="${pl}" x2="${W - 10}" y1="${y}" y2="${y}" stroke="var(--line)" stroke-dasharray="3 4"/><text class="ax" x="${pl - 6}" y="${y + 3}" text-anchor="end">${step * k}</text>`; }
  const slot = pw / Math.max(days.length, 1), bw = Math.max(3, Math.min(18, slot * .6));
  days.forEach((x, i) => { const cx = pl + slot * i + slot / 2; let y = pt + ph;
    for (const [k, c] of [["ok", "var(--dk-ok)"], ["alert", "var(--dk-alert)"], ["action", "var(--dk-action)"]]) { if (!x[k]) continue; const h = ph * x[k] / ymax; y -= h; g += `<rect x="${cx - bw / 2}" y="${y}" width="${bw}" height="${h}" rx="2" fill="${c}" style="--i:${i}"><title>Tgl ${x.d}: ${x[k]} ${k === "ok" ? "Sesuai" : k === "alert" ? "Alert" : "Action"}</title></rect>`; }
    if (days.length <= 16 || x.d === 1 || x.d % 5 === 0) g += `<text class="ax" x="${cx}" y="${H - 6}" text-anchor="middle">${x.d}</text>`; });
  $("#dashTrend").innerHTML = rec.length ? `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Jumlah catatan per hari bulan ini">${g}</svg>` : `<div class="dempty">Belum ada catatan bulan ini.</div>`;
  // donat status
  const parts = [["Sesuai", cnt(all, "ok"), "var(--dk-ok)"], ["Alert", cnt(all, "alert"), "var(--dk-alert)"], ["Action", cnt(all, "action"), "var(--dk-action)"], ["Libur", cnt(all, "libur"), "var(--dk-slate)"]], tot = parts.reduce((a, p) => a + p[1], 0);
  let off = 0, ring = "", kk = 0; const R = 52, C = 2 * Math.PI * R;
  for (const [lbl, v, c] of parts) { if (!v) continue; const len = C * v / tot; ring += `<circle cx="70" cy="70" r="${R}" fill="none" stroke="${c}" stroke-width="16" style="--k:${kk++}" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"><title>${lbl}: ${v}</title></circle>`; off += len; }
  $("#dashDonut").innerHTML = `<div class="donut"><svg viewBox="0 0 140 140" role="img" aria-label="Komposisi status catatan bulan ini"><circle cx="70" cy="70" r="${R}" fill="none" stroke="var(--bg)" stroke-width="16"/>${ring}<text x="70" y="68" text-anchor="middle" style="font:600 22px var(--num);fill:var(--ink)">${tot}</text><text x="70" y="86" text-anchor="middle" class="ax">catatan</text></svg>
    <div class="dlist">${parts.map(([l, v, c]) => `<div><i style="background:${c}"></i>${l}<b>${v}</b></div>`).join("")}</div></div>`;
  // perlu perhatian
  const rank = { action: 0, alert: 1, none: 2 }, attn = [];
  for (const r of rooms) { const L = byRoom[r.id], last = L && L[L.length - 1], st = last ? dstat(last) : "none"; if (st === "action" || st === "alert" || st === "none") attn.push({ r, st, last }); }
  attn.sort((a, b) => rank[a.st] - rank[b.st] || roomLabel(a.r).localeCompare(roomLabel(b.r), "id", { numeric: true }));
  $("#dashAttnN").textContent = attn.length ? `${attn.length} ruangan` : "";
  const ATTN_N = innerWidth < 700 ? 6 : 8, TAG = { action: "ACT", alert: "ALR", none: "–" }, TXT = { action: "Action Limit", alert: "Alert Limit", none: "Belum dicatat hari ini" };
  $("#dashAttn").innerHTML = attn.length ? `<div class="rowlist">${attn.slice(0, ATTN_N).map(x => `<div class="rl"><div class="rdot ${x.st}">${TAG[x.st]}</div><div class="rmain"><b>${esc(roomLabel(x.r))}</b><span>${TXT[x.st]}${x.last ? " · pukul " + hhmm(x.last.waktu) : ""}</span></div>${`<button class="btn sm" data-dash-room="${esc(x.r.id)}">Catat</button>`}</div>`).join("")}</div>${attn.length > ATTN_N ? `<div class="small muted" style="margin-top:8px">dan ${attn.length - ATTN_N} ruangan lainnya</div>` : ""}`
    : `<div class="dempty">${n ? "Semua ruangan sudah dicatat dan sesuai spesifikasi hari ini." : "Belum ada ruangan terdaftar."}</div>`;
  // kualitas pembacaan (otomatis / disesuaikan / manual)
  const q = { otomatis: 0, disesuaikan: 0, manual: 0 };
  for (const e of rec) for (const k of ["suhu", "rh", "dpOpen", "dpClosed"]) { const m = e.baca && e.baca[k] && e.baca[k].metode; if (m && q[m] != null) q[m]++; }
  const qt = q.otomatis + q.disesuaikan + q.manual;
  $("#dashAI").innerHTML = qt ? [["Terbaca otomatis", q.otomatis, "var(--dk-ok)"], ["Disesuaikan operator", q.disesuaikan, "var(--dk-info)"], ["Diisi manual", q.manual, "var(--dk-alert)"]].map(([l, v, c]) => `<div class="qbar"><div class="qh"><span>${l}</span><b>${Math.round(v / qt * 100)}%</b></div><div class="qt"><i style="width:${v / qt * 100}%;background:${c}"></i></div></div>`).join("") + `<div class="small muted">${qt} nilai dibaca dari foto bulan ini.</div>`
    : `<div class="dempty">Belum ada nilai yang dibaca bulan ini.</div>`;
  // aktivitas terbaru
  const feed = all.slice().sort((a, b) => (b.dibuat || b.waktu || "").localeCompare(a.dibuat || a.waktu || "")).slice(0, innerWidth < 700 ? 5 : 8);
  const vals = e => [e.suhu != null ? Math.trunc(e.suhu) + "°C" : null, e.rh != null && e.rhOn !== false ? Math.trunc(e.rh) + "%" : null, (e.dpClosed ?? e.dp) != null ? Math.trunc(e.dpClosed ?? e.dp) + " Pa" : null].filter(Boolean).join(" · ");
  $("#dashFeed").innerHTML = feed.length ? `<div class="rowlist">${feed.map(e => { const st = dstat(e); return `<div class="rl"><div class="rdot ${st}">${st === "libur" ? "LBR" : st === "ok" ? "OK" : st === "alert" ? "ALR" : "ACT"}</div><div class="rmain"><b>${esc((e.noRuang ? e.noRuang + " · " : "") + (e.roomName || ""))}</b><span class="whoc">${e.operatorName ? avChip(e.operatorId, e.operatorName, 16) : ""}<span>${esc(e.operatorName || "–")} · ${esc(fmtTime(e.waktu).slice(0, 16).replace(/\/\d{4}/, ""))}</span></span></div><div class="rval">${e.type === "libur" ? "Libur" : esc(vals(e))}</div></div>`; }).join("")}</div>`
    : `<div class="dempty">Belum ada aktivitas bulan ini.</div>`;
  // status tanda tangan bulan lalu
  const pm = lastMonths(1)[0]; $("#dashSgMonth").textContent = monthLabel(pm); ensureSignSub(pm); drawDashSign(); hdBind();
}
if (window.ResizeObserver && $("#dashTrend")) new ResizeObserver(() => { const w = Math.round($("#dashTrend").clientWidth); if (!w || $("#v-dash").hidden || Math.abs(w - (S.dashW || 0)) < 24) return; clearTimeout(S.dashRz); S.dashRz = setTimeout(() => { if (S.op && !$("#v-dash").hidden) renderDash(); }, 160); }).observe($("#dashTrend"));
const roleAccounts = k => deptOps().filter(o => o.active !== false && roleOf(o) === k);
function ensureSignSub(pm) { // status tanda tangan bulan lalu: langganan langsung (satu dokumen per divisi), kartu ikut berubah saat ditandatangani
  const key = curDept() + "|" + pm; if (!S.db || S.dashSoKey === key) return;
  (S.dashSoUnsubs || []).forEach(f => { try { f(); } catch (e) {} }); if (typeof S.dashSoUnsub === "function") { try { S.dashSoUnsub(); } catch (e) {} S.dashSoUnsub = null; }
  S.dashSoKey = key; S.dashSoMonth = pm; S.dashSo = null; S.dashSoBy = {};
  S.dashSoUnsubs = signUnits().map(u => S.db.doc(DCOL("signoffs") + "/" + soKey(pm, u.div)).onSnapshot(sn => { S.dashSoBy[u.div] = sn.exists ? sn.data() : null; S.dashSo = S.dashSoBy[""] || null; if (S.op && !$("#v-dash").hidden) drawDashSign(); }, () => {}));
}
function drawDashSign() {
  const by = S.dashSoBy || {}, units = signUnits();
  const line = (k, lbl, sub, so, u) => {
    const g2 = so && so[k];
    const people = g2 ? [{ id: g2.opId, name: g2.name }] : roleAccounts(k).filter(o => !u.div || k !== "spv" || o.div === u.div).map(o => ({ id: o.id, name: o.name })).sort((a, b) => (isOnline(b.id) - isOnline(a.id)) || a.name.localeCompare(b.name, "id"));
    const shown = people.slice(0, 3), more = people.slice(3), moreOn = more.filter(p => isOnline(p.id)).length;
    const chips = shown.map(p => avChipP(p.id, p.name, 24, isOnline(p.id))).join("") + (more.length ? `<i class="avmore" title="${more.length} akun lainnya${moreOn ? " (" + moreOn + " online)" : ""}">+${more.length}</i>` : "");
    return `<div class="sgline"><div class="sgi ${g2 ? "done" : "wait"}">${g2 ? "✓" : "…"}</div><div class="rmain"><b>${lbl}${u.div && k === "spv" ? " " + esc(u.short) : ""}</b><span class="small muted" style="display:block">${g2 ? esc(g2.name) + " · " + esc(sigDate(g2.at)) : sub + ": menunggu"}</span></div><span class="avstack" role="group" aria-label="${lbl}">${chips}</span></div>`; };
  $("#dashSign").innerHTML = units.map(u => (u.div ? `<div class="sgdiv"><span class="dtag">${esc(u.short)}</span>${esc(u.name)}</div>` : "") + [["spv", "SPV / Officer", "Diperiksa oleh"], ["head", "Dept Head", "Diketahui oleh"]].map(([k, lbl, sub]) => line(k, lbl, sub, by[u.div], u)).join("")).join("");
  S.presSig = presSig();
}
