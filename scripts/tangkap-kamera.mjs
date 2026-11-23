// Tangkapan layar kamera dan percakapan: karakter Owner, satu agen, dua agen. Server uji terisolasi.
// Pakai: node scripts/tangkap-kamera.mjs <sebelum|sesudah> [port]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , tag = 'sesudah', port = '4647'] = process.argv;
const out = path.join(ROOT, 'docs/visual-review/rombak-halaman/kamera', tag); fs.mkdirSync(out, { recursive: true });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-kam-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; const L = (m) => console.log(m);
const denyut = () => c.kirim('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5 + (Date.now() % 7), y: 5 }).catch(() => {});
const tunggu = async (expr, batas = 120000) => { const s = Date.now(); while (Date.now() - s < batas) { try { if (await c.eval(expr)) return true; } catch { /* ulangi */ } await denyut(); await tidur(400); } return false; };
const jeda = async (ms) => { const s = Date.now(); while (Date.now() - s < ms) { await denyut(); await tidur(200); } };
const fokus = (detail) => c.eval(`window.dispatchEvent(new CustomEvent('raiverse:fokus-kontak', { detail: ${JSON.stringify(detail)} }))`);
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum siap */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1440, 900, { tema: 'dark' });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  L('3D siap: ' + await tunggu(`(async () => { const m = await import('/js/views.js'); return !!m.officeApi()?.focusScreen && m.officeApi().hasAvatar('owner'); })()`));
  await jeda(2500);
  const ids = JSON.parse(await c.eval(`(async () => JSON.stringify(((await (await fetch('/api/state')).json()).employees || []).filter((e) => e.type === 'ai' && /^(Aldi|Dewi)/.test(e.name)).map((e) => e.id)))()`));
  L('agen: ' + ids.join(','));
  // 1) karakter Owner
  await fokus({ id: 'owner', sisi: 'kanan' }); await jeda(4500); await c.foto(path.join(out, 'owner-1440x900.png'));
  // 2) agen lain
  await fokus({ id: ids[0], sisi: 'kanan' }); await jeda(6000); await c.foto(path.join(out, 'agen-1440x900.png'));
  // 3) dua agen (sesudah: framing grup dan percakapan; sebelum: hanya memfokus satu)
  await fokus(tag === 'sesudah' ? { id: ids[0], ids: ids.slice(0, 2), sisi: 'kanan' } : { id: ids[1], sisi: 'kanan' }); await jeda(6000); await c.foto(path.join(out, 'dua-agen-1440x900.png'));
  L('galat JS: ' + JSON.stringify([...c.galat].map((x) => String(x).slice(0, 200))));
} catch (e) { L('GALAT ' + e.message); } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } }
