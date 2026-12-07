// MODUL C — Pencatatan, batas Alert/Action, kelengkapan data
const H = require('./h.js'), { T, ev, sleep } = H, path = require('path');
const IMG = path.join(__dirname, 'img', 'gauge_open.jpg');
const recs = async p => { const s = await H.store(p, 'records'); const out = []; for (const [k, v] of Object.entries(s)) for (const e of v.entries || []) out.push({ ...e, _doc: k }); return out; };
async function shot(p, slot, vals) {
  await p.click(`#shot-${slot} [data-cam]`); await sleep(500); await p.setInputFiles('#camFile', IMG); await sleep(2500);
  if (await p.isVisible('[data-act=manual]')) await p.click('[data-act=manual]'); await sleep(300);
  for (const [k, v] of Object.entries(vals)) if (await p.isVisible('#' + k)) await p.fill('#' + k, String(v));
  await p.click('[data-act=use]'); await sleep(600);
}
async function openRoom(p, id) { await H.go(p, 'catat'); await sleep(500); await p.click(`#roomGrid [data-room="${id}"]`); await sleep(500); }
async function record(p, id, v, note) {
  await openRoom(p, id);
  await shot(p, 'thermo', { 'mn-suhu': v.s, 'mn-rh': v.h });
  if (v.o != null) { await shot(p, 'gOpen', { 'mn-dp': v.o }); await shot(p, 'gClosed', { 'mn-dp': v.c }); }
  if (note) await p.fill('#in-note', note);
  const flags = await p.textContent('#flags'), lbl = await p.textContent('#noteLbl');
  await p.click('#saveBtn'); await sleep(1800);
  return { st: (await p.textContent('#saveStatus')).trim(), flags, lbl, open: await p.isVisible('#recForm') };
}
(async () => {
  const b = await H.browser(), p = await H.page(b);
  await H.setupFirst(p, 'Admin Super', 'rahasia1'); await H.login(p, 'Admin Super', 'rahasia1');
  const R = (id, no, extra) => ({ id, noRuang: no, name: 'Ruang ' + no, std: 'pharma', tLo: 20, tHi: 27, tAlert: 26, tAct: 27, rhOn: true, rhAlert: 69, rhAct: 70, hasDp: true, dpAlert: 6, dpAct: 5, tKind: 'thermo', ...extra });
  await H.put(p, 'config/rooms', { rooms: [R('pr01', 'PR01'), R('pr02', 'PR02', { hasDp: false, dpAlert: null, dpAct: null })] }); await sleep(800);
  await openRoom(p, 'pr01'); await p.click('#saveBtn'); await sleep(500);
  T('C01', 'Tidak bisa menyimpan tanpa foto thermohygrometer', /foto thermohygrometer/.test(await p.textContent('#saveStatus')), (await p.textContent('#saveStatus')).trim());
  await shot(p, 'thermo', { 'mn-suhu': 24, 'mn-rh': 55 }); await p.fill('#in-note', 'uji'); await p.click('#saveBtn'); await sleep(500);
  T('C02', 'Ruangan bermagnehelic: tidak bisa menyimpan tanpa foto tekanan pintu terbuka & tertutup', /Lengkapi foto/.test(await p.textContent('#saveStatus')), (await p.textContent('#saveStatus')).trim());
  await p.click('#closeForm');
  let r = await record(p, 'pr01', { s: 24, h: 55, o: 0, c: 12 }, '');
  T('C03', 'Nilai yang diisi manual wajib diberi alasan di catatan', /alasan/.test(r.st) && /Alasan isi manual/.test(r.lbl), r.st);
  await p.fill('#in-note', 'uji manual'); await p.click('#saveBtn'); await sleep(1800);
  let all = await recs(p);
  T('C04', 'Catatan normal tersimpan dengan status Sesuai', all.length === 1 && all[0].status === 'ok', all[0] && all[0].status);
  const e0 = all[0] || {};
  T('C05', 'Catatan menyimpan operator, waktu foto, waktu simpan, metode baca, foto bukti & salinan batas spesifikasi', e0.operatorId && e0.operatorName === 'Admin Super' && e0.waktu && e0.dibuat && e0.baca && e0.baca.suhu.metode === 'manual' && e0.foto && e0.foto.thermo && e0.foto.gOpen && e0.foto.gClosed && e0.spek && e0.spek.tAct === 27, JSON.stringify({ waktu: e0.waktu, foto: Object.keys(e0.foto || {}), spek: e0.spek && e0.spek.tAct }));
  const cases = [
    ['C06', 'Suhu 26 °C (= Alert) → Alert', { s: 26, h: 55, o: 0, c: 12 }, 'alert', 'suhu'],
    ['C07', 'Suhu 27 °C (= Action/Maks) → Action', { s: 27, h: 55, o: 0, c: 12 }, 'action', 'suhu'],
    ['C08', 'Suhu 19 °C (< Min 20) → Action', { s: 19, h: 55, o: 0, c: 12 }, 'action', 'suhu'],
    ['C09', 'Suhu 20 °C (= Min) → Sesuai', { s: 20, h: 55, o: 0, c: 12 }, 'ok', 'suhu'],
    ['C10', 'RH 69% → Alert', { s: 24, h: 69, o: 0, c: 12 }, 'alert', 'rh'],
    ['C11', 'RH 70% → Action', { s: 24, h: 70, o: 0, c: 12 }, 'action', 'rh'],
    ['C12', 'Tekanan tertutup 6 Pa (= Alert ≤6) → Alert', { s: 24, h: 55, o: 0, c: 6 }, 'alert', 'dpClosed'],
    ['C13', 'Tekanan tertutup 5 Pa (= Action ≤5) → Action', { s: 24, h: 55, o: 0, c: 5 }, 'action', 'dpClosed'],
    ['C14', 'Tekanan tertutup 7 Pa → Sesuai', { s: 24, h: 55, o: 0, c: 7 }, 'ok', 'dpClosed'],
  ];
  for (const [id, nm, v, exp, key] of cases) { const n0 = (await recs(p)).length; const x = await record(p, 'pr01', v, exp === 'ok' ? 'uji manual' : '');
    let needNC = false;
    if (exp !== 'ok') { needNC = /No\. NC/.test(x.st) || /No\. NC/.test(x.lbl); await p.fill('#in-note', 'NC-001 uji'); await p.click('#saveBtn'); await sleep(1800); }
    const last = (await recs(p)).slice(-1)[0], saved = (await recs(p)).length === n0 + 1;
    T(id, nm + (exp !== 'ok' ? ' (wajib No. NC)' : ''), saved && last.status === exp && last.lv[key] === exp && (exp === 'ok' || needNC), `status ${last && last.status}, ${key}=${last && last.lv[key]}`); }
  r = await record(p, 'pr01', { s: 80, h: 55, o: 0, c: 12 }, 'uji');
  T('C15', 'Suhu tidak wajar (80 °C) ditolak sebelum disimpan', /tidak wajar/.test(r.st + r.flags) && r.open, r.st); await p.click('#closeForm');
  r = await record(p, 'pr01', { s: 24, h: 120, o: 0, c: 12 }, 'uji');
  T('C16', 'RH > 100% ditolak', /RH harus|tidak wajar/.test(r.st + r.flags) && r.open, r.st); await p.click('#closeForm');
  r = await record(p, 'pr01', { s: 24, h: 55, o: 12, c: 3 }, 'NC-002');
  T('C17', 'Peringatan bila tekanan pintu terbuka ≥ tertutup (foto kemungkinan tertukar)', /tertukar/.test(r.flags));
  r = await record(p, 'pr02', { s: 24, h: 55 }, 'uji manual');
  T('C18', 'Ruangan tanpa Magnehelic tersimpan hanya dengan foto thermohygro', (await recs(p)).some(e => e.roomId === 'pr02'), r.st);
  const before = (await recs(p)).filter(e => e.roomId === 'pr01').map(e => e.status).join();
  const rr = (await H.store(p, 'config/rooms'))['config/rooms']; rr.rooms[0].tAlert = 22; await H.put(p, 'config/rooms', rr); await sleep(600);
  const after = (await recs(p)).filter(e => e.roomId === 'pr01').map(e => e.status).join();
  T('C19', 'Status catatan lama tidak berubah bila batas ruangan diubah belakangan', before === after);
  await openRoom(p, 'pr02'); await p.click('#liburBtn'); await sleep(600);
  const noWhy = (await p.textContent('#saveStatus')).trim(), libBefore = (await recs(p)).filter(e => e.type === 'libur').length;
  await p.fill('#in-note', 'Libur nasional'); await p.click('#liburBtn'); await sleep(400); if (await p.isVisible('#cfYes')) await p.click('#cfYes'); await sleep(1200);
  const lib = (await recs(p)).find(e => e.type === 'libur');
  T('C20', 'Tandai libur tersimpan dengan operator & waktu', lib && lib.operatorId && lib.waktu);
  T('C21', 'Tandai libur mewajibkan alasan & tercatat di log aktivitas', libBefore === 0 && /alasan libur/.test(noWhy) && lib && lib.catatan === 'Libur nasional' && Object.values(await H.store(p, 'audit')).some(e => e.act === 'record.libur'), noWhy.slice(0, 60));
  const rows = await ev(p, () => { const room = __gs.S.rooms[0], h = { x: { entries: [
    { id: 'a', type: 'catat', roomId: room.id, waktu: '2026-10-03T09:10:00', suhu: 21, status: 'ok' },
    { id: 'b', type: 'catat', roomId: room.id, waktu: '2026-10-03T12:30:00', suhu: 23, status: 'ok' },
    { id: 'c', type: 'catat', roomId: room.id, waktu: '2026-10-03T15:00:00', suhu: 25, status: 'ok' },
    { id: 'd', type: 'catat', roomId: room.id, waktu: '2026-10-04T08:00:00', suhu: 22, status: 'ok' } ] } };
    const r = __gs.formRows(room, '2026-10', h); return { d3: r[3], d4: r[4], d5: r[5] }; });
  T('C22', 'Formulir memakai catatan jam 11.00–14.00 bila ada lebih dari satu catatan sehari', rows.d3.suhu === '23' && rows.d3.jam === '12.30', JSON.stringify(rows.d3));
  T('C23', 'Hari tanpa catatan di jam 11–14 tetap terisi, diberi keterangan "Di luar jam 11-14"', rows.d4.suhu === '22' && /luar jam/.test(rows.d4.ket), JSON.stringify(rows.d4));
  T('C24', 'Hari tanpa catatan sama sekali ditampilkan "-" (tidak diisi otomatis)', rows.d5.suhu === '-', JSON.stringify(rows.d5));
  await ev(p, () => __gs.switchDept('qc')); await sleep(800);
  await H.put(p, 'config/rooms_qc', { rooms: [R('qc01', 'QC01', { hasDp: false, dpAlert: null, dpAct: null, std: 'lab', tLo: 20, tHi: 28, tAlert: 27, tAct: 28, rhOn: false })] }); await sleep(800);
  r = await record(p, 'qc01', { s: 24 }, 'uji manual');
  const histHas = await ev(p, async () => { const s = await __db.collection(__gs.DCOL('records')).where('month', '==', new Date().toISOString().slice(0, 7)).get(); return s.docs.some(d => d.data().roomId === 'qc01'); });
  T('C25', 'Catatan departemen QC tersimpan di koleksi QC dan muncul di Riwayat/ekspor QC', histHas);
  const grid = await ev(p, () => document.querySelector('#roomGrid [data-room="qc01"]')?.textContent || '');
  T('C26', 'Setelah disimpan, ruangan QC tampil "sudah dicatat" di layar Catat', !/Belum dicatat/.test(grid), grid.replace(/\s+/g, ' ').slice(0, 80));
  T('C99', 'Tidak ada galat skrip', !p.errs.length, p.errs.slice(0, 2).join(' | '));
  H.report('C_catat'); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
