/* CleanRoom Sense — ringkasan semua departemen, bar asisten, transisi & kartu kaca
   Bagian 16 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ================= dashboard super admin: ringkasan semua departemen ================= */
const colFor = (d, n) => d === "prod" ? n : n + "_" + d;
const SUP = { subs: [], key: "", data: {}, t: 0 };
function supUnbind() { SUP.subs.forEach(f => { try { f(); } catch (e) {} }); SUP.subs = []; SUP.key = ""; SUP.data = {}; }
function supBind() { // langganan data semua departemen (ruangan, catatan bulan ini, tanda tangan bulan lalu); hanya untuk super admin
  const on = !!(S.op && S.db && isSuperAcct(S.op)), box = $("#supDash"); if (box) box.hidden = !on; if (!on) { if (SUP.subs.length) supUnbind(); return false; }
  const m = today().slice(0, 7), [y, mo] = m.split("-").map(Number), pm = mo === 1 ? `${y - 1}-12` : `${y}-${String(mo - 1).padStart(2, "0")}`, key = m + "|" + Object.keys(deptTable()).join(",");
  if (SUP.key === key) return true; supUnbind(); SUP.key = key;
  for (const d of Object.keys(deptTable())) { const D = SUP.data[d] = { rooms: [], cur: {}, so: null, pm, ready: false }, again = () => supSoon();
    SUP.subs.push(S.db.doc("config/" + colFor(d, "rooms")).onSnapshot(sn => { D.rooms = sn.exists && Array.isArray(sn.data().rooms) ? sn.data().rooms : []; again(); }, () => {}));
    SUP.subs.push(S.db.collection(colFor(d, "records")).where("month", "==", m).onSnapshot(sn => { D.cur = {}; sn.docs.forEach(x => D.cur[x.id] = cleanRec(x.data())); D.ready = true; again(); }, () => { D.ready = true; again(); }));
    D.soBy = {}; signUnits([], d).forEach(u => SUP.subs.push(S.db.doc(colFor(d, "signoffs") + "/" + soKey(pm, u.div)).onSnapshot(sn => { D.soBy[u.div] = sn.exists ? sn.data() : null; D.so = D.soBy[""] || null; again(); }, () => {}))); }
  return true;
}
function supSoon() { clearTimeout(SUP.t); SUP.t = setTimeout(() => { try { supRender(); } catch (e) { console.error(e); } }, 60); }
function supRender() {
  if (!supBind() || $("#v-dash").hidden) return;
  const T = deptTable(), td = today(), nowHM = new Date().toTimeString().slice(0, 5), late = nowHM > "14:00", ring = (pct, none) => `<svg viewBox="0 0 64 64" aria-hidden="true"><circle class="kr-track" cx="32" cy="32" r="22"/>${pct > 0 ? `<circle class="kr-arc" cx="32" cy="32" r="22" pathLength="100" stroke-dasharray="${pct} 100" transform="rotate(-90 32 32)"/>` : ""}</svg><b>${none ? "–" : `${pct}<small>%</small>`}</b>`;
  let tot = 0, done = 0, nA = 0, nX = 0; const attn = [], feed = [], ai = [];
  for (const [d, meta] of Object.entries(T)) { const D = SUP.data[d] || { rooms: [], cur: {} }, rooms = D.rooms, all = entriesOf(D.cur), todayE = all.filter(e => (e.waktu || "").startsWith(td)), by = {};
    todayE.forEach(e => (by[e.roomId] = by[e.roomId] || []).push(e)); Object.values(by).forEach(a => a.sort((x, y) => x.waktu.localeCompare(y.waktu)));
    const dn = rooms.filter(r => by[r.id]).length; let a = 0, x = 0;
    for (const r of rooms) { const es = by[r.id], last = es ? es[es.length - 1] : null, st = last ? dstat(last) : "none"; if (st === "alert") a++; if (st === "action") x++;
      if (st === "alert" || st === "action" || (!last && late)) attn.push({ d, r, st, last }); }
    tot += rooms.length; done += dn; nA += a; nX += x;
    all.forEach(e => feed.push({ d, e }));
    let auto = 0, adj = 0, man = 0; all.filter(e => e.type !== "libur" && e.baca).forEach(e => ["suhu", "rh", "dpOpen", "dpClosed"].forEach(k => { const b = e.baca[k]; if (!b || !b.metode) return; if (b.metode === "otomatis") auto++; else if (b.metode === "manual") man++; else adj++; }));
    ai.push({ d, auto, adj, man, n: auto + adj + man });
    const SU = signUnits(rooms, d), sos = SU.map(u => (D.soBy || {})[u.div]), full = sos.filter(x => x && x.spv && x.head).length, any = sos.filter(x => x && (x.spv || x.head)).length;
    const signed = full === SU.length ? "both" : any ? "half" : "none", divTxt = SU[0].div ? SU.map((u, i) => `${u.short} ${sos[i] && sos[i].head ? "✓" : sos[i] && sos[i].spv ? "menunggu Dept Head" : "menunggu SPV"}`).join(" · ") : "", online = opList().filter(o => o.active !== false && deptOf(o) === d && isOnline(o.id)).length, pct = rooms.length ? Math.round(dn / rooms.length * 100) : 0;
    D.card = `<button type="button" class="supcard${d === curDept() ? " cur" : ""}" data-sup-dept="${d}" aria-label="Buka departemen ${esc(meta.name)}">
      <div class="sc-top"><b>${esc(meta.name)}</b>${d === curDept() ? '<span class="tag">dikelola</span>' : ""}</div>
      <div class="sc-mid"><div class="kring sc-ring${rooms.length ? "" : " zero"}" role="img" aria-label="${rooms.length ? pct + "% ruangan tercatat" : "belum ada ruangan"}">${ring(pct, !rooms.length)}</div><div><div class="sc-big">${dn}<small> / ${rooms.length}</small></div><div class="small muted">${rooms.length ? "ruangan tercatat hari ini" : "belum ada ruangan"}</div></div></div>
      <div class="sc-row"><span class="pill ${a ? "warn" : ""}">${a} Alert</span><span class="pill ${x ? "bad" : ""}">${x} Action</span><span class="pill">${online} online</span></div>
      <div class="sc-sign ${signed}"><i aria-hidden="true">${signed === "both" ? "✓" : signed === "half" ? "½" : "–"}</i><span>Formulir ${esc(fmtMonthShort(D.pm))}: ${divTxt ? esc(divTxt) : signed === "both" ? "sudah ditandatangani SPV &amp; Dept Head" : signed === "half" ? "baru sebagian ditandatangani" : "belum ditandatangani"}</span></div>
    </button>`; }
  const pct = tot ? Math.round(done / tot * 100) : 0;
  $("#supKpi").innerHTML = `<div class="kpi hero"><div class="ktop"><div><div class="kl">Tercatat hari ini · semua departemen</div><div class="kv">${done}<small> / ${tot}</small></div></div><div class="kring" role="img" aria-label="${pct}% ruangan sudah tercatat">${ring(pct)}</div></div><div class="ks">${tot - done > 0 ? `${tot - done} ruangan belum dicatat` : tot ? "Semua ruangan sudah dicatat" : "Belum ada ruangan"}</div></div>
    <div class="kpi warn"><div class="ktop"><div><div class="kl">Alert hari ini</div><div class="kv">${nA}</div></div></div><div class="ks">ruangan, semua departemen</div></div>
    <div class="kpi bad"><div class="ktop"><div><div class="kl">Action hari ini</div><div class="kv">${nX}</div></div></div><div class="ks">ruangan, semua departemen</div></div>
    <div class="kpi good"><div class="ktop"><div><div class="kl">Departemen</div><div class="kv">${Object.keys(T).length}</div></div></div><div class="ks">${Object.values(SUP.data).filter(D => D.rooms.length).length} sudah punya ruangan</div></div>`;
  $("#supDepts").innerHTML = Object.keys(T).map(d => (SUP.data[d] || {}).card || "").join("");
  const ORD = { action: 0, alert: 1, none: 2 }, TAG = { action: "ACT", alert: "ALR", none: "–" }, TXT = { action: "Action Limit", alert: "Alert Limit", none: "Belum dicatat (lewat 14.00)" };
  attn.sort((p, q) => ORD[p.st] - ORD[q.st] || p.d.localeCompare(q.d) || roomLabel(p.r).localeCompare(roomLabel(q.r), "id", { numeric: true }));
  $("#supAttnN").textContent = attn.length ? `${attn.length} ruangan` : ""; const N = innerWidth < 700 ? 6 : 10;
  $("#supAttn").innerHTML = attn.length ? `<div class="rowlist">${attn.slice(0, N).map(z => `<div class="rl"><div class="rdot ${z.st}">${TAG[z.st]}</div><div class="rmain"><b>${esc(roomLabel(z.r))}</b><span><span class="dtag">${esc(T[z.d].short)}</span>${TXT[z.st]}${z.last ? " · pukul " + hhmm(z.last.waktu) : ""}</span></div><button class="btn sm" type="button" data-sup-dept="${z.d}">Buka</button></div>`).join("")}</div>${attn.length > N ? `<div class="small muted" style="margin-top:8px">dan ${attn.length - N} ruangan lainnya</div>` : ""}`
    : `<div class="dempty">${tot ? (late ? "Semua ruangan di semua departemen sudah dicatat dan sesuai spesifikasi hari ini." : "Belum ada Alert/Action hari ini. Ruangan yang belum dicatat tampil di sini setelah pukul 14.00.") : "Belum ada ruangan terdaftar di departemen mana pun."}</div>`;
  $("#supAI").innerHTML = ai.some(z => z.n) ? `<div class="supai">${ai.map(z => { const p = v => z.n ? Math.round(v / z.n * 100) : 0; return `<div class="sai"><div class="sai-l"><b>${esc(T[z.d].short)}</b><span class="small muted">${z.n ? p(z.auto) + "% otomatis" : "belum ada data"}</span></div><div class="sai-bar" role="img" aria-label="${esc(T[z.d].name)}: ${p(z.auto)}% otomatis, ${p(z.adj)}% disesuaikan, ${p(z.man)}% manual"><i class="ok" style="width:${p(z.auto)}%"></i><i class="adj" style="width:${p(z.adj)}%"></i><i class="man" style="width:${p(z.man)}%"></i></div></div>`; }).join("")}<div class="dlegend" style="margin-top:6px"><i style="background:var(--dk-ok)"></i>Otomatis<i style="background:var(--dk-alert)"></i>Disesuaikan<i style="background:var(--dk-action)"></i>Manual</div></div>` : `<div class="dempty">Belum ada pembacaan bulan ini.</div>`;
  feed.sort((p, q) => (q.e.waktu || "").localeCompare(p.e.waktu || "")); const F2 = feed.slice(0, innerWidth < 700 ? 6 : 8);
  $("#supFeed").innerHTML = F2.length ? `<div class="rowlist">${F2.map(({ d, e }) => { const st = dstat(e); return `<div class="rl"><div class="rdot ${st}">${st === "libur" ? "LBR" : st === "ok" ? "OK" : st === "alert" ? "ALR" : "ACT"}</div><div class="rmain"><b>${esc((e.noRuang ? e.noRuang + " · " : "") + (e.roomName || ""))}</b><span><span class="dtag">${esc(T[d].short)}</span>${esc(e.operatorName || "–")} · ${esc(fmtTime(e.waktu).slice(0, 16).replace(/\/\d{4}/, ""))}</span></div><div class="rval">${e.type === "libur" ? "Libur" : e.suhu != null ? Math.trunc(e.suhu) + "°C" : ""}</div></div>`; }).join("")}</div>` : `<div class="dempty">Belum ada catatan bulan ini.</div>`;
  $("#supSep").textContent = `Rincian departemen yang sedang dikelola: ${T[curDept()].name}`;
}
function fmtMonthShort(m) { const [y, mo] = (m || "").split("-").map(Number); return y ? new Date(y, mo - 1, 1).toLocaleDateString("id-ID", { month: "long", year: "numeric" }) : ""; }
if ($("#supDash")) $("#supDash").addEventListener("click", e => { const b = e.target.closest("[data-sup-dept]"); if (!b) return; const d = b.dataset.supDept; if (d !== curDept() && switchDept(d)) toast(`Mengelola ${deptTable()[d].name}`); const sp = $("#supSep"); if (sp) sp.scrollIntoView({ behavior: "smooth", block: "start" }); });
renderDash = (orig => function () { const r = orig.apply(this, arguments); try { supRender(); } catch (e) { console.error(e); } return r; })(renderDash);


/* v120: sorot cahaya mengikuti kursor di kartu */
(function () {
  if (!matchMedia("(hover:hover) and (pointer:fine)").matches) return;
  const SEL = ".main .kpi:not(.hero),.main .dcard,.main .supcard,.main .rcard,.main details.fold,.main .rmc,.main .opc,.main .rbtn";
  let raf = 0, ev = null;
  document.addEventListener("pointermove", e => { ev = e; if (raf) return; raf = requestAnimationFrame(() => { raf = 0; const c = ev.target.closest && ev.target.closest(SEL); if (!c) return; const b = c.getBoundingClientRect(); c.style.setProperty("--mx", (ev.clientX - b.left) + "px"); c.style.setProperty("--my", (ev.clientY - b.top) + "px"); }); }, { passive: true });
})();
/* foto di Riwayat dimuat dari server hanya saat terlihat di layar (hemat kuota) */
if (MODE_SERVER && $("#histBody")) { const io = "IntersectionObserver" in window ? new IntersectionObserver(es => es.forEach(async en => { if (!en.isIntersecting) return; const im = en.target; io.unobserve(im); try { const u = await window.GSAKUN.photoUrl(im.dataset.fotoId); if (u) im.src = u; } catch (e) {} }), { rootMargin: "200px" }) : null;
  const scan = () => $$("#histBody img[data-foto-id]:not([data-foto-q])").forEach(im => { im.dataset.fotoQ = "1"; if (io) io.observe(im); else window.GSAKUN.photoUrl(im.dataset.fotoId).then(u => { if (u) im.src = u; }).catch(() => {}); });
  new MutationObserver(scan).observe($("#histBody"), { childList: true, subtree: true }); }
