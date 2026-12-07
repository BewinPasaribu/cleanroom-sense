// profil alat untuk tangkapan layar slide (dari foto th_30 & g_31)
function circle3(a, b, c) { const ax = a.x * 3, ay = a.y * 4, bx = b.x * 3, by = b.y * 4, cx = c.x * 3, cy = c.y * 4, d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d, uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
  return { cx: ux / 3, cy: uy / 4, r: Math.hypot(ax - ux, ay - uy) / 3, zeroAng: Math.atan2(ay - uy, ax - ux), maxAng: Math.atan2(cy - uy, cx - ux) }; }
const T = JSON.parse(process.env.TAPS || '[[0.38,0.43],[0.579,0.405],[0.69,0.43]]').map(([x, y]) => ({ x, y }));
const g = circle3(...T);
const BX = JSON.parse(process.env.BOX || '{"suhu":{"x":0.22,"y":0.265,"w":0.37,"h":0.16,"dec":1},"rh":{"x":0.43,"y":0.44,"w":0.22,"h":0.115,"dec":0}}');
module.exports = { thermo: [{ id: 'th1', kind: 'thermo', name: 'Thermohygro digital TH-06', boxes: BX, slant: 0 }],
  gauge: [{ id: 'gg1', kind: 'gauge', name: 'Magnehelic 0–60 Pa', minVal: 0, maxVal: +(process.env.MAXV || 50), step: 2, ...g, rIn: 0.5, rOut: 1.0, occ: { x: -0.45, y: -0.72, w: 1.1, h: 0.6 } }] };
