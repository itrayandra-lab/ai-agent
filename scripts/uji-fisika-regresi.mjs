// Regresi fisika/tabrakan agen di peramban nyata (satu pemuatan):
//  1) duduk (Sales + Marketing): kedalaman tembus simpul badan ke benda padat <= 4 cm (tangan di meja menyentuh beberapa cm);
//  2) titik berdiri kunjungan ke meja SEMUA agen: lingkaran-kaki (radius badan 0,12) tidak masuk footprint perabot lebih dari 3 cm (perilaku lama dicatat sebagai pembanding);
//  3) berjalan/berdiri/berdiam (kecuali dalam 1 m dari kursinya sendiri: footprint meja bundar adalah kotak sejajar sumbu yang melebihi meja yang diputar; ambien dipaksa, kamera berpindah antar ruang supaya agen terlihat): lingkaran-kaki 0,12 tidak masuk footprint lebih dari 3 cm (pembanding: navigasi dimatikan);
//  4) biaya CPU navigasi (mikro-ukur navBlok dan A*).
// Pakai: node scripts/uji-fisika-regresi.mjs [port] [detik-jalan]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
process.env.UJI_GPU ??= '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = process.argv[2] || '4710', DETIK = Number(process.argv[3] || 90), BADAN_R = 0.12, TOL = 0.03, TOL_DUDUK = 0.04;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-fr-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; let gagal = 0; const ukur = {};
const cek = (n, ok, i = '') => { console.log((ok ? 'OK    ' : 'GAGAL ') + n + (i ? '  ' + i : '')); if (!ok) gagal++; };
const J = async (js) => JSON.parse(await c.eval(`JSON.stringify((() => { ${js} })())`));
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1280, 720, { tema: 'dark' });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  for (let i = 0; i < 120; i++) { if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) break; await tidur(1000); }
  await tidur(4000);
  const semua = await J('return window.__ray3d.fisika.daftar();');

  // ── 1) duduk
  let duduk = 0, dudukMaks = 0, dudukN = 0;
  for (const ruang of ['Sales', 'Marketing']) {
    const d = semua.filter((a) => a.room === ruang); if (!d.length) continue;
    const cx = d.reduce((q, a) => q + a.x, 0) / d.length, cz = d.reduce((q, a) => q + a.z, 0) / d.length;
    await c.eval(`window.__ray3d.fisika.kamera(${cx}, 7, ${cz + 6}, ${cx}, 0.8, ${cz})`); await tidur(2500);
    const r = await J(`return window.__ray3d.fisika.tembus(${JSON.stringify(d.map((a) => a.id))}, { stride: 4 });`);
    for (const x of r) { if (x.pose !== 'sit') continue; dudukN++; dudukMaks = Math.max(dudukMaks, x.tembus); if (x.tembus > TOL_DUDUK) duduk++; }
  }
  ukur.duduk = { agen: dudukN, maksCm: +(dudukMaks * 100).toFixed(2) };
  cek(`duduk: ${dudukN} agen (Sales + Marketing), tembus maks ${(dudukMaks * 100).toFixed(1)} cm <= ${TOL_DUDUK * 100} cm`, dudukN >= 8 && duduk === 0);

  // ── 2) titik berdiri kunjungan
  const kj = []; for (const a of semua) { const r = await J(`return window.__ray3d.fisika.tujuanKunjung(${JSON.stringify(a.id)}, ${BADAN_R});`); if (r) kj.push(r); }
  const lama = kj.filter((x) => x.mentah > TOL), baru = kj.filter((x) => x.sesudah > TOL), geser = kj.filter((x) => x.geser > 0);
  ukur.kunjungan = { agen: kj.length, lamaTembus: lama.length, baruTembus: baru.length, digeser: geser.length, maksLamaCm: +(Math.max(0, ...kj.map((x) => x.mentah)) * 100).toFixed(1), maksBaruCm: +(Math.max(0, ...kj.map((x) => x.sesudah)) * 100).toFixed(1) };
  cek(`kunjungan: titik berdiri di meja ${kj.length} agen; perilaku lama menembus ${lama.length} (maks ${ukur.kunjungan.maksLamaCm} cm), sekarang ${baru.length} (maks ${ukur.kunjungan.maksBaruCm} cm)`, kj.length > 100 && baru.length === 0);

  // ── 3) berjalan/berdiri/berdiam
  const pus = {}; for (const a of semua) (pus[a.room] ||= []).push(a);
  const titik = [[0, 12], ...Object.values(pus).map((l) => [l.reduce((q, a) => q + a.x, 0) / l.length, l.reduce((q, a) => q + a.z, 0) / l.length])];
  const jalan = async (detik, navMati) => {
    await c.eval(`window.__ray3d.paksaAmbien(true); window.__ray3d.fisika.navMati(${navMati})`);
    const lihat = new Map(); let sampel = 0, pengamatan = 0, ki = 0, kt = 0; const t0 = Date.now();
    while (Date.now() - t0 < detik * 1000) {
      if (Date.now() - kt > 7000) { kt = Date.now(); const [x, z] = titik[ki++ % titik.length]; await c.eval(`window.__ray3d.fisika.kamera(${x}, 16, ${z + 10}, ${x}, 0.5, ${z})`); }
      const r = await J(`const f = window.__ray3d.fisika; return { pen: f.pejalan(${BADAN_R}).filter((p) => p.lod < 3 && p.dMeja >= 1.0), n: f.daftar().filter((a) => a.pose !== 'sit' && a.lod < 3).length };`);
      sampel++; pengamatan += r.n; for (const p of r.pen) { const k = p.nama + '|' + p.sl.join(','); const o = lihat.get(k); if (!o || p.pen > o.pen) lihat.set(k, p); }
      await tidur(250);
    }
    const l = [...lihat.values()].sort((a, b) => b.pen - a.pen);
    return { sampel, pengamatan, pasangan: l.length, lebih: l.filter((p) => p.pen > TOL), maksCm: +((l[0]?.pen || 0) * 100).toFixed(1) };
  };
  const lamaJ = await jalan(Math.max(30, Math.round(DETIK / 2)), true);
  const baruJ = await jalan(DETIK, false);
  ukur.jalan = { lama: { ...lamaJ, lebih: lamaJ.lebih.length }, baru: { ...baruJ, lebih: baruJ.lebih.length } };
  console.log(`  pembanding (navigasi MATI, ${Math.max(30, Math.round(DETIK / 2))} dtk): pengamatan agen aktif terlihat ${lamaJ.pengamatan}, di atas ${TOL * 100} cm: ${lamaJ.lebih.length}, maks ${lamaJ.maksCm} cm`);
  for (const p of baruJ.lebih.slice(0, 6)) console.log(`  sisa: ${p.nama} ${p.pose}/${p.mode} ${(p.pen * 100).toFixed(1)} cm di (${p.x},${p.z}) kotak ${JSON.stringify(p.sl)}`);
  cek(`berjalan/berdiri: ${baruJ.pengamatan} pengamatan agen aktif terlihat (${DETIK} dtk), tembus > ${TOL * 100} cm: ${baruJ.lebih.length}, maks ${baruJ.maksCm} cm`, baruJ.pengamatan > 200 && baruJ.lebih.length === 0);

  // ── 4) biaya CPU navigasi
  const b = await J('return window.__ray3d.fisika.biayaNav();'); ukur.biaya = b;
  cek(`biaya CPU: navBlok ${b?.navBlokUs} us per panggilan (tiap langkah agen berjalan); A* ${b?.astarMsRata} ms rata-rata, ${b?.astarMsMaks} ms maks (sekali per waypoint terhalang)`, b && b.navBlokUs <= 5 && b.astarMsMaks <= 25, JSON.stringify(b));
  console.log('UKUR ' + JSON.stringify(ukur));
  if (process.env.FIS_JSON) fs.writeFileSync(process.env.FIS_JSON, JSON.stringify(ukur, null, 2));
  console.log(gagal ? 'ADA GAGAL ' + gagal : 'semua lolos');
} catch (e) { console.log('GALAT', e.message); gagal++; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } process.exitCode = gagal ? 1 : 0; }
