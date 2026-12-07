// CleanRoom Sense · fungsi bersama alat bantu tim IT
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));

/** Baca argumen: --kunci nilai, --saklar (true). */
export function args(argv = process.argv.slice(2)) {
  const o = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) { const k = a.slice(2), n = argv[i + 1]; if (n === undefined || n.startsWith('--')) o[k] = true; else { o[k] = n; i++; } }
    else o._.push(a);
  }
  return o;
}
export const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
export const sidik = file => sha256(fs.readFileSync(file)).slice(0, 10); // sama dengan ?v= di index.html

/** Folder proyek (yang berisi server/ dan public/). */
export function proyek(a) {
  const dir = path.resolve(a.proyek || path.join(HERE, '..', 'proyek'));
  if (!fs.existsSync(path.join(dir, 'public', 'index.html'))) { console.error('Folder proyek tidak ditemukan: ' + dir + '\nPakai --proyek <folder yang berisi server/ dan public/>'); process.exit(2); }
  return dir;
}

/** Hitung ulang semua ?v=<sidik> pada index.html, css, dan js/app. Mengembalikan jumlah tautan yang berubah. */
export function perbaruiSidik(dir, { versi } = {}) {
  const pub = path.join(dir, 'public'); let ubah = 0;
  const ganti = (file, re, rel) => {
    const t = fs.readFileSync(file, 'utf8');
    const u = t.replace(re, (m, pre, ref, lama) => {
      const f = path.join(pub, rel(ref)); if (!fs.existsSync(f)) return m;
      const baru = sidik(f); if (baru !== lama) ubah++; return `${pre}${ref}?v=${baru}`;
    });
    if (u !== t) fs.writeFileSync(file, u);
  };
  // 1. gambar di dalam CSS  ->  2. pustaka yang dipanggil dari js/app  ->  3. index.html (urutan penting: sidik berkas induk berubah bila isinya berubah)
  ganti(path.join(pub, 'css', 'gsense.css'), /(url\("\.\.\/)(assets\/img\/[^"?]+)\?v=([0-9a-f]{10})/g, r => r);
  for (const f of fs.readdirSync(path.join(pub, 'js', 'app'))) if (f.endsWith('.js')) ganti(path.join(pub, 'js', 'app', f), /(")(vendor\/[^"?]+)\?v=([0-9a-f]{10})/g, r => r);
  const idx = path.join(pub, 'index.html');
  ganti(idx, /((?:src|href|data-src)=")((?:js|css|vendor|assets)\/[^"?]+)\?v=([0-9a-f]{10})/g, r => r);
  if (versi) {
    const t = fs.readFileSync(idx, 'utf8'), re = /(<meta name="gsense-version" content=")[^"]*(")/;
    if (!re.test(t)) throw new Error('meta gsense-version tidak ditemukan di index.html');
    fs.writeFileSync(idx, t.replace(re, `$1${String(versi).replace(/"/g, '')}$2`));
  }
  return ubah;
}
export function versiSekarang(dir) { const m = fs.readFileSync(path.join(dir, 'public', 'index.html'), 'utf8').match(/<meta name="gsense-version" content="([^"]*)"/); return m ? m[1] : '?'; }

/** Folder data server: --data, atau "data" pada konfig.json proyek, atau <proyek>/data. */
export function folderData(a, dir) {
  if (typeof a.data === 'string') return path.resolve(a.data);
  let k = {}; try { k = JSON.parse(fs.readFileSync(path.join(dir, 'konfig.json'), 'utf8')); } catch (e) {}
  return path.resolve(dir, k.data || './data');
}
