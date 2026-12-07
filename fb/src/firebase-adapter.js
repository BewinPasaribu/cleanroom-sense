/* CleanRoom Sense — penghubung aplikasi ke Firebase (Authentication, Firestore, Storage).
   Dimuat setelah js/firebase-config.js dan vendor/firebase-sdk.js, sebelum skrip aplikasi (js/app/...). */
(() => {
const { initializeApp, getAuth, setPersistence, browserLocalPersistence, browserSessionPersistence, inMemoryPersistence, signInWithEmailAndPassword, signOut, onAuthStateChanged, createUserWithEmailAndPassword, updatePassword, reauthenticateWithCredential, EmailAuthProvider, connectAuthEmulator, initializeFirestore, doc, getDoc, setDoc, updateDoc, deleteDoc, onSnapshot, collection, query, where, limit, getDocs, arrayUnion, increment, writeBatch, connectFirestoreEmulator, getStorage, sref, uploadBytes, getDownloadURL, connectStorageEmulator } = window.FirebaseSDK;
const CONFIG = window.GS_FB_CONFIG; // dari js/firebase-config.js
const EMU = window.GS_FB_EMU || null; // { host, auth, firestore, storage } hanya untuk pengujian lokal
const MAIL = "@proyek-firebase-anda.app"; // alamat login internal (tidak pernah dikirimi email)

const app = initializeApp(CONFIG);
const auth = getAuth(app);
const fs = initializeFirestore(app, { ignoreUndefinedProperties: true });
// tempat foto: "storage" (Firebase Storage, perlu paket Blaze) atau "firestore" (disimpan di database, cukup paket gratis Spark)
const FOTO = window.GS_FB_FOTO === "storage" ? "storage" : "firestore";
let storage = null;
if (FOTO === "storage") { try { storage = getStorage(app); } catch (e) { storage = null; } }
if (EMU) {
  connectAuthEmulator(auth, `http://${EMU.host}:${EMU.auth}`, { disableWarnings: true });
  connectFirestoreEmulator(fs, EMU.host, EMU.firestore);
  if (storage && EMU.storage) connectStorageEmulator(storage, EMU.host, EMU.storage);
}

/* ---------- Firestore tidak menerima array di dalam array: dibungkus otomatis ---------- */
const NA = "__na";
function enc(v) {
  if (Array.isArray(v)) return v.map(x => Array.isArray(x) ? { [NA]: enc(x) } : enc(x));
  if (v && typeof v === "object") { const o = {}; for (const k of Object.keys(v)) if (v[k] !== undefined) o[k] = enc(v[k]); return o; }
  return v;
}
function dec(v) {
  if (Array.isArray(v)) return v.map(dec);
  if (v && typeof v === "object") {
    const ks = Object.keys(v); if (ks.length === 1 && ks[0] === NA && Array.isArray(v[NA])) return dec(v[NA]);
    if (typeof v.toDate === "function" && typeof v.seconds === "number") return v.toDate().toISOString();
    const o = {}; for (const k of ks) o[k] = dec(v[k]); return o;
  }
  return v;
}
const clean = d => enc(JSON.parse(JSON.stringify(d)));

/* ---------- sesi: koleksi yang boleh dibaca sebelum login ---------- */
const PUBLIC = /^(logins|meta)\//;
let user = null, authKnown = false;
const authWaiters = new Set();
const waitAuth = () => user ? Promise.resolve(user) : new Promise(r => authWaiters.add(r));
const subs = new Set(); // langganan yang menunggu login

function attach(s) { if (s.off) return; s.off = s.open(); }
function detach(s) { if (s.off) { try { s.off(); } catch (e) {} s.off = null; } }
onAuthStateChanged(auth, u => {
  const changed = (u && u.uid) !== (user && user.uid);
  user = u || null; authKnown = true;
  if (user) { for (const r of [...authWaiters]) { authWaiters.delete(r); r(user); } }
  if (changed) for (const s of subs) { detach(s); if (user) attach(s); }
  readyRes();
});
let readyRes; const ready = new Promise(r => readyRes = r);

const errOf = e => { const x = new Error(e && e.message || String(e)); x.code = (e && e.code || "").replace(/^(firestore|storage|auth)\//, ""); return x; };
const snapDoc = (path, sn) => ({ id: sn.id, ref: { path }, exists: sn.exists(), data: () => sn.exists() ? dec(sn.data()) : undefined });
const snapCol = qs => { const docs = qs.docs.map(d => snapDoc(d.ref.path, d)); return { docs, size: docs.length, empty: !docs.length, forEach: fn => docs.forEach(fn) }; };
const gate = path => PUBLIC.test(path) ? Promise.resolve() : waitAuth();

function listen(path, open) {
  if (PUBLIC.test(path)) return open();
  const s = { open, off: null }; subs.add(s); if (user) attach(s);
  return () => { detach(s); subs.delete(s); };
}

function docRef(path) {
  const r = () => doc(fs, path);
  return {
    path, id: path.split("/").pop(),
    get: async () => { await gate(path); try { return snapDoc(path, await getDoc(r())); } catch (e) { throw errOf(e); } },
    set: async (d, o) => { await gate(path); try { await setDoc(r(), clean(d), o && o.merge ? { merge: true } : {}); } catch (e) { throw errOf(e); } },
    update: async d => { await gate(path); try { await updateDoc(r(), clean(d)); } catch (e) { throw errOf(e); } },
    delete: async () => { await gate(path); try { await deleteDoc(r()); } catch (e) { throw errOf(e); } },
    onSnapshot: (cb, err) => listen(path, () => onSnapshot(r(), sn => cb(snapDoc(path, sn)), e => err && err(errOf(e)))),
    // tambah satu item ke akhir array secara atomik (catatan hanya boleh bertambah, tidak diubah)
    append: async (field, item, base) => { await gate(path); try { await setDoc(r(), { ...clean(base || {}), [field]: arrayUnion(clean(item)) }, { merge: true }); } catch (e) { throw errOf(e); } },
    acquire: async () => ({ acquired: true }),
    release: async () => {},
  };
}
function colRef(path, filters = [], lim = null) {
  const q = () => { let c = collection(fs, path); const cs = filters.map(([f, op, v]) => where(f, op, v)); if (lim != null) cs.push(limit(lim)); return cs.length ? query(c, ...cs) : c; };
  return {
    path,
    where: (f, op, v) => colRef(path, [...filters, [f, op, v]], lim),
    limit: n => colRef(path, filters, n),
    doc: id => docRef(path + "/" + (id || Math.random().toString(36).slice(2, 12))),
    add: async d => { const x = docRef(path + "/" + Math.random().toString(36).slice(2, 14)); await x.set(d); return x; },
    get: async () => { await gate(path + "/x"); try { return snapCol(await getDocs(q())); } catch (e) { throw errOf(e); } },
    onSnapshot: (cb, err) => listen(path + "/x", () => onSnapshot(q(), qs => cb(snapCol(qs)), e => err && err(errOf(e)))),
  };
}
const db = { doc: docRef, collection: p => colRef(p), fb: true };

/* ---------- foto: Firebase Storage ---------- */
const assets = {
  upload: async (blob, o) => {
    await waitAuth();
    if (FOTO === "firestore") { // foto yang sudah dikompres (±40 KB) disimpan sebagai dokumen database
      if ((blob.size || 0) > 700 * 1024) { const e = new Error("foto terlalu besar"); e.code = "invalid_argument"; throw e; }
      const b64 = await new Promise((res, rej) => { const fr = new FileReader(); fr.onload = () => res(String(fr.result).split(",")[1] || ""); fr.onerror = rej; fr.readAsDataURL(blob); });
      const d = new Date(), id = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, "0")}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
      await setDoc(doc(fs, "foto/" + id), { b64, type: (o && o.type) || blob.type || "image/jpeg", size: blob.size || 0, at: d.toISOString(), by: user.uid });
      try { await setDoc(doc(fs, "stats/storage"), { bytes: increment(blob.size || 0), files: increment(1) }, { merge: true }); } catch (e) {}
      return { id: "foto/" + id };
    }
    if (!storage) { const e = new Error("storage tidak aktif"); e.code = "unavailable"; throw e; }
    const ext = /png/.test((o && o.type) || blob.type) ? "png" : "jpg", d = new Date();
    const path = `foto/${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}/${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}.${ext}`;
    await uploadBytes(sref(storage, path), blob, { contentType: (o && o.type) || blob.type || "image/jpeg", customMetadata: { by: user.uid } });
    try { await setDoc(doc(fs, "stats/storage"), { bytes: increment(blob.size || 0), files: increment(1) }, { merge: true }); } catch (e) {}
    return { id: path };
  },
  list: async () => {
    await waitAuth(); let u = { bytes: 0, files: 0 };
    try { const sn = await getDoc(doc(fs, "stats/storage")); if (sn.exists()) u = sn.data(); } catch (e) {}
    return { items: [], usage: { bytes: u.bytes || 0, files: u.files || 0, maxBytes: (FOTO === "firestore" ? 0.75 : 5) * 1024 ** 3, maxFiles: 1e6 } };
  },
};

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
  id: async () => { await ready; return user ? user.uid : "tamu"; },
  canEdit: async () => { await ready; if (adminNow != null) return adminNow; try { return !(await getDoc(doc(fs, "meta/boot"))).exists(); } catch (e) { return false; } },
  profiles: async () => ({}),
};

async function sha(s) { const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)); return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, "0")).join(""); }
const loginHash = key => sha("proyek-firebase-anda|" + key);
const mailFor = (opId, gen) => `${String(opId).toLowerCase()}.${gen}${MAIL}`;
const newGen = () => Date.now().toString(36);

// akun Auth baru dibuat lewat aplikasi kedua agar admin yang sedang login tidak ikut keluar
let maker = null;
async function makeAuthUser(email, pw) {
  if (!maker) {
    const a2 = initializeApp(CONFIG, "gsense-maker"); const au = getAuth(a2);
    if (EMU) connectAuthEmulator(au, `http://${EMU.host}:${EMU.auth}`, { disableWarnings: true });
    await setPersistence(au, inMemoryPersistence); maker = au;
  }
  const c = await createUserWithEmailAndPassword(maker, email, pw); const uid = c.user.uid; await signOut(maker); return uid;
}

// foto bukti untuk ditampilkan (Riwayat): dokumen "foto/<id>" di database (paket gratis) atau berkas Storage
const photoCache = new Map();
async function photoUrl(id) {
  id = String(id || ""); if (!id) return null; if (photoCache.has(id)) return photoCache.get(id);
  await waitAuth(); let url = null;
  try {
    if (/^foto\/[A-Za-z0-9_-]+$/.test(id)) { const sn = await getDoc(doc(fs, id)); if (sn.exists()) { const d = sn.data(), t = /^image\/(jpeg|png|webp)$/.test(d.type || "") ? d.type : "image/jpeg";
        if (typeof d.b64 === "string" && /^[A-Za-z0-9+/=]+$/.test(d.b64)) url = `data:${t};base64,${d.b64}`; } }
    else if (storage && /^foto\/\d{4}-\d{2}\/[A-Za-z0-9_.-]+$/.test(id)) url = await getDownloadURL(sref(storage, id));
  } catch (e) { url = null; }
  if (photoCache.size > 300) photoCache.delete(photoCache.keys().next().value);
  photoCache.set(id, url); return url;
}
const GSFB = {
  photoUrl,
  ready, auth, fs,
  get uid() { return user ? user.uid : null; },
  setAdmin(v) { adminNow = v == null ? null : !!v; },
  async hasAccounts() { try { return (await getDoc(doc(fs, "meta/boot"))).exists(); } catch (e) { return true; } },
  // kunci login: ["n:<nama>", "k:<NIK>"] -> { op, email }
  async resolve(keys) {
    for (const k of keys) { if (!k || /^[nk]:$/.test(k)) continue; try { const sn = await getDoc(doc(fs, "logins/" + await loginHash(k))); if (sn.exists()) return sn.data(); } catch (e) {} }
    return null;
  },
  async signIn(email, pw, remember) {
    try { await setPersistence(auth, remember ? browserLocalPersistence : browserSessionPersistence); await signInWithEmailAndPassword(auth, email, pw); return { ok: true }; }
    catch (e) { return { ok: false, code: String(e && e.code || "").replace(/^auth\//, "") }; }
  },
  async signOut() { try { await signOut(auth); } catch (e) {} },
  async myOp() { await waitAuth(); const sn = await getDoc(doc(fs, "uids/" + user.uid)); return sn.exists() ? sn.data().op : null; },
  async acct(opId) { const sn = await getDoc(doc(fs, "acct/" + opId)); return sn.exists() ? sn.data() : null; },
  authAgeMs() { try { const t = user && user.metadata && Date.parse(user.metadata.lastSignInTime); return t ? Date.now() - t : Infinity; } catch (e) { return Infinity; } },
  // admin: buat/reset akun login operator (password sementara, wajib diganti saat login pertama)
  async setPassword(opId, pw, mustChange) {
    const gen = newGen(), email = mailFor(opId, gen), uid = await makeAuthUser(email, pw);
    const b = writeBatch(fs);
    b.set(doc(fs, "uids/" + uid), { op: opId, at: new Date().toISOString() });
    b.set(doc(fs, "acct/" + opId), { uid, email, gen, mustChange: !!mustChange, changedAt: new Date().toISOString() });
    await b.commit(); return { uid, email };
  },
  // admin: perbarui kunci login (nama & NIK) yang menunjuk ke akun ini
  async syncLogin(opId, name, nik, oldKeys) {
    const a = await GSFB.acct(opId); if (!a) return;
    const b = writeBatch(fs);
    for (const k of oldKeys || []) if (k && !/^[nk]:$/.test(k)) b.delete(doc(fs, "logins/" + await loginHash(k)));
    for (const k of [name, nik]) if (k && !/^[nk]:$/.test(k)) b.set(doc(fs, "logins/" + await loginHash(k)), { op: opId, email: a.email });
    await b.commit();
  },
  // akun pertama (admin) saat aplikasi masih kosong
  async bootstrap(opId, opDoc, pw, keys) {
    const gen = newGen(), email = mailFor(opId, gen);
    await setPersistence(auth, browserSessionPersistence);
    const c = await createUserWithEmailAndPassword(auth, email, pw), uid = c.user.uid;
    const b = writeBatch(fs), now = new Date().toISOString();
    b.set(doc(fs, "operators/" + opId), clean(opDoc));
    b.set(doc(fs, "uids/" + uid), { op: opId, at: now });
    b.set(doc(fs, "acct/" + opId), { uid, email, gen, mustChange: false, changedAt: now });
    for (const k of keys) if (k && !/^[nk]:$/.test(k)) b.set(doc(fs, "logins/" + await loginHash(k)), { op: opId, email });
    b.set(doc(fs, "meta/boot"), { at: now, by: opId });
    await b.commit(); await signOut(auth); return { uid, email };
  },
  // pengguna: periksa password (dipakai untuk ganti password & tanda tangan)
  async reauth(pw) {
    if (!user) return false;
    try { await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, pw)); await user.getIdToken(true); return true; } catch (e) { return false; }
  },
  async changeMyPassword(opId, newPw) {
    await updatePassword(user, newPw);
    await updateDoc(doc(fs, "acct/" + opId), { mustChange: false, changedAt: new Date().toISOString() });
  },
};

window.GSFB = GSFB;
const noStore = false;
window.GSHOST = { use: async n => ({ db, assets: noStore ? null : assets, user: userCap, downloads })[n] || null };
})();
