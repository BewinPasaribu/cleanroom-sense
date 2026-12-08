/* CleanRoom Sense — mode demo: penyimpanan di browser (localStorage), tanpa server.
   Menyediakan window.GSHOST (db, assets, user, downloads) dengan antarmuka yang sama dengan penghubung server.
   Data contoh dimuat dari demo-seed.json saat pertama kali dibuka; tombol "Reset demo" mengembalikannya. */
(() => {
  const KEY = "crs-demo-db";
  let store = new Map();
  const persist = () => { try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(store))); } catch (e) {} };
  const ready = (async () => {
    let raw = null; try { raw = localStorage.getItem(KEY); } catch (e) {}
    if (raw) { try { store = new Map(Object.entries(JSON.parse(raw))); return; } catch (e) {} }
    try { const r = await fetch("demo-seed.json", { cache: "no-store" }); if (r.ok) store = new Map(Object.entries(await r.json())); } catch (e) {}
    persist();
  })();
  const clone = v => v === undefined ? undefined : JSON.parse(JSON.stringify(v));
  const parentOf = p => p.split("/").slice(0, -1).join("/"), idOf = p => p.split("/").pop();
  const subs = new Set(), locks = new Map();
  const snapDoc = path => ({ id: idOf(path), ref: { path }, exists: store.has(path), data: () => clone(store.get(path)) });
  const queryDocs = q => {
    let docs = [...store.keys()].filter(k => parentOf(k) === q.path).sort().map(snapDoc);
    for (const [f, op, v] of q.filters) docs = docs.filter(d => { const x = d.data()[f]; return op === "==" ? x === v : op === "in" ? v.includes(x) : op === "!=" ? x !== v : op === ">=" ? x >= v : op === "<=" ? x <= v : op === ">" ? x > v : op === "<" ? x < v : true; });
    if (q.lim != null) docs = docs.slice(0, q.lim);
    return { docs, size: docs.length, empty: !docs.length, forEach: fn => docs.forEach(fn) };
  };
  const fire = () => setTimeout(() => { for (const s of [...subs]) { try { s.cb(s.kind === "doc" ? snapDoc(s.path) : queryDocs(s)); } catch (e) { console.error(e); } } }, 0);
  const changed = () => { persist(); fire(); };
  const docRef = path => ({
    path, id: idOf(path),
    get: async () => { await ready; return snapDoc(path); },
    set: async (d, o) => { await ready; store.set(path, o && o.merge ? { ...(store.get(path) || {}), ...clone(d) } : clone(d)); changed(); },
    update: async d => { await ready; if (!store.has(path)) { const e = new Error("not found"); e.code = "not_found"; throw e; } store.set(path, { ...store.get(path), ...clone(d) }); changed(); },
    delete: async () => { await ready; store.delete(path); changed(); },
    onSnapshot: cb => { const s = { kind: "doc", path, cb }; subs.add(s); ready.then(() => cb(snapDoc(path))); return () => subs.delete(s); },
    acquire: async ({ holder, ttlMs }) => { const now = Date.now(), l = locks.get(path); if (l && l.until > now && l.holder !== holder) return { acquired: false }; locks.set(path, { holder, until: now + (ttlMs || 10000) }); return { acquired: true }; },
    release: async () => { locks.delete(path); },
  });
  const colRef = (path, filters = [], lim = null) => ({
    path, filters, lim,
    where: (f, op, v) => colRef(path, [...filters, [f, op, v]], lim),
    limit: n => colRef(path, filters, n),
    doc: id => docRef(path + "/" + (id || Math.random().toString(36).slice(2, 12))),
    add: async d => { const r = docRef(path + "/" + Math.random().toString(36).slice(2, 12)); await r.set(d); return r; },
    get: async () => { await ready; return queryDocs({ path, filters, lim }); },
    onSnapshot: cb => { const s = { kind: "col", path, filters, lim, cb }; subs.add(s); ready.then(() => cb(queryDocs(s))); return () => subs.delete(s); },
  });
  const db = { doc: docRef, collection: p => colRef(p) };
  const files = [];
  const assets = {
    upload: async (blob, o) => { const id = "a" + Math.random().toString(36).slice(2, 10); files.push({ id, size: blob.size, type: (o && o.type) || blob.type }); return { id }; },
    list: async () => ({ items: files, usage: { bytes: files.reduce((a, b) => a + b.size, 0), files: files.length, maxBytes: 1 << 30, maxFiles: 10000 } }),
  };
  const downloads = {
    save: async ({ filename, data }) => {
      const blob = data instanceof Blob ? data : new Blob([String(data)], { type: /\.csv$/i.test(filename) ? "text/csv;charset=utf-8" : "text/plain;charset=utf-8" });
      const url = URL.createObjectURL(blob), a = document.createElement("a");
      a.href = url; a.download = filename; a.rel = "noopener"; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60000); return { ok: true };
    },
  };
  const user = { id: async () => "demo", canEdit: async () => true, profiles: async () => ({}) };
  window.GSHOST = { use: async n => ({ db, assets, user, downloads })[n] || null };
  window.GS_AI = { base: "ai/" }; // mesin baca berjalan di browser (berkas model di folder ai/)
  window.CRS_DEMO_RESET = () => { try { localStorage.removeItem(KEY); } catch (e) {} location.reload(); };
  // pita penanda mode demo
  document.addEventListener("DOMContentLoaded", () => {
    const b = document.createElement("div");
    b.setAttribute("role", "note");
    b.style.cssText = "position:fixed;left:50%;bottom:calc(10px + env(safe-area-inset-bottom,0px));transform:translateX(-50%);z-index:99999;background:#0E1B33;color:#fff;font:600 12px/1.3 system-ui,sans-serif;padding:7px 12px;border-radius:999px;box-shadow:0 4px 14px rgba(0,0,0,.25);display:flex;gap:10px;align-items:center;max-width:calc(100vw - 24px)";
    b.setAttribute("translate", "no");
    const T = { id: ['Mode demo · masuk dengan <b>Admin Demo</b> / <b>demo1234</b> · data hanya di browser Anda', 'Tutup'], en: ['Demo mode · sign in with <b>Admin Demo</b> / <b>demo1234</b> · data stays in your browser', 'Close'] };
    b.innerHTML = '<span></span><button type="button" style="all:unset;cursor:pointer;color:#F4BF3F;font-weight:700">Reset</button><button type="button" style="all:unset;cursor:pointer;opacity:.7">✕</button>';
    const [tx, rs, x] = b.children; rs.onclick = () => window.CRS_DEMO_RESET(); x.onclick = () => b.remove();
    const paint = () => { const t = T[(window.GSI18N && GSI18N.lang) === "en" ? "en" : "id"]; tx.innerHTML = t[0]; x.setAttribute("aria-label", t[1]); };
    paint(); window.addEventListener("gs-lang", paint);
    document.body.appendChild(b);
  });
})();

// Demo: tampilkan dan isikan akun demo di layar masuk
(function () {
  const NAMA = "Admin Demo", PW = "demo1234";
  function isi() {
    const n = document.getElementById("lg-name"), p = document.getElementById("lg-pw");
    if (!n || !p || !n.offsetParent) return;
    if (!document.getElementById("crs-demo-akun")) {
      const d = document.createElement("div");
      d.id = "crs-demo-akun";
      d.style.cssText = "margin:0 0 12px;padding:10px 12px;border-radius:10px;background:rgba(244,191,63,.14);border:1px solid rgba(244,191,63,.5);font-size:13px;line-height:1.45";
      d.innerHTML = 'Akun demo · Demo account<br>Nama: <b>' + NAMA + '</b> &nbsp; Password: <b>' + PW + '</b>';
      n.closest("label, .field, div").parentNode.insertBefore(d, n.closest("label, .field, div"));
    }
    if (!n.dataset.crsIsi && !n.value) { n.value = NAMA; p.value = PW; n.dataset.crsIsi = "1";
      n.dispatchEvent(new Event("input", { bubbles: true })); p.dispatchEvent(new Event("input", { bubbles: true })); }
  }
  setInterval(isi, 700);
})();
