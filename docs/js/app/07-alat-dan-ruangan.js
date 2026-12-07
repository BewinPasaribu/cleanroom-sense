/* CleanRoom Sense — profil alat (kalibrasi) & pengaturan ruangan
   Bagian 7 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
/* ================= devices (profiles) ================= */
async function saveDevices(dev, msg) {
  if (!S.db) { toast("Penyimpanan tidak tersedia"); return false; }
  const prevDev = clone(S.devices);
  try { await S.db.doc(DCFG("devices")).set(dev); toast(msg); auditDevices(prevDev, dev); return true; }
  catch (e) { toast(e && e.code === "invalid_argument" ? "Anda tidak memiliki izin mengubah profil alat" : "Gagal menyimpan profil"); return false; }
}
async function saveCalibration() {
  const p = C.prof;
  if (!p.name.trim()) { toast("Isi nama profil"); return; }
  if (p.kind === "dial" && !p.calibrated) { toast(p.noRh ? "Ketuk keempat titik terlebih dahulu (poros & 3 garis skala suhu)" : "Ketuk kedelapan titik terlebih dahulu (poros & 3 garis untuk RH dan suhu)"); return; }
  if (C.mode === "cal-gauge") { if (C.taps.length < 3) { toast("Ketuk ketiga titik terlebih dahulu"); return; } if (!(p.maxVal > p.minVal)) { toast("Nilai maks harus lebih besar dari nilai nol"); return; } }
  const dev = clone(S.devices), key = C.mode === "cal-thermo" ? "thermo" : "gauge";
  const i = dev[key].findIndex(x => x.id === p.id); if (i >= 0) dev[key][i] = p; else dev[key].push(p);
  if (await saveDevices(dev, "Profil alat tersimpan")) closeCam(false);
}
$("#devAdmin").addEventListener("click", e => {
  const b = e.target.closest("[data-cal]"); if (!b) return;
  if (b.dataset.cal === "dial") { const pr = clone(DEF_DIAL); pr.id = "t" + uid8(); pr.name = `Thermohygro jarum ${S.devices.thermo.filter(x => x.kind === "dial").length + 1}`; delete pr.calibrated; C.dialFor = null; openCam("cal-thermo", { prof: pr }); return; }
  if (b.dataset.cal === "lig") { openCam("cal-thermo", { prof: { id: "t" + uid8(), kind: "lig", name: `Termometer kaca ${S.devices.thermo.filter(x => x.kind === "lig").length + 1}`, boxes: { skala: { x: .06, y: .46, w: .88, h: .07 } }, vMin: -20, vMax: 30, slant: 0, noRh: true } }); return; }
  if (b.dataset.cal === "thermo") openCam("cal-thermo", { prof: { id: "t" + uid8(), name: `Thermohygro ${S.devices.thermo.length + 1}`, boxes: clone(DEF_THERMO.boxes), slant: 0 } });
  else openCam("cal-gauge", { prof: { id: "g" + uid8(), name: `Magnehelic ${S.devices.gauge.length + 1}`, cx: .5, cy: .6, r: .35, zeroAng: null, maxAng: null, minVal: 0, maxVal: 60, step: 2, needle: "red", occ: null } });
});
function renderDevices() {
  const item = (p, key) => {
    const used = S.rooms.filter(r => (key === "thermo" ? thermoProf(r) : gaugeProf(r))?.id === p.id).length;
    const sum = key === "thermo" ? (p.kind === "dial" ? `Thermohygro jarum · ${p.noRh ? "hanya suhu" : `RH ${p.rh.vA}…${p.rh.vB} %`} · suhu ${p.suhu.vA}…${p.suhu.vB} °C · ${used} ruangan` : p.kind === "lig" ? `Termometer kaca · skala ${p.vMin}…${p.vMax} °C · ${used} ruangan` : `Kemiringan ${p.slant}° · ${used} ruangan`) : `Skala ${p.minVal}–${p.maxVal} Pa · jarum ${p.needle === "red" ? "merah" : "gelap"} · ${used} ruangan`;
    let ml = "";
    if (key === "gauge") { const m = S.models[p.id];
      ml = `<div class="lim">${p.learnLocked ? "🔒 Belajar dikunci (tidak menambah contoh & tidak melatih ulang). " : ""}${p.modelOff ? "Model dinonaktifkan: memakai metode dasar. " : ""}${m ? `Model belajar: ${m.n} contoh · ${m.cv ? "uji silang: " : ""}rata-rata selisih ${m.mae} Pa (metode dasar ${m.maeKlasik} Pa)${m.tol != null ? ` · tepat ±1 langkah ${Math.round(m.tol * 100)}% (dasar ${Math.round(m.tolKlasik * 100)}%)` : ""} · ${m.useModel ? "aktif" : "belum dipakai, belum terbukti lebih akurat"} · dilatih ${fmtTime(isoLocal(new Date(m.trainedAt)))}` : "Model belajar: belum dilatih. Setiap catatan yang disimpan menjadi contoh latihan; minimal 20 contoh."}</div>`; }
    if (key === "thermo" && p.kind === "dial") { const one = (lbl, m) => m ? `${lbl}: ${m.n} catatan, selisih ${m.mae} (dasar ${m.maeDasar}), ${m.useModel ? "aktif" : "belum dipakai"}` : `${lbl}: belum dilatih`; ml = `<div class="lim">Koreksi belajar · ${one("suhu", S.models["dlS_" + p.id])} · ${one("RH", S.models["dlR_" + p.id])}. Minimal 12 catatan per skala.</div>`; }
    else if (key === "thermo" && p.kind === "lig") { const m = S.models["lig_" + p.id]; ml = `<div class="lim">${m ? `Koreksi belajar: ${m.n} catatan · uji silang: rata-rata selisih ${m.mae} °C (pembaca dasar ${m.maeDasar} °C) · ${m.useModel ? "aktif" : "belum dipakai, belum terbukti lebih akurat"} · dilatih ${fmtTime(isoLocal(new Date(m.trainedAt)))}` : "Koreksi belajar: belum dilatih. Setiap catatan yang disimpan menjadi contoh latihan; minimal 12 catatan."}</div>`; }
    else if (key === "thermo") { const m = S.models["th_" + p.id]; ml = `<div class="lim">${m ? `Model belajar: ${m.n} contoh angka · uji silang: tepat ${Math.round(m.akurasi * 100)}% (metode dasar ${Math.round(m.akurasiDasar * 100)}%) · ${m.useModel ? "aktif" : "belum dipakai, belum terbukti lebih akurat"} · dilatih ${fmtTime(isoLocal(new Date(m.trainedAt)))}` : "Model belajar: belum dilatih. Setiap catatan yang disimpan menjadi contoh latihan; minimal 60 contoh angka (sekitar 15–30 catatan)."}</div>`; }
    return `<div class="item"><div><b>${esc(p.name)}</b><div class="lim">${sum}</div>${ml}</div><div>${key === "thermo" && S.db ? `<button class="btn link" data-train-th="${esc(p.id)}" ${S.trainingTh ? "disabled" : ""}>${S.trainingTh ? "Melatih…" : "Latih sekarang"}</button>` : ""}${key === "gauge" && S.db ? `<button class="btn link" data-train="${esc(p.id)}" ${S.training ? "disabled" : ""}>${S.training ? "Melatih…" : "Latih sekarang"}</button>` : ""}${S.canEdit && key === "gauge" ? `<button class="btn link" data-lock="${esc(p.id)}">${p.learnLocked ? "Buka kunci belajar" : "Kunci belajar"}</button><button class="btn link" data-off="${esc(p.id)}">${p.modelOff ? "Aktifkan model" : "Nonaktifkan model"}</button><button class="btn link" data-reset="${esc(p.id)}">Reset model</button>` : ""}${S.canEdit ? `<button class="btn link" data-recal="${key}:${esc(p.id)}">Kalibrasi ulang</button><button class="btn link" data-deldev="${key}:${esc(p.id)}">Hapus</button>` : ""}</div></div>`;
  };
  $("#devL").innerHTML = S.devices.thermo.filter(p => p.kind === "lig").map(p => item(p, "thermo")).join("") || `<div class="empty">${aiOn() ? "Tidak perlu kalibrasi. Termometer kaca berskala -20 sampai 30 °C dibaca otomatis dari angka skalanya." : `Belum ada. Tekan "Kalibrasi termometer kaca baru" di atas, foto termometernya, lalu paskan kotak Skala dari garis angka paling kiri ke paling kanan.`}</div>`;
  $("#devD").innerHTML = S.devices.thermo.filter(p => p.kind === "dial").map(p => item(p, "thermo")).join("") || `<div class="empty">${aiOn() ? "Tidak perlu kalibrasi untuk model putih dua jarum dan model bingkai emas: keduanya dibaca otomatis dari angka skalanya." : `Belum ada. Ruangan bertermometer jarum memakai posisi bawaan (model Barigo) sampai dikalibrasi: tekan "Kalibrasi thermohygro jarum baru" di atas.`}</div>`;
  $("#devT").innerHTML = S.devices.thermo.filter(p => !p.kind || p.kind === "thermo").map(p => item(p, "thermo")).join("") || `<div class="empty">Belum ada. Ruangan memakai posisi kotak bawaan sampai dikalibrasi.</div>`;
  $("#devG").innerHTML = S.devices.gauge.map(p => item(p, "gauge")).join("") || `<div class="empty">${aiOn() ? "Tidak perlu kalibrasi. Magnehelic berskala 0–60 Pa dibaca otomatis dari angka skalanya." : "Belum ada. Tekanan tidak dapat dibaca otomatis sebelum dikalibrasi."}</div>`;
  { const dept = curDept(), fx = x => String(Math.round(x * 10) / 10).replace(".", ","), ms = Object.entries(S.models).filter(([, m]) => m && m.kind === "aikor" && (m.dept || dept) === dept && AIK[m.ch]);
    $("#aikSec").hidden = !aiOn() && !ms.length;
    $("#devK").innerHTML = ms.map(([id, m]) => { const P = AIK[m.ch], rm = S.rooms.find(x => x.id === m.room), u = P.unit;
      const st = m.off ? "Dinonaktifkan admin: memakai angka mesin baca apa adanya."
        : m.useModel ? `Aktif: angka disesuaikan ${m.shift > 0 ? "+" : "−"}${fx(Math.abs(m.shift))} ${u}. Uji tinggal-satu-keluar pada ${m.n} catatan: selisih rata-rata ${fx(m.maeRaw)} → ${fx(m.maeCor)} ${u}.`
        : (m.n || 0) < AIK_MIN ? `Mengumpulkan contoh: ${m.n || 0} dari minimal ${AIK_MIN} catatan. Belum ada koreksi yang dipakai.`
        : `Belum dipakai: koreksi belum terbukti lebih tepat (selisih rata-rata ${fx(m.maeRaw ?? 0)} → ${fx(m.maeCor ?? 0)} ${u}, ${m.n} catatan).`;
      const ht = !m.off && m.caution ? ` <b>Hati-hati:</b> ${Math.round((m.salah || 0) * 100)}% bacaan "yakin" ternyata dikoreksi; operator selalu diminta memastikan.` : "";
      return `<div class="item"><div><b>${esc(rm ? roomLabel(rm) : m.room)} · ${esc(P.label)}</b><div class="lim">${st}${ht}</div><div class="lim">Dilatih ${fmtTime(isoLocal(new Date(m.trainedAt)))}</div></div><div>${S.canEdit ? `<button class="btn link" data-aik-off="${esc(id)}">${m.off ? "Aktifkan" : "Nonaktifkan"}</button>` : ""}</div></div>`; }).join("")
      || `<div class="empty">Belum ada contoh. Setiap catatan dari foto Magnehelic, thermohygro jarum, atau termometer kaca menjadi contoh belajar untuk alat di ruangan itu. Koreksi baru dipakai setelah minimal ${AIK_MIN} catatan dan terbukti lebih tepat.</div>`; }
  { const cn = document.querySelector("#v-alat .fl-aside p"); if (cn && aiOn()) cn.textContent = "Hanya thermohygro digital yang perlu dikalibrasi, cukup sekali per model. Magnehelic, thermohygro jarum, dan termometer kaca dibaca otomatis."; }
  { const ls = $("#ltSec"); if (ls) { ls.hidden = !S.canEdit; if (S.canEdit) { ltInit(); aipRender(); } } }
  $("#devAdmin").hidden = !S.canEdit; $("#devReadonly").hidden = S.canEdit;
  const opt = (arr, sel) => `<option value="">Otomatis (profil pertama)</option>` + arr.map(p => `<option value="${esc(p.id)}" ${p.id === sel ? "selected" : ""}>${esc(p.name)}</option>`).join("");
  const t = $("#r-tprof").value, g = $("#r-gprof").value;
  fillTprof(t); { const gf = $("#r-gprof").closest(".field"); if (gf) gf.classList.toggle("fewprof", S.devices.gauge.length <= 1); } $("#r-gprof").innerHTML = opt(S.devices.gauge, g);
}
$("#v-alat").addEventListener("click", async e => {
  const lk = e.target.closest("[data-lock]"), of = e.target.closest("[data-off]"), rs = e.target.closest("[data-reset]");
  { const ko = e.target.closest("[data-aik-off]"); if (ko) { if (!S.canEdit) return; const id = ko.dataset.aikOff, m = S.models[id]; if (!m || m.kind !== "aikor") return; const off = !m.off, P = AIK[m.ch] || { label: m.ch }, rm = S.rooms.find(x => x.id === m.room);
    try { await S.db.doc("models/" + id).set({ ...m, off }); S.models[id] = { ...m, off }; renderDevices(); toast(off ? "Koreksi belajar dinonaktifkan untuk alat ini" : "Koreksi belajar diaktifkan kembali"); audit("model.setting", { k: "model", id, label: `${rm ? roomLabel(rm) : m.room} · ${P.label}` }, { aktif: [!m.off, !off] }); } catch (err) { toast("Gagal menyimpan pengaturan"); } return; } }
  if (lk || of) { const id = (lk || of).dataset[lk ? "lock" : "off"], dev = clone(S.devices), p = dev.gauge.find(x => x.id === id); if (!p) return;
    if (lk) p.learnLocked = !p.learnLocked; else p.modelOff = !p.modelOff;
    await saveDevices(dev, lk ? (p.learnLocked ? "Pembelajaran dikunci" : "Kunci pembelajaran dibuka") : (p.modelOff ? "Model dinonaktifkan" : "Model diaktifkan")); return; }
  if (rs) { const id = rs.dataset.reset; if (!await askConfirm("Reset model belajar untuk profil ini? Model dan semua contoh latihannya dihapus; pembacaan kembali memakai metode dasar.")) return;
    try { const snap = await S.db.collection("train").where("profId", "==", id).limit(SLOTS).get(); for (const d of snap.docs) await S.db.doc("train/" + d.id).delete(); await S.db.doc("models/" + id).delete(); toast("Model direset"); audit("model.reset", { k: "model", id, label: (S.devices.gauge.find(x => x.id === id) || {}).name || id }, {}); } catch (err) { toast("Gagal mereset model"); } return; }
  const tt = e.target.closest("[data-train-th]"); if (tt) { const p = S.devices.thermo.find(x => x.id === tt.dataset.trainTh); if (p) trainThermo(p, false); return; }
  const tb = e.target.closest("[data-train]"); if (tb) { const p = S.devices.gauge.find(x => x.id === tb.dataset.train); if (p) trainModel(p, false); return; }
  const rc = e.target.closest("[data-recal]"), dl = e.target.closest("[data-deldev]");
  if (rc) { const [k, id] = rc.dataset.recal.split(":"), p = S.devices[k].find(x => x.id === id); if (p) openCam(k === "thermo" ? "cal-thermo" : "cal-gauge", { prof: clone(p) }); }
  if (dl) { const [k, id] = dl.dataset.deldev.split(":"), p = S.devices[k].find(x => x.id === id); if (!p || !await askConfirm(`Hapus profil "${p.name}"? Ruangan yang memakainya akan beralih ke profil pertama.`)) return; const dev = clone(S.devices); dev[k] = dev[k].filter(x => x.id !== id); await saveDevices(dev, "Profil dihapus"); }
});

