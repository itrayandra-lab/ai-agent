// Penetrasi LINGKARAN-KAKI agen yang berjalan/berdiri/berdiam (bukan duduk di mejanya) ke kotak padat (solids), sampel lebar selama ambien dipaksa aktif.
// Pakai: node scripts/uji-fisika-jalan.mjs [port] [detik]   keluaran: ringkasan + JSON bila FIS_JSON
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
process.env.UJI_GPU ??= '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = process.argv[2] || '4705', detik = Number(process.argv[3] || 90), TOL = Number(process.env.FIS_TOL || 0.03);
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-fj-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; const lihat = new Map(); let sampel = 0, gerak = 0;
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1280, 720, { tema: 'dark' });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  for (let i = 0; i < 120; i++) { if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) break; await tidur(1000); }
  await tidur(3000);
  await c.eval('window.__ray3d.paksaAmbien(true)'); if (process.env.FIS_NAVMATI) await c.eval('window.__ray3d.fisika.navMati(true)');
  const dr = JSON.parse(await c.eval('JSON.stringify(window.__ray3d.fisika.daftar())')), pus = {}; for (const a of dr) { (pus[a.room] ||= []).push(a); }
  const titik = [[0, 12], ...Object.values(pus).map((l) => [l.reduce((q, a) => q + a.x, 0) / l.length, l.reduce((q, a) => q + a.z, 0) / l.length])];   // plaza + pusat tiap ruang: kamera berpindah supaya agen terlihat (lod < 3)
  let ki = 0, kt = 0; const t0 = Date.now();
  while (Date.now() - t0 < detik * 1000) {
    if (Date.now() - kt > 8000) { kt = Date.now(); const [x, z] = titik[ki++ % titik.length]; await c.eval(`window.__ray3d.fisika.kamera(${x}, 16, ${z + 10}, ${x}, 0.5, ${z})`); }
    const r = JSON.parse(await c.eval(`JSON.stringify({ pen: window.__ray3d.fisika.pejalan(0.22).filter((p) => p.lod < 3), n: window.__ray3d.fisika.daftar().filter((a) => a.mode !== 'desk' || a.pose !== 'sit').length })`));
    sampel++; gerak += r.n;
    for (const p of r.pen) { const k = p.nama + '|' + p.sl.join(','); const o = lihat.get(k); if (!o || p.pen > o.pen) lihat.set(k, p); }
    await tidur(250);
  }
  const semua = [...lihat.values()].sort((a, b) => b.pen - a.pen), lebih = semua.filter((p) => p.pen > TOL);
  console.log(`sampel ${sampel}, agen aktif (jumlah pengamatan) ${gerak}, pasangan agen-kotak bertembus: ${semua.length}, di atas ${TOL * 100} cm: ${lebih.length}, maks ${((semua[0]?.pen || 0) * 100).toFixed(1)} cm`);
  for (const p of lebih.slice(0, 12)) console.log(`  ${p.nama} ${p.pose}/${p.mode} jalan=${p.jalan}: ${(p.pen * 100).toFixed(1)} cm di (${p.x},${p.z}) kotak ${JSON.stringify(p.sl)}`);
  if (process.env.FIS_JSON) fs.writeFileSync(process.env.FIS_JSON, JSON.stringify({ sampel, gerak, semua }));
} catch (e) { console.log('GALAT', e.message); } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } }
