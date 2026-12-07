// Uji aturan keamanan server CleanRoom Sense langsung lewat API (tanpa browser): setiap hal yang TIDAK boleh, dicoba dan harus ditolak.
//   node t_aturan.mjs        (proyek: ../proyek, atau PROYEK=<folder berisi server/ dan public/>)
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), { mulaiServer } = require('./mulai-server.js'), DI = path.dirname(fileURLToPath(import.meta.url));
const R = { ok: 0, bad: 0, rows: [] };
const T = (id, name, c, info = '') => { c ? R.ok++ : R.bad++; R.rows.push({ id, name, pass: !!c, info: String(info) }); console.log(`${c ? 'LULUS' : 'GAGAL'}  ${id}  ${name}${info !== '' ? '  — ' + info : ''}`); };
const srv = await mulaiServer(), U = srv.url;
/** pelaku dengan kuki sendiri */
function pelaku() { let kuki = ''; const x = async (m, jalur, isi, opsi = {}) => { const h = { ...(opsi.h || {}) }; if (kuki) h.Cookie = kuki; let body; if (isi !== undefined) { if (opsi.mentah) { body = isi; h['Content-Type'] = opsi.mentah; } else { body = JSON.stringify(isi); h['Content-Type'] = 'application/json'; } }
    const r = await fetch(U + 'api/' + jalur, { method: m, headers: h, body }), sc = r.headers.get('set-cookie'); if (sc) kuki = /gs_sesi=([^;]*)/.exec(sc)[1] ? 'gs_sesi=' + /gs_sesi=([^;]*)/.exec(sc)[1] : ''; let o = null; try { o = await r.json(); } catch (e) {} return { s: r.status, o, sc }; };
  x.masuk = async (op, pw, ingat) => x('POST', 'masuk', { op, pw, ingat }); x.kuki = () => kuki; x.setKuki = k => { kuki = k; }; return x; }
const tamu = pelaku(), A = pelaku(), O = pelaku(), SP = pelaku(), H = pelaku(), Q = pelaku(), X = pelaku();
const id = { A: 'oadmin0001', O: 'ooper00001', S: 'ospv000001', H: 'ohead00001', Q: 'oqcadm0001', X: 'oqcop00001', B: 'obuang0001' };
const entri = (op, extra = {}) => ({ id: 'e' + Math.random().toString(36).slice(2, 10), type: 'catat', roomId: 'r1', operatorId: op, operatorName: 'x', ms: Date.now(), suhu: 24, status: 'ok', ...extra });
const tambah = (who, kol, doc, e, dasar = { roomId: 'r1', month: '2026-11' }) => who('POST', `dok/${kol}/${doc}/tambah`, { medan: 'entries', item: e, dasar });
const mundurkanSandi = (op, menit) => { const db = new DatabaseSync(path.join(srv.data, 'gsense.db')); db.prepare('UPDATE sesi SET sandi_pada = sandi_pada - ? WHERE op = ?').run(menit * 60000, op); db.close(); };

