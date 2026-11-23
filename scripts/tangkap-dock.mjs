// Tangkapan layar dock Obrolan: tertutup, utas terbuka, rapat 3 agen (server uji terisolasi, mode simulasi tanpa kunci AI).
// Pakai: node scripts/tangkap-dock.mjs <sebelum|sesudah> [port] [tema dark|light]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , tag = 'sesudah', port = '4647', tema = 'dark'] = process.argv;
const out = path.join(ROOT, 'docs/visual-review/rombak-halaman/dock', tag); fs.mkdirSync(out, { recursive: true });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-dock-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; const L = (m) => console.log(m);
const denyut = () => c.kirim('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5 + (Date.now() % 7), y: 5 }).catch(() => {});
const tunggu = async (expr, batas = 120000) => { const s = Date.now(); while (Date.now() - s < batas) { try { if (await c.eval(expr)) return true; } catch { /* ulangi */ } await denyut(); await tidur(400); } return false; };
const jeda = async (ms) => { const s = Date.now(); while (Date.now() - s < ms) { await denyut(); await tidur(200); } };
const kirim = (t) => c.eval(`import('/js/obrolan-view.js').then((m) => m.ObrolanView.ctl.send({ input: ${JSON.stringify(t)} }))`);
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum siap */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1440, 900, { tema });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  await c.eval(`localStorage.setItem('ui-theme','${tema}')`).catch(() => {});
  L('3D siap: ' + await tunggu(`(async () => { const m = await import('/js/views.js'); return !!m.officeApi()?.focusScreen && m.officeApi().hasAvatar('owner'); })()`));
  await tunggu(`!!document.querySelector('#pmIn')`, 30000); await jeda(1500);
  await c.foto(path.join(out, `dock-tertutup-${tema}.png`));
  await kirim('Halo, tolong jelaskan singkat apa yang bisa kamu bantu hari ini'); await jeda(7000);
  await kirim('Terima kasih. Dan siapa saja yang sedang bekerja sekarang?'); await jeda(7000);
  await c.foto(path.join(out, `utas-terbuka-${tema}.png`));
  await c.eval(`import('/js/obrolan-view.js').then((m) => m.ObrolanView.ctl.send({ input: 'Rapat singkat dengan Hendra, Dewi, dan Aldi: bagaimana prioritas bulan ini?' }))`); await jeda(12000);
  await c.foto(path.join(out, `rapat-3-agen-${tema}.png`));
  L('galat JS: ' + JSON.stringify([...c.galat].map((x) => String(x).slice(0, 200))));
} catch (e) { L('GALAT ' + e.message); } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } }
