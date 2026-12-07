// MODUL PARAF — impor lembar spesimen paraf (gambar/PDF) masuk ke departemen yang sedang dibuka saja
//   lembar sintetis: img/spx_prod.png (3 nama Pharma), img/spx_qc.png (3 nama QC; 'Dewi Anggraini' juga ada di Pharma)
const H = require('./h.js'), { T, ev, sleep } = H, path = require('path'), seed = require('./seed.js');
const SPX = n => path.join(__dirname, 'img', 'spx_' + n);
(async () => {
  const b = await H.browser(), ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: false }; });
  const p = await H.page(b, { ctx });
  await H.setupFirst(p, 'Admin Super', 'rahasia1'); await seed(p);
  const op = (id, name, dkey, role) => H.put(p, 'operators/' + id, { name, empNo: id.slice(-4), dkey, role, active: true, parafV: 0, createdAt: new Date().toISOString() });
  for (const [id, n, d, r] of [['oprod00001', 'Andi Saputra', 'prod', 'operator'], ['oprod00002', 'Budi Hartono', 'prod', 'operator'], ['oprod00003', 'Citra Lestari', 'prod', 'spv'], ['oprod00004', 'Dewi Anggraini', 'prod', 'operator'],
    ['oqc0000001', 'Dewi Anggraini', 'qc', 'operator'], ['oqc0000002', 'Eko Prasetyo', 'qc', 'operator'], ['oqc0000003', 'Fajar Nugroho', 'qc', 'spv'], ['owh0000001', 'Andi Saputra', 'wh', 'operator']]) await op(id, n, d, r);
  await H.login(p, 'Admin Super', 'rahasia1'); await sleep(1500);
  const pilihDept = async (d, tunggu = 2500) => { await p.selectOption('#deptSel', d); const t = []; for (const ms of [0, 300, 1000, 2500, 6000]) { await sleep(ms - (t.length ? [0,300,1000,2500,6000][t.length-1] : 0)); t.push(ms + ':' + await ev(p, () => __gs.curDept ? __gs.curDept() : (window.__gs.S.dept))); } if (!t.every(x => x.endsWith(':' + d))) console.log('ERR departemen tidak berpindah', d, t.join(' ')); };
  const impor = async (file, simpan) => { await H.go(p, 'operator'); await sleep(1200); await ev(p, () => { document.querySelector('#spx-file').value = ''; }); await p.setInputFiles('#spx-file', SPX(file));
    await p.waitForFunction(() => document.querySelector('#spxDlg') && document.querySelector('#spxDlg').open || /tidak|Tabel/.test((document.querySelector('#spx-prog') || {}).textContent || ''), null, { timeout: 120000 }).catch(() => {}); await sleep(800);
    const r = await ev(p, () => ({ open: !!(document.querySelector('#spxDlg') || {}).open, prog: (document.querySelector('#spx-prog') || {}).textContent, sub: (document.querySelector('#spx-sub') || {}).textContent,
      rows: [...document.querySelectorAll('#spx-list .spx-row')].map(x => ({ st: [...x.classList].find(c => c.startsWith('st-')), sel: (x.querySelector('select') || {}).value, opt: (x.querySelector('select option:checked') || {}).textContent })) }));
    if (simpan && r.open) { await p.check('#spx-ok'); await sleep(300); await p.click('#spx-save'); await sleep(3000); }
    if (r.open && !simpan) await ev(p, () => document.querySelector('#spxDlg').close());
    return r; };
  const out = {};
  await pilihDept('prod'); out.prod = await impor('prod.png', true);
  await pilihDept('qc'); out.qcSalahLembar = await impor('prod.png', false); out.qcSalahLembar2 = await impor('prod.png', false); out.qc = await impor('qc.png', true);
  await pilihDept('wh'); out.wh = await impor('prod.png', false);
  const st = await H.store(p, ''); const ops = Object.fromEntries(Object.entries(st).filter(([k]) => k.startsWith('operators/')).map(([k, v]) => [k.split('/')[1], { n: v.name, d: v.dkey, v: v.parafV || 0 }]));
  const parafs = Object.keys(st).filter(k => k.startsWith('parafs/')).map(k => k.split('/')[1]);
  const audits = Object.entries(st).filter(([k]) => /^audit/.test(k)).map(([k, v]) => k.split('/')[0] + ':' + (v.act || '')).filter(x => /paraf/.test(x));
  const ids = r => (r.rows || []).map(x => x.st === 'st-ok' ? x.sel : '-').join(','), J = o => JSON.stringify(o).slice(0, 300);
  T('P01', 'Lembar Pharma diimpor di departemen Pharma: 3 nama terbaca dan cocok dengan operator Pharma', out.prod.open && ids(out.prod) === 'oprod00001,oprod00002,oprod00003', ids(out.prod));
  T('P02', 'Lembar Pharma diimpor di QC: tidak ada nama yang dicocokkan ke operator QC (diimpor dua kali, tetap sama)', [out.qcSalahLembar, out.qcSalahLembar2].every(r => r.open && r.rows.length === 3 && r.rows.every(x => x.st === 'st-none' && !x.sel)), J(out.qcSalahLembar.rows));
  T('P03', 'Lembar QC di QC: cocok dengan operator QC; nama kembar "Dewi Anggraini" dipasangkan ke akun QC, bukan Pharma', ids(out.qc) === 'oqc0000001,oqc0000002,oqc0000003', ids(out.qc));
  T('P04', 'Lembar Pharma di Warehouse: hanya nama yang memang ada di Warehouse yang ditawarkan; tidak tersimpan tanpa konfirmasi', ids(out.wh).split(',').filter(x => x !== '-').every(x => x === 'owh0000001') && ops.owh0000001.v === 0, ids(out.wh));
  const harap = ['oprod00001', 'oprod00002', 'oprod00003', 'oqc0000001', 'oqc0000002', 'oqc0000003'];
  T('P05', 'Paraf tersimpan hanya untuk 6 operator yang dikonfirmasi, masing-masing versi 1; operator lain tidak tersentuh', parafs.slice().sort().join() === harap.map(x => x + '_1').join() && harap.every(x => ops[x].v === 1) && ops.oprod00004.v === 0 && ops.owh0000001.v === 0, J({ parafs }));
  T('P06', 'Jejak audit dicatat di departemen masing-masing (Pharma 3 unggah + 1 impor, QC 3 unggah + 1 impor)', audits.filter(x => x === 'audit:paraf.upload').length === 3 && audits.filter(x => x === 'audit_qc:paraf.upload').length === 3 && audits.includes('audit:paraf.import') && audits.includes('audit_qc:paraf.import') && !audits.some(x => /^audit_wh/.test(x)), J(audits));
  T('P99', 'Tidak ada galat skrip', !p.errs.length, p.errs.slice(0, 2).join(' | '));
  H.report('P_paraf');
  await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
