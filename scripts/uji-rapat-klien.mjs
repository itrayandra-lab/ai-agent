// Rapat teleport sisi klien di peramban nyata: kontrak `rapat` (docs/PEMANDU-ALUR-AWAM.md bagian 14) lewat event 'raiverse:rapat' (sama dengan yang disiarkan rapat-tangkap.js).
// Rapat divisi Marketing (14 = 12 duduk + 2 berdiri), antar divisi, perorangan: semua peserta berada di ruang rapat, duduk sesuai urutan, 0 penetrasi (> 3 cm), pemain ikut teleport,
// selesai memulangkan semua dan data 'meeting' yang masih tertinggal tidak menarik mereka kembali; biaya penerapan diukur.
// Pakai: node scripts/uji-rapat-klien.mjs [port]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
process.env.UJI_GPU ??= '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = process.argv[2] || '4712', TOL = 0.03, TOL_DUDUK = 0.036;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-rk-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; let gagal = 0; const ukur = {};
const cek = (n, ok, i = '') => { console.log((ok ? 'OK    ' : 'GAGAL ') + n + (i ? '  ' + i : '')); if (!ok) gagal++; };
const J = async (js) => JSON.parse(await c.eval(`JSON.stringify((() => { ${js} })())`));
const tombol = (code, jenis) => c.eval(`document.dispatchEvent(new KeyboardEvent('${jenis}', { code: '${code}', key: '${code}', bubbles: true, cancelable: true }))`);
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1280, 720, { tema: 'dark' });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  for (let i = 0; i < 120; i++) { if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) break; await tidur(1000); }
  await tidur(3000);
  await tombol('Space', 'keydown');
  for (let i = 0; i < 40; i++) { await tidur(1000); if (await J("return false") === false && await c.eval(`import('/js/views.js').then((m) => { const o = m.officeApi(); return o.isPlayer() && !o.introActive(); })`)) break; }
  await tidur(2000);
  const semua = await J('return window.__ray3d.fisika.daftar();');
  const ruang = await J("return window.__ray3d.fisika.ruang('conference');");
  cek('Conference Hall ada: 12 kursi + 2 titik berdiri (sama dengan server/ruang-rapat.js)', ruang && ruang.sit.length === 12 && ruang.stand.length === 2, JSON.stringify({ sit: ruang?.sit.length, stand: ruang?.stand.length }));
  const div = (nama) => semua.filter((a) => a.room === nama).map((a) => a.id);
  const RUANG = { id: 'conference', nama: 'Conference Hall', tipe: 'rapat', kursi: 12, berdiri: 2 };
  const hitung = (n) => semua.filter((a) => n.includes(a.id));
  const kontrak = (id, ids, bentuk, selesai, pemain = true) => ({ id, judul: 'Rapat uji', bentuk, ketua: { id: ids[0] }, peserta: ids, duduk: ids.slice(0, 12), berdiri: ids.slice(12, 14), tidakMuat: ids.slice(14), ruang: RUANG, pemain, selesai, mulaiAt: Date.now() });
  const kirim = (k) => c.eval(`(() => { const t0 = performance.now(); window.dispatchEvent(new CustomEvent('raiverse:rapat', { detail: ${JSON.stringify(k)} })); return performance.now() - t0; })()`);
  const periksa = async (nama, k, { pemain }) => {
    const ms = await kirim(k); ukur[nama] = { terapkanMs: +Number(ms).toFixed(2), peserta: k.peserta.length };
    await tidur(pemain ? 3500 : 800);
    const d = await J('return window.__ray3d.fisika.daftar();'), by = Object.fromEntries(d.map((a) => [a.id, a]));
    const jarak = (a) => Math.hypot(by[a].x - ruang.cx, by[a].z - ruang.cz);
    const jauh = k.peserta.filter((id) => jarak(id) > 8.8);
    cek(`${nama}: semua ${k.peserta.length} peserta berada dalam radius ruang rapat (8,8 m)`, jauh.length === 0, jauh.length ? 'di luar: ' + jauh.join(',') : '');
    const salahUrut = k.duduk.filter((id, i) => Math.hypot(by[id].x - ruang.sit[i][0], by[id].z - ruang.sit[i][1]) > 0.02 || by[id].pose !== 'sit' || by[id].mode !== 'meeting');
    cek(`${nama}: yang duduk (${k.duduk.length}) tepat di kursi urutan ke-i dengan pose duduk`, salahUrut.length === 0, salahUrut.join(','));
    const salahBerdiri = k.berdiri.filter((id, i) => Math.hypot(by[id].x - ruang.stand[i][0], by[id].z - ruang.stand[i][1]) > 0.02 || by[id].pose !== 'stand');
    cek(`${nama}: yang berdiri (${k.berdiri.length}) di titik berdiri`, salahBerdiri.length === 0, salahBerdiri.join(','));
    // penetrasi: duduk lewat simpul badan (<= 4 cm), berdiri lewat lingkaran-kaki badan (<= 3 cm)
    await c.eval(`window.__ray3d.fisika.kamera(${ruang.cx}, 8, ${ruang.cz + 7}, ${ruang.cx}, 0.8, ${ruang.cz})`); await tidur(2500);
    const t = await J(`return window.__ray3d.fisika.tembus(${JSON.stringify(k.duduk)}, { stride: 4 });`);
    const maksDuduk = Math.max(0, ...t.map((x) => x.tembus));
    cek(`${nama}: penetrasi duduk maks ${(maksDuduk * 100).toFixed(1)} cm <= ${TOL_DUDUK * 100} cm (${t.length} agen)`, maksDuduk <= TOL_DUDUK);
    const pj = await J(`return window.__ray3d.fisika.pejalan(0.12).filter((p) => ${JSON.stringify(k.peserta)}.includes(p.id));`);
    cek(`${nama}: penetrasi berdiri 0 di atas ${TOL * 100} cm`, pj.filter((p) => p.pen > TOL).length === 0, JSON.stringify(pj.slice(0, 3)));
    ukur[nama].duduk = maksDuduk;
    return by;
  };

  // ── rapat divisi Marketing (14) + pemain
  const mkt = div('Marketing'); cek(`Marketing punya ${mkt.length} agen`, mkt.length >= 12);
  const sebelumLod = semua.filter((a) => a.lod < 3).length;
  await J('return 1;');
  const k1 = kontrak('rpt-uji-1', mkt.slice(0, 14), 'divisi', false);
  await periksa('divisi Marketing', k1, { pemain: true });
  const sesudahLod = (await J('return window.__ray3d.fisika.daftar();')).filter((a) => a.lod < 3).length;
  const p = await J('return window.__ray3d.fisika.pemain();');
  cek('pemain (Owner) ikut teleport ke ruang rapat (dalam radius 8,8 m)', p && Math.hypot(p.x - ruang.cx, p.z - ruang.cz) <= 8.8, JSON.stringify(p));
  cek(`penerapan rapat 14 peserta ${ukur['divisi Marketing'].terapkanMs} ms (sekali, bukan per bingkai); jumlah agen terlihat (lod < 3) ${sebelumLod} -> ${sesudahLod}`, ukur['divisi Marketing'].terapkanMs <= 30);
  const duplikat = Number(await kirim(k1));
  cek('peristiwa yang sama dua kali (id sama) diabaikan', duplikat < 2);
  // selesai: pulang ke meja + data 'meeting' tertinggal tidak menariknya kembali
  await kirim({ ...k1, selesai: true, selesaiAt: Date.now() });
  await J(`window.__ray3d.fisika.paksaMeeting(${JSON.stringify(k1.peserta)}); return 1;`);   // data pegawai masih 'meeting' ±25 dtk
  await tidur(2500);
  const pulang = async (nama, ids) => {   // pulang halus (larut-muncul atau lari) bagi yang terlihat: tunggu sampai 30 dtk
    let jauhDariMeja = [];
    for (let t = 0; t < 60; t++) {
      const d = await J('return window.__ray3d.fisika.daftar();'), by = Object.fromEntries(d.map((a) => [a.id, a])); jauhDariMeja = [];
      for (const id of ids) { const m = await J(`return window.__ray3d.fisika.meja(${JSON.stringify(id)});`); if (!m || Math.hypot(by[id].x - m.x, by[id].z - m.z) > 1.0 || by[id].mode !== 'desk') jauhDariMeja.push(id + ':' + by[id].mode); }
      if (!jauhDariMeja.length) break; await tidur(500);
    }
    cek(`${nama}: selesai memulangkan semua peserta ke meja masing-masing (mode desk) dan data 'meeting' tidak menariknya kembali`, jauhDariMeja.length === 0, jauhDariMeja.join(','));
  };
  await pulang('divisi Marketing', k1.peserta);
  await tidur(4000); await pulang('divisi Marketing (4 dtk kemudian)', k1.peserta);

  // ── antar divisi: ketua + 2 anggota Marketing dan Sales (7 orang)
  const sales = div('Sales'), antar = [sales[0], mkt[0], ...sales.slice(1, 3), ...mkt.slice(1, 3)];
  const k2 = kontrak('rpt-uji-2', antar, 'antar-divisi', false, false);
  await periksa('antar divisi (Marketing + Sales)', k2, { pemain: false });
  await kirim({ ...k2, selesai: true, selesaiAt: Date.now() }); await tidur(1500); await pulang('antar divisi', antar);

  // ── perorangan: satu orang (rapat berdua dengan Owner)
  const satu = [mkt[3]]; const k3 = kontrak('rpt-uji-3', satu, 'perorangan', false, false);
  await periksa('perorangan', k3, { pemain: false });
  await kirim({ ...k3, selesai: true, selesaiAt: Date.now() }); await tidur(1500); await pulang('perorangan', satu);

  // ── melebihi kapasitas: 16 peserta (12 duduk, 2 berdiri, 2 tidakMuat) berdiri rapi tanpa menembus perabot
  const banyak = [...mkt, ...div('Sales')].slice(0, 16), k4 = kontrak('rpt-uji-4', banyak, 'semua', false, false);
  await periksa('melebihi kapasitas (tidakMuat berdiri di sekitar meja)', k4, { pemain: false });
  await kirim({ ...k4, selesai: true, selesaiAt: Date.now() }); await tidur(1500); await pulang('melebihi kapasitas', banyak);

  cek('tidak ada galat skrip selama pengujian', c.galat.length === 0, c.galat.slice(0, 2).join(' | '));
  console.log('UKUR ' + JSON.stringify(ukur));
  console.log(gagal ? 'ADA GAGAL ' + gagal : 'semua lolos');
} catch (e) { console.log('GALAT', e.message); gagal++; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } process.exitCode = gagal ? 1 : 0; }
