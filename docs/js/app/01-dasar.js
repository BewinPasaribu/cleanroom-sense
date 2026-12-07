/* CleanRoom Sense — fungsi bantu umum & status aplikasi
   Bagian 1 dari 16 skrip aplikasi; urutan pemuatan diatur di index.html. */
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const pad = n => String(n).padStart(2, "0");
const isoLocal = d => `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
const today = () => isoLocal(new Date()).slice(0, 10);
const fmtTime = s => { if (!s) return "–"; const [d, t] = s.split("T"); const [y, m, dd] = d.split("-"); return `${dd}/${m}/${y} ${(t || "").slice(0, 8)}`; };
const hhmm = s => s ? s.slice(11, 16) : "";
const num = v => (v === "" || v === null || v === undefined || isNaN(Number(v))) ? null : Number(v);
const str = s => { if (s == null) return ""; if (typeof s !== "object") return String(s); try { return String(s); } catch (e) { return ""; } }; // objek dari penyimpanan yang tidak bisa diubah ke teks tidak membuat tampilan macet
const esc = s => str(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid8 = () => Math.random().toString(36).slice(2, 10);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const clone = o => JSON.parse(JSON.stringify(o));
const TAU = Math.PI * 2;
const tzName = () => { const o = -new Date().getTimezoneOffset() / 60; return o === 7 ? "WIB" : o === 8 ? "WITA" : o === 9 ? "WIT" : "GMT" + (o >= 0 ? "+" : "") + o; };
const confWord = c => c == null ? "" : c >= 0.7 ? "tinggi" : c >= 0.4 ? "sedang" : "rendah";
const MLBL = { otomatis: "Terbaca otomatis", disesuaikan: "Disesuaikan operator", manual: "Diisi manual" };
const TOL_MIN = 15, DUP_MIN = 30;
const DEF_THERMO = { id: "_default", name: "Bawaan (belum dikalibrasi)", boxes: { suhu: { x: .392, y: .347, w: .275, h: .0625, dec: 1 }, rh: { x: .533, y: .494, w: .129, h: .059, dec: 0 } }, slant: 0 };

const S = {
  db: null, assets: null, user: null, downloads: null, uid: null, myName: "", canEdit: true,
  rooms: [], devices: { thermo: [], gauge: [] }, cur: {}, hist: {}, unsubHist: null, filter: "all", models: {}, training: false,
  roomId: null, photos: { thermo: null, gOpen: null, gClosed: null }, vals: { suhu: null, rh: null, dpOpen: null, dpClosed: null }, editingRoom: null
};
function toast(m) { const t = $("#toast"); t.textContent = m; t.classList.add("show"); clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.remove("show"), 2800); }

/* ---- pembersih data dari database: angka tetap angka, status hanya nilai yang dikenal, gambar hanya base64 ---- */
const B64RE = /^[A-Za-z0-9+/=]+$/, b64ok = v => typeof v === "string" && v.length > 8 && B64RE.test(v) ? v : null;
const ST_OK = ["ok", "alert", "action", "libur", "oos"], LV_OK = ["ok", "alert", "action", "oos"];
const numOrNull = v => typeof v === "number" && isFinite(v) ? v : null;
function cleanEntry(e) {
  if (!e || typeof e !== "object" || Array.isArray(e)) return null; const o = { ...e };
  if (o.type !== "libur") o.type = "catat"; if (o.status != null && !ST_OK.includes(o.status)) o.status = "alert";
  for (const k of ["suhu", "rh", "dpOpen", "dpClosed", "dp"]) if (k in o && o[k] != null) o[k] = numOrNull(o[k]);
  if (o.lv && typeof o.lv === "object") { const l = {}; for (const [k, v] of Object.entries(o.lv)) if (/^[A-Za-z]+$/.test(k)) l[k] = LV_OK.includes(v) ? v : "alert"; o.lv = l; } else delete o.lv;
  for (const k of ["id", "roomId", "operatorId", "waktu", "dibuat", "operatorName", "roomName", "noRuang", "catatan", "waktuBuka", "waktuTutup"]) if (o[k] != null) o[k] = typeof o[k] === "object" ? "" : String(o[k]);
  if (o.flags != null && !(Array.isArray(o.flags) && o.flags.every(f => typeof f === "string"))) o.flags = [];
  for (const k of ["baca", "jam", "fotoKB", "oosInfo"]) if (o[k] != null && (typeof o[k] !== "object" || Array.isArray(o[k]))) delete o[k];
  if (o.oos != null && !(Array.isArray(o.oos) && o.oos.every(f => typeof f === "string"))) delete o.oos;
  if (o.foto && typeof o.foto === "object") { const f = {}; for (const [k, v] of Object.entries(o.foto)) if (/^[A-Za-z]+$/.test(k) && typeof v === "string" && /^[\w\-./]+$/.test(v)) f[k] = v; o.foto = f; } else delete o.foto;
  return o;
}
function cleanOp(o) { if (!o || typeof o !== "object" || Array.isArray(o)) return null; const x = { ...o };
  x.name = String(o.name ?? "").slice(0, 120); x.empNo = o.empNo == null ? "" : String(typeof o.empNo === "object" ? "" : o.empNo).slice(0, 40);
  if (o.role != null && !["operator", "spv", "head"].includes(o.role)) x.role = "operator"; if (o.active != null) x.active = o.active !== false && o.active !== "false";
  if (o.dkey != null && !(typeof o.dkey === "string" && /^[a-z0-9]{1,12}$/.test(o.dkey))) delete x.dkey; if (o.div != null && typeof o.div !== "string") delete x.div;
  x.admin = o.admin === true; if (o.super != null) x.super = o.super === true; x.parafV = Number.isInteger(o.parafV) && o.parafV > 0 ? o.parafV : 0; if (o.thumb != null && !b64ok(o.thumb)) delete x.thumb; return x; }
const cleanRec = d => d && Array.isArray(d.entries) ? { ...d, entries: d.entries.map(cleanEntry).filter(Boolean) } : d;
function cleanModel(m) { if (!m || typeof m !== "object") return null; const o = {};
  for (const [k, v] of Object.entries(m)) { if (typeof v === "number") o[k] = isFinite(v) ? v : null; else if (typeof v === "boolean") o[k] = v; else if (Array.isArray(v)) o[k] = v;
    else if (typeof v === "string" && ((k === "kind" || k === "feat" || k === "ch" || k === "room" || k === "dept") ? /^[\w-]{1,40}$/.test(v) : k === "trainedAt" ? /^[\dT:.\-+Z]{10,40}$/.test(v) : false)) o[k] = v; }
  return o; }
