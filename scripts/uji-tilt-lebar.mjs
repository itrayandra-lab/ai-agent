// Mengukur rentang tilt kamera karakter: tahan K -> tampak atas (~-85), tahan I -> menengadah (~+80), diam bertahan, WASD/B kembali ke dasar; third-person dan orang pertama.
// Pakai: node scripts/uji-tilt-lebar.mjs [port]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
process.env.UJI_GPU ??= '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , port = '4696'] = process.argv;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-tlt-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; let gagal = 0;
const cek = (n, ok, i = '') => { console.log((ok ? 'OK    ' : 'GAGAL ') + n + (i ? '  ' + i : '')); if (!ok) gagal++; };
const J = async (js) => JSON.parse(await c.eval(`(async () => JSON.stringify(await (async () => { ${js} })()))()`));
const ukur = () => J(`const R = window.__ray3d, cam = R.camera.position, t = R.controls.target; const h = Math.hypot(t.x - cam.x, t.z - cam.z);
  const o = (await import('/js/views.js')).officeApi(); const k = o.kepalaLayar?.('owner');
  return { deg: +(Math.atan2(t.y - cam.y, h) * 180 / Math.PI).toFixed(1), camY: +cam.y.toFixed(2), kepala: k ? { x: +k.x.toFixed(2), y: +k.y.toFixed(2) } : null, nan: [cam.x, cam.y, cam.z, t.x, t.y, t.z].some((v) => !Number.isFinite(v)), up: +R.camera.up.y };`);
const tombol = (code, jenis) => c.eval(`document.dispatchEvent(new KeyboardEvent('${jenis}', { code: '${code}', key: '${code}', bubbles: true, cancelable: true }))`);
const tahan = async (code, ms) => { await tombol(code, 'keydown'); const s = Date.now(); while (Date.now() - s < ms) { await c.kirim('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5 + (Date.now() % 7), y: 5 }).catch(() => {}); await tidur(120); } await tombol(code, 'keyup'); };
const diam = async (ms) => { const s = Date.now(); while (Date.now() - s < ms) { await c.kirim('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5 + (Date.now() % 7), y: 5 }).catch(() => {}); await tidur(150); } };
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1440, 900, { tema: 'light' });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  for (let i = 0; i < 120; i++) { if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) break; await tidur(1000); }
  await tidur(3000);
  await tombol('Space', 'keydown');
  for (let i = 0; i < 40; i++) { await diam(1000); if (await J(`const o = (await import('/js/views.js')).officeApi(); return o.isPlayer() && !o.introActive()`)) break; } await diam(3000);
  await J(`(await import('/js/views.js')).officeApi().setCamMode('dekat'); return 1;`); await diam(2500);
  const dasar = await ukur(); cek('dasar: pandangan ≈ -6 derajat', dasar.deg >= -9 && dasar.deg <= -3, JSON.stringify(dasar));

  await tahan('KeyK', 3000); const bawah = await ukur(); cek('tahan K 3 dtk: tampak atas ≈ -85 (-88..-80), tanpa NaN/terbalik, karakter terlihat', bawah.deg <= -80 && bawah.deg >= -88 && !bawah.nan && bawah.up > 0 && bawah.kepala && bawah.kepala.x > 0 && bawah.kepala.y > 0, JSON.stringify(bawah));
  await diam(3000); const bertahan = await ukur(); cek('diam 3 dtk: tilt bertahan (tidak ditarik kembali)', Math.abs(bertahan.deg - bawah.deg) < 1.5, `${bawah.deg} -> ${bertahan.deg}`);
  await tahan('KeyW', 1500); await diam(500); const jalan = await ukur(); cek('WASD: kembali ke dasar (-9..-3) dalam ±1 dtk', jalan.deg >= -9 && jalan.deg <= -3, JSON.stringify(jalan));

  await tahan('KeyI', 3000); const atas = await ukur(); cek('tahan I 3 dtk: menengadah ≈ +80 (+74..+85), kamera di atas tanah', atas.deg >= 74 && atas.deg <= 85 && atas.camY > 0.1 && !atas.nan, JSON.stringify(atas));
  await diam(3000); const bertahan2 = await ukur(); cek('menengadah bertahan saat diam', Math.abs(bertahan2.deg - atas.deg) < 1.5, `${atas.deg} -> ${bertahan2.deg}`);
  await tombol('KeyB', 'keydown'); await tombol('KeyB', 'keyup'); await diam(2500); const reset = await ukur(); cek('B: pusatkan kamera kembali ke dasar', reset.deg >= -9 && reset.deg <= -3, JSON.stringify(reset));

  // orang pertama
  await J(`(await import('/js/views.js')).officeApi().setCamMode('fp'); return 1;`); await diam(1500);
  await tahan('KeyK', 3500); const fpB = await ukur(); cek('FP tahan K: hampir tegak lurus ke bawah (-90..-80)', fpB.deg <= -80 && !fpB.nan, JSON.stringify(fpB));
  await diam(3000); const fpD = await ukur(); cek('FP diam: bertahan', Math.abs(fpD.deg - fpB.deg) < 1.5, `${fpB.deg} -> ${fpD.deg}`);
  await tahan('KeyI', 4500); const fpA = await ukur(); cek('FP tahan I: menengadah (+60..+85)', fpA.deg >= 60 && fpA.deg <= 85, JSON.stringify(fpA));
  await tombol('KeyB', 'keydown'); await tombol('KeyB', 'keyup'); await diam(2500); const fpR = await ukur(); cek('FP B: datar lagi', Math.abs(fpR.deg) < 4, JSON.stringify(fpR));
  console.log(gagal ? 'ADA GAGAL ' + gagal : 'semua lolos');
} catch (e) { console.log('GALAT', e.message); gagal++; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } process.exitCode = gagal ? 1 : 0; }
