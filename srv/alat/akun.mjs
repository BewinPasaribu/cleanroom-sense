#!/usr/bin/env node
// CleanRoom Sense · pertolongan dari sisi server untuk akun (dipakai bila admin lupa password atau terkunci di luar).
//   node akun.mjs --daftar                              daftar akun (nama, NIK, peran, departemen, aktif)
//   node akun.mjs --reset "Nama Lengkap" --pw sementara1   pasang password sementara; wajib diganti saat login; sesi lama akun itu mati
//   node akun.mjs --reset-nik 1001 --pw sementara1
// Tindakan ini melewati aplikasi, jadi TIDAK tercatat di Log aktivitas aplikasi. Catat sendiri di catatan perubahan IT.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { args, proyek, folderData } from './lib.mjs';

const a = args(), dir = proyek(a), data = folderData(a, dir);
if (!fs.existsSync(path.join(data, 'gsense.db'))) { console.error('Database tidak ditemukan di ' + data); process.exit(1); }
const { bukaPenyimpanan } = await import(pathToFileURL(path.join(dir, 'server', 'penyimpanan.mjs'))), P = bukaPenyimpanan(data);
const ops = P.daftar('operators');
if (a.daftar) {
  console.log('id          aktif  admin  dept   peran     NIK       nama');
  for (const { id, data: o } of ops) console.log(`${id.padEnd(11)} ${(o.active === false ? 'tidak' : 'ya').padEnd(6)} ${(o.super ? 'super' : o.admin ? 'ya' : '-').padEnd(6)} ${String(o.dkey || 'prod').padEnd(6)} ${String(o.role || 'operator').padEnd(9)} ${String(o.empNo || '-').padEnd(9)} ${o.name}${P.akun(id) ? '' : '  (belum punya password)'}`);
  P.tutup(); process.exit(0);
}
const cari = typeof a.reset === 'string' ? ops.filter(x => String(x.data.name || '').trim().toLowerCase() === a.reset.trim().toLowerCase()) : typeof a['reset-nik'] === 'string' ? ops.filter(x => String(x.data.empNo || '') === a['reset-nik']) : null;
if (!cari || typeof a.pw !== 'string') { console.error('Pakai: node akun.mjs --daftar   |   --reset "<nama>" --pw <password sementara>   |   --reset-nik <NIK> --pw <password sementara>'); P.tutup(); process.exit(2); }
if (cari.length !== 1) { console.error(cari.length ? 'Lebih dari satu akun cocok; pakai --reset-nik.' : 'Akun tidak ditemukan. Lihat --daftar.'); P.tutup(); process.exit(1); }
if (a.pw.length < 6) { console.error('Password minimal 6 karakter.'); P.tutup(); process.exit(1); }
const op = cari[0].id, g = crypto.randomBytes(16);
P.akunTulis(op, g, crypto.scryptSync(a.pw, g, 64, { N: 16384, r: 8, p: 1 }), crypto.randomBytes(6).toString('base64url'), true); P.sesiHapusOp(op);
console.log(`Password sementara dipasang untuk "${cari[0].data.name}" (${op}). Wajib diganti saat login. Sesi lama akun ini sudah tidak berlaku.${cari[0].data.active === false ? '\nPERHATIAN: akun ini berstatus nonaktif; aktifkan lewat aplikasi oleh admin lain.' : ''}`);
P.tutup();
