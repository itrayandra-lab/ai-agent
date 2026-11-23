// Regresi sinematik pembuka: zoom-in ±3 dtk dari ketinggian ke karakter, dimulai SETELAH welcome screen membuka, tidak dilewati tanpa input, kamera sungguh berpindah.
// Peramban nyata (Chrome headless), server uji terisolasi, port 4646. Dilewati bila Chrome tidak ada.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cariChrome, bukaChrome, tidur } from '../scripts/lib/chrome-cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADA = !!cariChrome(), port = 4646;
let srv = null, dataDir = null, c = null;
before(async () => {
  if (!ADA) return;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-sinema-'));
  srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: String(port), HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '', AUTH_DISABLED: '1' } });
  for (let i = 0; i < 120; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum siap */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1280, 720);
});
after(async () => {
  try { await c?.tutup(); } catch { /* sudah tutup */ }
  try { srv?.kill(); } catch { /* sudah mati */ }
  if (dataDir) try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ }
});

test('sinematik awal: mulai sesudah gerbang pembuka terbuka, ±3 dtk, kamera turun dan mendekat, tidak dilewati tanpa input', { skip: !ADA && 'Chrome tidak ada', timeout: 330000 }, async () => {
  await c.kirim('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'no-preference' }] });
  await c.kirim('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('pembuka-mode','penuh')}catch(e){}; window.__pg = null; (function p(){ const e = document.getElementById('pembuka'); if (e && e.classList.contains('pergi') && !window.__pg) window.__pg = Math.round(performance.now()); if (!(window.__introT && window.__introT.akhir)) setTimeout(p, 20); })();` });
  await c.kirim('Network.enable'); await c.kirim('Network.setCacheDisabled', { cacheDisabled: true });
  await c.buka('about:blank'); await tidur(300);
  await c.buka(`http://127.0.0.1:${port}/#office`);
  let T = null;
  for (let i = 0; i < 2800; i++) { await tidur(100); T = JSON.parse(await c.eval(`JSON.stringify({ i: window.__introT || null, pg: window.__pg })`).catch(() => '{}')); if (T.i && T.i.akhir) break; }
  assert.ok(T && T.i && T.i.akhir, 'sinematik harus berjalan sampai selesai tanpa input (tidak dilewati otomatis)');
  const { i, pg } = T, wall = i.akhir - i.mulai;
  assert.ok(pg, 'gerbang pembuka tercatat membuka');
  assert.ok(i.mulai - pg >= 900, `zoom dimulai SESUDAH gerbang pembuka terbuka (jeda ${i.mulai - pg} ms, minimal 900)`);
  assert.ok(i.t >= 3.0 && i.t <= 3.5, `waktu simulasi zoom (dicatat sesudah langkah terakhir; berakhir tepat saat >= dur 3,0, hold 0; kelebihan maksimal satu bingkai terakhir = batas dt 0,5 dtk) harus 3,0-3,5 dtk: ${i.t}`);
  assert.ok(wall >= 2600, `waktu nyata zoom ${wall} ms harus >= 2,6 dtk (bingkai lambat/berat boleh MEMPERPANJANG waktu nyata, tidak pernah memperpendek)`);
  assert.ok(i.langkah >= 5 && (wall / i.langkah < 200 ? i.langkah >= 15 : true), `zoom berjalan lewat beberapa langkah, bukan lompatan (${i.langkah} langkah, ${(i.langkah / wall * 1000).toFixed(1)} bingkai/dtk; GL perangkat lunak lambat tetap lolos, GPU normal wajib >= 15 langkah)`);
  assert.ok(i.d0 > 2 * i.d1, `kamera sungguh berpindah: jarak awal ${i.d0} > 2x jarak akhir ${i.d1}`);
  assert.ok(i.h0 > i.h1 + 3, `kamera turun dari ketinggian: ${i.h0} -> ${i.h1}`);
  assert.deepEqual(c.galat, [], 'tanpa galat halaman');
});
