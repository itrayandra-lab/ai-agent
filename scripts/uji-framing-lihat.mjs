// Mengukur posisi kepala karakter di layar (framing third-person) dan efek tombol J/L/I/K. Pakai: node scripts/uji-framing-lihat.mjs [port]
process.env.UJI_GPU ??= '1';
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , port = '4697'] = process.argv;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-frm-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; let gagal = 0;
const cek = (n, ok, i = '') => { console.log((ok ? 'OK    ' : 'GAGAL ') + n + (i ? '  ' + i : '')); if (!ok) gagal++; };
const J = async (js) => JSON.parse(await c.eval(`(async () => JSON.stringify(await (async () => { ${js} })()))()`));
const tombol = (jenis, code, key) => c.eval(`document.dispatchEvent(new KeyboardEvent('${jenis}', { code: '${code}', key: '${key}', bubbles: true, cancelable: true }))`);
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum */ } await tidur(250); }
  c = await bukaChrome();
  for (const [w, h] of [[1920, 1080], [1440, 900]]) {
    await c.ukuran(w, h, { tema: 'light' });
    await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
    for (let i = 0; i < 120; i++) { if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) break; await tidur(1000); }
    await tidur(3000); await tombol('keydown', 'Space', ' ');
    for (let i = 0; i < 40; i++) { await tidur(1000); if (await J(`const o = (await import('/js/views.js')).officeApi(); return o.isPlayer() && !o.introActive()`)) break; } await tidur(5000);
    await J(`(await import('/js/views.js')).officeApi().setCamMode('dekat'); return 1;`); await tombol('keydown', 'KeyW', 'w'); await tidur(1200); await tombol('keyup', 'KeyW', 'w'); await tidur(4500);   // perkenalan berakhir: bingkai jalan normal
    const ukurKepala = () => J(`const o = (await import('/js/views.js')).officeApi(); const k = o.kepalaLayar('owner'); const dk = document.querySelector('#odock'); const r = dk && !dk.hidden && dk.getClientRects().length ? dk.getBoundingClientRect() : null; const R = window.__ray3d, cam = R.camera.position, V = cam.constructor, dr = R.camera.getWorldDirection(new V()), hz = new V(cam.x + dr.x * 1000, cam.y, cam.z + dr.z * 1000).project(R.camera); return { ufuk: +((1 - hz.y) / 2).toFixed(3), k, tinggi: innerHeight, dockAtas: r ? r.top / innerHeight : 1, lihat: o.lihat() };`);
    let m = await ukurKepala(); cek(`${w}x${h} tanpa panel: kepala 38-55% tinggi, ufuk 30-42% dari atas, di atas dock`, m.k.y > 0.38 && m.k.y < 0.55 && m.k.y < m.dockAtas - 0.05 && m.ufuk > 0.3 && m.ufuk < 0.42, JSON.stringify(m));
    await J(`(await import('/js/views.js')).officeApi().setInsetBawah(200); return 1;`); await tidur(2500); m = await ukurKepala(); cek(`${w}x${h} dock/komposer 200 px menutupi bawah: kepala naik ke atas dock (y*tinggi < tinggi-200-60)`, m.k.y * m.tinggi < m.tinggi - 260 && m.k.y < 0.45, JSON.stringify(m.k));
    await J(`(await import('/js/views.js')).officeApi().setInsetBawah(0); return 1;`);
    await J(`const m = await import('/js/views.js'); m.OfficeView.togglePlayer?.(true); const l = document.querySelector('[data-nav="pesan"], a[href="#pesan"]'); location.hash = '#pesan'; return 1;`).catch(() => {}); await tidur(4000);
    m = await ukurKepala(); cek(`${w}x${h} dengan panel Pesan terbuka: kepala di 38-55% tinggi dan bergeser ke ruang kanan (x > 0.5)`, m.k.y > 0.38 && m.k.y < 0.55 && m.k.x > 0.5, JSON.stringify(m));
    await c.eval(`location.hash = '#office'`); await tidur(3000);
  }
  // J/L/I/K
  await c.ukuran(1440, 900, { tema: 'light' }); await tidur(1500);
  const lihat = () => J(`return (await import('/js/views.js')).officeApi().lihat()`);
  const ready = await lihat(); if (!ready) { await c.buka(`http://127.0.0.1:${port}/?nointro#office`); await tidur(8000); await tombol('keydown', 'Space', ' '); for (let i = 0; i < 40; i++) { await tidur(1000); if (await lihat()) break; } await tidur(6000); }
  await J(`(await import('/js/views.js')).officeApi().setCamMode('dekat'); return 1;`); await tidur(2000);
  const tahan = async (code, key, ms = 800) => { const a = await lihat(); await tombol('keydown', code, key); await tidur(ms); const b = await lihat(); await tombol('keyup', code, key); await tidur(200); return { a, b }; };
  for (const fp of [false, true]) {
    await J(`(await import('/js/views.js')).officeApi().setCamMode('${fp ? 'fp' : 'dekat'}'); return 1;`); await tidur(1500);
    let r = await tahan('KeyJ', 'j'); cek(`${fp ? 'FP' : '3P'}: J = lihat kiri (yaw bertambah)`, r.b.yaw - r.a.yaw > 0.3, `${r.a.yaw.toFixed(2)} -> ${r.b.yaw.toFixed(2)}`);
    r = await tahan('KeyL', 'l'); cek(`${fp ? 'FP' : '3P'}: L = lihat kanan (yaw berkurang)`, r.a.yaw - r.b.yaw > 0.3, `${r.a.yaw.toFixed(2)} -> ${r.b.yaw.toFixed(2)}`);
    r = await tahan('KeyI', 'i'); cek(`${fp ? 'FP' : '3P'}: I = lihat atas (pitch turun)`, r.a.pitch - r.b.pitch > (fp ? 0.1 : 0.05), `${r.a.pitch.toFixed(2)} -> ${r.b.pitch.toFixed(2)}`);
    r = await tahan('KeyK', 'k', 3000); cek(`${fp ? 'FP' : '3P'}: K = lihat bawah, rentang lebar (pitch <= 1.55, tidak terbalik)`, r.b.pitch - r.a.pitch > 0.2 && r.b.pitch <= 1.55, `${r.a.pitch.toFixed(2)} -> ${r.b.pitch.toFixed(2)}`);
    await tidur(4000); const sesudah = await lihat(); cek(`${fp ? 'FP' : '3P'}: setelah dilepas pitch BERTAHAN (tanpa auto-return)`, Math.abs(sesudah.pitch - r.b.pitch) < 0.05, `${r.b.pitch.toFixed(2)} -> ${sesudah.pitch.toFixed(2)}`);
    await tahan('KeyB', 'b', 150); await tidur(3000); const balik = await lihat(); cek(`${fp ? 'FP' : '3P'}: B memusatkan kembali ke dasar`, Math.abs(balik.pitch - r.a.pitch) < 0.15 || Math.abs(balik.pitch) < 0.15, `${r.b.pitch.toFixed(2)} -> ${balik.pitch.toFixed(2)}`);
  }
  console.log(gagal ? 'ADA GAGAL ' + gagal : 'semua lolos');
} catch (e) { console.log('GALAT', e.message); gagal++; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } process.exitCode = gagal ? 1 : 0; }