// ---------- persiapan: akun pertama, lalu operator/SPV/Dept Head Pharma dan admin + operator QC ----------
T('K01', 'Belum login: daftar operator, ruangan, catatan dan foto tidak bisa dibaca', (await Promise.all([tamu('GET', 'kol/operators'), tamu('GET', 'dok/config/rooms'), tamu('GET', 'kol/records'), tamu('GET', 'foto/202611_abc.jpg'), tamu('GET', 'arus')])).every(r => r.s === 401 || r.s === 403));
const aw = await tamu('POST', 'awal', { opId: id.A, opDoc: { name: 'Admin Satu', dkey: 'prod', super: true }, pw: 'rahasia1', keys: ['n:admin satu'] });
const aw2 = await tamu('POST', 'awal', { opId: 'openyusup1', opDoc: { name: 'Penyusup' }, pw: 'rahasia1', keys: ['n:penyusup'] });
T('K02', 'Akun pertama hanya bisa dibuat sekali; percobaan kedua ditolak', aw.s === 200 && aw2.s === 403, aw.s + ' / ' + aw2.s);
const mA = await A.masuk(id.A, 'rahasia1');
T('K03', 'Kuki sesi: HttpOnly dan SameSite=Strict (tidak bisa dibaca skrip, tidak ikut permintaan dari situs lain)', mA.s === 200 && /HttpOnly/.test(mA.sc) && /SameSite=Strict/.test(mA.sc) && !('sandi' in mA.o), mA.sc);
const buat = async (who, op, nama, nik, extra, pw = 'awal123') => { const a = await who('POST', 'akun', { op, pw, mustChange: true }), b = await who('PUT', 'dok/operators/' + op, { name: nama, empNo: nik, active: true, parafV: 0, createdAt: new Date().toISOString(), ...extra }), c = await who('POST', 'kunci', { op, nama: 'n:' + nama.toLowerCase(), nik: 'k:' + nik, lama: [] }); return [a.s, b.s, c.s]; };
const siap = async (who, op, baru) => { await who.masuk(op, 'awal123'); return (await who('POST', 'ganti-password', { baru })).s; };
const b1 = [await buat(A, id.O, 'Andi Oper', '1001', { dkey: 'prod', role: 'operator' }), await buat(A, id.S, 'Sari Spv', '2001', { dkey: 'prod', role: 'spv' }), await buat(A, id.H, 'Hadi Head', '3001', { dkey: 'prod', role: 'head' }), await buat(A, id.Q, 'Qori Admin', '4001', { dkey: 'qc', role: 'operator', admin: true }), await buat(A, id.B, 'Buang Saja', '9001', { dkey: 'prod', role: 'operator' })];
T('K04', 'Admin membuat akun operator, SPV, Dept Head dan admin QC', b1.flat().every(s => s === 200), JSON.stringify(b1));

await O.masuk(id.O, 'awal123');
const w0 = [await O('GET', 'kol/operators'), await tambah(O, 'records', 'r1_202611', entri(id.O)), await O('PUT', 'dok/models/m1', { a: 1 })];
T('K05', 'Password sementara: boleh membaca, belum boleh menulis apa pun', w0[0].s === 200 && w0[1].s === 403 && w0[2].s === 403, w0.map(r => r.s).join('/'));
const g = [(await O('POST', 'ganti-password', { baru: '123' })).s, (await O('POST', 'ganti-password', { baru: 'andiPass1' })).s, await siap(SP, id.S, 'sariPass1'), await siap(H, id.H, 'hadiPass1'), await siap(Q, id.Q, 'qoriPass1')];
T('K06', 'Ganti password sendiri: terlalu pendek ditolak, yang sah diterima', g[0] === 400 && g.slice(1).every(s => s === 200), g.join('/'));
const bx = await buat(Q, id.X, 'Xena Qc', '5001', { dkey: 'qc', role: 'operator' }); await siap(X, id.X, 'xenaPass1');

// ---------- yang tidak pernah terbuka ----------
const rahasia = await Promise.all(['kol/akun', 'kol/sesi', 'kol/kunci_login', 'kol/meta', 'kol/cred', 'kol/foto', 'dok/akun/' + id.O, 'dok/meta/rahasia'].map(u => A('GET', u)));
T('K07', 'Tabel akun, sesi, kunci login dan rahasia server tidak bisa dibaca lewat aplikasi, admin sekalipun', rahasia.every(r => r.s === 403), rahasia.map(r => r.s).join('/'));
const ak = await A('GET', 'akun/' + id.O), akLain = await O('GET', 'akun/' + id.S);
T('K08', 'Keadaan akun: tanpa password/hash; operator tidak bisa melihat akun orang lain', ak.s === 200 && !JSON.stringify(ak.o).match(/sandi|garam|hash/i) && akLain.s === 403, JSON.stringify(ak.o));
const c1 = await tamu('POST', 'cari', { keys: ['k:1001'] }), c2 = await tamu('POST', 'cari', { keys: ['k:7777'] }), c3 = await tamu('POST', 'cari', { keys: ['k:7777'] }), m2 = await tamu.masuk(c2.o.op, 'apa saja');
T('K09', 'NIK yang tidak terdaftar tidak bisa dibedakan dari yang terdaftar (id samaran tetap, jawaban login sama)', c1.o.op === id.O && /^o[a-z0-9]{8}$/.test(c2.o.op) && c2.o.op === c3.o.op && m2.s === 401 && m2.o.code === 'wrong-password', c2.o.op + ' ' + m2.o.code);

// ---------- hak operator ----------
const o1 = await Promise.all([O('PUT', 'dok/config/rooms', { rooms: [] }), O('PUT', 'dok/operators/' + id.O, { name: 'Andi Oper', dkey: 'prod', admin: true }), O('PATCH', 'dok/operators/' + id.O, { admin: true }), O('PUT', 'dok/parafs/' + id.O + '_1', { x: 1 }), O('POST', 'akun', { op: id.S, pw: 'curi1234' }), O('POST', 'kunci', { op: id.S, nama: 'n:andi oper' }), O('DELETE', 'dok/operators/' + id.B)]);
T('K10', 'Operator tidak bisa mengubah ruangan, menjadikan dirinya admin, mengubah paraf, mereset/menghapus akun orang', o1.every(r => r.s === 403), o1.map(r => r.s).join('/'));
const mo = [await O('PUT', 'dok/models/m1', { n: 1 }), await O('PUT', 'dok/train/m1_0', { profId: 'm1' }), await O('DELETE', 'dok/models/m1'), await A('DELETE', 'dok/models/m1')];
T('K11', 'Model & contoh belajar: operator boleh menambah, hanya admin yang boleh menghapus', mo.map(r => r.s).join('/') === '200/200/403/200', mo.map(r => r.s).join('/'));

// ---------- catatan: hanya bisa ditambah, atas nama sendiri, dengan jam server ----------
const e1 = entri(id.O), r1 = await tambah(O, 'records', 'r1_202611', e1), r2 = await tambah(O, 'records', 'r1_202611', entri(id.O));
const lihat = async () => (await O('GET', 'dok/records/r1_202611')).o.data;
T('K12', 'Operator menambah catatan atas nama sendiri', r1.s === 200 && r2.s === 200 && (await lihat()).entries.length === 2);
const d0 = await lihat(), jahat = await Promise.all([
  tambah(O, 'records', 'r1_202611', entri(id.S)),                                               // atas nama orang lain
  tambah(O, 'records', 'r1_202611', entri(id.O, { ms: Date.now() - 2 * 3600000 })),             // jam dimundurkan 2 jam
  tambah(O, 'records', 'r1_202611', entri(id.O, { ms: Date.now() + 2 * 3600000 })),             // jam dimajukan 2 jam
  tambah(O, 'records', 'r1_202611', entri(id.O, { ms: 'kemarin' })),
  O('PUT', 'dok/records/r1_202611', { ...d0, entries: [d0.entries[0]] }),                        // menghapus entri
  O('PUT', 'dok/records/r1_202611', { ...d0, entries: [{ ...d0.entries[0], suhu: 20 }, d0.entries[1], entri(id.O)] }), // mengubah entri lama sambil menambah
  O('PATCH', 'dok/records/r1_202611', { entries: [] }),
  O('PUT', 'dok/records/r1_202611', { ...d0, roomId: 'r9', entries: [...d0.entries, entri(id.O)] }), // memindah ke ruangan lain
  tambah(O, 'records', 'r1_202611', entri(id.O), { roomId: 'r9', month: '2026-11' }),
  O('DELETE', 'dok/records/r1_202611'), A('DELETE', 'dok/records/r1_202611'), A('PUT', 'dok/records/r1_202611', { ...d0, entries: [] })]);
T('K13', 'Catatan tidak bisa: atas nama orang lain, jam dimundurkan/dimajukan, dihapus, diubah, dipindah ruangan (admin pun tidak)', jahat.every(r => r.s === 403) && (await lihat()).entries.length === 2 && JSON.stringify((await lihat()).entries[0]) === JSON.stringify(d0.entries[0]), jahat.map(r => r.s).join('/'));

// ---------- pemisahan departemen ----------
const dp = [await tambah(X, 'records', 'r1_202611', entri(id.X)), await tambah(X, 'records_qc', 'q1_202611', entri(id.X)), await tambah(O, 'records_qc', 'q1_202611', entri(id.O)), await tambah(A, 'records_qc', 'q1_202611', entri(id.A))];
T('K14', 'Operator QC tidak bisa mencatat di Pharma dan sebaliknya; admin Pharma boleh lintas departemen', dp.map(r => r.s).join('/') === '403/200/403/200', dp.map(r => r.s).join('/'));
const qa = [await Q('PUT', 'dok/config/rooms_qc', { rooms: [] }), await Q('PUT', 'dok/config/rooms', { rooms: [] }), await Q('PUT', 'dok/operators/onewprod01', { name: 'Baru', dkey: 'prod' }), await Q('PUT', 'dok/operators/onewqc0001', { name: 'Baru', dkey: 'qc', super: true }),
  await Q('POST', 'akun', { op: id.O, pw: 'curi1234' }), await Q('PATCH', 'dok/operators/' + id.O, { active: false }), await Q('PATCH', 'dok/operators/' + id.X, { dkey: 'prod' }), await Q('PATCH', 'dok/operators/' + id.X, { super: true }), await Q('PATCH', 'dok/operators/' + id.A, { admin: false }), await Q('PATCH', 'dok/operators/' + id.X, { role: 'spv' })];
T('K15', 'Admin QC: boleh mengatur QC; tidak bisa mengatur Pharma, membuat super admin, memindah departemen, menyentuh akun Pharma', bx.every(s => s === 200) && qa.map(r => r.s).join('/') === '200/403/403/403/403/403/403/403/403/200', qa.map(r => r.s).join('/'));

// ---------- tanda tangan ----------
const sg = { roomId: 'r1', month: '2026-11', spv: { opId: id.S, at: 'x' } };
const s1 = [await O('PUT', 'dok/signoffs/r1_202611', { ...sg, spv: { opId: id.O } }), await SP('PUT', 'dok/signoffs/r1_202611', { ...sg, spv: { opId: id.H } }), await SP('PUT', 'dok/signoffs/r1_202611', { ...sg, head: { opId: id.H } }), await SP('PUT', 'dok/signoffs_qc/q1_202611', sg)];
mundurkanSandi(id.S, 11); const s2 = await SP('PUT', 'dok/signoffs/r1_202611', sg), ul = [(await SP('POST', 'ulang', { pw: 'salah' })).o.ok, (await SP('POST', 'ulang', { pw: 'sariPass1' })).o.ok], s3 = await SP('PUT', 'dok/signoffs/r1_202611', sg);
T('K16', 'Tanda tangan SPV: hanya SPV, atas nama sendiri, departemen sendiri, dan password dimasukkan ≤10 menit terakhir', s1.every(r => r.s === 403) && s2.s === 403 && ul[0] === false && ul[1] === true && s3.s === 200, s1.map(r => r.s).join('/') + ' basi:' + s2.s + ' segar:' + s3.s);
const h1 = [await H('PUT', 'dok/signoffs/r1_202611', { ...sg, spv: { opId: id.H }, head: { opId: id.H } }), await SP('PATCH', 'dok/signoffs/r1_202611', { head: { opId: id.S } }), await H('PATCH', 'dok/signoffs/r1_202611', { head: { opId: id.S } }), await H('PATCH', 'dok/signoffs/r1_202611', { head: { opId: id.H, at: 'y' } }), await H('PATCH', 'dok/signoffs/r1_202611', { head: { opId: id.H, at: 'z' } }), await H('DELETE', 'dok/signoffs/r1_202611'), await A('DELETE', 'dok/signoffs/r1_202611')];
T('K17', 'Tanda tangan Dept Head: hanya menambah bagian miliknya, sekali; tanda tangan SPV tidak bisa diubah; tidak bisa dihapus', h1.map(r => r.s).join('/') === '403/403/403/200/403/403/403', h1.map(r => r.s).join('/'));

