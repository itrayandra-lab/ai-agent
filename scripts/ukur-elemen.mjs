// Ukur jumlah elemen interaktif yang TERLIHAT di layar awal tiap halaman (tanpa navigasi global), server uji terisolasi.
// Pakai: node scripts/ukur-elemen.mjs <port> [halaman,halaman] [ukuran 1440|390]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , port = '4649', daftar = '', lebar = '1440'] = process.argv;
const HAL = daftar ? daftar.split(',') : ['dashboard', 'pesan', 'tasks', 'brain', 'team', 'settings'];
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-ukur-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; const hasil = {};
const JS = `(() => { const akar = document.querySelector('#lpage') || document.querySelector('#view'); if (!akar) return -1;
  const vis = (e) => { if (e.closest('[hidden]') || (e.checkVisibility && !e.checkVisibility({ contentVisibilityAuto: true, visibilityProperty: true }))) return false; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); if (cs.visibility === 'hidden' || cs.display === 'none' || r.width < 2 || r.height < 2) return false; const p = akar.getBoundingClientRect(); return r.bottom > p.top && r.top < p.bottom && r.right > p.left && r.left < p.right; };
  return [...akar.querySelectorAll('button, a[href], input, select, textarea, summary, [role=button], [role=tab]')].filter(vis).length; })()`;
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum siap */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(+lebar, +lebar === 390 ? 844 : 900, { tema: 'dark' });
  const denyut = () => c.kirim('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5 + (Date.now() % 7), y: 5 }).catch(() => {});
  for (const hal of HAL) {
    await c.buka('about:blank'); await tidur(300); await c.buka(`http://127.0.0.1:${port}/?nointro#${hal}`);
    for (let i = 0; i < 22; i++) { await denyut(); await tidur(250); }
    hasil[hal] = await c.eval(JS).catch(() => -2);
  }
} catch (e) { console.log('GALAT', e.message); } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } }
console.log(JSON.stringify(hasil));
