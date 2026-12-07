// Alat bantu uji validasi CleanRoom Sense (Playwright + simulasi penyimpanan)
const { chromium } = require('playwright'); const path = require('path'); const fs = require('fs');
const APP = process.env.APP || path.join(__dirname, '..', 'proyek', 'public'); // folder situs yang diuji
const NM = path.join(__dirname, 'node_modules');
const LIBS = { 'exceljs@4.4.0/dist/exceljs.min.js': 'exceljs/dist/exceljs.min.js', 'pdfjs-dist@3.11.174/build/pdf.min.js': 'pdfjs-dist/build/pdf.min.js', 'pdfjs-dist@3.11.174/build/pdf.worker.min.js': 'pdfjs-dist/build/pdf.worker.min.js', 'pdf-lib@1.17.1/dist/pdf-lib.min.js': 'pdf-lib/dist/pdf-lib.min.js' };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const R = { ok: 0, bad: 0, rows: [] };
function T(id, name, cond, info) { const pass = !!cond; pass ? R.ok++ : R.bad++; R.rows.push({ id, name, pass, info: info || '' }); console.log(`${pass ? 'LULUS' : 'GAGAL'}  ${id}  ${name}${info ? '  — ' + info : ''}`); return pass; }
// Aplikasi disajikan lewat http lokal (bukan file://): di file:// Chromium kadang mengosongkan localStorage saat muat ulang, sehingga uji gagal acak.
let SRV = null;
// APP boleh berupa satu berkas .html atau folder situs (public/). Untuk folder situs, skrip penghubung ke server diganti berkas kosong
// sehingga aplikasi berjalan dengan penyimpanan tiruan (mock.js) dan uji tidak menyentuh database sungguhan.
const SITE = !/^https?:/.test(APP) && fs.existsSync(APP) && fs.statSync(APP).isDirectory();
const STUB = /^\/js\/penghubung-server\.js$/;
const TY = { html: 'text/html; charset=utf-8', js: 'text/javascript', wasm: 'application/wasm', css: 'text/css', txt: 'text/plain', svg: 'image/svg+xml', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', pdf: 'application/pdf', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };
// menjawab satu permintaan berkas aplikasi (dipakai juga oleh t_jam.js yang butuh header Date sendiri)
function handle(q, r, extra) { const dir = SITE ? APP : path.dirname(APP); let f = decodeURIComponent(q.url.split('?')[0]); if (f === '/') f = SITE ? '/index.html' : '/' + path.basename(APP);
  const head = t => ({ 'Content-Type': t, 'Cache-Control': 'no-cache', ...(extra || {}) });
  if (SITE && STUB.test(f)) { r.writeHead(200, head('text/javascript')); return r.end('/* dikosongkan untuk uji */'); }
  const fp = f.startsWith('/ai/') && process.env.AI_DIR ? path.join(process.env.AI_DIR, f.slice(4)) : path.join(dir, f);
  fs.readFile(fp, (e, d) => { if (e) { r.writeHead(404, extra || {}); return r.end(); } r.writeHead(200, head(TY[fp.split('.').pop()] || 'application/octet-stream')); r.end(q.method === 'HEAD' ? undefined : d); }); }
function serve() { if (SRV || /^https?:/.test(APP)) return Promise.resolve(); const http = require('http');
  return new Promise(ok => { const s = http.createServer((q, r) => handle(q, r)); s.listen(0, '127.0.0.1', () => { SRV = 'http://127.0.0.1:' + s.address().port + '/'; s.unref(); ok(); }); }); }
async function browser(args) { await serve(); return chromium.launch(args ? { args } : {}); }
async function page(b, opt = {}) {
  const ctx = opt.ctx || await b.newContext({ viewport: opt.viewport || { width: 1280, height: 860 }, acceptDownloads: true });
  const p = await ctx.newPage(); p.errs = [];
  p.on('pageerror', e => p.errs.push(e.message));
  await ctx.route('**/*', route => { const u = route.request().url();
    if (u.includes('cdn.jsdelivr.net/npm/')) { const k = Object.keys(LIBS).find(k => u.includes(k)); if (k) return route.fulfill({ path: path.join(NM, LIBS[k]), contentType: 'application/javascript' }); return route.abort(); }
    if (u.includes('fonts.googleapis') || u.includes('fonts.gstatic')) return route.abort();
    return route.continue(); });
  if (!opt.ctx) { await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: false }; }); }
  await serve(); await p.goto(/^https?:/.test(APP) ? APP : SRV); await sleep(1200); return p;
}
const ev = (p, fn, a) => p.evaluate(fn, a);
async function setupFirst(p, name, pw) { await p.fill('#su-name', name); await p.fill('#su-pw', pw); await p.click('#su-go'); await sleep(1500); }
async function login(p, id, pw) { if (!(await p.isVisible('#lg-name'))) { await sleep(3000); if (!(await p.isVisible('#lg-name'))) { await p.screenshot({ path: path.join(__dirname, 'shots', 'login_hidden.png') }); fs.writeFileSync(path.join(__dirname, 'out', 'login_hidden.json'), JSON.stringify(await ev(p, () => ({ op: !!(window.__gs && __gs.S.op), tab: document.body.dataset.tab, login: document.querySelector('#login') && { hidden: document.querySelector('#login').hidden, cls: document.querySelector('#login').className, html: document.querySelector('#login').innerText.slice(0, 400) }, wrapHidden: document.querySelector('.wrap') && document.querySelector('.wrap').hidden, dlg: [...document.querySelectorAll('dialog[open]')].map(d => d.id) })))); } } await p.fill('#lg-name', id); await p.fill('#lg-pw', pw); await p.click('#lg-go'); await sleep(1800); return ev(p, () => !!(window.__gs && window.__gs.S.op)); }
async function logout(p) { await ev(p, () => { const b = document.querySelector('#mnavOut') || document.querySelector('#outBtn'); b && b.click(); }); await sleep(600); }
const go = (p, v) => ev(p, v => { const x = document.createElement('button'); x.dataset.go = v; document.body.appendChild(x); x.click(); x.remove(); }, v);
const store = (p, prefix) => ev(p, pre => Object.fromEntries([...window.__db._store.entries()].filter(([k]) => !pre || k.startsWith(pre))), prefix);
const put = (p, k, v) => ev(p, ([k, v]) => window.__db.doc(k).set(v), [k, v]);
function report(title) { console.log(`\n== ${title}: ${R.ok} lulus, ${R.bad} gagal`); fs.writeFileSync(path.join(__dirname, 'out', (process.env.TAG || title).replace(/\W+/g, '_') + '.json'), JSON.stringify(R.rows, null, 1)); }
fs.mkdirSync(path.join(__dirname, 'out'), { recursive: true }); fs.mkdirSync(path.join(__dirname, 'shots'), { recursive: true });
module.exports = { browser, page, ev, setupFirst, login, logout, go, store, put, T, R, report, sleep, APP, handle };
