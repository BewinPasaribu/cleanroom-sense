const H = require('./h.js'), { ev, sleep, T } = H, path = require('path');
(async () => { const b = await H.browser();
  for (const rm of ['no-preference', 'reduce']) {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: rm, hasTouch: true, isMobile: true });
    await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: true, ms: 6000 }; });
    const p = await H.page(b, { ctx }); await H.setupFirst(p, 'Admin Super', 'rahasia1');
    await p.fill('#lg-name', 'Admin Super'); await p.fill('#lg-pw', 'rahasia1'); await p.click('#lg-go'); await sleep(2200);
    const ang = () => ev(p, () => { const g = document.querySelector('#welcome .wl-svg g'); if (!g) return null; const l = g.transform.animVal; if (!l.numberOfItems) return 0; const m = l.getItem(0).matrix; return Math.round(Math.atan2(m.b, m.a) * 180 / Math.PI); });
    const a1 = await ang(); await sleep(300); const a2 = await ang(); await sleep(300); const a3 = await ang();
    const op = await ev(p, () => getComputedStyle(document.querySelector('#welcome .wl-spin')).opacity);
    await p.screenshot({ path: `shots/wel_${rm}.png` });
    T('W-' + rm, `Layar sambutan (${rm === 'reduce' ? 'HP dengan Kurangi Gerakan' : 'normal'}): cincin berputar`, a1 != null && new Set([a1, a2, a3]).size === 3 && +op > 0.5, `sudut ${a1}° → ${a2}° → ${a3}°, opacity ${op}`);
    await ctx.close(); }
  H.report('W_sambutan'); await b.close(); })().catch(e => { console.error('ERR', e); process.exit(2); });
