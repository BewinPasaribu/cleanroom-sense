// Menyalakan server CleanRoom Sense pada port acak dengan folder data sementara (dihapus saat selesai). Dipakai oleh uji.
const { spawn } = require('child_process'), path = require('path'), fs = require('fs'), os = require('os'), net = require('net');
const PROYEK = process.env.PROYEK || path.join(__dirname, '..', 'proyek');
const portBebas = () => new Promise(ok => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
async function mulaiServer(env = {}) {
  const port = await portBebas(), data = fs.mkdtempSync(path.join(os.tmpdir(), 'gsense-uji-')), url = `http://127.0.0.1:${port}/`;
  const ch = spawn(process.execPath, ['--no-warnings', path.join(PROYEK, 'server', 'server.mjs')], { env: { ...process.env, GS_PORT: String(port), GS_HOST: '127.0.0.1', GS_DATA: data, GS_KONFIG: path.join(data, 'tidak-ada.json'), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = ''; ch.stdout.on('data', d => log += d); ch.stderr.on('data', d => log += d);
  for (let i = 0; i < 80; i++) { try { const r = await fetch(url + 'api/status'); if (r.ok) break; } catch (e) {} if (ch.exitCode != null) throw new Error('server berhenti: ' + log); await new Promise(r => setTimeout(r, 100)); }
  return { url, data, port, log: () => log, henti: () => new Promise(ok => { ch.once('exit', () => { try { fs.rmSync(data, { recursive: true, force: true }); } catch (e) {} ok(); }); ch.kill('SIGTERM'); }) };
}
module.exports = { mulaiServer, PROYEK };
