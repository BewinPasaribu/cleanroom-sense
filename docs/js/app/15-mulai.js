/* CleanRoom Sense — memulai aplikasi: sambung penyimpanan & muat data
   Bagian 15 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ================= boot ================= */
$("#f-month").value = today().slice(0, 7);
SLOTS_PH.forEach(renderShot); renderVals(); renderGrid(); renderRoomsAdmin(); renderDevices();
const HOSTAPI = window.GSHOST; // antarmuka penyimpanan, disediakan js/penghubung-server.js
const use = n => (HOSTAPI && typeof HOSTAPI.use === "function") ? HOSTAPI.use(n).catch(() => null) : Promise.resolve(null);
(async () => {
  const [db, assets, user, downloads] = await Promise.all(["db", "assets", "user", "downloads"].map(use));
  Object.assign(S, { db, assets, user, downloads });
  if (!downloads) { $("#exportBar").hidden = true; $("#exportStatus").textContent = "Ekspor file tidak tersedia di tampilan ini."; }
  S.canEdit = false; S.dbChecked = true;
  if (user) { try { S.uid = await user.id(); S.canEdit = !!(await user.canEdit()); } catch (e) {} }
  if (MODE_SERVER && db) { window.GSAKUN.hasAccounts().then(h => { S.adaAkun = h; S.canEdit = !h; renderLogin(); fitLoginSoon(); }); }
  renderRoomsAdmin(); renderDevices(); applyAuth();
  if (!db) { $("#noRooms").hidden = false; $("#noRooms").textContent = "Penyimpanan tidak tersedia di tampilan ini."; return; }
  bindDeptData();
  
  db.collection("models").onSnapshot(s => { S.models = {}; s.docs.forEach(d => { const m = cleanModel(d.data()); if (m) S.models[d.id] = m; }); renderDevices(); }, () => {});
  db.collection("presence").onSnapshot(s => { const m = {}; s.docs.forEach(d => { const v = d.data(); if (v && typeof v.t === "number") m[d.id] = v.t; }); S.presence = m; refreshPresence(); }, () => {});
  db.collection("avthumb").onSnapshot(s => { S.thumbs = {}; s.docs.forEach(d => { const v = d.data(); if (v && b64ok(v.t)) S.thumbs[d.id] = v.t; }); refreshChips(); }, () => {});
  db.collection("operators").onSnapshot(s => {
    S.ops = {}; s.docs.forEach(d => { const o = cleanOp(d.data()); if (o) S.ops[d.id] = o; }); const first = !S.opsReady; S.opsReady = true;
    if (S.op) { const cur = S.ops[S.op.id]; if (!cur || cur.active === false) logout("Akun Anda dinonaktifkan atau dihapus."); else { S.op = { ...cur, id: S.op.id }; S.myName = cur.name; } }
    renderLogin(); renderOperators(); applyAuth(); if (first) resumeSession();
  }, e => { if (MODE_SERVER && /permission/.test(e && e.code || "")) { // server menolak sesi ini: akun dinonaktifkan atau password direset admin
      if (S.op) { const r0 = remGet(); if (r0 && r0.opId === S.op.id) { try { localStorage.removeItem(REM_KEY); } catch (x) {} } logout("Sesi berakhir: akun Anda dinonaktifkan atau password direset admin. Silakan masuk kembali."); return; }
      if (window.GSAKUN.uid) { remClear(true).then(() => { try { remUI(); renderLogin(); } catch (x) {} }); return; } } // sesi tersimpan yang sudah tidak berlaku dilepas, layar login tetap normal
    $("#lg-sub").textContent = "Daftar operator tidak dapat dimuat."; });
    ensureCurMonth();
  subscribeHist();
})();
