// Uji saklar bahasa Indonesia / English: tampilan berganti, data & formulir resmi tetap bahasa Indonesia.
const H = require('./h.js'), { T, ev, sleep } = H, path = require('path'), fs = require('fs'), seed = require('./seed.js');
const IDW = /\b(yang|dan|di|ke|dari|untuk|belum|sudah|tidak|ada|ini|dengan|pada|akan|bisa|harus|atau|agar|saat|oleh|ruangan|catatan|foto|alat|suhu|tekanan|pintu|paraf|bulan|tahun|simpan|hapus|ubah|tambah|pilih|unduh|masuk|keluar|batal|ganti|kalibrasi|terbaca|menunggu|semua|tanpa|gagal|periksa|nilai|pukul|tampilkan|cari|akun|peran|divisi|departemen)\b/i;
const visText = p => ev(p, () => { const out = []; const vis = e => { for (let x = e; x && x.nodeType === 1; x = x.parentElement) { if (x.hidden) return false; const cs = getComputedStyle(x); if (cs.display === 'none' || cs.visibility === 'hidden') return false; } return true; };
  const w = document.createTreeWalker(document.body, 5); let n; while ((n = w.nextNode())) { if (n.nodeType === 3) { const t = n.nodeValue.replace(/\s+/g, ' ').trim(); if (t && /[a-z]/i.test(t) && n.parentElement && !/^(SCRIPT|STYLE)$/.test(n.parentElement.nodeName) && !n.parentElement.closest('[translate=no]') && vis(n.parentElement)) out.push(t); } else for (const a of ['placeholder', 'title', 'aria-label']) { const v = n.getAttribute(a); if (v && vis(n) && !n.closest('[translate=no]')) out.push(v); } } return out; });
(async () => {
  const b = await H.browser(), ctx = await b.newContext({ viewport: { width: 1280, height: 860 }, timezoneId: 'Asia/Jakarta', acceptDownloads: true });
  await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: false }; });
  const p = await H.page(b, { ctx });
  await H.setupFirst(p, 'Admin Super', 'rahasia1'); await seed(p); await p.reload(); await sleep(1500);
  const st0 = await ev(p, () => ({ lang: document.documentElement.lang, btn: document.querySelector('#lg-go').textContent.trim(), pill: !!document.querySelector('#login-card .gs-lang-btn') }));
  T('B1', 'Bawaan bahasa Indonesia, saklar bahasa ada di layar masuk', st0.lang === 'id' && st0.btn === 'Masuk' && st0.pill, JSON.stringify(st0));
  await p.click('#login-card .gs-lang-btn'); await sleep(300);
  const menu = await ev(p, () => { const m = document.querySelector('.gs-lang-menu:not([hidden])'); return m ? [...m.querySelectorAll('.gs-lang-opt')].map(o => o.textContent.trim() + (o.classList.contains('on') ? '*' : '')) : null; });
  T('B2', 'Pilihan bahasa: Bahasa Indonesia (terpilih) dan English', menu && menu.join('|') === 'Bahasa Indonesia*|English', JSON.stringify(menu));
  await p.keyboard.press('Escape'); await sleep(200);
  T('B3', 'Tombol Escape menutup daftar bahasa', await ev(p, () => !document.querySelector('.gs-lang-menu:not([hidden])')));
  await p.click('#login-card .gs-lang-btn'); await sleep(200); await p.click('.gs-lang-menu:not([hidden]) .gs-lang-opt[data-lang-set="en"]'); await sleep(500);
  const st1 = await ev(p, () => ({ lang: document.documentElement.lang, btn: document.querySelector('#lg-go').textContent.trim(), ph: document.querySelector('#lg-name').placeholder, saved: localStorage.getItem('gsense-lang') }));
  T('B4', 'Memilih English mengganti teks layar masuk dan disimpan di perangkat', st1.lang === 'en' && st1.btn === 'Sign in' && /name or employee ID/.test(st1.ph) && st1.saved === 'en', JSON.stringify(st1));
  await p.reload(); await sleep(1500);
  T('B5', 'Pilihan bahasa tetap setelah halaman dimuat ulang', await ev(p, () => document.querySelector('#lg-go').textContent.trim() === 'Sign in'));
  await H.login(p, 'Admin Super', 'rahasia1'); await sleep(2000);
  const sisa = [];
  for (const tab of ['dash', 'catat', 'riwayat', 'ruangan', 'alat', 'operator', 'log', 'ttd']) { await H.go(p, tab); await sleep(1500); for (const t of await visText(p)) if (IDW.test(t) && !/PR0\d|Admin|Mix Granulasi|Mixing Tablet|Cetak Tablet|Kemas Primer|Timbang Bahan Baku/.test(t)) sisa.push(tab + ': ' + t); }
  T('B6', 'Semua layar utama tampil dalam bahasa Inggris (tanpa sisa teks Indonesia)', sisa.length === 0, sisa.slice(0, 5).join(' | '));
  await H.go(p, 'catat'); await sleep(1200);
  const data = await ev(p, () => document.body.innerText);
  T('B7', 'Data pengguna (nama & nomor ruangan) tidak ikut diterjemahkan', /PR01 · Mix Granulasi/.test(data) && /Timbang Bahan Baku/.test(data) && /Record/.test(data));
  const msg = await ev(p, async () => { await new Promise(r => setTimeout(r, 2500)); return document.querySelector('#gsbMsg').textContent; });
  T('B8', 'Pesan bergulir di bilah atas ikut bahasa Inggris', /rooms|Recording|recorded/i.test(msg) && !IDW.test(msg), msg);
  // ekspor resmi tetap bahasa Indonesia walau tampilan English
  await H.go(p, 'riwayat'); await sleep(1500);
  const dl = async re => (await ev(p, () => window.__downloads.map(d => ({ f: d.filename, b64: d.b64 })))).filter(d => re.test(d.f)).pop();
  await p.click('#csvBtn'); await sleep(2500); const dc = await dl(/\.csv$/); const csv = dc ? Buffer.from(dc.b64, 'base64').toString('utf8') : '';
  await p.click('#xlsxBtn'); await sleep(6000); const dx = await dl(/\.xlsx$/); const ExcelJS = require('exceljs'); const wb = new ExcelJS.Workbook(); if (dx) await wb.xlsx.load(Buffer.from(dx.b64, 'base64'));
  const xs = []; wb.eachSheet(ws => ws.eachRow(r => r.eachCell(c => { const v = c.value; xs.push(typeof v === 'object' && v ? (v.richText ? v.richText.map(x => x.text).join('') : v.result != null ? String(v.result) : '') : String(v ?? '')); })));
  const xt = xs.join(' ');
  T('B9', 'Ekspor CSV & Excel CRS-F01 tetap berbahasa Indonesia saat tampilan English', /No_Ruangan,Ruangan,Jenis,Operator,Suhu_IN_C/.test(csv) && /FORMULIR PEMANTAUAN SUHU, TEKANAN DAN KELEMBABAN/.test(xt) && !/Recorded by|Checked by|MONITORING FORM/i.test(xt + csv), (csv.split('\n')[0] || '').slice(0, 80));
  const before = await ev(p, () => localStorage.getItem('gsense-lang'));
  await ev(p, () => document.querySelector('#gsBar .gs-lang-btn').click()); await sleep(300); await ev(p, () => document.querySelector('.gs-lang-menu:not([hidden]) .gs-lang-opt[data-lang-set="id"]').click()); await sleep(800);
  await H.go(p, 'catat'); await sleep(1200);
  const st2 = await ev(p, () => ({ lang: document.documentElement.lang, title: document.querySelector('#pageTitle').textContent, nav: [...document.querySelectorAll('#mnavList .mnav-item span')].map(s => s.textContent).slice(0, 3).join('|'), saved: localStorage.getItem('gsense-lang') }));
  T('B10', 'Kembali ke Bahasa Indonesia dari bilah atas: teks kembali seperti semula', before === 'en' && st2.lang === 'id' && st2.title === 'Catat' && st2.nav === 'Dashboard|Catat|Riwayat' && st2.saved === 'id', JSON.stringify(st2));
  T('B11', 'Tidak ada galat skrip selama berganti bahasa', p.errs.length === 0, p.errs.slice(0, 3).join(' | '));
  H.report('B_bahasa'); await b.close(); process.exit(H.R.bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
