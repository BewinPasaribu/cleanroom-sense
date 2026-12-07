// Simulasi penyimpanan (db, user, assets, downloads) untuk uji validasi CleanRoom Sense.
(() => {
  window.GS_TEST = true;
  const KEY = "__mockdb";
  let store;
  try { store = new Map(Object.entries(JSON.parse(localStorage.getItem(KEY) || "{}"))); } catch (e) { store = new Map(); }
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(store))); } catch (e) {} };
  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const parentOf = p => p.split("/").slice(0, -1).join("/");
  const idOf = p => p.split("/").pop();
  const isAdmin = () => { try { return localStorage.getItem("__mockAdmin") !== "0"; } catch (e) { return true; } };
  const RULED = ["config", "operators", "parafs"];
  const guard = path => { if (!isAdmin() && RULED.includes(path.split("/")[0])) { const e = new Error("permission denied"); e.code = "invalid_argument"; throw e; } };
  const writes = window.__writes = [];
  const subs = new Set(), locks = new Map();
  const snapDoc = path => ({ id: idOf(path), ref: { path }, exists: store.has(path), data: () => clone(store.get(path)) });
  const queryDocs = q => {
    let docs = [...store.keys()].filter(k => parentOf(k) === q.path).sort().map(snapDoc);
    for (const [f, op, v] of q.filters) docs = docs.filter(d => { const x = d.data()[f]; return op === "==" ? x === v : op === "in" ? v.includes(x) : op === "!=" ? x !== v : op === ">=" ? x >= v : op === "<=" ? x <= v : op === ">" ? x > v : op === "<" ? x < v : true; });
    if (q.lim != null) docs = docs.slice(0, q.lim);
    return { docs, size: docs.length, empty: !docs.length, forEach: fn => docs.forEach(fn) };
  };
  const fire = () => setTimeout(() => { for (const s of [...subs]) { try { s.cb(s.kind === "doc" ? snapDoc(s.path) : queryDocs(s)); } catch (e) { console.error(e); } } }, 0);
  const changed = (op, path) => { writes.push({ op, path, t: Date.now() }); persist(); fire(); };
  const docRef = path => ({
    path, id: idOf(path),
    get: async () => snapDoc(path),
    set: async (d, o) => { guard(path); store.set(path, o && o.merge ? { ...(store.get(path) || {}), ...clone(d) } : clone(d)); changed("set", path); },
    update: async d => { guard(path); if (!store.has(path)) { const e = new Error("not found"); e.code = "not_found"; throw e; } store.set(path, { ...store.get(path), ...clone(d) }); changed("update", path); },
    delete: async () => { guard(path); store.delete(path); changed("delete", path); },
    onSnapshot: (cb, err) => { const s = { kind: "doc", path, cb }; subs.add(s); setTimeout(() => cb(snapDoc(path)), 0); return () => subs.delete(s); },
    acquire: async ({ holder, ttlMs }) => { const now = Date.now(), l = locks.get(path); if (l && l.until > now && l.holder !== holder) return { acquired: false }; locks.set(path, { holder, until: now + (ttlMs || 10000) }); return { acquired: true }; },
    release: async () => { locks.delete(path); },
  });
  const colRef = (path, filters = [], lim = null) => ({
    path, filters, lim,
    where: (f, op, v) => colRef(path, [...filters, [f, op, v]], lim),
    limit: n => colRef(path, filters, n),
    doc: id => docRef(path + "/" + (id || Math.random().toString(36).slice(2, 12))),
    add: async d => { const r = docRef(path + "/" + Math.random().toString(36).slice(2, 12)); await r.set(d); return r; },
    get: async () => queryDocs({ path, filters, lim }),
    onSnapshot: (cb, err) => { const s = { kind: "col", path, filters, lim, cb }; subs.add(s); setTimeout(() => cb(queryDocs(s)), 0); return () => subs.delete(s); },
  });
  const db = { doc: docRef, collection: p => colRef(p) };
  db._store = store; db._reset = () => { store.clear(); persist(); };
  window.__db = db;
  const assetsStore = window.__assets = [];
  const assets = {
    upload: async (blob, o) => { const id = "a" + Math.random().toString(36).slice(2, 10); assetsStore.push({ id, size: blob.size, type: (o && o.type) || blob.type }); return { id }; },
    list: async () => ({ items: assetsStore, usage: { bytes: assetsStore.reduce((a, b) => a + b.size, 0), files: assetsStore.length, maxBytes: 1 << 30, maxFiles: 10000 } }),
  };
  const dls = window.__downloads = [];
  const downloads = {
    save: async ({ filename, data }) => { let b64 = null, size = 0;
      if (data instanceof Blob) { const ab = await data.arrayBuffer(); size = ab.byteLength; let s = ""; const u = new Uint8Array(ab); for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode.apply(null, u.subarray(i, i + 8192)); b64 = btoa(s); }
      else { size = String(data).length; b64 = btoa(unescape(encodeURIComponent(String(data)))); }
      dls.push({ filename, size, b64 }); return { ok: true }; },
  };
  const user = { id: async () => "u-pemilik", canEdit: async () => isAdmin(), profiles: async () => ({}) };
  const caps = { db, assets, user, downloads };
  window.GSHOST = { use: async n => caps[n] || null };
})();
