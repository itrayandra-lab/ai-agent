// Ketahanan rapat klien di peramban nyata dengan jalur chat SUNGGUHAN dan server hidup (tanpa model): reload (dari penyimpanan sesi: nol kedipan di bingkai pertama; dari SERVER bila penyimpanan kosong),
// server berkata tidak ada rapat -> klien membersihkan, tab disembunyikan lalu dibuka, jaringan putus lalu pulih (tidak memulai ulang), mode Ringan, kamera jauh/LOD, pemain pindah ruang manual,
// pemain kembali ke titik asal, rapat A->B tanpa kedipan peserta bersama, sinkron pembicara (tatapan/gelembung/kamera, chip tidak aktif), biaya per bingkai.
// Pakai: node scripts/uji-rapat-pulih.mjs [port]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
process.env.UJI_GPU ??= '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = process.argv[2] || '4730';
const URL_ = `http://127.0.0.1:${port}/?nointro#office`;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-rp-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; let gagal = 0; const ukur = {};
const cek = (n, ok, i = '') => { console.log((ok ? 'OK    ' : 'GAGAL ') + n + (i ? '  ' + i : '')); if (!ok) gagal++; };
const J = async (js) => JSON.parse(await c.eval(`JSON.stringify((() => { ${js} })())`));
const JA = async (js) => JSON.parse(await c.eval(`(async () => JSON.stringify(await (async () => { ${js} })()))()`));
const tombol = (code, jenis) => c.eval(`document.dispatchEvent(new KeyboardEvent('${jenis}', { code: '${code}', key: '${code}', bubbles: true, cancelable: true }))`);
const giliran = (id, body) => JA(`const r = await fetch('/api/chat/conversations/${id}/stream', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(${JSON.stringify(body)}) }); const t = await r.text(); return t.split('\\n\\n').map((l) => l.trim()).filter((l) => l.startsWith('data:')).map((l) => { try { return JSON.parse(l.slice(5)); } catch { return null; } }).filter(Boolean);`);
const daftar = () => J('return window.__ray3d.fisika.daftar();');
const tungguKantor = async () => { for (let i = 0; i < 150; i++) { if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) return true; await tidur(1000); } return false; };
const masukPlay = async () => { await tombol('Space', 'keydown'); for (let i = 0; i < 40; i++) { await tidur(1000); if (await c.eval(`import('/js/views.js').then((m) => { const o = m.officeApi(); return o.isPlayer() && !o.introActive(); })`).catch(() => false)) break; } await tidur(1500); };
const mulaiChat = async (pilih = /marketing/i) => {
  const sid = await JA("const r = await fetch('/api/chat/conversations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); return (await r.json()).id;");
  let ev = await giliran(sid, { teks: 'ayo rapat' }); const r1 = ev.find((e) => e.jenis === 'selesai')?.respons; const nomor = (r1?.options || []).findIndex((x) => pilih.test((x.label || '') + (x.id || ''))) + 1;
  ev = await giliran(sid, { teks: String(nomor) }); return { sid, mulai: ev.find((e) => e.jenis === 'rapat')?.rapat };
};
const sampai = async (fn, maks = 30000) => { const t0 = Date.now(); for (;;) { const r = await fn(); if (r) return Date.now() - t0; if (Date.now() - t0 > maks) return -1; await tidur(250); } };
const dudukSemua = async (ids) => { const d = await daftar(); return ids.every((id) => { const a = d.find((x) => x.id === id); return a && a.pose === 'sit' && a.mode === 'meeting'; }); };
const mesin = () => J('return window.__ray3d.fisika.mesinRapat();');
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1280, 720, { tema: 'dark' });
  await c.buka(URL_); await tungguKantor(); await tidur(3000); await masukPlay();
  const ruang = await J("return window.__ray3d.fisika.ruang('conference');");
  const dalamRuang = (a) => Math.hypot(a.x - ruang.cx, a.z - ruang.cz) <= 8.8;

  // ── 1) mulai rapat lewat chat sungguhan; pemain duduk di kursi Owner; catat titik asal pemain
  const asal = await J('return window.__ray3d.fisika.pemain();');
  const { mulai } = await mulaiChat(); const ids = mulai?.peserta || [];
  cek(`rapat dimulai lewat chat (peserta ${ids.length}) dan semua duduk`, ids.length >= 2 && (await sampai(() => dudukSemua(ids), 8000)) >= 0);
  await tidur(2500);
  const m1 = await mesin(); cek(`mesin keadaan: idle>menuju>duduk>berjalan, 0 transisi ditolak`, m1.fase === 'berjalan' && m1.tolak === 0 && m1.jejak.join(' ').includes('idle>menuju') && m1.jejak.join(' ').includes('duduk>berjalan'), JSON.stringify(m1));
  const pd = await J('return window.__ray3d.fisika.pemainDuduk();'); cek('pemain duduk di kursi Owner', pd.sitting && pd.tag === 'meeting-owner', JSON.stringify(pd));

  // ── 2) sinkron pembicara: pendengar menatap pembicara, gelembung, kamera menoleh, chip Mengikuti tidak aktif
  const bicara = ids[Math.min(1, ids.length - 1)];
  await c.eval(`window.dispatchEvent(new CustomEvent('raiverse:rapat-bicara', { detail: { id: ${JSON.stringify(bicara)}, mulai: true } }))`);
  await c.eval(`window.dispatchEvent(new CustomEvent('raiverse:rapat-bicara', { detail: { id: ${JSON.stringify(bicara)}, teks: 'Halo semua. Ini kalimat kedua.', selesai: true } }))`); await tidur(400);
  const b = await J(`return window.__ray3d.fisika.bicara(${JSON.stringify(bicara)});`);
  const selisih = b.yaw === null ? 0 : Math.abs(Math.atan2(Math.sin(b.yaw - b.arah), Math.cos(b.yaw - b.arah)));
  cek(`pembicara: ${b.menatap} pendengar menatapnya (dari ${ids.length - 1}), gelembung ${b.gelembung ? 'ada' : 'tidak ada'}, kamera pemain menoleh (selisih ${selisih.toFixed(2)} rad), chip Mengikuti tidak aktif (ikut=${b.ikut})`, b.menatap >= Math.max(1, ids.length - 2) && selisih < 0.1 && b.ikut === null);
  cek('gelembung pembicara tampil', b.gelembung === true, JSON.stringify(b));

  // ── 3) tab disembunyikan lalu dibuka: tanpa lompatan/duplikasi
  const sebelum = await daftar(); const n0 = (await mesin()).jejak.length;
  await c.eval("Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); document.dispatchEvent(new Event('visibilitychange'));"); await tidur(1500);
  await c.eval("Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' }); document.dispatchEvent(new Event('visibilitychange'));"); await tidur(2500);
  const sesudah = await daftar(); const lompat = ids.filter((id) => { const a = sebelum.find((x) => x.id === id), z = sesudah.find((x) => x.id === id); return Math.hypot(a.x - z.x, a.z - z.z) > 0.05 || z.mode !== 'meeting'; });
  const m3 = await mesin(); cek(`tab disembunyikan lalu dibuka: ${lompat.length} peserta melompat, transisi mesin baru ${m3.jejak.length - n0} (harus 0: tidak memulai ulang)`, lompat.length === 0 && m3.jejak.length === n0, lompat.join(','));

  // ── 4) jaringan putus lalu pulih: tidak memulai ulang rapat
  await c.kirim('Network.enable'); await c.kirim('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await c.eval("window.dispatchEvent(new Event('offline'))"); await tidur(1500);
  const putus = await daftar(); const ok1 = await dudukSemua(ids);
  await c.kirim('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await c.eval("window.dispatchEvent(new Event('online'))"); await tidur(2500);
  const pulih = await daftar(); const lompat2 = ids.filter((id) => { const a = putus.find((x) => x.id === id), z = pulih.find((x) => x.id === id); return Math.hypot(a.x - z.x, a.z - z.z) > 0.05 || z.mode !== 'meeting'; });
  const m4 = await mesin(); cek(`jaringan putus lalu pulih: tetap duduk saat putus (${ok1}), ${lompat2.length} melompat setelah pulih, transisi mesin baru ${m4.jejak.length - n0}`, ok1 && lompat2.length === 0 && m4.jejak.length === n0);

  // ── 5) reload dengan penyimpanan sesi: peserta SUDAH duduk pada bingkai pertama (nol kedipan)
  await c.kirim('Page.reload', {}); await tidur(800); await tungguKantor(); await tidur(1500);
  const b1 = await J('return window.__ray3d.rapatBingkai1;');
  cek(`reload (penyimpanan sesi): pada bingkai pertama ${b1?.duduk} dari ${b1?.n} peserta sudah duduk (kedipan = ${b1 ? b1.n - b1.duduk : '?'} agen), fase ${b1?.fase}`, !!b1 && b1.duduk === b1.n && b1.n === ids.length, JSON.stringify(b1));
  ukur.reloadSesi = b1;
  cek('reload: tidak ada peserta ganda di kursi (kursi unik)', await (async () => { const ks = []; for (const id of ids) { const p = await J(`return window.__ray3d.fisika.pantat(${JSON.stringify(id)});`); ks.push(p?.spot?.key); } return new Set(ks).size === ks.length && ks.every(Boolean); })());

  // ── 6) reload TANPA penyimpanan sesi: dipulihkan dari SERVER (rapatAktif.kontrak), diukur waktunya
  await c.eval("sessionStorage.clear()"); const t0 = Date.now();
  await c.kirim('Page.reload', {}); await tidur(800); await tungguKantor();
  const waktu = await sampai(() => dudukSemua(ids), 20000);
  ukur.reloadServerMs = waktu >= 0 ? Date.now() - t0 : -1;
  cek(`reload tanpa penyimpanan: peserta duduk lagi dari data SERVER (${waktu >= 0 ? waktu + ' ms setelah kantor siap' : 'gagal'})`, waktu >= 0);
  const m6 = await mesin(); cek('reload dari server: mesin menuju>duduk sekali, 0 ditolak', m6.tolak === 0, JSON.stringify(m6));

  // ── 7) mode Ringan + kamera jauh (LOD): rapat berlangsung, tidak ada yang berubah
  await c.eval("import('/js/views.js').then((m) => m.officeApi().exitPlayer())"); await tidur(1200);   // kamera bebas (di mode karakter kamera mengikuti pemain, jadi LOD tak bisa jauh)
  await c.eval(`window.dispatchEvent(new CustomEvent('raiverse:kualitas', { detail: { pilihan: 'hemat' } }))`); await tidur(2500);
  await c.eval('window.__ray3d.fisika.kamera(0, 150, 60, 0, 0, 0)'); await tidur(2500);
  const jauh = await daftar(); console.log('  DBG kamera', await c.eval('JSON.stringify(window.__ray3d.camera.position)'), 'lod', JSON.stringify(ids.map((id) => jauh.find((x) => x.id === id).lod)), 'player', await c.eval("import('/js/views.js').then((m) => m.officeApi().isPlayer())")); const lodJauh = ids.filter((id) => jauh.find((x) => x.id === id).lod >= 3).length;
  cek(`mode Ringan + kamera jauh: ${lodJauh} dari ${ids.length} peserta LOD-tidur (lod >= 3) tetap duduk di ruang rapat`, lodJauh === ids.length && ids.every((id) => { const a = jauh.find((x) => x.id === id); return a.mode === 'meeting' && a.pose === 'sit' && dalamRuang(a); }));
  await c.eval(`window.__ray3d.fisika.kamera(${ruang.cx}, 9, ${ruang.cz + 8}, ${ruang.cx}, 0.8, ${ruang.cz})`); await tidur(1500);
  const dekat = await daftar(); cek('kamera kembali dekat: tidak ada lompatan', ids.every((id) => { const a = jauh.find((x) => x.id === id), z = dekat.find((x) => x.id === id); return Math.hypot(a.x - z.x, a.z - z.z) < 0.05; }));

  await masukPlay();   // kembali ke mode karakter untuk skenario berikutnya
  // ── 8) biaya per bingkai: rapat 14+ peserta vs tanpa rapat (rata-rata selang rAF selama 5 dtk, kamera sama)
  await c.eval(`window.__ray3d.fisika.kamera(${ruang.cx}, 9, ${ruang.cz + 8}, ${ruang.cx}, 0.8, ${ruang.cz})`);
  const rafMs = () => JA("return await new Promise((res) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 5000) requestAnimationFrame(f); else res({ n, ms: (performance.now() - t0) / n }); }; requestAnimationFrame(f); });");
  const mkt = (await daftar()).filter((a) => a.room === 'Marketing').map((a) => a.id).slice(0, 14);
  const k14 = { id: 'rpt-p-14', judul: 'uji', bentuk: 'divisi', ketua: { id: mkt[0] }, peserta: mkt, duduk: mkt.slice(0, 12), berdiri: mkt.slice(12, 14), tidakMuat: [], ruang: { id: 'conference', nama: 'Conference Hall', tipe: 'rapat', kursi: 12, berdiri: 2 }, pemain: true, selesai: false, mulaiAt: Date.now() };
  await c.eval(`window.dispatchEvent(new CustomEvent('raiverse:rapat', { detail: ${JSON.stringify(k14)} }))`); await tidur(2500);
  const dgn = await rafMs();
  await c.eval(`window.dispatchEvent(new CustomEvent('raiverse:rapat', { detail: ${JSON.stringify({ ...k14, selesai: true })} }))`);
  for (let i = 0; i < 60; i++) { await tidur(500); if ((await daftar()).filter((a) => a.mode === 'meeting').length === 0) break; } await tidur(1500);
  const tnp = await rafMs();
  ukur.biayaBingkai = { denganRapat: +dgn.ms.toFixed(2), tanpaRapat: +tnp.ms.toFixed(2), selisihMs: +(dgn.ms - tnp.ms).toFixed(2), bingkaiDgn: dgn.n, bingkaiTnp: tnp.n };
  cek(`biaya per bingkai: dengan rapat 14 peserta ${dgn.ms.toFixed(2)} ms/bingkai (${dgn.n} bingkai), tanpa ${tnp.ms.toFixed(2)} ms (${tnp.n}); selisih ${(dgn.ms - tnp.ms).toFixed(2)} ms (batas 5 ms; tidak ada kode per bingkai baru)`, dgn.ms - tnp.ms <= 5);

  // ── 9) rapat A->B: peserta bersama tidak berkedip; yang lama pulang bersih; pemain pindah ruang manual tidak merusak rapat
  const sales = (await daftar()).filter((a) => a.room === 'Sales').map((a) => a.id);
  const A = { ...k14, id: 'rpt-p-A', peserta: [...mkt.slice(0, 4), ...sales.slice(0, 2)], duduk: [...mkt.slice(0, 4), ...sales.slice(0, 2)], berdiri: [], tidakMuat: [] };
  const B = { ...A, id: 'rpt-p-B', peserta: [...mkt.slice(0, 2), ...sales.slice(2, 5)], duduk: [...mkt.slice(0, 2), ...sales.slice(2, 5)] };
  await c.eval(`window.dispatchEvent(new CustomEvent('raiverse:rapat', { detail: ${JSON.stringify(A)} }))`); await tidur(2500);
  const asalA = await J('return window.__ray3d.fisika.pemain();');
  const bersama = A.peserta.filter((id) => B.peserta.includes(id)); let kedip = 0, samp = 0;
  await c.eval(`window.dispatchEvent(new CustomEvent('raiverse:rapat', { detail: ${JSON.stringify(B)} }))`);
  for (let i = 0; i < 30; i++) { const d = await daftar(); samp++; for (const id of bersama) { const a = d.find((x) => x.id === id); if (a.mode !== 'meeting' || a.pose !== 'sit') kedip++; } await tidur(100); }
  cek(`rapat A->B: ${bersama.length} peserta bersama, ${kedip} sampel berkedip dari ${samp * bersama.length}`, kedip === 0);
  let lamaSisa = []; for (let i = 0; i < 70; i++) { await tidur(500); const d = await daftar(); lamaSisa = A.peserta.filter((id) => !B.peserta.includes(id) && d.find((x) => x.id === id).mode === 'meeting'); if (!lamaSisa.length) break; }
  cek(`rapat A->B: peserta A yang tidak ikut B dipulangkan bersih (tertinggal ${lamaSisa.length})`, lamaSisa.length === 0, lamaSisa.join(','));
  const mAB = await mesin(); cek(`rapat A->B: mesin 0 transisi ditolak`, mAB.tolak === 0, JSON.stringify(mAB.jejak.slice(-6)));
  // pemain pindah ruang manual di tengah rapat
  await c.eval("window.__ray3d.fisika.pindahPemain('center')"); await tidur(3000);
  const pm = await J('return { p: window.__ray3d.fisika.pemain(), d: window.__ray3d.fisika.pemainDuduk() };');
  const dB = await daftar(); const tetap = B.peserta.every((id) => dB.find((x) => x.id === id).mode === 'meeting');
  cek(`pemain pindah ruang manual: pemain berdiri di luar ruang rapat (jarak ${Math.hypot(pm.p.x - ruang.cx, pm.p.z - ruang.cz).toFixed(1)} m), peserta tetap duduk, mesin ${(await mesin()).fase}`, !pm.d.sitting && Math.hypot(pm.p.x - ruang.cx, pm.p.z - ruang.cz) > 9 && tetap);
  // selesai B: pemain di luar ruang TIDAK ditarik kembali; semua peserta pulang; tidak ada yang tertinggal
  await c.eval(`window.dispatchEvent(new CustomEvent('raiverse:rapat', { detail: ${JSON.stringify({ ...B, selesai: true })} }))`);
  let sisa = []; for (let i = 0; i < 70; i++) { await tidur(500); sisa = (await daftar()).filter((a) => a.mode === 'meeting').map((a) => a.id); if (!sisa.length) break; }
  const pAkhir = await J('return window.__ray3d.fisika.pemain();');
  cek(`selesai B: 0 agen tertinggal (${sisa.length}); pemain yang pindah sendiri tetap di tempatnya (${Math.hypot(pAkhir.x - pm.p.x, pAkhir.z - pm.p.z).toFixed(1)} m dari posisinya)`, sisa.length === 0 && Math.hypot(pAkhir.x - pm.p.x, pAkhir.z - pm.p.z) < 2);
  await tidur(2000); const mEnd = await mesin(); cek(`mesin kembali idle setelah semua pulang (fase ${mEnd.fase})`, mEnd.fase === 'idle' && mEnd.tolak === 0, JSON.stringify(mEnd.jejak.slice(-5)));

  // ── 10) pemain kembali ke titik asal bila selesai saat masih di ruang rapat
  const asal10 = await J('return window.__ray3d.fisika.pemain();');
  const C1 = { ...k14, id: 'rpt-p-C', peserta: mkt.slice(0, 5), duduk: mkt.slice(0, 5), berdiri: [], tidakMuat: [] };
  await c.eval(`window.dispatchEvent(new CustomEvent('raiverse:rapat', { detail: ${JSON.stringify(C1)} }))`); await tidur(3000);
  const di = await J('return window.__ray3d.fisika.pemainDuduk();');
  await c.eval(`window.dispatchEvent(new CustomEvent('raiverse:rapat', { detail: ${JSON.stringify({ ...C1, selesai: true })} }))`); await tidur(3500);
  const akhir10 = await J('return { p: window.__ray3d.fisika.pemain(), d: window.__ray3d.fisika.pemainDuduk() };');
  const jarakAsal = Math.hypot(akhir10.p.x - asal10.x, akhir10.p.z - asal10.z);
  cek(`pemain duduk (${di.sitting}) lalu saat selesai kembali ke titik asal: ${jarakAsal.toFixed(2)} m dari titik asal sebelum rapat, berdiri (${!akhir10.d.sitting})`, di.sitting && jarakAsal < 1.0 && !akhir10.d.sitting);
  ukur.pemainKembaliM = +jarakAsal.toFixed(2);

  // ── 11) server bilang tidak ada rapat (kedaluwarsa/restart): klien membersihkan rapat basi dari penyimpanan
  await c.eval(`window.dispatchEvent(new CustomEvent('raiverse:rapat', { detail: ${JSON.stringify({ ...k14, id: 'rpt-p-basi', peserta: mkt.slice(0, 3), duduk: mkt.slice(0, 3), berdiri: [], tidakMuat: [], pemain: false })} }))`); await tidur(1200);
  const basiAda = await dudukSemua(mkt.slice(0, 3));
  await c.eval("window.dispatchEvent(new CustomEvent('raiverse:rapat-bersih', { detail: { sebab: 'server' } }))");
  let basiSisa = []; for (let i = 0; i < 70; i++) { await tidur(500); basiSisa = (await daftar()).filter((a) => a.mode === 'meeting').map((a) => a.id); if (!basiSisa.length) break; }
  cek(`server tanpa rapat aktif: rapat basi (${basiAda ? 'sempat duduk' : '?'}) dibersihkan, 0 tertinggal (${basiSisa.length}), penyimpanan sesi kosong`, basiAda && basiSisa.length === 0 && (await c.eval("sessionStorage.getItem('rapat-aktif')")) === null);

  const galat = c.galat.filter((e) => !/pointer lock/i.test(e));
  cek('tidak ada galat skrip selama pengujian (di luar pointer lock headless)', galat.length === 0, galat.slice(0, 2).join(' | '));
  console.log('UKUR ' + JSON.stringify(ukur));
  console.log(gagal ? 'ADA GAGAL ' + gagal : 'semua lolos');
} catch (e) { console.log('GALAT', e.message); gagal++; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } process.exitCode = gagal ? 1 : 0; }