// ---------- jejak audit ----------
const au = { id: 'a1', t: 'x', day: '2026-11-17', month: '2026-11', by: { id: id.O, name: 'Andi', role: 'operator' }, act: 'record.save', obj: { k: 'room', id: 'r1', label: 'R1' }, det: {}, h: 'abc' };
const a1 = [await O('PUT', 'dok/audit/a1', au), await O('PUT', 'dok/audit/a2', { ...au, id: 'a2', by: { ...au.by, id: id.S } }), await O('PUT', 'dok/audit/a1', { ...au, act: 'lain' }), await O('PATCH', 'dok/audit/a1', { act: 'lain' }), await O('DELETE', 'dok/audit/a1'), await A('DELETE', 'dok/audit/a1'), await A('PUT', 'dok/audit/a1', { ...au, det: { x: 1 } })];
T('K18', 'Jejak audit: hanya bisa ditambah atas nama sendiri; tidak bisa diubah atau dihapus siapa pun', a1.map(r => r.s).join('/') === '200/403/403/403/403/403/403', a1.map(r => r.s).join('/'));
const lf = { id: 'l1', t: 'x', day: 'd', month: 'm', by: { id: 'k:1', name: 'k:1', role: null }, act: 'login.fail', obj: { k: 'operator', id: 'k:1', label: 'k:1' }, det: { percobaan: 1 }, h: 'h' };
const a2 = [await tamu('PUT', 'dok/audit/l1', lf), await tamu('PUT', 'dok/audit/l2', { ...lf, id: 'l2', act: 'record.save' }), await tamu('PUT', 'dok/audit/l3', { ...lf, id: 'l3', sisipan: 'x'.repeat(5000) }), await tamu('PUT', 'dok/audit/l4', { ...lf, id: 'l4', by: { ...lf.by, name: 'x'.repeat(200) } }), await tamu('PUT', 'dok/config/rooms', { rooms: [] }), await tamu('PATCH', 'dok/audit/l1', { act: 'x' })];
T('K19', 'Sebelum login hanya log "login gagal" berbentuk tetap yang diterima; isi lain atau lebih besar ditolak', a2[0].s === 200 && a2.slice(1).every(r => r.s === 403 || r.s === 401), a2.map(r => r.s).join('/'));

// ---------- foto ----------
const jpg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
const f1 = await O('POST', 'foto', jpg, { mentah: 'image/jpeg' }), fid = f1.o.id ? f1.o.id.slice(5) : 'x';
const f2 = [await X('GET', 'foto/' + fid), await tamu('GET', 'foto/' + fid), await O('POST', 'foto', Buffer.alloc(800 * 1024, 1), { mentah: 'image/jpeg' }), await O('POST', 'foto', jpg, { mentah: 'text/html' }), await O('DELETE', 'foto/' + fid), await O('PUT', 'foto/' + fid, jpg, { mentah: 'image/jpeg' }), await tamu('POST', 'foto', jpg, { mentah: 'image/jpeg' }), await O('GET', 'foto/..%2F..%2Fgsense.db')];
T('K20', 'Foto bukti: hanya akun sah yang bisa mengunggah/melihat; terlalu besar & jenis lain ditolak; tidak bisa ditimpa atau dihapus', f1.s === 200 && /^foto\/\d{6}_[a-z0-9]+\.jpg$/.test(f1.o.id) && f2[0].s === 200 && f2[1].s === 403 && f2[2].s === 413 && f2[3].s === 400 && f2[4].s === 404 && f2[5].s === 404 && f2[6].s === 403 && f2[7].s === 400 && fs.existsSync(path.join(srv.data, 'foto', fid.split('_')[0], fid.split('_')[1])), f2.map(r => r.s).join('/'));

// ---------- status online & avatar ----------
const pr = [await O('PUT', 'dok/presence/' + id.O, { t: 1 }), await O('PUT', 'dok/presence/' + id.S, { t: 1 }), await O('PUT', 'dok/avatars/' + id.O, { img: 'a' }), await O('PUT', 'dok/avatars/' + id.S, { img: 'a' }), await A('PUT', 'dok/avatars/' + id.S, { img: 'a' }), await O('PUT', 'dok/lainlain/x', { a: 1 })];
T('K21', 'Status online & avatar hanya milik sendiri (atau oleh admin); koleksi yang tidak dikenal ditolak', pr.map(r => r.s).join('/') === '200/403/200/403/200/403', pr.map(r => r.s).join('/'));

