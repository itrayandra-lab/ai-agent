// Mengukur laci detail kanan (mengambang, tanpa scrim) di 1440x900, 1920x1080, 390x844. Pakai: node scripts/ukur-laci.mjs [port] [folder]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , port = '4673', out = path.join(ROOT, 'docs/visual-review/rombak-halaman/laci')] = process.argv; fs.mkdirSync(out, { recursive: true });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-laci-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; let gagal = 0;
const denyut = () => c.kirim('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5 + (Date.now() % 7), y: 5 }).catch(() => {});
const jeda = async (ms) => { const s = Date.now(); while (Date.now() - s < ms) { await denyut(); await tidur(200); } };
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum siap */ } await tidur(250); }
  c = await bukaChrome();
  for (const [w, h] of [[1440, 900], [1920, 1080], [390, 844]]) {
    await c.ukuran(w, h, { tema: 'light' }); await c.buka('about:blank'); await jeda(400);
    await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
    for (let i = 0; i < 80; i++) { if (await c.eval(`!!document.querySelector('#pmIn')`).catch(() => false)) break; await jeda(500); } await jeda(2000);
    await c.eval(`import('/js/views.js').then((m) => m.agentDrawer('hendra'))`); await jeda(1200); await c.eval(`document.getElementById('drawer').getAnimations().forEach((a) => a.finish())`); await jeda(300);
    const r = JSON.parse(await c.eval(`JSON.stringify((() => { const d = document.getElementById('drawer').getBoundingClientRect(); const hud = document.querySelector('.cam-btns')?.getBoundingClientRect(); return { l: d.left, t: d.top, r: innerWidth - d.right, b: innerHeight - d.bottom, w: d.width, hudBawah: hud ? hud.bottom : 0, scrim: !!document.querySelector('.scrim') }; })())`));
    console.log(w + 'x' + h, JSON.stringify(r));
    if (r.scrim || r.r < 12 || r.t < 12 || r.b < 12 || (w > 900 && r.t < r.hudBawah)) { gagal++; console.log('  GAGAL'); }
    await c.foto(path.join(out, `laci-${w}x${h}.png`));
    await c.eval(`document.getElementById('drawer').querySelector('[data-close]')?.click()`);
  }
  console.log(gagal ? 'ADA GAGAL' : 'laci lolos');
} catch (e) { console.log('GALAT', e.message); } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } }
