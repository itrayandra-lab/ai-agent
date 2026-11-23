// Tangkapan layar sebelum/sesudah tiap halaman, server uji terisolasi (data sementara, tanpa kunci AI, port 4641-4649).
// Pakai: node scripts/rombak-tangkap.mjs <sebelum|sesudah> [port] [halaman,halaman] [folder-dasar]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , tag = 'sesudah', port = '4647', daftar = '', dasar = 'docs/visual-review/rombak-halaman'] = process.argv;
const SEMUA = ['dashboard', 'pesan', 'tasks', 'brain', 'team', 'settings', 'karakter', 'admin', 'office', 'masuk'];
const HAL = daftar ? daftar.split(',') : SEMUA;
const out = path.resolve(ROOT, dasar, tag); fs.mkdirSync(out, { recursive: true });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-rombak-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; const log = [];
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum siap */ } await tidur(250); }
  // data contoh sedikit agar halaman tidak kosong (hanya di folder sementara)
  try { const st = await (await fetch(`http://127.0.0.1:${port}/api/state`)).json(); const ai = (st.employees || []).filter((e) => e.type === 'ai').slice(0, 3);
    for (const [i, e] of ai.entries()) await fetch(`http://127.0.0.1:${port}/api/tasks`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title: ['Ringkas rapat mingguan', 'Tulis pengumuman produk baru', 'Cari tahu harga pesaing'][i], assigneeId: e.id, divisionId: e.divisionId }) }).catch(() => {});
  } catch { /* data contoh opsional */ }
  c = await bukaChrome();
  const denyut = () => c.kirim('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5 + (Date.now() % 7), y: 5 }).catch(() => {});
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    await c.ukuran(w, h, { tema: 'dark' });
    for (const hal of HAL) {
      const adm = hal === 'admin';
      await c.buka('about:blank'); await tidur(300);   // muat ulang penuh: sisa halaman sebelumnya (mis. layar masuk) tidak terbawa
      await c.buka(`http://127.0.0.1:${port}/?nointro#${hal === 'masuk' ? 'dashboard' : hal}`);
      await tidur(1500);
      if (hal === 'masuk') await c.eval(`import('/js/core.js').then((m) => m.loginGate({}))`).catch(() => {});
      else await c.eval(`localStorage.setItem('ui-theme','dark'); location.hash='${adm ? 'admin' : hal}'`).catch(() => {});
      for (let i = 0; i < (hal === 'office' ? 40 : 14); i++) { await denyut(); await tidur(250); }
      const AKSI = { team: "document.querySelectorAll('.tkar')[2]?.click()", karakter: "import('/js/karakter-view.js').then((m) => m.bukaEditorKarakter())" };   // keadaan penting: satu AI dipilih agar rincian tampak
      if (AKSI[hal]) { await c.eval(AKSI[hal]).catch(() => {}); for (let i = 0; i < 6; i++) { await denyut(); await tidur(250); } }
      const g = [...c.galat].length; const f = path.join(out, `${hal}-${w}x${h}.png`); await c.foto(f); log.push(`${hal} ${w}x${h}: foto ok, galat JS kumulatif ${g}`); if (g) { console.log('GALAT-JS', hal, w, JSON.stringify([...c.galat].slice(-g).map((x) => String(x).slice(0, 300)))); c.galat.length = 0; }
    }
  }
} catch (e) { console.log('GALAT', e.message); } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } }
fs.writeFileSync(path.join(out, 'DAFTAR.txt'), log.join('\n') + '\n'); console.log(log.join('\n'));
