// Mengukur arah pandang kamera third-person (close-up) saat diam, berjalan, dan ada follow. Pakai: node scripts/uji-pitch-kamera.mjs [port]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
process.env.UJI_GPU ??= '1';   // tanpa ini fps ±3 dan kamera tampak lambat mengendap
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , port = '4695'] = process.argv;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-pit-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; let gagal = 0;
const cek = (n, ok, i = '') => { console.log((ok ? 'OK    ' : 'GAGAL ') + n + (i ? '  ' + i : '')); if (!ok) gagal++; };
const J = async (js) => JSON.parse(await c.eval(`(async () => JSON.stringify(await (async () => { ${js} })()))()`));
const ukur = `const R = window.__ray3d, cam = R.camera.position, t = R.controls.target; const h = Math.hypot(t.x - cam.x, t.z - cam.z);
  const V = R.camera.position.constructor, dr = R.camera.getWorldDirection(new V()); const hz = new V(cam.x + dr.x * 1000, cam.y, cam.z + dr.z * 1000).project(R.camera);
  return { ufuk: +((1 - hz.y) / 2).toFixed(3), pandangDeg: +(Math.atan2(t.y - cam.y, h) * 180 / Math.PI).toFixed(1), kameraAtasKepala: +(cam.y - (R.avatarY ? R.avatarY('owner') : 0)).toFixed(2), camY: +cam.y.toFixed(2), tY: +t.y.toFixed(2) };`;
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1440, 900, { tema: 'light' });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  for (let i = 0; i < 120; i++) { if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) break; await tidur(1000); }
  await tidur(3000);
  await c.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true }))`);
  for (let i = 0; i < 40; i++) { await tidur(1000); if (await J(`const o = (await import('/js/views.js')).officeApi(); return o.isPlayer() && !o.introActive()`)) break; } await tidur(4000);
  await J(`const o = (await import('/js/views.js')).officeApi(); o.setCamMode('dekat'); return 1;`); await tidur(2500); { const w = []; for (let i = 0; i < 8; i++) { w.push((await J(ukur)).pandangDeg); await tidur(1000); } console.log('sampel diam:', w.join(' ')); }
  const diam = await J(ukur); cek('diam: pandangan menunduk ringan (-9..-3 derajat) dan ufuk 30-42% dari atas', diam.pandangDeg >= -9 && diam.pandangDeg <= -3 && diam.ufuk > 0.3 && diam.ufuk < 0.42, JSON.stringify(diam));
  await c.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }))`);
  const p = []; for (let i = 0; i < 6; i++) { await tidur(500); p.push((await J(ukur)).pandangDeg); }
  await c.eval(`document.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW', key: 'w', bubbles: true }))`);
  cek('jalan WASD: pandangan tetap -9..-3 derajat (tidak kembali ke tampak atas)', Math.min(...p) >= -9 && Math.max(...p) <= -3, p.join(' '));
  const f = await J(`const o = (await import('/js/views.js')).officeApi(); const st = await (await fetch('/api/state')).json(); const id = st.employees.find((e) => e.type === 'ai' && !e.isPA).id;
    o.setCamMode('dekat'); o.converse([id], 'owner'); const out = []; for (let i = 0; i < 6; i++) { await new Promise((r) => setTimeout(r, 600)); ${ukur.replace('return {', 'out.push({').replace(/\};\s*$/, '});')} } return { out, fp: o.isFirstPerson() };`);
  cek('follow/bicara: kamera tidak menunduk ke tanah (orang pertama datar atau third-person menengadah)', f.out.every((x) => x.pandangDeg >= -12 && x.pandangDeg <= 10), JSON.stringify(f));
  console.log(gagal ? 'ADA GAGAL ' + gagal : 'semua lolos');
} catch (e) { console.log('GALAT', e.message); gagal++; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } process.exitCode = gagal ? 1 : 0; }
