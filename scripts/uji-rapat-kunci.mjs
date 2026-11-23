// Peserta rapat DIKUNCI di ruang rapat selama rapat berjalan (jalur chat sungguhan: "ayo rapat" -> pilih Marketing), dengan lama rapat disimulasikan (peristiwa selesai ditahan DETIK dtk, seperti model yang lambat).
// Setiap sampel (250 ms): tiap peserta di dalam radius ruang rapat; nol transisi keluar-masuk; nol penetrasi; lalu selesai memulangkan semua SEKALI. Skenario: kamera dekat/jauh (LOD) x mode karakter/kursor.
// Pakai: node scripts/uji-rapat-kunci.mjs [port] [detik-rapat]   (RK_JEJAK=1 mencetak jejak penggerak; RK_SKENARIO=dekat-karakter,jauh-karakter,dekat-kursor)
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
process.env.UJI_GPU ??= '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = process.argv[2] || '4715', DETIK = Number(process.argv[3] || 20), SKENARIO = (process.env.RK_SKENARIO || 'dekat-karakter,jauh-bebas,dekat-kursor').split(',');
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-rkn-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; let gagal = 0; const ukur = {};
const cek = (n, ok, i = '') => { console.log((ok ? 'OK    ' : 'GAGAL ') + n + (i ? '  ' + i : '')); if (!ok) gagal++; };
const J = async (js) => JSON.parse(await c.eval(`JSON.stringify((() => { ${js} })())`));
const JA = async (js) => JSON.parse(await c.eval(`(async () => JSON.stringify(await (async () => { ${js} })()))()`));
const tombol = (code, jenis) => c.eval(`document.dispatchEvent(new KeyboardEvent('${jenis}', { code: '${code}', key: '${code}', bubbles: true, cancelable: true }))`);
const giliran = (id, body) => JA(`const r = await fetch('/api/chat/conversations/${id}/stream', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(${JSON.stringify(body)}) }); const t = await r.text(); return t.split('\\n\\n').map((l) => l.trim()).filter((l) => l.startsWith('data:')).map((l) => { try { return JSON.parse(l.slice(5)); } catch { return null; } }).filter(Boolean);`);
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1280, 720, { tema: 'dark' });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  for (let i = 0; i < 120; i++) { if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) break; await tidur(1000); }
  await tidur(3000);
  await tombol('Space', 'keydown');
  for (let i = 0; i < 40; i++) { await tidur(1000); if (await c.eval(`import('/js/views.js').then((m) => { const o = m.officeApi(); return o.isPlayer() && !o.introActive(); })`)) break; }
  await tidur(2000);
  const ruang = await J("return window.__ray3d.fisika.ruang('conference');");
  // peristiwa selesai ditahan: meniru rapat yang lama (model lambat); mulai tetap langsung
  await c.eval("window.__lg = []; window.__tahan = 0; const asli = window.dispatchEvent.bind(window); window.dispatchEvent = (ev) => { if (ev.type === 'raiverse:rapat') { window.__lg.push([ev.detail.id, !!ev.detail.selesai, Math.round(performance.now())]); if (ev.detail.selesai && window.__tahan) { setTimeout(() => asli(ev), window.__tahan); return true; } } return asli(ev); };");
  for (const sk of SKENARIO) {
    const [kam, mode] = sk.split('-');
    console.log('--- skenario ' + sk);
    // sebelum: pastikan tidak ada rapat sisa; pulangkan dulu bila perlu
    await c.eval(`window.__jejak = ${process.env.RK_JEJAK ? '[]' : 'null'}; window.__tahan = 0;`);
    if (mode === 'kursor') { await tombol('Enter', 'keydown'); await tombol('Enter', 'keyup'); await tidur(500); }
    const sid = await JA("const r = await fetch('/api/chat/conversations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); return (await r.json()).id;");
    let ev = await giliran(sid, { teks: 'ayo rapat' }); const r1 = ev.find((e) => e.jenis === 'selesai')?.respons;
    const nomor = (r1?.options || []).findIndex((x) => /marketing/i.test((x.label || '') + (x.id || ''))) + 1;
    cek(`${sk}: "ayo rapat" memberi pilihan dan Marketing ada di daftar`, nomor > 0, 'nomor ' + nomor);
    let lodAwal = 0;
    const isPlay = () => c.eval("import('/js/views.js').then((m) => m.officeApi().isPlayer())");
    if (kam === 'jauh') { await c.eval("import('/js/views.js').then((m) => m.officeApi().exitPlayer())"); await tidur(1000); }   // LOD-tidur sungguhan butuh kamera bebas (di mode karakter kamera mengikuti pemain)
    else { if (!(await isPlay())) { await tombol('Space', 'keydown'); await tidur(2500); } await c.eval(`window.__ray3d.fisika.kamera(${ruang.cx}, 9, ${ruang.cz + 8}, ${ruang.cx}, 0.8, ${ruang.cz})`); }
    const t0 = Date.now();
    ev = await giliran(sid, { teks: String(nomor) });   // satu giliran = seluruh rapat (cadangan deterministik, cepat); selesai di klien ditahan
    const mulai = ev.find((e) => e.jenis === 'rapat')?.rapat; cek(`${sk}: peristiwa rapat dari server (mulai) membawa peserta dan ruang`, !!mulai && mulai.peserta.length >= 2 && mulai.ruang?.id === 'conference', mulai ? `peserta ${mulai.peserta.length}` : 'tidak ada');
    if (!mulai) continue;
    if (kam === 'jauh') { await tidur(2500); await c.eval('window.__ray3d.fisika.kamera(0, 150, 60, 0, 0, 0)'); await tidur(2000); lodAwal = (await J('return window.__ray3d.fisika.daftar();')).filter((a) => mulai.peserta.includes(a.id) && a.lod >= 3).length; }   // setelah kamera selesai terbang ke ruang rapat: jauhkan dan ukur LOD
    const ids = mulai.peserta, jarak = (a) => Math.hypot(a.x - ruang.cx, a.z - ruang.cz);
    await c.eval(`window.__ray3d.fisika.kunciMati(${process.env.RK_MATI ? 'true' : 'false'})`);
    // meniru layar Obrolan (views.js): menetapkan peserta sebagai penerima memicu raiverse:fokus-kontak -> office.converse(ids); diulang tiap jawaban agen
    const fokusKontak = () => c.eval(`window.dispatchEvent(new CustomEvent('raiverse:fokus-kontak', { detail: { ids: ${JSON.stringify(ids)}, id: ${JSON.stringify(ids[0])}, sisi: 'kanan', anggota: ${JSON.stringify(ids)} } }))`);
    if (kam !== 'jauh') await fokusKontak();
    // sampel selama rapat (peristiwa selesai ditahan DETIK dtk dari saat respons selesai)
    const jejakAwal = Date.now(); const riwayat = new Map(ids.map((id) => [id, []])); let sampel = 0;
    while (Date.now() - jejakAwal < (DETIK - 2) * 1000) {
      const d = await J('return window.__ray3d.fisika.daftar();'), by = Object.fromEntries(d.map((a) => [a.id, a]));
      for (const id of ids) { const a = by[id]; riwayat.get(id).push({ t: Date.now() - t0, d: +jarak(a).toFixed(1), mode: a.mode, pose: a.pose, st: a.st, lod: a.lod }); }
      sampel++; if (sampel % 40 === 0 && kam !== 'jauh') await fokusKontak();   await tidur(250);   // (fokus Obrolan menggerakkan kamera ke agen = perilaku asli: tidak dipakai di skenario kamera jauh)
    }
    let keluar = 0, transisi = 0; const kasus = [];
    for (const [id, l] of riwayat) { let prev = null; for (const x of l) { const dalam = x.d <= 8.8 && x.mode === 'meeting'; if (prev !== null && dalam !== prev) { transisi++; if (prev && !dalam) kasus.push(id + '@' + x.t + 'ms ' + x.mode + '/' + x.st + ' d=' + x.d); } prev = dalam; } if (l.some((x) => x.d > 8.8 || x.mode !== 'meeting')) keluar++; }
    if (process.env.RK_JEJAK) for (const [id, l] of riwayat) { let p = ''; const seq = []; for (const x of l) { const k = x.st + '/' + x.mode + '/' + x.pose; if (k !== p) { seq.push(x.t + 'ms ' + k); p = k; } } console.log('   urutan', id, seq.join(' > ')); }
    const lodTidur = lodAwal; if (kam === 'jauh') cek(`${sk}: ${lodTidur} dari ${ids.length} peserta benar-benar LOD-tidur (lod >= 3) selama pengujian`, lodTidur === ids.length);
    ukur[sk] = { peserta: ids.length, sampel, transisi, keluar, lodTidur };
    cek(`${sk}: ${ids.length} peserta tetap di ruang rapat dalam mode meeting pada tiap sampel (${sampel} sampel, ${DETIK - 2} dtk): peserta yang pernah keluar ${keluar}, transisi ${transisi}`, keluar === 0 && transisi === 0, kasus.slice(0, 6).join(' | '));
    if (process.env.RK_JEJAK) { const j = await J('return window.__jejak || [];'); console.log('JEJAK ' + j.length); for (const x of j.slice(0, 30)) console.log('   ', JSON.stringify(x)); }
    // duduk dan tidak menembus
    const d2 = await J('return window.__ray3d.fisika.daftar();'); const dudukIds = (mulai.duduk || []).filter((id) => id);
    const salah = dudukIds.filter((id, i) => { const a = d2.find((x) => x.id === id); return !a || Math.hypot(a.x - ruang.sit[i][0], a.z - ruang.sit[i][1]) > 0.05 || a.pose !== 'sit'; });
    cek(`${sk}: yang duduk (${dudukIds.length}) masih di kursi urutan ke-i`, salah.length === 0, salah.join(','));
    const pj = await J(`return window.__ray3d.fisika.pejalan(0.12).filter((p) => ${JSON.stringify(ids)}.includes(p.id) && p.pen > 0.03);`);
    cek(`${sk}: 0 penetrasi berdiri di atas 3 cm`, pj.length === 0, JSON.stringify(pj.slice(0, 3)));
    // pengguna mengakhiri rapat lewat chat ("akhiri rapat"): server mengirim rapat.selesai; peserta pulang SEKALI (jalan pulang halus: larut-muncul/lari)
    const evA = await giliran(sid, { teks: 'akhiri rapat' }); const rA = evA.find((e) => e.jenis === 'selesai')?.respons?.rapat;
    cek(`${sk}: "akhiri rapat" menghasilkan rapat.selesai=true dengan id yang sama`, !!rA && rA.selesai === true && rA.id === mulai.id, rA ? 'id ' + rA.id : 'tidak ada');
    const pul = []; let ok = false;
    for (let i = 0; i < 60 && !ok; i++) { await tidur(500); const d3 = await J('return window.__ray3d.fisika.daftar();'); pul.length = 0; for (const id of ids) { const m = await J(`return window.__ray3d.fisika.meja(${JSON.stringify(id)});`), a = d3.find((x) => x.id === id); if (!m || Math.hypot(a.x - m.x, a.z - m.z) > 1.0 || a.mode !== 'desk') pul.push(id + ':' + a.mode); } ok = pul.length === 0; }
    cek(`${sk}: setelah selesai semua peserta pulang ke meja (mode desk) dalam 30 dtk`, ok, pul.join(','));
    await tidur(4000); const d4 = await J('return window.__ray3d.fisika.daftar();'); const lagi = ids.filter((id) => d4.find((x) => x.id === id).mode !== 'desk');
    cek(`${sk}: tetap di meja 4 dtk kemudian (data 'meeting' tertinggal tidak menarik kembali)`, lagi.length === 0, lagi.join(','));
    const lg = await J('return window.__lg;'); const selesaiN = lg.filter((x) => x[1]).length, mulaiN = lg.filter((x) => !x[1]).length;
    console.log(`  peristiwa kumulatif: mulai ${mulaiN}, selesai ${selesaiN}`);
    if (mode === 'kursor') { await tombol('Escape', 'keydown'); await tombol('Escape', 'keyup'); await tidur(300); }
  }
  // kartu "KAMU BERADA DI" tidak boleh menimpa kontrol panel Obrolan (mis. tombol Sumber) saat Obrolan terbuka
  await JA("const { navigate } = await import('/js/core.js'); navigate('dashboard'); return 1;"); await tidur(1800);
  for (const [w, h] of [[1440, 900], [1280, 720], [820, 900]]) {
    await c.ukuran(w, h, { tema: 'dark' }); await tidur(1200);
    const k = await JA(`const { OfficeView } = await import('/js/views.js'); OfficeView.lower({ title: 'Conference Hall', sub: 'Ruang rapat', color: '#e6c88a' }); await new Promise((r) => setTimeout(r, 900));
      const l = document.querySelector('#olower'), lr = l.getBoundingClientRect(), vis = getComputedStyle(l).visibility !== 'hidden' && !l.hidden;
      const kont = [...document.querySelectorAll('#lpage button, #lpage input, #lpage select, #lpage a, #odock button, #odock textarea')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; });
      const tumpang = kont.filter((e) => { const r = e.getBoundingClientRect(); return !(r.right <= lr.left || lr.right <= r.left || r.bottom <= lr.top || lr.bottom <= r.top); }).map((e) => e.id || e.className).slice(0, 5);
      return { vis, tumpang, panel: !!document.querySelector('#lpage.lp-buka'), n: kont.length, sumber: kont.some((e) => e.id === 'obSumber') };`);
    cek(`kartu lokasi vs kontrol Obrolan ${w}x${h}: panel Obrolan terbuka (${k.n} kontrol, tombol Sumber ${k.sumber ? 'ada' : 'tidak ada'}) dan kartu tidak menimpa satu pun`, k.panel && k.n > 0 && !(k.vis && k.tumpang.length), JSON.stringify(k));
    await tidur(4500);
  }
  cek('tidak ada galat skrip selama pengujian', c.galat.length === 0, c.galat.slice(0, 2).join(' | '));
  console.log('UKUR ' + JSON.stringify(ukur));
  console.log(gagal ? 'ADA GAGAL ' + gagal : 'semua lolos');
} catch (e) { console.log('GALAT', e.message); gagal++; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } process.exitCode = gagal ? 1 : 0; }
