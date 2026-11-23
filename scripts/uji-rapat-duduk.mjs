// Rapat: semua peserta DAN pemain mendarat langsung DUDUK (bukan berdiri/berjalan dulu) di kursi sungguhan, kursi unik, jarak pinggul ke dudukan terukur, 0 penetrasi; kursi khusus Owner;
// kelebihan peserta berdiri rapi (dilaporkan jumlahnya); rapat kedua memulangkan yang lama bersih; selesai memulangkan semua dan pemain berdiri; WASD membuat pemain berdiri.
// Pakai: node scripts/uji-rapat-duduk.mjs [port]   (keluaran UKUR berisi angka)
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
process.env.UJI_GPU ??= '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = process.argv[2] || '4722', TOL_PEN = 0.036;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-rdd-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; let gagal = 0; const ukur = {};
const cek = (n, ok, i = '') => { console.log((ok ? 'OK    ' : 'GAGAL ') + n + (i ? '  ' + i : '')); if (!ok) gagal++; };
const J = async (js) => JSON.parse(await c.eval(`JSON.stringify((() => { ${js} })())`));
const tombol = (code, jenis) => c.eval(`document.dispatchEvent(new KeyboardEvent('${jenis}', { code: '${code}', key: '${code}', bubbles: true, cancelable: true }))`);
const rata = (l) => l.reduce((q, x) => q + x, 0) / Math.max(1, l.length);
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1280, 720, { tema: 'dark' });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  for (let i = 0; i < 120; i++) { if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) break; await tidur(1000); }
  await tidur(3000);
  await tombol('Space', 'keydown');
  for (let i = 0; i < 40; i++) { await tidur(1000); if (await c.eval(`import('/js/views.js').then((m) => { const o = m.officeApi(); return o.isPlayer() && !o.introActive(); })`)) break; }
  await tidur(2500);
  const ruang = await J("return window.__ray3d.fisika.ruang('conference');");
  cek('kursi khusus Owner ada di ujung meja', !!ruang.owner, JSON.stringify(ruang.owner));
  const semua = await J('return window.__ray3d.fisika.daftar();'); const div = (n) => semua.filter((a) => a.room === n).map((a) => a.id);
  const RUANG = { id: 'conference', nama: 'Conference Hall', tipe: 'rapat', kursi: 12, berdiri: 2 };
  const kontrak = (id, ids, selesai) => ({ id, judul: 'Rapat uji', bentuk: 'divisi', ketua: { id: ids[0] }, peserta: ids, duduk: ids.slice(0, 12), berdiri: ids.slice(12, 14), tidakMuat: ids.slice(14), ruang: RUANG, pemain: true, selesai, mulaiAt: Date.now() });
  const kirim = (k) => c.eval(`window.dispatchEvent(new CustomEvent('raiverse:rapat', { detail: ${JSON.stringify(k)} }))`);
  const mkt = div('Marketing'), sales = div('Sales');

  // ── rapat Marketing 14 + pemain: langsung duduk
  const k1 = kontrak('rpt-d-1', mkt.slice(0, 14), false);
  await kirim(k1); await tidur(300);
  const d0 = await J('return window.__ray3d.fisika.daftar();'), by0 = Object.fromEntries(d0.map((a) => [a.id, a]));
  const bukanDuduk0 = k1.duduk.filter((id) => by0[id].pose !== 'sit' || by0[id].mode !== 'meeting');
  cek(`agen mendarat langsung di pose duduk pada 300 ms pertama: ${k1.duduk.length - bukanDuduk0.length} dari ${k1.duduk.length} (state sit, mode meeting, bukan walk/stand)`, bukanDuduk0.length === 0, bukanDuduk0.join(','));
  await tidur(2500);
  const pd = await J('return window.__ray3d.fisika.pemainDuduk();');
  cek('pemain mendarat duduk di kursi khusus Owner (sitting, tag meeting-owner, pose sit)', pd && pd.sitting && pd.tag === 'meeting-owner' && pd.pose === 'sit' && !pd.tele, JSON.stringify(pd));
  // jarak pinggul ke dudukan
  const idsDuduk = [...k1.duduk]; const pl = await J('return window.__ray3d.fisika.daftar().find((a) => a.mode === "player")?.id;'); if (pl) idsDuduk.push(pl);
  const hit = []; for (const id of idsDuduk) { const p = await J(`return window.__ray3d.fisika.pantat(${JSON.stringify(id)});`); if (p?.spot) hit.push({ id, dx: p.dx, dy: p.y - p.spot.seatY, key: p.spot.key, pose: p.pose, h: [+p.x.toFixed(3), +p.y.toFixed(3), +p.z.toFixed(3)], ag: p.ag.map((n) => +n.toFixed(3)), sp: [+p.spot.x.toFixed(3), +p.spot.z.toFixed(3), +p.spot.seatY.toFixed(3)] }); }
  console.log('  contoh pinggul/agen/titik duduk:', JSON.stringify(hit.slice(0, 3).map((h) => ({ id: h.id, pinggul: h.h, agen: h.ag, titik: h.sp }))));
  const dxs = hit.map((h) => h.dx), dys = hit.map((h) => h.dy);
  ukur.pantat = { n: hit.length, dxMaks: +Math.max(...dxs).toFixed(3), dxRata: +rata(dxs).toFixed(3), dyMin: +Math.min(...dys).toFixed(3), dyMaks: +Math.max(...dys).toFixed(3), dyRata: +rata(dys).toFixed(3) };
  cek(`jarak datar pinggul ke titik duduk: rata ${ukur.pantat.dxRata} m, maks ${ukur.pantat.dxMaks} m (batas 0,20 m)`, hit.length >= 13 && ukur.pantat.dxMaks <= 0.2, JSON.stringify(ukur.pantat));
  cek(`tinggi pinggul di atas dudukan: min ${ukur.pantat.dyMin} m, maks ${ukur.pantat.dyMaks} m (batas -0,05..0,30 m: tidak tenggelam, tidak melayang)`, ukur.pantat.dyMin >= -0.05 && ukur.pantat.dyMaks <= 0.3);
  const kunci = hit.map((h) => h.key), ganda = kunci.filter((k, i) => kunci.indexOf(k) !== i);
  cek(`kursi unik: ${new Set(kunci).size} kursi untuk ${kunci.length} orang (peserta + pemain), kursi ganda ${ganda.length}`, ganda.length === 0 && new Set(kunci).size === kunci.length, ganda.join(','));
  // penetrasi (simpul badan, termasuk pemain)
  await c.eval(`window.__ray3d.fisika.kamera(${ruang.cx}, 8, ${ruang.cz + 7}, ${ruang.cx}, 0.8, ${ruang.cz})`); await tidur(2200);
  const t = await J(`return window.__ray3d.fisika.tembus(${JSON.stringify(idsDuduk)}, { stride: 4 });`), maks = Math.max(0, ...t.map((x) => x.tembus));
  ukur.penetrasiCm = +(maks * 100).toFixed(1);
  cek(`penetrasi duduk (peserta + pemain) maks ${(maks * 100).toFixed(1)} cm <= ${TOL_PEN * 100} cm (${t.length} agen)`, t.length >= 13 && maks <= TOL_PEN, JSON.stringify(t.filter((x) => x.tembus > TOL_PEN).map((x) => x.nama + ' ' + x.tembus)));
  const berdiri = k1.berdiri.filter((id) => { const a = by0[id]; return a.pose !== 'stand' || a.mode !== 'meeting'; });
  cek(`2 yang berdiri (melebihi 12 kursi) berdiri rapi di titik berdiri`, berdiri.length === 0);
  // WASD membuat pemain berdiri; Esc/Spasi tidak merusak
  await tombol('KeyW', 'keydown'); await tidur(500); await tombol('KeyW', 'keyup'); await tidur(300);
  const pd2 = await J('return window.__ray3d.fisika.pemainDuduk();');
  cek('pemain berdiri begitu menekan WASD', pd2 && !pd2.sitting, JSON.stringify(pd2));
  const spasi = await c.eval(`(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true })); await new Promise((r) => setTimeout(r, 300)); return (await import('/js/views.js')).officeApi().isPlayer(); })()`);
  cek('Spasi (ganti kamera) tetap bekerja dan pemain tetap di mode karakter', spasi === true);

  // ── rapat kedua saat satu berjalan: yang lama pulang bersih, yang baru duduk (peserta bersama tinggal)
  const k2 = kontrak('rpt-d-2', [...sales.slice(0, 4), mkt[0], mkt[1]], false);
  await kirim(k2); await tidur(400);
  const d1 = await J('return window.__ray3d.fisika.daftar();'), by1 = Object.fromEntries(d1.map((a) => [a.id, a]));
  const dudukBaru = k2.duduk.filter((id) => by1[id].pose !== 'sit' || by1[id].mode !== 'meeting');
  cek(`rapat kedua: ${k2.peserta.length} peserta baru langsung duduk (termasuk 2 yang ikut rapat pertama)`, dudukBaru.length === 0, dudukBaru.join(','));
  const lamaTinggal = []; const sisaLama = k1.peserta.filter((id) => !k2.peserta.includes(id));
  for (let i = 0; i < 70; i++) { await tidur(500); const d = await J('return window.__ray3d.fisika.daftar();'); lamaTinggal.length = 0; for (const id of sisaLama) { const a = d.find((x) => x.id === id); if (a.mode === 'meeting') lamaTinggal.push(id); } if (!lamaTinggal.length && i > 2) break; }
  cek(`rapat kedua: ${sisaLama.length} peserta rapat pertama yang tidak ikut dipulangkan bersih (tertinggal ${lamaTinggal.length})`, lamaTinggal.length === 0, lamaTinggal.join(','));
  const kunciK2 = []; for (const id of k2.peserta) { const p = await J(`return window.__ray3d.fisika.pantat(${JSON.stringify(id)});`); kunciK2.push(p?.spot?.key); }
  cek(`rapat kedua: kursi unik (${new Set(kunciK2).size} dari ${kunciK2.length})`, new Set(kunciK2).size === kunciK2.length && kunciK2.every(Boolean));

  // ── melebihi kapasitas: 16 -> 12 duduk, 2 berdiri, 2 di sisi ruang (dilaporkan)
  const k3 = kontrak('rpt-d-3', [...mkt, ...sales].slice(0, 16), false); await kirim(k3); await tidur(1500);
  const d3 = await J('return window.__ray3d.fisika.daftar();'), by3 = Object.fromEntries(d3.map((a) => [a.id, a]));
  const nDuduk = k3.peserta.filter((id) => by3[id].pose === 'sit' && by3[id].mode === 'meeting').length, nBerdiri = k3.peserta.filter((id) => by3[id].pose === 'stand' && by3[id].mode === 'meeting').length;
  ukur.kapasitas = { peserta: 16, duduk: nDuduk, berdiri: nBerdiri };
  cek(`melebihi kapasitas: 16 peserta -> ${nDuduk} duduk, ${nBerdiri} berdiri (2 di titik berdiri + ${nBerdiri - 2} di sisi ruang)`, nDuduk === 12 && nBerdiri === 4);

  // ── selesai: semua pulang tepat sekali, tidak ada yang tertinggal, pemain berdiri bila masih di kursi
  await kirim({ ...k3, selesai: true, selesaiAt: Date.now() });
  let tertinggal = []; for (let i = 0; i < 70; i++) { await tidur(500); const d = await J('return window.__ray3d.fisika.daftar();'); tertinggal = d.filter((a) => a.mode === 'meeting').map((a) => a.id); if (!tertinggal.length) break; }
  cek(`selesai: tidak ada agen tertinggal di ruang rapat (mode meeting tersisa ${tertinggal.length})`, tertinggal.length === 0, tertinggal.join(','));
  const rapatSisa = await J('return window.__ray3d.fisika.rapatAktif();'); cek('selesai: rapat aktif dibersihkan', rapatSisa === null, JSON.stringify(rapatSisa));
  // (muat ulang di tengah rapat diuji dengan server hidup di scripts/uji-rapat-pulih.mjs)
  const galat = c.galat.filter((e) => !/pointer lock/i.test(e));   // views.js memanggil requestPointerLock tanpa menangkap janji: galat khas peramban headless, bukan dari fitur ini
  cek('tidak ada galat skrip selama pengujian (di luar pointer lock headless)', galat.length === 0, galat.slice(0, 2).join(' | '));
  console.log('UKUR ' + JSON.stringify(ukur));
  console.log(gagal ? 'ADA GAGAL ' + gagal : 'semua lolos');
} catch (e) { console.log('GALAT', e.message); gagal++; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } process.exitCode = gagal ? 1 : 0; }
