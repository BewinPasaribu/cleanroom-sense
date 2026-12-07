// MODUL V — layar kamera di HP: setelah memotret, foto tidak boleh menutupi tulisan hasil; tombol selalu terlihat
const H = require('./h.js'), { T, ev, sleep } = H, path = require('path'), fs = require('fs'), seed = require('./seed.js');
(async () => { const b = await H.browser(); let errs = []; let i = 0;
  for (const [w, h] of [[390, 664], [375, 560], [430, 740]]) {
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, timezoneId: 'Asia/Jakarta' });
    await ctx.addInitScript({ path: path.join(__dirname, 'mock.js') }); await ctx.addInitScript(() => { window.GS_WELCOME = { enabled: false }; });
    const p = await H.page(b, { ctx }); await H.setupFirst(p, 'Admin Super', 'rahasia1'); await seed(p); await H.login(p, 'Admin Super', 'rahasia1'); await sleep(800);
    await H.go(p, 'catat'); await sleep(800); await p.click('#roomGrid [data-room="a1"]'); await sleep(700);
    const f = path.join(__dirname, 'img', 'g_31.jpg'), now = new Date(); fs.utimesSync(f, now, now);
    await p.click('#shot-gClosed [data-cam]'); await sleep(800); await p.setInputFiles('#camFile', f); await sleep(6000);
    const r = await ev(p, () => { const fr = document.querySelector('#frame').getBoundingClientRect(), c = document.querySelector('#ctl'), cr = c.getBoundingClientRect(), lbl = c.querySelector('small, .hint'), lr = lbl.getBoundingClientRect(), bt = c.querySelector('[data-act=retake]').getBoundingClientRect();
      return { fotoBawah: Math.round(fr.bottom), panelAtas: Math.round(cr.top), tulisanAtas: Math.round(lr.top), tombolBawah: Math.round(bt.bottom), layar: innerHeight, gulir: c.scrollHeight <= c.clientHeight || getComputedStyle(c).overflowY === 'auto' }; });
    T('V0' + (++i), `HP ${w}×${h}: foto tidak menutupi tulisan hasil, panel bisa digulir, tombol Foto ulang terlihat`, r.fotoBawah <= r.panelAtas + 1 && r.tulisanAtas >= r.panelAtas && r.tombolBawah <= r.layar && r.gulir, JSON.stringify(r));
    errs = errs.concat(p.errs); await ctx.close();
  }
  T('V99', 'Tidak ada galat skrip', !errs.length, errs.slice(0, 2).join(' | '));
  H.report('V_layar'); await b.close();
})().catch(e => { console.error('ERR', e); process.exit(2); });