/* ================= rooms admin ================= */
function limitProblem(o) { // batas harus logis sebelum ruangan disimpan
  const has = v => v !== null && v !== undefined && !Number.isNaN(v);
  if (has(o.tLo) && has(o.tHi) && o.tLo >= o.tHi) return `Suhu Min (${o.tLo}) harus lebih kecil dari Maks (${o.tHi}).`;
  if (has(o.tAlert) && has(o.tAct) && o.tAlert > o.tAct) return `Suhu Alert (${o.tAlert}) tidak boleh lebih besar dari Action (${o.tAct}).`;
  if (has(o.tAlert) && has(o.tLo) && o.tAlert <= o.tLo) return `Suhu Alert (${o.tAlert}) harus di atas Min (${o.tLo}).`;
  if (has(o.tAct) && has(o.tHi) && o.tAct > o.tHi) return `Suhu Action (${o.tAct}) tidak boleh di atas Maks (${o.tHi}).`;
  if (o.rhOn) { for (const [k, n] of [["rhAlert", "Alert"], ["rhAct", "Action"]]) if (has(o[k]) && (o[k] < 0 || o[k] > 100)) return `RH ${n} harus 0–100%.`;
    if (has(o.rhAlert) && has(o.rhAct) && o.rhAlert > o.rhAct) return `RH Alert (${o.rhAlert}) tidak boleh lebih besar dari Action (${o.rhAct}).`; }
  if (o.hasDp && has(o.dpAlert) && has(o.dpAct) && o.dpAlert < o.dpAct) return `Tekanan Alert (≤${o.dpAlert}) harus lebih besar dari Action (≤${o.dpAct}), karena makin rendah makin buruk.`;
  return null;
}
const limFields = [["tlo", "tLo"], ["thi", "tHi"], ["talert", "tAlert"], ["tact", "tAct"], ["rhalert", "rhAlert"], ["rhact", "rhAct"], ["dpalert", "dpAlert"], ["dpact", "dpAct"]];
$("#r-std").innerHTML = STANDARDS.map(s => `<option value="${s.id}">${esc(s.name)}</option>`).join("");
function applyStd(id) { const sd = STANDARDS.find(s => s.id === id); if (!sd || id === "lain") return; limFields.forEach(([i, k]) => $("#r-" + i).value = sd[k] ?? ""); $("#r-hasdp").checked = !!sd.hasDp; $("#r-rhon").checked = !!sd.rhOn; try { syncRhLims(); } catch (e) {} }
$("#r-std").addEventListener("change", () => applyStd($("#r-std").value));
applyStd("pharma");
const tkindVal = () => (document.querySelector('input[name="tkind"]:checked') || {}).value || "thermo", setTkind = v => { const el = document.querySelector(`input[name="tkind"][value="${v}"]`); if (el) el.checked = true; };
function fillTprof(sel) { // isian profil mengikuti jenis alat ukur suhu yang dipilih
  const kd = tkindVal(), lig = kd === "lig", dial = kd === "dial", led = kd === "led", L = led ? [] : S.devices.thermo.filter(p => kindOf(p) === kd);
  $("#r-tprof").innerHTML = `<option value="">${lig ? "Otomatis (termometer kaca pertama, atau bawaan bila belum dikalibrasi)" : dial ? "Otomatis (thermohygro jarum pertama, atau bawaan bila belum dikalibrasi)" : "Otomatis (thermohygro pertama)"}</option>` + L.map(x => `<option value="${esc(x.id)}" ${x.id === sel ? "selected" : ""}>${esc(x.name)}</option>`).join("");
  const rr = $("#rhonRow"); if (rr) rr.hidden = lig; // RH tidak berlaku untuk termometer kaca
  const showSel = L.length > 1, lb = document.querySelector('label[for="r-tprof"]'); $("#r-tprof").hidden = !showSel; if (lb) lb.hidden = !showSel; // satu/tanpa profil: dipilih otomatis, isian disembunyikan
  const hp = $("#r-tprof-help"); if (hp) hp.innerHTML = led ? "Tidak perlu kalibrasi. Foto kedua controller sekaligus: angka merah kiri = suhu, kanan = RH. Angka hijau diabaikan." : lig || dial ? (L.length ? (lig ? "Langkah \"Foto termometer kaca\" muncul di Catat untuk ruangan ini. RH tidak dicatat." : "Langkah \"Foto thermohygro jarum\" muncul di Catat: suhu dan RH terbaca dari kedua jarum.") : `Belum ada profil ${lig ? "termometer kaca: ruangan tetap bisa dicatat memakai kotak skala bawaan (-20…30 °C)" : "thermohygro jarum: ruangan tetap bisa dicatat memakai posisi bawaan (model Barigo)"}. Kalibrasi agar pembacaan akurat. <button type="button" class="btn link" id="goCal" data-k="${lig ? "lig" : "dial"}" style="padding:4px 0;min-height:32px">Buat profil ${lig ? "termometer kaca" : "thermohygro jarum"}</button>`) : "";
  { const fld = $("#r-tprof").closest(".field"); if (fld) fld.hidden = !showSel && !(hp && hp.innerHTML); }
}
document.addEventListener("change", e => { if (!e.target || e.target.name !== "tkind") return; fillTprof(""); if (e.target.value === "lig") $("#r-rhon").checked = false; if (e.target.value === "dial" || e.target.value === "led") $("#r-rhon").checked = true; });
if ($("#r-tprof-help")) $("#r-tprof-help").addEventListener("click", e => { const gb = e.target.closest("#goCal"); if (!gb) return; const x = document.createElement("button"); x.dataset.go = "alat"; x.hidden = true; document.body.appendChild(x); x.click(); x.remove(); setTimeout(() => { const b = document.querySelector(`[data-cal="${gb.dataset.k}"]`); if (b) b.click(); }, 300); });
function formLimits() {
  const o = { std: $("#r-std").value, hasDp: deptGauge() || !!S.editingRoom ? $("#r-hasdp").checked : false, rhOn: tkindVal() === "lig" ? false : $("#r-rhon").checked, tKind: tkindVal(), thermoId: $("#r-tprof").value || null, gaugeId: $("#r-gprof").value || null, div: deptDivs().length ? ($("#r-div").value || null) : null };
  limFields.forEach(([i, k]) => o[k] = num($("#r-" + i).value));
  if (!o.hasDp) { o.dpAlert = null; o.dpAct = null; o.gaugeId = null; }
  return o;
}
const sortRooms = list => list.slice().sort((a, b) => (a.noRuang || "~" + a.name).localeCompare(b.noRuang || "~" + b.name, "id", { numeric: true }));
function renderRoomsAdmin() {
  const opts = S.rooms.map(r => `<option value="${esc(r.id)}">${esc(roomLabel(r))}</option>`).join("");
  const cf = $("#f-room").value; $("#f-room").innerHTML = `<option value="">Semua ruangan</option>` + opts; $("#f-room").value = S.rooms.some(r => r.id === cf) ? cf : "";
  const dvs = deptDivs(), noDiv = dvs.length ? S.rooms.filter(r => !roomDiv(r)).length : 0, kc = { thermo: 0, dial: 0, lig: 0, led: 0 }; S.rooms.forEach(r => { const k = roomKind(r); kc[k in kc ? k : "thermo"]++; });
  $("#roomCount").textContent = `${deptTable()[curDept()].name} · standar dan batas mengikuti CRS-F01; nilai Alert/Action ditandai saat pencatatan.`;
  const st = (lbl, n, cls) => `<span class="rm-stat${cls ? " " + cls : ""}">${lbl}<b>${n}</b></span>`;
  $("#roomStats").innerHTML = S.rooms.length ? [st("Ruangan", S.rooms.length), ...dvs.map(d => st(`<i class="dtag">${esc(d.short)}</i>`, S.rooms.filter(r => r.div === d.id).length)), noDiv ? st("Belum ada divisi", noDiv, "warn") : "",
    st("Digital", kc.thermo), kc.dial ? st("Jarum", kc.dial) : "", kc.lig ? st("Kaca", kc.lig) : "", kc.led ? st("LED", kc.led) : "", deptGauge() ? st("Magnehelic", S.rooms.filter(hasDp).length) : "", st("Tanpa RH", S.rooms.filter(r => !lim(r).rhOn).length)].join("") : "";
  const rn = $("#roomNew"); if (rn) rn.hidden = !S.canEdit;
  const KIND = { thermo: ["Digital", '<rect x="4" y="5" width="16" height="14" rx="2.5"/><path d="M8 10h3M8 14h8"/>'], dial: ["Jarum", '<circle cx="12" cy="12" r="8"/><path d="M12 12l4-3"/><circle cx="12" cy="12" r="1" fill="currentColor"/>'], lig: ["Kaca", '<path d="M10 14V5a2 2 0 0 1 4 0v9a4 4 0 1 1-4 0z"/><path d="M12 9v7"/>'], led: ["LED", '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10v4M10 10h2v2h-2v2h2M15 10h2v4h-2z"/>'] };
  const ico = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const card = r => { const L = lim(r), sd = STANDARDS.find(s => s.id === r.std), k = KIND[roomKind(r)] || KIND.thermo;
    const t = L.tLo != null && L.tHi != null ? `${L.tLo}–${L.tHi}` : L.tHi != null ? `≤${L.tHi}` : L.tLo != null ? `≥${L.tLo}` : "–";
    const chips = [`<span class="rmc-chip" title="Alat ukur suhu">${ico(k[1])}${k[0]}</span>`, deptGauge() && hasDp(r) ? `<span class="rmc-chip mg">Magnehelic</span>` : "", dvs.length ? (roomDiv(r) ? `<span class="rmc-chip dv" title="${esc(divOf(r.div).name)}">${esc(divOf(r.div).short)}</span>` : `<span class="rmc-chip warn">Belum ada divisi</span>`) : ""].join("");
    const lims = (a, b, op) => [a != null ? `Alert ${op}${a}` : "", b != null ? `Action ${op}${b}` : ""].filter(Boolean).join("<br>") || "batas belum diisi";
    const spec = (cls, key, val, sub) => `<div class="rmc-spec ${cls}"><span class="k">${key}</span><span class="v">${val}</span><span class="s">${sub}</span></div>`;
    const specs = [spec("t", "Suhu", `${t}<small>°C</small>`, lims(L.tAlert, L.tAct, "≥")),
      L.rhOn ? spec("h", "RH", L.rhAct != null ? `≤${L.rhAct}<small>%</small>` : "–", lims(L.rhAlert, L.rhAct, "≥")) : spec("h off", "RH", "–", "tidak dicatat"),
      deptGauge() ? (hasDp(r) ? spec("p", "Tekanan", L.dpAct != null ? `≥${L.dpAct}<small> Pa</small>` : "–", lims(L.dpAlert, L.dpAct, "≤")) : spec("p off", "Tekanan", "–", "tanpa Magnehelic")) : ""].join("");
    return `<div class="item rmc" data-grp="${esc(roomDiv(r))}">
      <div class="rmc-head"><span class="rmc-no">${esc(r.noRuang || "–")}</span><div class="rmc-ttl"><b>${esc(r.name)}</b><span>${esc(sd ? sd.name : "Standar belum dipilih")}</span></div></div>
      <div class="rmc-chips">${chips}</div>
      <div class="rmc-specs">${specs}</div>
      ${S.canEdit ? `<div class="rmc-act"><button class="btn link" data-edit="${esc(r.id)}">${ico('<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M13.5 6.5l4 4"/>')}Ubah</button><button class="btn link" data-del="${esc(r.id)}">${ico('<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>')}Hapus</button></div>` : ""}</div>`; };
  const sorted = sortRooms(S.rooms);
  if (!sorted.length) $("#roomList").innerHTML = `<div class="empty">Belum ada ruangan.${S.canEdit ? " Tekan <b>Tambah ruangan</b> untuk mulai." : ""}</div>`;
  else if (!dvs.length) $("#roomList").innerHTML = sorted.map(card).join("");
  else { const groups = signUnits(sorted).map(u => ({ key: u.div, short: u.short, name: u.name, rooms: u.rooms })); const nd = sorted.filter(r => !roomDiv(r)); if (nd.length) groups.push({ key: "", short: "", name: "Belum ada divisi", rooms: nd, warn: true });
    $("#roomList").innerHTML = groups.map(g => `<div class="rm-grp${g.warn ? " warn" : ""}" data-grph="${esc(g.key)}">${g.short ? `<span class="dtag">${esc(g.short)}</span>` : ""}<span>${esc(g.name)}</span><span class="rm-grp-n">${g.rooms.length} ruangan${g.warn ? " · pilih divisinya lewat Ubah agar bisa ditandatangani SPV" : ""}</span></div>` + (g.rooms.length ? g.rooms.map(card).join("") : `<div class="rm-grp-empty" data-grpe="${esc(g.key)}">Belum ada ruangan di divisi ini.</div>`)).join(""); }
  setTimeout(syncRoomGroups, 0);
  $("#roomAdmin").hidden = !S.canEdit; $("#roomReadonly").hidden = S.canEdit;
}
$("#roomList").addEventListener("click", async e => {
  const ed = e.target.closest("[data-edit]"), del = e.target.closest("[data-del]");
  if (ed) { const r = S.rooms.find(x => x.id === ed.dataset.edit); if (!r) return; const L = lim(r);
    S.editingRoom = r.id; $("#roomFormTitle").textContent = "Ubah ruangan " + roomLabel(r);
    $("#r-name").value = r.name; $("#r-no").value = r.noRuang || ""; $("#r-std").value = r.std || "lain";
    $("#r-hasdp").checked = r.hasDp !== false; $("#r-rhon").checked = L.rhOn; setTkind(roomKind(r)); fillTprof(r.thermoId || ""); $("#r-gprof").value = r.gaugeId || ""; if ($("#r-div")) $("#r-div").value = roomDiv(r);
    limFields.forEach(([i, k]) => $("#r-" + i).value = L[k] ?? ""); openRoomForm(); setTimeout(() => $("#r-name").focus(), 250); }
  if (del) { const r = S.rooms.find(x => x.id === del.dataset.del); if (!r || !await askConfirm(`Hapus ruangan "${roomLabel(r)}" dari daftar? Riwayat catatannya tetap tersimpan.`)) return; await saveRooms(S.rooms.filter(x => x.id !== r.id), "Ruangan dihapus"); }
});
function clearRoomForm() { $("#roomStatus").textContent = ""; S.editingRoom = null; $("#roomFormTitle").textContent = "Tambah satu ruangan"; $("#r-name").value = ""; $("#r-no").value = ""; $("#roomForm").hidden = true; }
function openRoomForm() { $("#roomForm").hidden = false; syncRhLims(); requestAnimationFrame(() => { $("#roomForm").scrollIntoView({ behavior: "smooth", block: "start" }); }); }
function syncRhLims() { const el = $("#rhLims"); if (el) el.hidden = tkindVal() === "lig" || !$("#r-rhon").checked; }
$("#roomNew").addEventListener("click", () => { clearRoomForm(); $("#r-std").value = "pharma"; applyStd("pharma"); setTkind("thermo"); fillTprof(""); if ($("#r-div")) $("#r-div").value = ""; openRoomForm(); setTimeout(() => $("#r-no").focus(), 250); });
document.addEventListener("change", e => { if (e.target && (e.target.id === "r-rhon" || e.target.name === "tkind")) syncRhLims(); });
$("#roomCancel").addEventListener("click", () => { clearRoomForm(); $("#r-std").value = "pharma"; applyStd("pharma"); });
// Aturan: No Ruangan harus unik (huruf besar/kecil dan spasi diabaikan: "PR 01" = "pr01"). Nama ruangan BOLEH sama bila No Ruangan berbeda (ketentuan lapangan).
// Ruangan tanpa No Ruangan hanya dikenali lewat namanya, jadi namanya tidak boleh sama dengan ruangan lain.
const normNo = v => String(v || "").toLowerCase().replace(/\s+/g, "");
const normName = v => String(v || "").toLowerCase().replace(/\s+/g, " ").trim();
function roomConflict(list, cand, selfId) {
  const others = list.filter(x => x.id !== selfId), no = normNo(cand.no);
  if (no) { const hit = others.find(x => normNo(x.noRuang) === no); return hit ? `No Ruangan "${hit.noRuang}" sudah dipakai oleh ${hit.name}.` : null; }
  const hit = others.find(x => normName(x.name) === normName(cand.name)); return hit ? `Ruangan bernama "${hit.name}" sudah ada. Isi No Ruangan yang berbeda untuk membedakannya.` : null;
}
["#r-name", "#r-no"].forEach(x => $(x).addEventListener("input", () => { $("#roomStatus").textContent = ""; }));
$("#roomSave").addEventListener("click", async () => {
  const name = $("#r-name").value.trim(), no = $("#r-no").value.trim(); if (!name) { $("#r-name").focus(); return; }
  if (deptDivs().length && !$("#r-div").value) { const m = "Pilih divisi ruangan ini (" + deptDivs().map(d => d.short).join(" / ") + ")."; $("#roomStatus").textContent = m; toast(m); $("#r-div").focus(); return; }
  const bad = roomConflict(S.rooms, { name, no }, S.editingRoom); if (bad) { $("#roomStatus").textContent = bad; toast(bad); $("#r-no").focus(); return; } $("#roomStatus").textContent = "";
  const r = { id: S.editingRoom || "r" + uid8(), name, noRuang: no, ...formLimits() };
  const limErr = limitProblem(r); if (limErr) { $("#roomStatus").textContent = limErr; toast(limErr); return; }
  if (await saveRooms(S.editingRoom ? S.rooms.map(x => x.id === r.id ? r : x) : [...S.rooms, r], S.editingRoom ? "Ruangan diperbarui" : "Ruangan ditambahkan")) clearRoomForm();
});
async function saveRooms(list, msg) {
  if (!S.db) { toast("Penyimpanan tidak tersedia"); return false; }
  const sorted = sortRooms(list), prevRooms = S.rooms.slice();
  try { await S.db.doc(DCFG("rooms")).set({ rooms: sorted }); toast(msg); auditRooms(prevRooms, sorted); return true; }
  catch (e) { toast(e && e.code === "invalid_argument" ? "Anda tidak memiliki izin mengubah daftar ruangan" : "Gagal menyimpan ruangan"); return false; }
}

