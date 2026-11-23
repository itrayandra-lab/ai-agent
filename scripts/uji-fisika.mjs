// Penetrasi agen ke perabot di peramban nyata: untuk tiap agen di ruang yang diuji (Sales + satu ruang lain) tiap simpul badan yang masuk ke dalam benda padat
// diukur kedalamannya (m). Sampel lebar: banyak agen x beberapa waktu (duduk, diam, berjalan). Pakai: node scripts/uji-fisika.mjs [port] [berkas-json]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
process.env.UJI_GPU ??= '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = process.argv[2] || '4702', simpan = process.argv[3];
let RUANG = (process.env.FIS_RUANG || 'Sales,Marketing').split(','); const STRIDE = Number(process.env.FIS_STRIDE || 3);
const SAMPEL = Number(process.env.FIS_SAMPEL || 4), JEDA = Number(process.env.FIS_JEDA || 3000);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-fis-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; const hasil = [];
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1280, 720, { tema: 'dark' });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  for (let i = 0; i < 120; i++) { if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) break; await tidur(1000); }
  await tidur(4000);
  if (RUANG[0] === 'ALL') RUANG = [...new Set(JSON.parse(await c.eval(`JSON.stringify(window.__ray3d.fisika.daftar().map((a) => a.room))`)))].filter(Boolean);
  for (const ruang of RUANG) {
    const d = JSON.parse(await c.eval(`JSON.stringify(window.__ray3d.fisika.daftar().filter((a) => a.room === ${JSON.stringify(ruang)}))`));
    if (!d.length) { console.log('ruang tak ada: ' + ruang); continue; }
    const cx = d.reduce((s, a) => s + a.x, 0) / d.length, cz = d.reduce((s, a) => s + a.z, 0) / d.length;
    await c.eval(`window.__ray3d.fisika.kamera(${cx}, 7, ${cz + 6}, ${cx}, 0.8, ${cz})`); await tidur(2500);
    for (let k = 0; k < SAMPEL; k++) {
      await c.eval(`window.__ray3d.fisika.kamera(${cx}, 7, ${cz + 6}, ${cx}, 0.8, ${cz})`);
      const r = JSON.parse(await c.eval(`JSON.stringify(window.__ray3d.fisika.tembus(${JSON.stringify(d.map((a) => a.id))}, { stride: ${STRIDE} }))`));
      for (const x of r) hasil.push({ ruang, t: k, ...x });
      await tidur(JEDA);
    }
  }
  const per = {}; for (const h of hasil) { (per[h.ruang] ||= []).push(h); }
  for (const [ruang, l] of Object.entries(per)) {
    const maks = Math.max(...l.map((x) => x.tembus)), lebih = l.filter((x) => x.tembus > 0.03);
    console.log(`${ruang}: sampel ${l.length}, tembus maks ${(maks * 100).toFixed(1)} cm, di atas 3 cm: ${lebih.length}`);
    const poses = {}; for (const x of l) poses[x.pose + '/' + x.mode] = (poses[x.pose + '/' + x.mode] || 0) + 1; console.log('  pose:', JSON.stringify(poses));
    for (const x of lebih.sort((a, b) => b.tembus - a.tembus).slice(0, 8)) console.log(`  ${x.nama} ${x.pose}/${x.mode}: ${(x.tembus * 100).toFixed(1)} cm di y=${x.y} pada ${x.mesh} box=${JSON.stringify(x.bx)} titik ${x.px},${x.pz}`);
  }
  if (simpan) fs.writeFileSync(simpan, JSON.stringify(hasil));
} catch (e) { console.log('GALAT', e.message); } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } }
