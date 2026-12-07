// MODUL P — uji serangan: XSS di semua tampilan, injeksi CSV/Excel, data palsu dari database
const H = require('./h.js'), { T, ev, sleep } = H;
const XS = n => `<img src=x onerror="window.__x=(window.__x||[]).concat('${n}')"><svg onload="window.__x=(window.__x||[]).concat('${n}s')">`;
(async () => {
  const b = await H.browser(), p = await H.page(b);
  await H.setupFirst(p, 'Admin Super', 'rahasia1'); await H.login(p, 'Admin Super', 'rahasia1');
  const pm = await ev(p, () => { const d = new Date(); const t = d.getFullYear() * 12 + d.getMonth() - 1; return `${Math.floor(t / 12)}-${String(t % 12 + 1).padStart(2, '0')}`; });
  const cm = await ev(p, () => new Date().toISOString().slice(0, 7));
  // data jahat langsung di database (orang dalam yang menulis lewat konsol)
  await H.put(p, 'config/rooms', { rooms: [{ id: 'r1', noRuang: 'PR01' + XS('rno'), name: 'Mix' + XS('rname'), std: 'pharma', tLo: 20, tHi: 27, tAlert: 26, tAct: 27, rhOn: true, rhAlert: 69, rhAct: 70, hasDp: true, dpAlert: 6, dpAct: 5, tKind: 'thermo', div: XS('div') }] });
  await H.put(p, 'config/devices', { thermo: [{ id: 'd1', name: 'Alat' + XS('dev'), kind: 'thermo' }], gauge: [{ id: 'g1', name: 'Gauge' + XS('gdev'), kind: 'gauge', minVal: 0, maxVal: 60 }] });
  const evil = { name: 'Andi' + XS('opname'), empNo: '9' + XS('nik'), dkey: 'prod', active: true, parafV: 0, role: 'spv', div: XS('opdiv'), createdAt: new Date().toISOString() };
  await H.put(p, 'operators/oevil', evil);
  await H.put(p, 'avatars/oevil', { img: 'x" onerror="window.__x=(window.__x||[]).concat(\'av\')' });
  await H.put(p, 'presence/oevil', { at: new Date().toISOString(), name: 'P' + XS('pres'), tab: XS('ptab') });
  const E = (m, d, extra) => ({ id: 'e' + m + d, type: 'catat', roomId: 'r1', roomName: 'Mix' + XS('ern'), noRuang: 'PR01' + XS('eno'), operatorId: 'oevil', operatorName: 'Andi' + XS('eop'), waktu: `${m}-0${d}T12:00:00`, suhu: 26, rh: 55, rhOn: true, dpOpen: 0, dpClosed: 12, status: 'alert', lv: { suhu: 'alert' }, flags: [XS('flag')], catatan: '=HYPERLINK("http://evil","klik")' + XS('note'), foto: { thermo: 'x"><img src=x onerror="window.__x=(window.__x||[]).concat(\'foto\')">' }, baca: { suhu: { metode: XS('met') } }, dibuat: new Date().toISOString(), ...extra });
  await H.put(p, `records/r1_${cm.replace('-', '')}`, { roomId: 'r1', month: cm, entries: [E(cm, 1), E(cm, 2, { catatan: '+cmd|"/c calc"!A1' }), E(cm, 3, { catatan: '-2+3', operatorName: '@SUM(1+1)' })] });
  await H.put(p, `records/r1_${pm.replace('-', '')}`, { roomId: 'r1', month: pm, entries: [E(pm, 1)] });
  await H.put(p, `signoffs/${pm}`, { month: pm, spv: { opId: 'oevil', name: 'SPV' + XS('spv'), parafV: 1, at: new Date().toISOString() }, dataHash: 'x' });
  await H.put(p, 'audit/zz1', { id: 'zz1', t: new Date().toISOString(), day: cm + '-01', month: cm, by: { id: 'x', name: 'Hacker' + XS('aby'), role: XS('arole') }, act: 'login.fail' + XS('aact'), obj: { k: XS('ak'), id: 'x', label: XS('alabel') }, det: { [XS('dk')]: XS('dv') }, h: 'x' });
  await p.reload(); await p.waitForFunction(() => (window.__gs && __gs.S.op) || (document.querySelector('#lg-name') && document.querySelector('#lg-name').offsetParent), null, { timeout: 15000 }).catch(() => {}); await sleep(1000); if (!(await ev(p, () => !!(window.__gs && __gs.S.op)))) await H.login(p, 'Admin Super', 'rahasia1'); await sleep(800);
  const views = ['dash', 'catat', 'riwayat', 'ruangan', 'alat', 'operator', 'log', 'ttd'];
  for (const v of views) { await H.go(p, v); await sleep(1300); }
  await H.go(p, 'catat'); await sleep(600); await p.click('#roomGrid [data-room="r1"]').catch(() => {}); await sleep(1200);
  await H.go(p, 'riwayat'); await sleep(800); await p.fill('#f-month', pm).catch(() => {}); await ev(p, () => document.querySelector('#f-month') && document.querySelector('#f-month').dispatchEvent(new Event('change', { bubbles: true }))); await sleep(1500);
  await H.go(p, 'ruangan'); await sleep(600); await ev(p, () => { const b = document.querySelector('#roomList [data-edit]'); b && b.click(); }); await sleep(800);
  await H.go(p, 'operator'); await sleep(900);
  await H.go(p, 'log'); await sleep(1500); await p.click('#logVerify').catch(() => {}); await sleep(1500);
  const x = await ev(p, () => window.__x || []);
  const injected = await ev(p, () => [...document.querySelectorAll('img[src="x"],svg[onload],[onerror]')].length);
  T('P01', 'XSS: teks berbahaya dari database (nama ruangan, operator, NIK, catatan, foto, divisi, alat, log) tidak pernah dijalankan', !x.length && !injected, x.length ? 'TEMUAN: dijalankan di ' + [...new Set(x)].join(', ') : `${injected} elemen berbahaya di halaman`);
  // ekspor CSV mentah: sel yang diawali = + - @ harus dinetralkan
  await H.go(p, 'riwayat'); await sleep(600); await p.fill('#f-month', cm).catch(() => {}); await ev(p, () => document.querySelector('#f-month').dispatchEvent(new Event('change', { bubbles: true }))); await sleep(1200);
  await p.click('#csvBtn'); await sleep(2500);
  const csv = await ev(p, () => { const d = window.__downloads.filter(d => /\.csv$/.test(d.filename)).pop(); return d ? decodeURIComponent(escape(atob(d.b64))) : ''; });
  const cells = csv.split(/\r?\n/).flatMap(l => l.split(/[;,](?=(?:[^"]*"[^"]*")*[^"]*$)/)).map(c => c.replace(/^"|"$/g, ''));
  const danger = cells.filter(c => /^[=+\-@\t\r]/.test(c) && !/^-?\d+([.,]\d+)?$/.test(c));
  T('P02', 'Ekspor CSV: isian yang diawali = + - @ dinetralkan (tidak jadi rumus di Excel)', csv && !danger.length, danger.length ? 'TEMUAN: ' + danger.slice(0, 3).join(' | ') : `${cells.length} sel aman`);
  T('P99', 'Tidak ada galat skrip', !p.errs.length, p.errs.slice(0, 3).join(' | '));
  H.report('P_serangan'); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
