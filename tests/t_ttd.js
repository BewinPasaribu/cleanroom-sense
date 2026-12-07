// MODUL D — Ekspor formulir, tanda tangan elektronik SPV → Dept Head, audit trail & segel log
const H = require('./h.js'), { T, ev, sleep } = H, path = require('path'), ExcelJS = require('exceljs');
const audits = async (p, act) => Object.values(await H.store(p, 'audit')).filter(e => !act || e.act === act);
async function firstLogin(p, nik, tmp, pw) { await H.login(p, nik, tmp); await p.fill('#lgpw-new', pw); await p.fill('#lgpw-new2', pw); await p.click('#lgpw-go'); await sleep(900); return H.login(p, nik, pw); }
const dl = async (p, re) => (await ev(p, () => window.__downloads.map(d => ({ f: d.filename, b64: d.b64, size: d.size })))).filter(d => re.test(d.f)).pop();
async function xlsxText(d) { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(Buffer.from(d.b64, 'base64')); const rows = []; wb.eachSheet(ws => ws.eachRow({ includeEmpty: false }, r => { rows.push(r.values.map(v => v == null ? '' : typeof v === 'object' ? (v.richText ? v.richText.map(x => x.text).join('') : v.result ?? v.text ?? '') : String(v))); })); return { rows, sheets: wb.worksheets.map(w => w.name), images: wb.worksheets.reduce((a, w) => a + w.getImages().length, 0) }; }
async function pdfText(d) { const pdfjs = require('pdfjs-dist/legacy/build/pdf.js'); const doc = await pdfjs.getDocument({ data: new Uint8Array(Buffer.from(d.b64, 'base64')) }).promise; let t = ''; for (let i = 1; i <= doc.numPages; i++) { const c = await (await doc.getPage(i)).getTextContent(); t += c.items.map(x => x.str).join(' ') + '\n'; } return { t, pages: doc.numPages }; }
(async () => {
  const b = await H.browser(), p = await H.page(b);
  await H.setupFirst(p, 'Admin Super', 'rahasia1'); await H.login(p, 'Admin Super', 'rahasia1');
  const pm = await ev(p, () => { const d = new Date(); const t = d.getFullYear() * 12 + d.getMonth() - 1; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; });
  const mk = pm.replace('-', '');
  await H.put(p, 'config/rooms', { rooms: [{ id: 'pr01', noRuang: 'PR01', name: 'Mix Granulasi', std: 'pharma', tLo: 20, tHi: 27, tAlert: 26, tAct: 27, rhOn: true, rhAlert: 69, rhAct: 70, hasDp: true, dpAlert: 6, dpAct: 5, tKind: 'thermo' }] });
  await H.go(p, 'operator'); await sleep(700);
  for (const [n, nik, role] of [['Andi Operator', '1001', 'operator'], ['Sari SPV', '2001', 'spv'], ['Hadi Head', '3001', 'head']]) { await p.fill('#op-defpw', 'awal123'); await p.fill('#op-name', n); await p.fill('#op-no', nik); await p.selectOption('#op-role', role); await p.click('#opAdd'); await sleep(1100); }
  const ids = await ev(p, () => Object.fromEntries(Object.entries(__gs.S.ops).map(([k, o]) => [o.name, k])));
  for (const n of ['Andi Operator', 'Sari SPV', 'Hadi Head']) { await p.click(`[data-pf="${ids[n]}"]`); await sleep(400); await p.setInputFiles('#pf-file', path.join(__dirname, 'img', 'paraf1.png')); await sleep(1400); await p.check('#pf-ok'); await p.click('#pf-save'); await sleep(1400); }
  const E = (d, hm, s, h, o, c, st, lv, note) => ({ id: `e${d}${hm.replace(':', '')}`, type: 'catat', roomId: 'pr01', roomName: 'Mix Granulasi', noRuang: 'PR01', operatorId: ids['Andi Operator'], operatorName: 'Andi Operator', parafV: 1, waktu: `${pm}-${String(d).padStart(2, '0')}T${hm}:00`, suhu: s, rh: h, rhOn: true, dpOpen: o, dpClosed: c, dp: c, status: st, lv, flags: [], catatan: note || '', foto: {}, dibuat: `${pm}-${String(d).padStart(2, '0')}T${hm}:30.000Z` });
  const entries = [E(3, '09:05', 21, 50, 0, 12, 'ok', {}), E(3, '12:30', 23, 55, 0, 13, 'ok', {}), E(3, '15:40', 25, 58, 0, 14, 'ok', {}), E(4, '12:10', 26, 60, 0, 12, 'alert', { suhu: 'alert' }, 'NC-101'), E(5, '11:20', 24, 71, 0, 4, 'action', { rh: 'action', dpClosed: 'action' }, 'NC-102'), E(6, '08:00', 22, 52, 0, 15, 'ok', {}),
    { id: 'lib7', type: 'libur', roomId: 'pr01', operatorId: ids['Andi Operator'], operatorName: 'Andi Operator', waktu: `${pm}-07T07:00:00`, status: 'libur', catatan: 'Libur' }];
  await H.put(p, `records/pr01_${mk}`, { roomId: 'pr01', month: pm, entries });
  await H.go(p, 'riwayat'); await sleep(600); await p.fill('#f-month', pm); await ev(p, () => document.querySelector('#f-month').dispatchEvent(new Event('change', { bubbles: true }))); await sleep(1200);
  await p.click('#xlsxBtn'); await sleep(6000);
  const xl = await dl(p, /\.xlsx$/);
  let X = xl ? await xlsxText(xl) : { rows: [] };
  const r3 = X.rows.find(r => r.includes('12.30')), r4 = X.rows.find(r => r.includes('12.10')), r5 = X.rows.find(r => r.includes('11.20')), r6 = X.rows.find(r => r.includes('08.00'));
  T('D01', 'Ekspor Excel CRS-F01 berhasil dibuat', !!xl, xl && `${xl.f} (${Math.round(xl.size / 1024)} KB)`);
  T('D02', 'Excel: tanggal 3 memakai catatan 12.30 (jam 11–14) dengan nilai 23 °C / 55% / 0 / 13 Pa', r3 && r3.includes('23') && r3.includes('55') && r3.includes('13'), r3 && r3.filter(Boolean).join(' | '));
  T('D03', 'Excel: Alert/Action dan No. NC masuk kolom keterangan', r4 && r4.join(' ').includes('Alert') && r4.join(' ').includes('NC-101') && r5 && r5.join(' ').includes('Action') && r5.join(' ').includes('NC-102'));
  T('D04', 'Excel: catatan di luar jam 11–14 diberi keterangan', r6 && /luar jam/.test(r6.join(' ')));
  T('D05', 'Excel: hari libur bertanda "Libur"', X.rows.some(r => r.includes('Libur')));
  T('D06', 'Excel: paraf operator tercantum sebagai gambar', X.images >= 1, `${X.images} gambar`);
  { const wbc = new ExcelJS.Workbook(); if (xl) await wbc.xlsx.load(Buffer.from(xl.b64, 'base64')); const ws = wbc.worksheets[0]; let jam = null, angka = null;
    if (ws) ws.eachRow(r => r.eachCell(c => { if (c.value === '12.30') jam = c; if (!angka && c.value === 23) angka = c; }));
    const warna = c => c && c.font && c.font.color && c.font.color.argb;
    T('D06b', 'Excel: jam isi (12.30) ditulis tinta biru navy, sama dengan angka suhu/RH/tekanan', warna(jam) === 'FF002060' && warna(angka) === 'FF002060', `jam ${warna(jam)}, suhu ${warna(angka)}`); }
  await p.click('#pdfBtn'); await sleep(7000);
  const pd = await dl(p, /\.pdf$/); let P = { t: '', pages: 0 }; try { P = pd ? await pdfText(pd) : P; } catch (e) { P.err = e.message; }
  { let navy = null; try { const pdfjs = require('pdfjs-dist/legacy/build/pdf.js'); const doc = await pdfjs.getDocument({ data: new Uint8Array(Buffer.from(pd.b64, 'base64')) }).promise; const pg = await doc.getPage(1), ops = await pg.getOperatorList(), tc = await pg.getTextContent();
      // warna isi aktif saat teks "12.30" digambar: cari operator setFillRGBColor terakhir sebelum showText ke-n yang memuat 12.30
      const OPS = pdfjs.OPS; let col = null, shown = 0; const idx = tc.items.findIndex(x => x.str === '12.30');
      for (let i = 0; i < ops.fnArray.length; i++) { const f = ops.fnArray[i]; if (f === OPS.setFillRGBColor) col = ops.argsArray[i]; if (f === OPS.showText) { const g = ops.argsArray[i][0].map(x => x && x.unicode || '').join(''); if (g === '12.30') { navy = col; break; } } }
    } catch (e) { navy = 'ERR ' + e.message; }
    const hx = navy && typeof navy === 'object' ? Array.from(Object.values(navy)).join(',') : String(navy);
    T('D07b', 'PDF: jam isi (12.30) dicetak tinta biru navy, bukan hitam', /^#?002060$/i.test(hx) || hx === '0,32,96', hx); }
  T('D07', 'Ekspor PDF berhasil dibuat dan memuat nilai yang sama', pd && /12\.30/.test(P.t) && /NC-101/.test(P.t), pd ? `${pd.f}, ${P.pages} halaman${P.err ? ' ' + P.err : ''}` : 'tidak ada file');
  T('D08', 'Setiap ekspor tercatat di log aktivitas', (await audits(p, 'export.run')).length >= 2);
  for (let i = 1; i <= 3; i++) await H.put(p, `audit/pm${i}`, { id: `${mk}0${i}0000000000_x${i}`, t: `${pm}-0${i}T03:00:00.000Z`, day: `${pm}-0${i}`, month: pm, by: { id: ids['Andi Operator'], name: 'Andi Operator', role: 'operator' }, act: 'export.run', obj: { k: 'bulan', id: pm }, det: {}, h: 'seed' + i });
  await H.logout(p);
  await firstLogin(p, '3001', 'awal123', 'hadiPass1'); await H.go(p, 'ttd'); await sleep(1500);
  const hq = await p.textContent('#sg-list');
  T('D09', 'Dept Head tidak mendapat formulir sebelum SPV menandatangani', !/Periksa/.test(hq), hq.trim().slice(0, 80));
  await H.logout(p);
  await firstLogin(p, '2001', 'awal123', 'sariPass1'); await H.go(p, 'ttd'); await sleep(1500);
  const q = await p.textContent('#sg-list');
  T('D10', 'SPV melihat bulan lalu di daftar tanda tangan', q.includes('Periksa') && (await p.$$('[data-sg]')).length === 1, q.trim().slice(0, 80));
  await p.click('[data-sg]'); await sleep(1500);
  const sumTxt = await p.textContent('#sg-body');
  await p.click('#sg-go'); await sleep(500); const s1 = (await p.textContent('#sg-status')).trim();
  await p.check('#sg-ok'); await p.fill('#sg-pw', 'salahpw'); await p.click('#sg-go'); await sleep(1500); const s2 = (await p.textContent('#sg-status')).trim();
  T('D11', 'Tanda tangan ditolak tanpa centang pernyataan pemeriksaan', /Centang/.test(s1), s1);
  T('D12', 'Tanda tangan ditolak dengan password salah, dan penolakan tercatat di log', /Password salah/.test(s2) && (await audits(p, 'signoff.reject')).length >= 1, s2);
  await p.fill('#sg-pw', 'sariPass1'); await p.click('#sg-go'); await sleep(2500);
  const so = (await H.store(p, 'signoffs/'))[`signoffs/${pm}`];
  T('D13', 'Tanda tangan SPV tersimpan: nama, versi paraf, waktu, sidik data bulan (SHA-256) & segel log', so && so.spv && so.spv.name === 'Sari SPV' && so.spv.parafV === 1 && so.spv.at && /^[0-9a-f]{64}$/.test(so.dataHash) && so.logSeal);
  T('D14', 'Ringkasan sebelum tanda tangan menampilkan angka', /\d/.test(sumTxt), sumTxt.replace(/\s+/g, ' ').slice(0, 90));
  await H.go(p, 'ttd'); await sleep(1500);
  T('D15', 'Bulan yang sudah ditandatangani SPV tidak muncul lagi untuk SPV', !(await p.$('[data-sg]')));
  await H.logout(p);
  const doc0 = (await H.store(p, `records/pr01_${mk}`))[`records/pr01_${mk}`]; const doc1 = JSON.parse(JSON.stringify(doc0)); doc1.entries[1].suhu = 22; await H.put(p, `records/pr01_${mk}`, doc1);
  await H.login(p, '3001', 'hadiPass1'); await H.go(p, 'ttd'); await sleep(1500);
  await p.click('[data-sg]'); await sleep(1500); await p.check('#sg-ok'); await p.fill('#sg-pw', 'hadiPass1'); await p.click('#sg-go'); await sleep(2500);
  const s3 = (await p.textContent('#sg-status')).trim(), so2 = (await H.store(p, 'signoffs/'))[`signoffs/${pm}`];
  T('D16', 'Bila data diubah setelah SPV tanda tangan, Dept Head tidak bisa menandatangani', /berubah/.test(s3) && !so2.head, s3);
  await H.put(p, `records/pr01_${mk}`, doc0); if (await p.isVisible('#sg-back')) await p.click('#sg-back'); await sleep(1500); await p.click('[data-sg]'); await sleep(1500); await p.check('#sg-ok'); await p.fill('#sg-pw', 'hadiPass1'); await p.click('#sg-go'); await sleep(2500);
  const so3 = (await H.store(p, 'signoffs/'))[`signoffs/${pm}`];
  T('D17', 'Dept Head menandatangani setelah SPV (urutan Diperiksa → Diketahui)', so3.head && so3.head.name === 'Hadi Head' && so3.head.at >= so3.spv.at);
  T('D18', 'Tanda tangan tercatat di log (signoff.sign) untuk SPV dan Dept Head', (await audits(p, 'signoff.sign')).length === 2);
  await H.logout(p);
  await H.login(p, 'Admin Super', 'rahasia1'); await H.go(p, 'riwayat'); await sleep(500); await p.fill('#f-month', pm); await ev(p, () => document.querySelector('#f-month').dispatchEvent(new Event('change', { bubbles: true }))); await sleep(1200);
  await p.click('#xlsxBtn'); await sleep(6000); X = await xlsxText(await dl(p, /\.xlsx$/));
  const flat = X.rows.map(r => r.join(' ')).join('\n');
  T('D19', 'Formulir setelah ditandatangani memuat nama SPV & Dept Head', /Sari SPV/.test(flat) && /Hadi Head/.test(flat));
  await H.put(p, `records/pr01_${mk}`, doc1); await sleep(800); await p.click('#xlsxBtn'); await sleep(6000);
  const ex2 = (await p.textContent('#exportStatus')).trim();
  T('D20', 'Ekspor memberi peringatan bila data berubah setelah ditandatangani', /berubah setelah ditandatangani/.test(ex2), ex2.slice(0, 120));
  await H.put(p, `records/pr01_${mk}`, doc0);
  await H.go(p, 'log'); await sleep(1500); await p.click('#logVerify'); await sleep(2500);
  const v1 = await ev(p, () => ({ ok: document.querySelectorAll('#logBody .okk').length, bad: document.querySelectorAll('#logBody .badk').length }));
  T('D21', 'Verifikasi keutuhan log: semua kejadian utuh', v1.ok > 5 && v1.bad === 0, JSON.stringify(v1));
  const evs = await audits(p); const one = evs.find(e => e.act === 'account.create'); const k = Object.entries(await H.store(p, 'audit')).find(([, v]) => v.id === one.id)[0];
  await H.put(p, k, { ...one, obj: { ...one.obj, label: 'Nama Palsu' } }); await sleep(600);
  await H.go(p, 'dash'); await H.go(p, 'log'); await sleep(1500); await p.click('#logVerify'); await sleep(2500);
  const v2 = await ev(p, () => ({ ok: document.querySelectorAll('#logBody .okk').length, bad: document.querySelectorAll('#logBody .badk').length }));
  T('D22', 'Log yang diubah langsung di database terdeteksi (tanda ⚠)', v2.bad === 1, JSON.stringify(v2));
  const [py, pmo] = pm.split('-'); await p.selectOption('#au-year', py); await sleep(600); await p.selectOption('#au-mon', pmo); await sleep(2000);
  const seal1 = (await p.textContent('#logSeal')).trim();
  await ev(p, () => __db.doc('audit/pm2').delete()); await p.selectOption('#au-mon', '01'); await sleep(800); await p.selectOption('#au-mon', pmo); await sleep(2000);
  const seal2 = (await p.textContent('#logSeal')).trim();
  T('D23', 'Segel log bulan bertanda tangan mendeteksi kejadian log yang dihapus', /cocok/.test(seal1) && /PERINGATAN/.test(seal2) && (await audits(p, 'audit.mismatch')).length >= 1, seal1.slice(0, 70) + ' → ' + seal2.slice(0, 90));
  await p.click('#logXlsx'); await sleep(3000);
  T('D24', 'Log aktivitas dapat diekspor ke Excel', !!(await dl(p, /log|audit/i)));
  T('D99', 'Tidak ada galat skrip', !p.errs.length, p.errs.slice(0, 2).join(' | '));
  H.report('D_ttd'); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