/* nomor versi: untuk memastikan HP/laptop sudah memuat versi terbaru */
(function () { const v = (document.querySelector('meta[name="gsense-version"]') || {}).content; if (!v) return;
  const add = (sel, cls) => { const el = document.querySelector(sel); if (el && !el.querySelector("." + cls)) el.insertAdjacentHTML("beforeend", `<div class="${cls}">CleanRoom Sense versi ${esc(v)}</div>`); };
  add(".sb-foot", "sb-ver"); add("#login", "lg-ver"); })();
/* v118: transisi menu + bar sapaan & asisten */
(function () {
  const RM = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let swapT = 0, blurT = 0;
  const CARDS = ".kpi,.dcard,.supcard,.rcard,.rmc,.opc,details.fold,.tablewrap,.notice,.rbtn,.item,fieldset,.dash-head,.listtools,.progress";
  function countUp(root) {
    if (RM) return;
    root.querySelectorAll(".kv").forEach(el => {
      const tn = [...el.childNodes].find(n => n.nodeType === 3 && /^\s*\d+\s*$/.test(n.nodeValue)); if (!tn) return;
      const to = +tn.nodeValue.trim(); if (!to) return; const t0 = performance.now(), D = 750; let last = "0"; tn.nodeValue = "0";
      const step = t => { if (tn.nodeValue !== last || !tn.isConnected) return; const k = Math.min(1, (t - t0) / D), v = Math.round(to * (1 - Math.pow(1 - k, 3))); last = tn.nodeValue = String(v); if (k < 1) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    });
  }
  showTab = (orig => function (n) {
    const prev = document.body.dataset.tab; const r = orig.apply(this, arguments); const now = document.body.dataset.tab;
    try {
      if (prev && prev !== now && !RM && S.op) {
        const v = document.querySelector("#v-" + now);
        if (v) { const vis = []; v.querySelectorAll(CARDS).forEach(c => { c.style.removeProperty("--gi"); if (c.offsetParent !== null) { const b = c.getBoundingClientRect(); if (b.top < innerHeight && b.bottom > 0) vis.push([c, b]); } });
          vis.filter(([c]) => !vis.some(([o]) => o !== c && o.contains(c))).sort((x, y) => (Math.round(x[1].top / 60) - Math.round(y[1].top / 60)) || x[1].left - y[1].left).slice(0, 14).forEach(([c], i) => { const row = Math.round(c.getBoundingClientRect().top / 60); c.style.setProperty("--gi", i); }); }
        document.body.classList.remove("gs-swap"); void document.body.offsetWidth; document.body.classList.add("gs-swap", "gs-blur");
        clearTimeout(swapT); clearTimeout(blurT);
        blurT = setTimeout(() => document.body.classList.remove("gs-blur"), 280);
        swapT = setTimeout(() => { document.body.classList.remove("gs-swap"); document.querySelectorAll("[style*='--gi']").forEach(c => c.style.removeProperty("--gi")); }, 2200);
      }
    } catch (e) { console.error(e); }
    return r;
  })(showTab);
  // asisten: pesan bergilir dengan efek mengetik
  let msgs = [], mi = 0, typing = 0, cycleT = 0;
  function buildMsgs() {
    const out = []; if (!S.op) return out;
    const rooms = S.rooms || [], n = rooms.length, byRoom = todayByRoom(), td = today();
    const rec = entriesOf(S.cur).filter(e => e.type !== "libur" && (e.waktu || "").startsWith(td));
    const belum = rooms.filter(r => !byRoom[r.id]), hm = new Date().toTimeString().slice(0, 5);
    if (!n) out.push("Belum ada ruangan terdaftar di departemen ini.");
    else if (belum.length) out.push(`${belum.length} dari ${n} ruangan belum dicatat hari ini` + (belum[0] ? ` · mulai dari ${roomLabel(belum[0])}` : ""));
    else out.push(`Semua ${n} ruangan sudah dicatat hari ini. Terima kasih!`);
    const last = {}; rec.forEach(e => { last[e.roomId] = e; });
    Object.values(last).filter(e => dstat(e) === "action").slice(0, 2).forEach(e => out.push(`${e.noRuang || ""} ${e.roomName || ""}: Action Limit pukul ${hhmm(e.waktu)}, segera tindak lanjuti`.trim()));
    Object.values(last).filter(e => dstat(e) === "alert").slice(0, 2).forEach(e => out.push(`${e.noRuang || ""} ${e.roomName || ""}: Alert Limit pukul ${hhmm(e.waktu)}`.trim()));
    if (n) out.push(hm < "11:00" ? "Jam pencatatan dibuka pukul 11.00–14.00" : hm <= "14:00" ? "Jam pencatatan 11.00–14.00 sedang berjalan" : "Jam pencatatan 11.00–14.00 hari ini sudah lewat");
    return out;
  }
  function typeMsg(t) {
    const el = $("#gsbMsg"); if (!el) return; clearInterval(typing); if (window.GSI18N) t = GSI18N.t(t);
    if (RM) { el.textContent = t; return; }
    let k = 0; el.textContent = ""; typing = setInterval(() => { k += 2; el.textContent = t.slice(0, k); if (k >= t.length) clearInterval(typing); }, 28);
  }
  function cycle() { clearTimeout(cycleT); if (!msgs.length) { const el = $("#gsbMsg"); if (el) el.textContent = ""; return; } typeMsg(msgs[mi++ % msgs.length]); cycleT = setTimeout(cycle, 5500); }
  function refreshBar() {
    if (!S.op || !$("#gsBar")) return;
    const nm = (S.op.name || "").trim(); $("#gsbName").textContent = nm.split(/\s+/)[0] || nm;
    const av = $("#gsbAv"), img = document.querySelector(".sb-avatar img");
    if (img && img.src) { if (!av.querySelector("img") || av.querySelector("img").src !== img.src) av.innerHTML = `<img alt="" src="${esc(img.src)}">`; }
    else av.textContent = nm.split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase() || "–";
    const nx = buildMsgs(); if (JSON.stringify(nx) !== JSON.stringify(msgs)) { msgs = nx; mi = 0; cycle(); }
  }
  const tick = () => { const c = $("#gsbClock"); if (c) c.textContent = new Date().toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit" }).replace(".", ":"); };
  tick(); setInterval(tick, 15000);
  renderDash = (orig => function () { const r = orig.apply(this, arguments); try { refreshBar(); } catch (e) { console.error(e); } return r; })(renderDash);
  setInterval(() => { try { refreshBar(); } catch (e) {} }, 60000);
  window.addEventListener("gs-lang", () => { msgs = []; try { refreshBar(); } catch (e) {} });
})();
