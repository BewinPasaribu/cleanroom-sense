// data contoh: 6 ruangan Pharma + catatan bulan ini
module.exports = p => p.evaluate(async () => { const db = window.__db, pad = n => String(n).padStart(2, '0'), d = new Date(), m = `${d.getFullYear()}-${pad(d.getMonth() + 1)}`, mk = m.replace('-', ''), today = d.getDate();
  const R = (id, no, nm, dp) => ({ id, noRuang: no, name: nm, std: 'pharma', tLo: 20, tHi: 27, tAlert: 26, tAct: 27, rhOn: true, rhAlert: 69, rhAct: 70, hasDp: dp, dpAlert: dp ? 6 : null, dpAct: dp ? 5 : null, tKind: 'thermo' });
  const rooms = [R('a1', 'PR01', 'Mix Granulasi', true), R('a2', 'PR02', 'Mixing Tablet', true), R('a3', 'PR03', 'Cetak Tablet', true), R('a4', 'PR04', 'Coating', false), R('a5', 'PR05', 'Kemas Primer', false), R('a6', 'PR06', 'Timbang Bahan Baku', true)];
  await db.doc('config/rooms').set({ rooms });
  const ops = [...db._store.keys()].find(k => k.startsWith('operators/')).split('/')[1];
  let seed = 7; const rnd = () => (seed = (seed * 9301 + 49297) % 233280) / 233280;
  for (const r of rooms) { const entries = [];
    for (let day = 1; day <= today; day++) { if (day === today && (r.id === 'a5' || r.id === 'a6')) continue; const x = rnd(), st = x > .93 ? 'action' : x > .8 ? 'alert' : 'ok', s = st === 'action' ? 27 : st === 'alert' ? 26 : 22 + Math.round(rnd() * 3);
      entries.push({ id: r.id + day, type: 'catat', roomId: r.id, roomName: r.name, noRuang: r.noRuang, operatorId: ops, operatorName: 'Operator Demo', waktu: `${m}-${pad(day)}T${day % 6 ? '12' : '09'}:${pad(10 + Math.round(rnd() * 40))}:00`, suhu: s, rh: 50 + Math.round(rnd() * 12), rhOn: true, dpOpen: 0, dpClosed: r.hasDp ? 10 + Math.round(rnd() * 6) : null, status: st, lv: st === 'ok' ? {} : { suhu: st }, catatan: st === 'ok' ? '' : 'NC-0' + day, baca: { suhu: { metode: rnd() > .2 ? 'otomatis' : 'manual', keyakinan: .9 } }, dibuat: new Date().toISOString() }); }
    await db.doc(`records/${r.id}_${mk}`).set({ roomId: r.id, month: m, entries }); } });
