// Mengukur keramaian taman (agen ambien) dan biaya render. Pakai: node scripts/ukur-taman.mjs [port] [kualitas=tinggi|hemat] [detik=60]
// Hasil: agen di plaza (total/aktif/terlihat/tersembunyi/bergerak) dari tampilan jauh (resetView) dan dari sudut karakter, plus calls/tris/CPU utas utama.
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const ROOT = process.env.RAY_ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , port = '4675', kual = 'tinggi', detik = '60'] = process.argv;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-tmn-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c;
const denyut = () => c.kirim('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5 + (Date.now() % 7), y: 5 }).catch(() => {});
const jeda = async (ms) => { const s = Date.now(); while (Date.now() - s < ms) { await denyut(); await tidur(200); } };
const metrik = async () => { const r = await c.kirim('Performance.getMetrics'); return Object.fromEntries(r.result.metrics.map((m) => [m.name, m.value])); };
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum siap */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1600, 900); await c.kirim('Performance.enable');
  await c.kirim('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('kualitas','${kual}');localStorage.setItem('suasana-hidup','ringan')}catch(e){}` });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  for (let i = 0; i < 200; i++) { if (await c.eval(`!!window.__ray3d?.taman`).catch(() => false)) break; await jeda(500); }
  await c.eval('window.__ray3d.paksaAmbien && window.__ray3d.paksaAmbien(true)'); await jeda(6000);
  const ambil = async (nama) => {
    const t0 = Date.now(), m0 = await metrik(); const seri = [];
    while (Date.now() - t0 < +detik * 1000) { await jeda(5000); seri.push(JSON.parse(await c.eval(`JSON.stringify(__ray3d.taman())`))); }
    const m1 = await metrik(), dt = (Date.now() - t0) / 1000;
    const info = JSON.parse(await c.eval(`JSON.stringify({ perf: { fps: __ray3d.perf().fps }, g: { calls: __ray3d.renderer.info.render.calls, triangles: __ray3d.renderer.info.render.triangles } })`));
    const maks = (k) => Math.max(...seri.map((x) => x[k])), rata = (k) => +(seri.reduce((s, x) => s + x[k], 0) / seri.length).toFixed(1);
    console.log(nama.padEnd(16), JSON.stringify({ kualitas: kual, jarakKamera: seri.at(-1).jarakKamera, ambien: seri.at(-1).ambien, tamanTotal: maks('total'), aktifRata: rata('aktif'), aktifMaks: maks('aktif'), terlihatRata: rata('terlihat'), terlihatMaks: maks('terlihat'), tersembunyiRata: rata('tersembunyi'), bergerakRata: rata('bergerak'), calls: info.g.calls, tris: info.g.triangles, cpuPct: Math.round(((m1.TaskDuration - m0.TaskDuration) / dt) * 100), scriptPct: Math.round(((m1.ScriptDuration - m0.ScriptDuration) / dt) * 100), fps: info.perf.fps }));
  };
  await c.eval(`import('/js/views.js').then((m) => { m.officeApi().resetView(); return 0; })`); await jeda(4000);
  await ambil('tampilan jauh');
  await c.eval(`import('/js/views.js').then((m) => { const o = m.officeApi(); o.enterPlayer('owner'); return 0; })`); await jeda(3000);
  await ambil('sudut karakter');
} catch (e) { console.log('GALAT', e.message); } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } }
