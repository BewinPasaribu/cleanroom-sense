// Data TIRUAN untuk menguji AI pemeriksa tanpa foto pabrik: ringkasan gambar Magnehelic (16 jarak x 64 sudut) dengan
// jarum gelap di sudut yang sesuai nilai, garis skala, derau, dan pusat yang sedikit meleset. Bukan data alat sungguhan.
export function tiruanG(n, { benih = 7, labelAcak = false } = {}) {
  let s = benih; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, out = [];
  for (let i = 0; i < n; i++) {
    const nilai = 4 + Math.floor(r() * 53), x = new Uint8Array(1024), terang = 170 + r() * 70, geser = (r() - 0.5) * 1.0;
    const kol = v => { const t = (-135 + 270 * v / 60 + 360) % 360; return t / 360 * 64 + geser; };
    for (let a = 0; a < 16; a++) for (let b = 0; b < 64; b++) x[a * 64 + b] = Math.max(0, Math.min(255, terang + (r() - 0.5) * 50));
    for (let v = 0; v <= 60; v += 10) { const c = Math.round(kol(v)) & 63; for (let a = 11; a < 16; a++) x[a * 64 + c] = 60; }
    const c0 = kol(nilai); for (let a = 0; a < 14; a++) for (let b = Math.floor(c0 - 1); b <= Math.ceil(c0 + 1); b++) { const w = Math.max(0, 1 - Math.abs(b - c0)); const j = (b + 64) & 63; x[a * 64 + j] = Math.round(x[a * 64 + j] * (1 - w) + 25 * w); }
    const u = r(); let mesin, yakin;
    if (u < 0.08) { mesin = null; yakin = false; } else if (u < 0.16) { mesin = nilai + (r() < 0.5 ? -1 : 1) * (6 + r() * 8); yakin = true; } else if (u < 0.26) { mesin = nilai + (r() - 0.5) * 6; yakin = false; } else { mesin = nilai + (r() - 0.5) * 1.2; yakin = true; }
    out.push({ x, nilai: labelAcak ? 4 + Math.floor(r() * 53) : nilai, mesin: mesin == null ? null : Math.round(mesin * 10) / 10, yakin, waktu: `2027-01-01T12:${String(Math.floor(i / 60) % 60).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}`, dept: 'prod' });
  }
  return out;
}