// ---------- sesi ----------
const kLama = O.kuki(); await A('POST', 'akun', { op: id.O, pw: 'temp9999', mustChange: true });
const se = [await O('GET', 'kol/operators'), await O.masuk(id.O, 'andiPass1'), await O.masuk(id.O, 'temp9999')];
T('K22', 'Password direset admin: sesi lama langsung mati, password lama tidak berlaku, password baru berlaku', se[0].s === 401 && se[1].s === 401 && se[2].s === 200, se.map(r => r.s).join('/'));
await A('PATCH', 'dok/operators/' + id.X, { active: false }); const non = [await X('GET', 'kol/operators'), await pelaku().masuk(id.X, 'xenaPass1')];
T('K23', 'Akun dinonaktifkan: sesi yang sedang berjalan ditolak dan tidak bisa login lagi', non[0].s === 401 && non[1].s === 401, non.map(r => r.s).join('/'));
mundurkanSandi(id.H, 11); const gp = [(await H('POST', 'ganti-password', { baru: 'hadiBaru1' })).s, (await H('POST', 'ulang', { pw: 'hadiPass1' })).o.ok, (await H('POST', 'ganti-password', { baru: 'hadiBaru1' })).s];
T('K24', 'Ganti password butuh password lama yang baru saja dimasukkan', gp[0] === 403 && gp[1] === true && gp[2] === 200, gp.join('/'));
const P5 = pelaku(), coba = []; for (let i = 0; i < 6; i++) coba.push((await P5.masuk(id.B, 'salah' + i)).s); const benar = await P5.masuk(id.B, 'awal123');
T('K25', 'Lima kali password salah: akun dikunci sementara, password benar pun ditolak selama terkunci', coba.slice(0, 5).every(s => s === 401) && coba[5] === 429 && benar.s === 429, coba.join('/') + ' benar:' + benar.s);
const ke = await SP('POST', 'keluar', {}), sk = await SP('GET', 'kol/operators');
T('K26', 'Keluar: sesi dihapus di server', ke.s === 200 && sk.s === 401);

// ---------- serangan dari situs lain & berkas ----------
const cs = [await A('PUT', 'dok/config/rooms', { rooms: [] }, { h: { Origin: 'https://situs-jahat.example' } }), await A('POST', 'akun', { op: id.S, pw: 'curi1234' }, { h: { Origin: 'https://situs-jahat.example' } }), await A('PUT', 'dok/config/rooms', { rooms: [] }, { h: { Origin: U.slice(0, -1) } }), await A('PUT', 'dok/config/rooms', 'rooms=1', { mentah: 'application/x-www-form-urlencoded' })];
T('K27', 'Permintaan yang datang dari situs lain atau dari formulir biasa ditolak, walau admin sedang login', cs.map(r => r.s).join('/') === '403/403/200/400', cs.map(r => r.s).join('/'));
const st = await Promise.all(['', 'server/server.mjs', '..%2Fserver%2Fserver.mjs', '..%2Fdata%2Fgsense.db', 'data/gsense.db', '.env', 'konfig.json', 'package.json', 'ai/rec.onnx', 'ai/ort-wasm-simd.wasm'].map(u => fetch(U + u, { method: u.startsWith('ai/') ? 'HEAD' : 'GET' })));
const hd = st[0].headers, csp = hd.get('content-security-policy') || '';
T('K28', 'Berkas server, database dan pengaturan tidak bisa diunduh; hanya isi public/ yang disajikan', st[0].status === 200 && st.slice(1, 8).every(r => r.status === 404) && st[8].status === 200 && st[9].headers.get('content-type') === 'application/wasm', st.map(r => r.status).join('/'));
T('K29', 'Header keamanan: skrip & sambungan hanya ke situs sendiri, mesin baca diizinkan, tidak bisa dibingkai, tidak disimpan lama', /script-src 'self' 'wasm-unsafe-eval'/.test(csp) && /connect-src 'self'/.test(csp) && !/https?:/.test(csp) && hd.get('x-frame-options') === 'DENY' && hd.get('x-content-type-options') === 'nosniff' && hd.get('cache-control') === 'no-cache' && !!hd.get('etag') && /camera=\(self\)/.test(hd.get('permissions-policy')), csp.slice(0, 70));
const et = await fetch(U, { headers: { 'If-None-Match': hd.get('etag') } }), gz = await fetch(U + 'css/gsense.css', { headers: { 'Accept-Encoding': 'gzip' } });
T('K30', 'Berkas yang tidak berubah dijawab 304; teks dikirim termampat', et.status === 304 && (await gz.text()).length > 1000);
const db = new DatabaseSync(path.join(srv.data, 'gsense.db')), ar = db.prepare('SELECT op, length(sandi) AS n, length(garam) AS g FROM akun').all(), mentah = fs.readFileSync(path.join(srv.data, 'gsense.db')).toString('latin1'); db.close();
T('K31', 'Di database, password hanya berupa hash scrypt 64 byte + garam; teks password tidak ada di berkas database', ar.length >= 6 && ar.every(r => r.n === 64 && r.g === 16) && !/rahasia1|andiPass1|sariPass1|awal123/.test(mentah), ar.length + ' akun');

// ---------- AI pemeriksa berlaku di SEMUA departemen: hanya super admin yang boleh melatih, menyetujui, menolak, mengembalikan ----------
const Y = pelaku(), idY = 'oqcop00002'; await buat(Q, idY, 'Yuda Qc', '5002', { dkey: 'qc', role: 'operator' }); await siap(Y, idY, 'yudaPass1');
const aipPost = (who, j) => who('POST', 'ai-pemeriksa/' + j, { versi: 'x' }), kel = async who => { const r = await who('GET', 'ai-pemeriksa/status'); return r.s === 200 ? r.o.kelola : r.s; };
const tolakQ = await Promise.all(['latih', 'setujui', 'tolak', 'kembalikan'].map(j => aipPost(Q, j))), tolakX = await Promise.all(['latih', 'setujui'].map(j => aipPost(Y, j)));
T('K32', 'AI pemeriksa: admin departemen lain (QC) dan operator tidak bisa melatih/menyetujui/menolak/mengembalikan (403 super-only); status menunjukkan tidak berwenang', tolakQ.every(r => r.s === 403 && r.o && r.o.code === 'super-only') && tolakX.every(r => r.s === 403) && await kel(Q) === false && await kel(Y) === false && await kel(A) === true, JSON.stringify({ q: tolakQ.map(r => r.s + ':' + (r.o && r.o.code)), x: tolakX.map(r => r.s), qk: await kel(Q), ak: await kel(A) }));
const setSuper = (op, v) => { const d = new DatabaseSync(path.join(srv.data, 'gsense.db')); d.prepare("UPDATE dok SET data = json_set(data, '$.super', json(?)) WHERE kol = 'operators' AND id = ?").run(v ? 'true' : 'false', op); d.close(); };
setSuper(idY, true); const kA = await kel(A), kX = await kel(Y), pA = await aipPost(A, 'setujui');
T('K33', 'Bila sudah ada akun super admin, admin Pharma tidak lagi berwenang atas AI pemeriksa; akun super admin berwenang', kA === false && kX === true && pA.s === 403 && pA.o && pA.o.code === 'super-only', JSON.stringify({ kA, kX, pA: pA.s }));
setSuper(idY, false); const kA2 = await kel(A), kX2 = await kel(Y);
T('K34', 'Tanpa akun super admin yang aktif, admin Pharma memegang peran super admin (sama dengan aplikasi); hak kembali seperti semula', kA2 === true && kX2 === false, JSON.stringify({ kA2, kX2 }));

// ---------- ruang foto: kuota & sisa disk (v144) ----------
const fotoDb = (f) => { const d = new DatabaseSync(path.join(srv.data, 'gsense.db')); try { return f(d); } finally { d.close(); } };
fotoDb(d => d.prepare("INSERT INTO foto (id, tipe, ukuran, pada, oleh) VALUES ('209901_uji.jpg', 'image/jpeg', ?, '2099-01-01', 'uji')").run(21 * 1024 ** 3));
const rk1 = await A('GET', 'foto-ringkas'), fk = await Y('POST', 'foto', jpg, { mentah: 'image/jpeg' });
fotoDb(d => d.prepare("DELETE FROM foto WHERE id = '209901_uji.jpg'").run());
const rk2 = await A('GET', 'foto-ringkas'), fo = await Y('POST', 'foto', jpg, { mentah: 'image/jpeg' });
T('K35', 'Kuota foto ditegakkan: bila kuota (20 GB) terlampaui, unggahan ditolak 507 "kuota-penuh" dengan pesan jelas; setelah ada ruang, unggah kembali normal', fk.s === 507 && fk.o && fk.o.code === 'kuota-penuh' && /penuh/.test(fk.o.pesan || '') && fo.s === 200 && rk1.o.bytes > rk1.o.maxBytes, JSON.stringify({ fk: fk.s + ':' + (fk.o && fk.o.code), fo: fo.s }));
T('K36', 'Ringkasan foto untuk admin memuat sisa disk server (peringatan dini sebelum penuh)', rk2.s === 200 && typeof rk2.o.diskBebas === 'number' && rk2.o.diskBebas > 0 && rk2.o.maxBytes === 20 * 1024 ** 3, JSON.stringify({ disk: rk2.o.diskBebas, max: rk2.o.maxBytes }));

// ---------- AI pemeriksa: versi baru tidak menghilangkan jenis alat yang sudah dipakai (v144) ----------
{ const { bukaPenyimpanan } = await import(path.join(require('./mulai-server.js').PROYEK, 'server', 'penyimpanan.mjs')), { tiruanG } = await import(path.join(DI, 'data_tiruan.mjs'));
  const isi = (gAcak, denganDr) => { const D = bukaPenyimpanan(srv.data), cg = tiruanG(1000, { benih: 21, labelAcak: gAcak }), cr = tiruanG(1000, { benih: 33 }), per = {};
    cg.forEach((c, i) => { const bl = `2026-${String(1 + (i % 10)).padStart(2, '0')}`, r = cr[i], ch = { gOpen: { alat: 'g', ch: { g: { kotak: [0, 0, 1, 1], sumber: 'mesin', mesin: c.mesin, yakin: c.yakin, m: Buffer.from(c.x).toString('base64') } } } };
      if (denganDr) ch.thermo = { alat: 'dr', ch: { dr: { kotak: [0, 0, 1, 1], sumber: 'mesin', mesin: r.mesin, yakin: r.yakin, m: Buffer.from(r.x).toString('base64') } } };
      (per[bl] = per[bl] || []).push({ id: 'aip' + i, type: 'catat', roomId: 'r1', operatorId: 'x', waktu: `${bl}-${String(1 + (i % 27)).padStart(2, '0')}T12:${String(i % 60).padStart(2, '0')}:00+07:00`, suhu: 24, rh: r.nilai, dpOpen: c.nilai, dpClosed: c.nilai, latih: ch }); });
    for (const [bl, en] of Object.entries(per)) { D.tulis('records', `r1_${bl.replace('-', '')}`, { roomId: 'r1', month: bl, entries: en }); D.tulis('signoffs', bl, { month: bl, spv: { opId: 'x', name: 'SPV', parafV: 1 } }); } D.tutup(); };
  const latih = async () => { const r = await A('POST', 'ai-pemeriksa/latih', {}); let st = null; for (let i = 0; i < 240; i++) { await new Promise(x => setTimeout(x, 1000)); st = (await A('GET', 'ai-pemeriksa/status')).o; if (!st.berjalan) break; } return { r, v: st.versi.find(v => v.status === 'menunggu' || v.status === 'tidak lulus') }; };
  isi(false, false); const l0 = await latih(); await A.masuk(id.A, 'rahasia1'); const s0 = await A('POST', 'ai-pemeriksa/setujui', { versi: l0.v && l0.v.versi });
  isi(true, true); const l1 = await latih(), v1 = l1.v || {}; await A.masuk(id.A, 'rahasia1'); const s1 = await A('POST', 'ai-pemeriksa/setujui', { versi: v1.versi }), ak = (await A('GET', 'ai-pemeriksa/aktif')).o;
  T('K37', 'Latihan berikutnya: Magnehelic tidak lulus, RH lulus → versi baru tetap memuat model Magnehelic versi lama (asal tercatat); setelah disetujui keduanya dipakai', l0.v && l0.v.lulus.includes('g') && s0.s === 200 && v1.saluran && v1.saluran.g && v1.saluran.g.dibawa === l0.v.versi && v1.saluran.g.hasilKiniPutusan === 'tidak lulus' && v1.lulus.includes('dr') && v1.lulus.includes('g') && s1.s === 200 && ak.versi === v1.versi && ak.saluran.g && ak.saluran.dr && ak.saluran.g.lapis.length === 3,
    JSON.stringify({ v0: l0.v && [l0.v.versi, l0.v.lulus], v1: [v1.versi, v1.lulus, v1.saluran && v1.saluran.g && v1.saluran.g.dibawa, v1.saluran && v1.saluran.dr && v1.saluran.dr.putusan], s0: s0.s, s1: s1.s }).slice(0, 300)); }

console.log(`\n== Aturan keamanan server: ${R.ok} lulus, ${R.bad} gagal`);
fs.mkdirSync(path.join(DI, 'out'), { recursive: true }); fs.writeFileSync(path.join(DI, 'out', 'server_aturan.json'), JSON.stringify(R.rows, null, 1));
await srv.henti(); process.exit(R.bad ? 1 : 0);
