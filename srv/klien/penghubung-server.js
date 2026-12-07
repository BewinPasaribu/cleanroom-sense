/* CleanRoom Sense — penghubung aplikasi ke server sendiri (login, data, foto, unduhan).
   Dimuat sebelum skrip aplikasi (js/app/...). Menyediakan window.GSHOST (penyimpanan) dan window.GSAKUN (akun).
   Semua permintaan menuju alamat yang sama dengan aplikasi (api/...); sesi disimpan server dalam kuki HttpOnly. */
(() => {
const API = "api/";
const galat = (code, pesan) => { const e = new Error(pesan || code); e.code = code; return e; };
async function panggil(metode, jalur, isi, tipe) {
  let r;
  try { r = await fetch(API + jalur, { method: metode, credentials: "same-origin", cache: "no-store", headers: isi === undefined ? {} : { "Content-Type": tipe || "application/json" }, body: isi === undefined ? undefined : (tipe ? isi : JSON.stringify(isi)) }); }
  catch (e) { throw galat("unavailable", "server tidak terjangkau"); }
  let o = null; try { o = await r.json(); } catch (e) {}
  if (!r.ok) throw galat((o && o.code) || (r.status === 401 ? "unauthenticated" : r.status === 403 ? "permission-denied" : "unavailable"), o && o.pesan);
  return o || {};
}
const bersih = d => JSON.parse(JSON.stringify(d));
const enc = encodeURIComponent, pecah = path => { const i = path.indexOf("/"); return [path.slice(0, i), path.slice(i + 1)]; };

/* ---------- sesi ---------- */
let saya = null; // { op, uid, authAt, mustChange }
let readyRes; const ready = new Promise(r => readyRes = r);
const penunggu = new Set(), waitAuth = () => saya ? Promise.resolve(saya) : new Promise(r => penunggu.add(r));
function setSaya(u) {
  const berubah = (u && u.uid) !== (saya && saya.uid); saya = u && u.op ? u : null;
  if (saya) for (const r of [...penunggu]) { penunggu.delete(r); r(saya); }
  if (berubah) { for (const s of subs) lepas(s); tutupArus(); if (saya) { bukaArus(); for (const s of subs) pasang(s); } }
}
panggil("GET", "saya").then(u => setSaya(u), () => setSaya(null)).finally(() => readyRes());

/* ---------- langganan data: server memberi tahu "koleksi/id berubah", lalu isinya diambil ulang ---------- */
const subs = new Set(); let es = null, esPernah = false, cadangan = null, denyut = 0;
const mengalir = () => !!es && es.readyState === 1 && Date.now() - denyut < 50000; // server berdenyut tiap 20 detik; bila tidak terdengar, saluran dianggap tertahan
const snapDoc = (path, ada, data) => ({ id: path.split("/").pop(), ref: { path }, exists: !!ada, data: () => ada ? data : undefined });
const snapCol = (kol, docs) => { const d = docs.map(x => snapDoc(kol + "/" + x.id, true, x.data)); return { docs: d, size: d.length, empty: !d.length, forEach: fn => d.forEach(fn), _mentah: docs }; };
const cocok = (data, saring) => !!data && saring.every(([f, , v]) => data[f] === v);
async function muat(s) { // ambil penuh
  const n = ++s.urut; s.antre = new Set();
  try { const hasil = s.id != null ? await ambilDok(s.kol, s.id) : await ambilKol(s.kol, s.saring, s.batas);
    if (s.aktif && n === s.urut) { if (s.id == null) { s.simpan = new Map(hasil._mentah.map(x => [x.id, x])); } s.cb(hasil); } }
  catch (e) { if (s.aktif && n === s.urut && s.err) s.err(e); }
}
// langganan koleksi: hanya dokumen yang berubah yang diambil ulang, lalu digabung ke salinan yang sudah ada (hemat data & beban server)
async function muatBertahap(s) {
  const ids = [...s.antre]; s.antre = new Set(); if (!ids.length) return; const n = s.urut;
  try {
    const hasil = await Promise.all(ids.map(id => panggil("GET", `dok/${enc(s.kol)}/${enc(id)}`).then(o => [id, o])));
    if (!s.aktif || n !== s.urut || !s.simpan) return;
    for (const [id, o] of hasil) { const lama = s.simpan.get(id);
      if (o.ada && cocok(o.data, s.saring)) { if (!lama || !(lama.v > o.v)) s.simpan.set(id, { id, data: o.data, v: o.v }); } else s.simpan.delete(id); }
    s.cb(snapCol(s.kol, [...s.simpan.values()].sort((a, b) => a.id < b.id ? -1 : a.id > b.id ? 1 : 0)));
  } catch (e) { if (s.aktif && n === s.urut) muat(s); }
}
function pasang(s) { if (s.aktif) return; s.aktif = true; muat(s); }
function lepas(s) { s.aktif = false; s.urut++; clearTimeout(s.tunda); s.simpan = null; }
function segarkan(kol, id) {
  for (const s of subs) if (s.aktif && s.kol === kol && (s.id == null || s.id === id)) {
    clearTimeout(s.tunda);
    if (s.id == null && s.batas == null && s.simpan && id != null) { s.antre.add(id); s.tunda = setTimeout(() => muatBertahap(s), 80); }
    else s.tunda = setTimeout(() => muat(s), 80);
  }
}
function semuaSegar() { for (const s of subs) if (s.aktif) muat(s); }
function bukaArus() {
  // cadangan: bila saluran langsung tidak mengalir (proxy menahan, browser lama), semua langganan diambil ulang tiap 15 detik
  if (!cadangan) cadangan = setInterval(() => { if (saya && !mengalir()) semuaSegar(); }, 15000);
  if (es || !("EventSource" in window)) return;
  es = new EventSource(API + "arus"); esPernah = false; denyut = Date.now();
  es.onopen = () => { denyut = Date.now(); if (esPernah) semuaSegar(); esPernah = true; }; // setelah tersambung ulang: ambil yang terlewat
  es.addEventListener("hidup", () => { denyut = Date.now(); });
  es.onmessage = ev => { denyut = Date.now(); try { const d = JSON.parse(ev.data); segarkan(d.k, d.i); } catch (e) {} };
  es.onerror = () => { // putus: bila sesi sudah tidak berlaku (password direset / akun dinonaktifkan), beri tahu aplikasi
    panggil("GET", "saya").then(u => { if (saya && (!u.op || u.uid !== saya.uid)) { const lama = [...subs]; tutupArus(); saya = null; for (const s of lama) { const aktif = s.aktif; lepas(s); if (aktif && s.err) s.err(galat("permission-denied", "sesi berakhir")); } } }, () => {});
  };
}
function tutupArus() { if (es) { es.close(); es = null; } if (cadangan) { clearInterval(cadangan); cadangan = null; } }
function langgan(s) { Object.assign(s, { aktif: false, urut: 0, tunda: 0, simpan: null, antre: new Set() }); subs.add(s); if (saya) pasang(s); return () => { lepas(s); subs.delete(s); }; }

/* ---------- data ---------- */
async function ambilDok(kol, id) { const o = await panggil("GET", `dok/${enc(kol)}/${enc(id)}`); return snapDoc(kol + "/" + id, o.ada, o.data); }
async function ambilKol(kol, saring, batas) { const o = await panggil("GET", `kol/${enc(kol)}?w=${enc(JSON.stringify(saring))}${batas != null ? "&n=" + batas : ""}`); return snapCol(kol, o.docs || []); }
function docRef(path) {
  const [kol, id] = pecah(path), u = `dok/${enc(kol)}/${enc(id)}`, usai = () => segarkan(kol, id);
  return {
    path, id,
    get: async () => { await waitAuth(); return ambilDok(kol, id); },
    set: async (d, o) => { if (o && o.merge) { await waitAuth(); await panggil("PATCH", u, bersih(d)).catch(async e => { if (e.code !== "not-found") throw e; await panggil("PUT", u, bersih(d)); }); } else await panggil("PUT", u, bersih(d)); usai(); },
    update: async d => { await waitAuth(); await panggil("PATCH", u, bersih(d)); usai(); },
    delete: async () => { await waitAuth(); await panggil("DELETE", u); usai(); },
    onSnapshot: (cb, err) => langgan({ kol, id, cb, err }),
    // tambah satu item ke akhir daftar secara atomik di server (catatan hanya boleh bertambah, tidak diubah)
    append: async (medan, item, dasar) => { await waitAuth(); await panggil("POST", u + "/tambah", { medan, item: bersih(item), dasar: bersih(dasar || {}) }); usai(); },
    acquire: async () => ({ acquired: true }),
    release: async () => {},
  };
}
function colRef(kol, saring = [], batas = null) {
  const acakId = n => Math.random().toString(36).slice(2, 2 + n);
  return {
    path: kol,
    where: (f, op, v) => colRef(kol, [...saring, [f, op, v]], batas),
    limit: n => colRef(kol, saring, n),
    doc: id => docRef(kol + "/" + (id || acakId(10))),
    add: async d => { const x = docRef(kol + "/" + acakId(12)); await x.set(d); return x; },
    get: async () => { await waitAuth(); return ambilKol(kol, saring, batas); },
    onSnapshot: (cb, err) => langgan({ kol, id: null, saring, batas, cb, err }),
  };
}
const db = { doc: docRef, collection: p => colRef(p), fb: true };

/* ---------- foto bukti: berkas di server, hanya bisa ditambah ---------- */
const assets = {
  upload: async (blob, o) => {
    await waitAuth(); if ((blob.size || 0) > 700 * 1024) throw galat("invalid_argument", "foto terlalu besar");
    try { return await panggil("POST", "foto", blob, (o && o.type) || blob.type || "image/jpeg"); } catch (e) { if (e.code === "invalid-argument") e.code = "invalid_argument"; throw e; }
  },
  list: async () => { await waitAuth(); let u = { bytes: 0, files: 0, maxBytes: 20 * 1024 ** 3 }; try { u = await panggil("GET", "foto-ringkas"); } catch (e) {} return { items: [], usage: { bytes: u.bytes || 0, files: u.files || 0, maxBytes: u.maxBytes, maxFiles: 1e6, ...(u.diskBebas != null ? { diskBebas: u.diskBebas } : {}), ...(u.simpan ? { simpan: u.simpan } : {}) } }; },
};
const photoUrl = async id => { id = String(id || ""); const m = /^foto\/(\d{6}_[a-z0-9]+\.(?:jpg|png|webp))$/.exec(id); if (!m) return null; await waitAuth(); return API + "foto/" + m[1]; };

/* ---------- unduhan: langsung dari browser ---------- */
const downloads = {
  save: async ({ filename, data }) => {
    const blob = data instanceof Blob ? data : new Blob([String(data)], { type: /\.csv$/i.test(filename) ? "text/csv;charset=utf-8" : "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob), a = document.createElement("a");
    a.href = url; a.download = filename; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000); return { ok: true };
  },
};

/* ---------- akun ---------- */
let adminNow = null; // diisi aplikasi setelah login
const userCap = {
  id: async () => { await ready; return saya ? saya.uid : "tamu"; },
  canEdit: async () => { await ready; if (adminNow != null) return adminNow; try { return !(await panggil("GET", "status")).boot; } catch (e) { return false; } },
  profiles: async () => ({}),
};
const GSAKUN = {
  photoUrl, ready,
  get uid() { return saya ? saya.uid : null; },
  setAdmin(v) { adminNow = v == null ? null : !!v; },
  async hasAccounts() { try { return !!(await panggil("GET", "status")).boot; } catch (e) { return true; } },
  // kunci login: ["k:<NIK>", "n:<nama>"] -> { op, email } ("email" di sini = id akun yang dikirim balik saat signIn)
  async resolve(keys) { try { const o = await panggil("POST", "cari", { keys }); return o.op ? { op: o.op, email: o.op } : null; } catch (e) { return null; } },
  async signIn(op, pw, ingat) {
    try { const o = await panggil("POST", "masuk", { op, pw, ingat: !!ingat }); setSaya({ op: o.op, uid: o.uid, authAt: o.authAt, mustChange: o.mustChange }); return { ok: true }; }
    catch (e) { return { ok: false, code: e.code === "unavailable" ? "network-request-failed" : e.code }; }
  },
  async signOut() { try { await panggil("POST", "keluar", {}); } catch (e) {} setSaya(null); },
  async myOp() { await waitAuth(); return saya.op; },
  async acct(op) { const o = await panggil("GET", "akun/" + enc(op)); return o.ada ? { uid: o.uid, gen: o.gen, mustChange: o.mustChange, changedAt: o.changedAt } : null; },
  authAgeMs() { return saya && saya.authAt ? Date.now() - saya.authAt : Infinity; },
  // admin: buat/reset akun login operator (password sementara, wajib diganti saat login pertama)
  async setPassword(op, pw, mustChange) { return panggil("POST", "akun", { op, pw, mustChange: !!mustChange }); },
  // admin: perbarui nama & NIK yang bisa dipakai login akun ini
  async syncLogin(op, nama, nik, lama) { await panggil("POST", "kunci", { op, nama, nik, lama: lama || [] }); },
  // akun pertama (admin) saat aplikasi masih kosong
  async bootstrap(opId, opDoc, pw, keys) { await panggil("POST", "awal", { opId, opDoc: bersih(opDoc), pw, keys }); return { uid: opId }; },
  // pengguna: periksa password (dipakai untuk ganti password & tanda tangan)
  async reauth(pw) { if (!saya) return false; try { const o = await panggil("POST", "ulang", { pw }); if (o.ok) saya.authAt = Date.now(); return !!o.ok; } catch (e) { return false; } },
  async changeMyPassword(op, baru) { await panggil("POST", "ganti-password", { baru }); if (saya) saya.mustChange = false; },
};

window.GSAKUN = GSAKUN;
window.GSHOST = { use: async n => ({ db, assets, user: userCap, downloads })[n] || null };
})();
