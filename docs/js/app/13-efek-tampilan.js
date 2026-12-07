/* CleanRoom Sense — animasi & efek tampilan
   Bagian 13 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ================= gerak sentuh: riak dan denyut saat kartu atau tombol diklik ================= */
(() => {
  const RIP = ".rbtn,.btn,.chip,.shot .ph,.thumbs button,details.fold>summary", POP = ".rbtn,.btn,.chip,.shot .ph,.thumbs button,.sb-avatar", st = { p: null };
  const calm = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  function ripple(el, x, y, elapsed) {
    const r = el.getBoundingClientRect(), w = document.createElement("rpl-fx");
    w.style.cssText = `--x:${x}px;--y:${y}px;--s:${Math.max(r.width, r.height) * 2.3}px` + (elapsed > 0 ? `;animation-delay:-${Math.round(elapsed)}ms` : "");
    el.appendChild(w); setTimeout(() => w.remove(), 760);
  }
  document.addEventListener("pointerdown", e => {
    if (e.button > 0 || calm()) return; const el = e.target.closest && e.target.closest(RIP);
    if (!el || el.disabled || el.getAttribute("aria-disabled") === "true") return;
    const r = el.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
    st.p = { room: (el.dataset && el.dataset.room) || null, x, y, t: performance.now() }; ripple(el, x, y, 0);
  }, { passive: true });
  document.addEventListener("click", e => { // lipatan: isi turun halus saat dibuka (dijalankan sebelum cat pertama)
    const sm = e.target.closest && e.target.closest("details.fold>summary");
    if (sm && !calm() && !sm.parentElement.open) { const fb = sm.parentElement.querySelector(":scope>.foldbody"); if (fb && fb.animate) requestAnimationFrame(() => fb.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 320, easing: "cubic-bezier(.22,1,.36,1)" })); }
  }, true);
  document.addEventListener("click", e => {
    if (calm()) return; let el = e.target.closest && e.target.closest(POP); if (!el || el.disabled) return;
    const p = st.p, fresh = p && performance.now() - p.t < 900;
    if (!el.isConnected && fresh && p.room) { // ubin dirender ulang saat diklik: lanjutkan gerak di ubin pengganti
      const nx = document.querySelector('#roomGrid [data-room="' + p.room + '"]'); if (!nx) return; el = nx; ripple(el, p.x, p.y, performance.now() - p.t);
    }
    if (!el.isConnected) return; el.classList.remove("fx-pop"); void el.offsetWidth; el.classList.add("fx-pop"); setTimeout(() => el.classList.remove("fx-pop"), 650);
  });
})();
/* ================= lima sentuhan visual: dashboard hidup, AI membaca, ubin status, tema, skeleton ================= */
const fxCalm = () => !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
const fxRich = () => !fxCalm() && !!(window.CSS && typeof CSS.supports === "function") && typeof requestAnimationFrame === "function";
const DI = { t: 0, timer: 0, pend: false, raf: 0 };
function dashIntro() {
  if (!fxRich()) return; if (typeof welS !== "undefined" && welS.el) { DI.pend = true; return; }
  const v = $("#v-dash"); DI.t = performance.now(); v.classList.remove("dintro"); void v.offsetWidth; v.classList.add("dintro");
  clearTimeout(DI.timer); DI.timer = setTimeout(() => { v.classList.remove("dintro"); DI.t = 0; v.style.removeProperty("--el"); }, 1900);
  dashIntroApply();
}
function dashIntroApply() {
  if (!DI.t || !fxRich()) return; const v = $("#v-dash"), el = performance.now() - DI.t; v.style.setProperty("--el", Math.round(el) + "ms");
  const nodes = []; $$("#dashKpi .kv, #dashKpi .kring b, #dashDonut svg text:first-of-type").forEach(k => { const tn = [...k.childNodes].find(n => n.nodeType === 3 && /\d/.test(n.nodeValue)); if (!tn) return; const target = parseInt(tn.nodeValue, 10); if (!isFinite(target)) return; nodes.push({ tn, target, rest: tn.nodeValue.replace(/^\s*\d+/, "") }); });
  cancelAnimationFrame(DI.raf); const D = 1050, ease = p => 1 - Math.pow(1 - p, 3);
  const step = () => { if (!DI.t) { nodes.forEach(n => n.tn.nodeValue = n.target + n.rest); return; } const p = Math.min(1, (performance.now() - DI.t) / D); nodes.forEach(n => { n.tn.nodeValue = Math.round(n.target * ease(p)) + n.rest; }); if (p < 1 && nodes.length) DI.raf = requestAnimationFrame(step); };
  step();
}
const SK = c => `<div class="skel ${c}"></div>`;
function dashSkeleton() {
  $("#dashKpi").innerHTML = [0, 1, 2, 3].map(i => `<div class="kpi skkpi${i ? "" : " hero"}" aria-hidden="true">${SK("sk-s")}${SK("sk-big")}${SK("sk-s2")}</div>`).join("");
  ["#dashTrend", "#dashDonut", "#dashAttn", "#dashFeed"].forEach(q => { const e = $(q); if (e) e.innerHTML = `<div aria-hidden="true">${SK("sk-block")}</div>`; });
}
renderDash = (orig => function () { if (S.op && S.db && S.curReady === false && $("#v-dash")) { dashSkeleton(); return; } const r = orig.apply(this, arguments); try { dashIntroApply(); } catch (e) {} return r; })(renderDash);
function histSkeleton() {
  $("#histBody").innerHTML = Array.from({ length: 6 }, () => `<tr class="skrow" aria-hidden="true"><td colspan="10">${SK("sk-t")}${SK("sk-s")}<div class="sk-row">${SK("sk-v")}${SK("sk-v")}${SK("sk-v")}${SK("sk-v")}</div></td></tr>`).join("");
  $("#histSummary").textContent = "Memuat riwayat…"; const mo = $("#histMore"); if (mo) mo.hidden = true;
}
function logSkeleton() { $("#logBody").innerHTML = Array.from({ length: 6 }, () => `<tr class="skrow" aria-hidden="true"><td colspan="6">${SK("sk-s")}${SK("sk-t")}${SK("sk-s2")}</td></tr>`).join(""); const mo = $("#logMore"); if (mo) mo.hidden = true; }
function setRoll(el, txt) {
  if (!el) return; if (el.dataset.v === txt) return; const prev = el.dataset.v; el.dataset.v = txt;
  if (prev === undefined || txt === "--" || !fxRich()) { el.textContent = txt; return; }
  el.innerHTML = [...txt].map((c, i) => `<span class="odo" style="--i:${i}">${esc(c)}</span>`).join("");
}
function camScan() { if (!fxRich()) return; const f = $("#frame"); if (!f) return; f.classList.remove("scan"); void f.offsetWidth; f.classList.add("scan"); clearTimeout(camScan.t); camScan.t = setTimeout(() => f.classList.remove("scan"), 1150); }
const FXS = { id: null, t: 0 };
function fxSaved(id) { if (!fxRich()) return; FXS.id = id; FXS.t = performance.now(); applySaved(); }
function applySaved() {
  if (!FXS.id) return; const el = performance.now() - FXS.t; if (el > 1650) { FXS.id = null; return; }
  const tile = document.querySelector('#roomGrid [data-room="' + FXS.id + '"]'); if (!tile || tile.querySelector("ok-fx")) return;
  const o = document.createElement("ok-fx"); o.setAttribute("aria-hidden", "true"); o.style.setProperty("--okd", "-" + Math.round(el) + "ms");
  o.innerHTML = '<svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="23"/><path d="M15 27l7.5 7.5L37 19"/></svg>'; tile.appendChild(o); setTimeout(() => o.remove(), Math.max(0, 1650 - el));
}
if ($("#roomGrid")) new MutationObserver(() => { $("#roomGrid").style.setProperty("--ph", "-" + Math.round(performance.now() % 2600) + "ms"); applySaved(); }).observe($("#roomGrid"), { childList: true });
function themeSwitch(m) {
  if (!document.startViewTransition || fxCalm()) { applyTheme(m, true); return; }
  const b = $("#mnavTheme").getBoundingClientRect(), x = b.width ? b.left + b.width / 2 : innerWidth / 2, y = b.height ? b.top + b.height / 2 : innerHeight / 2, R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
  const vt = document.startViewTransition(() => applyTheme(m, true));
  vt.ready.then(() => document.documentElement.animate({ clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${R}px at ${x}px ${y}px)`] }, { duration: 650, easing: "cubic-bezier(.22,1,.36,1)", pseudoElement: "::view-transition-new(root)" })).catch(() => {});
}
/* dialog konfirmasi milik aplikasi: tetap berfungsi walau kotak konfirmasi bawaan browser diblokir di bingkai terlindung */
function askConfirm(msg, ok) {
  const d = document.getElementById("cfDlg");
  if (!d || typeof d.showModal !== "function") return Promise.resolve(window.confirm(msg));
  document.getElementById("cfMsg").textContent = msg; document.getElementById("cfYes").textContent = ok || "Ya, lanjutkan";
  return new Promise(res => {
    const yes = document.getElementById("cfYes"), no = document.getElementById("cfNo");
    const done = v => { yes.onclick = no.onclick = null; d.oncancel = null; if (d.open) d.close(); res(v); };
    yes.onclick = () => done(true); no.onclick = () => done(false); d.oncancel = e => { e.preventDefault(); done(false); };
    d.showModal(); setTimeout(() => no.focus(), 30);
  });
}
