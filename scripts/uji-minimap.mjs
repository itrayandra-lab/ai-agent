// Minimap Kantor 3D di peramban nyata: tampak dan tidak menimpa apa pun di lima ukuran layar; zoom, klik-perbesar, tombol N + simpanan; berhenti total saat tab/halaman tersembunyi,
// saat disembunyikan atau tertutup panel; peta berputar mengikuti arah kamera; titik agen <= 12; ANGGARAN biaya (ms per pembaruan, laju pembaruan 10 fps / 6 fps mode Ringan, memori kanvas).
// Pakai: node scripts/uji-minimap.mjs [port]   (set MM_JSON=berkas untuk menyimpan angka ukur)
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
process.env.UJI_GPU ??= '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , port = '4700'] = process.argv;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-mm-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; let gagal = 0; const ukur = {};
const cek = (n, ok, i = '') => { console.log((ok ? 'OK    ' : 'GAGAL ') + n + (i ? '  ' + i : '')); if (!ok) gagal++; };
const J = async (js) => JSON.parse(await c.eval(`(async () => JSON.stringify(await (async () => { ${js} })()))()`));
const tombol = (code, jenis) => c.eval(`document.dispatchEvent(new KeyboardEvent('${jenis}', { code: '${code}', key: '${code}', bubbles: true, cancelable: true }))`);
const tekan = async (code) => { await tombol(code, 'keydown'); await tombol(code, 'keyup'); };
const tahan = async (code, ms) => { await tombol(code, 'keydown'); await tidur(ms); await tombol(code, 'keyup'); };
const MM = 'window.__ray3d.minimap';
const SIZES = [[1920, 950], [1440, 900], [1280, 720], [820, 900], [390, 844]];
const harapUkuran = (w, h) => (w <= 600 ? 96 : w <= 820 || h <= 760 ? 112 : 140);
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1440, 900, { tema: 'dark' });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  for (let i = 0; i < 120; i++) { if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) break; await tidur(1000); }
  await tidur(3000);
  await c.eval(`try { localStorage.removeItem('office-minimap'); localStorage.removeItem('office-minimap-zoom'); } catch {}`);
  await tombol('Space', 'keydown');
  for (let i = 0; i < 40; i++) { await tidur(1000); if (await J(`const o = (await import('/js/views.js')).officeApi(); return o.isPlayer() && !o.introActive()`)) break; }
  await tidur(2500);
  const tutupBantuan = async () => { for (let i = 0; i < 20; i++) { if (await J(`const p = document.querySelector('#phud'), h = document.querySelector('#ohelp'); return (!p || p.hidden || getComputedStyle(p).opacity === '0') && (!h || h.hidden);`)) return 1; await tidur(1000); } return 0; };   // panel Petunjuk tombol (kanan atas) memudar sendiri ±9 dtk; minimap memang menyingkir selama itu
  await tutupBantuan(); await tidur(1500);
  cek('modul minimap terpasang dan aktif (default tampil)', await J(`return !!${MM} && ${MM}.isOn() && !${MM}.wrap.hidden`));

  // ── 1) tampak dan tidak menimpa, lima ukuran
  for (const [w, h] of SIZES) {
    await c.ukuran(w, h, { tema: 'dark' }); await tidur(1200); await tutupBantuan(); await tidur(900);
    const r = await J(`const m = ${MM}, d = m.wrap.querySelector('.mm-disc').getBoundingClientRect(), w = m.wrap.getBoundingClientRect(), tr = document.querySelector('.office-ov [data-wil="tr"]')?.getBoundingClientRect();
      const hit = []; const cx = d.left + d.width / 2, cy = d.top + d.height / 2; for (let a = 0; a < 12; a++) for (const f of [0, 0.5, 0.9]) { const x = cx + Math.cos(a * 0.5236) * d.width / 2 * f, y = cy + Math.sin(a * 0.5236) * d.height / 2 * f; const els = document.elementsFromPoint(x, y); const top = els[0]; if (top && !m.wrap.contains(top)) hit.push((top.className || top.tagName) + ''); }
      return { disc: [Math.round(d.width), Math.round(d.height)], rect: [Math.round(w.left), Math.round(w.top), Math.round(w.right), Math.round(w.bottom)], vw: innerWidth, vh: innerHeight, trBottom: tr ? Math.round(tr.bottom) : null, trTop: tr ? Math.round(tr.top) : null, covered: m.isCovered(), cls: m.wrap.className, hit: [...new Set(hit)].slice(0, 4), draws: m.stats.draws };`);
    const nm = `${w}x${h}`;
    cek(`${nm}: lingkaran ${harapUkuran(w, h)}px dan bulat`, r.disc[0] === harapUkuran(w, h) && r.disc[1] === r.disc[0], JSON.stringify(r.disc));
    cek(`${nm}: seluruhnya di dalam layar`, r.rect[0] >= 0 && r.rect[2] <= r.vw && r.rect[1] >= 0 && r.rect[3] <= r.vh, JSON.stringify(r.rect) + ' di ' + r.vw + 'x' + r.vh);
    cek(`${nm}: rata kanan 12px dan tepat di bawah deret tombol kanan atas (12-18px)`, r.vw - r.rect[2] === 12 && (r.trBottom === null || r.trTop > r.vh * 0.4 || (r.rect[1] - r.trBottom >= 12 && r.rect[1] - r.trBottom <= 18)), `kanan ${r.vw - r.rect[2]}px, tombol bawah ${r.trBottom}, minimap atas ${r.rect[1]}`);
    cek(`${nm}: tidak ada elemen lain di atasnya, tidak tertutup`, !r.covered && r.hit.length === 0, JSON.stringify({ covered: r.covered, hit: r.hit }));
    // kartu "Kamu berada di" + "E gunakan": tidak boleh tumpang tindih dengan minimap yang tampil
    const k = await J(`const { OfficeView } = await import('/js/views.js'); OfficeView.lower({ title: 'Papan Pekerjaan', sub: 'Pekerjaan perusahaan', color: '#22d3ee' }); await new Promise((r) => setTimeout(r, 800));
      OfficeView.playerHint({ type: 'poi', id: 'mm-' + Math.random(), label: 'Executive Office', sub: 'E: gunakan' }); await new Promise((r) => setTimeout(r, 700));
      const m = ${MM}, w = m.wrap.getBoundingClientRect(), tampil = !m.wrap.classList.contains('mm-tutup'), ov = [...document.querySelectorAll('.office-ov .lower3, .office-ov .phint')].filter((e) => !e.hidden).map((e) => e.getBoundingClientRect());
      const tumpang = ov.some((q) => q.width && !(q.right <= w.left || w.right <= q.left || q.bottom <= w.top || w.bottom <= q.top));
      return { tampil, tumpang, kartu: ov.length, tutup: m.isCovered() };`);
    cek(`${nm}: bersama kartu lokasi/E: minimap tidak pernah menimpa kartu (tampil dan tumpang tindih tidak sekaligus)`, k.kartu >= 1 && !(k.tampil && k.tumpang), JSON.stringify(k));
    await tidur(4500);   // kartu padam
  }
  await c.ukuran(1440, 900, { tema: 'dark' }); await tidur(1200);

  // ── 2) peta berputar mengikuti kamera, titik agen <= 12
  const rot0 = await J(`const R = window.__ray3d, s = ${MM}.state(); return { s, ang: Math.atan2(R.controls.target.x - R.camera.position.x, R.controls.target.z - R.camera.position.z) };`);
  cek('arah peta = arah pandang kamera (yaw peta = atan2 kamera ke sasaran)', Math.abs(Math.atan2(Math.sin(rot0.s.yaw - rot0.ang), Math.cos(rot0.s.yaw - rot0.ang))) < 0.05, JSON.stringify(rot0));
  await tahan('KeyL', 700); await tidur(500);
  const rot1 = await J(`const R = window.__ray3d, s = ${MM}.state(); return { s, ang: Math.atan2(R.controls.target.x - R.camera.position.x, R.controls.target.z - R.camera.position.z) };`);
  const dy = Math.atan2(Math.sin(rot1.s.yaw - rot0.s.yaw), Math.cos(rot1.s.yaw - rot0.s.yaw));
  cek('peta ikut berputar saat kamera menoleh (L), tetap sama dengan arah kamera', Math.abs(dy) > 0.05 && Math.abs(Math.atan2(Math.sin(rot1.s.yaw - rot1.ang), Math.cos(rot1.s.yaw - rot1.ang))) < 0.08, 'perubahan yaw ' + dy.toFixed(2));
  await J('window.__ray3d.paksaSibuk(60); return 1;'); await tidur(900);
  const sb = await J(`return ${MM}.state();`);
  cek('titik agen paling banyak 12 walau 60 agen sibuk (dan terisi penuh)', sb.n === 12, 'n ' + sb.n);

  // ── 3) zoom, klik-perbesar, N
  const zm = await J(`const m = ${MM}, ks = []; const klik = (k) => m.wrap.querySelector('[data-mm=' + k + ']').click(); const z = () => { try { return localStorage.getItem('office-minimap-zoom'); } catch { return 'x'; } };
    m.setZoom(1); klik('in'); ks.push(m.state().zoom); klik('in'); klik('in'); ks.push(m.state().zoom); klik('out'); klik('out'); klik('out'); klik('out'); ks.push(m.state().zoom); ks.push(z()); return ks;`);
  cek('tombol + dan − mengubah zoom 3 tingkat (0..2) dan menyimpannya', zm[0] === 0 && zm[1] === 0 && zm[2] === 2 && zm[3] === '2', JSON.stringify(zm));
  await J(`${MM}.setZoom(1); return 1;`);
  const bg = await J(`const m = ${MM}, d = m.wrap.querySelector('.mm-disc'); const a = d.getBoundingClientRect().width; d.click(); await new Promise((r) => setTimeout(r, 300)); const b = d.getBoundingClientRect(), z = m.wrap.getBoundingClientRect(); const inside = z.right <= innerWidth && z.bottom <= innerHeight; d.click(); await new Promise((r) => setTimeout(r, 300)); return { a, b: Math.round(b.width), inside, c: d.getBoundingClientRect().width };`);
  cek('klik lingkaran memperbesar sementara (224px) lalu klik lagi mengembalikan', bg.a === 140 && bg.b === 224 && bg.inside && bg.c === 140, JSON.stringify(bg));
  await tekan('KeyN'); await tidur(300);
  const n1 = await J(`const m = ${MM}; const t = m.stats.draws; await new Promise((r) => setTimeout(r, 1200)); return { hid: m.wrap.hidden, store: localStorage.getItem('office-minimap'), tombolTampil: !document.querySelector('.mm-show').hidden, d: m.stats.draws - t, tk: m.stats.ticks };`);
  cek('N menyembunyikan minimap: elemen tersembunyi, simpanan "0", tombol tampil muncul, nol penggambaran', n1.hid && n1.store === '0' && n1.tombolTampil && n1.d === 0, JSON.stringify(n1));
  const t1 = await J(`return ${MM}.stats.ticks;`); await tidur(1200); const t2 = await J(`return ${MM}.stats.ticks;`);
  cek('tersembunyi: pembaruan berhenti total (tak ada tick dihitung)', t2 === t1, t1 + ' -> ' + t2);
  await tekan('KeyN'); await tidur(600);
  const n2 = await J(`const m = ${MM}; return { hid: m.wrap.hidden, store: localStorage.getItem('office-minimap') };`);
  cek('N lagi menampilkan kembali dan menyimpan "1"', !n2.hid && n2.store === '1', JSON.stringify(n2));
  await J(`const i = document.createElement('input'); i.id = 'mm-uji'; document.body.appendChild(i); i.focus(); return 1;`);
  await c.eval(`document.querySelector('#mm-uji').dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyN', key: 'n', bubbles: true }))`); await tidur(300);
  cek('saat mengetik di kolom isian, N tidak menyembunyikan minimap', await J(`const ok = !${MM}.wrap.hidden; document.querySelector('#mm-uji').remove(); return ok;`));

  // ── 4) tertutup panel: berhenti total, kembali saat panel hilang
  const pn = await J(`const m = ${MM}, r = m.wrap.getBoundingClientRect(), p = document.createElement('div'); p.id = 'mm-panel'; p.style.cssText = 'position:absolute;z-index:5;pointer-events:auto;background:#333;left:' + (r.left - 40) + 'px;top:' + (r.top - 10) + 'px;width:' + (r.width + 80) + 'px;height:' + (r.height + 60) + 'px'; (document.querySelector('.office-ov') || document.body).appendChild(p);
    await new Promise((r) => setTimeout(r, 700)); const a = m.isCovered(), d0 = m.stats.draws; await new Promise((r) => setTimeout(r, 1000)); const d1 = m.stats.draws; p.remove(); await new Promise((r) => setTimeout(r, 700)); return { tertutup: a, drawTertutup: d1 - d0, kembali: !m.isCovered(), visible: getComputedStyle(m.wrap).visibility };`);
  cek('panel menutupi: minimap menyingkir otomatis, tidak menggambar, dan kembali saat panel hilang', pn.tertutup && pn.drawTertutup === 0 && pn.kembali && pn.visible === 'visible', JSON.stringify(pn));

  // ── 5) halaman/tab tersembunyi: berhenti total
  const hv = await J(`const o = (await import('/js/views.js')).officeApi(), m = ${MM}; o.setVisible(false); await new Promise((r) => setTimeout(r, 400)); const a = m.stats.ticks, d = m.stats.draws; await new Promise((r) => setTimeout(r, 1500)); const r = { tick: m.stats.ticks - a, draw: m.stats.draws - d }; o.setVisible(true); await new Promise((r) => setTimeout(r, 800)); return r;`);
  cek('tab/halaman tersembunyi: nol pembaruan dan nol penggambaran', hv.tick === 0 && hv.draw === 0, JSON.stringify(hv));

  // ── 6) ANGGARAN biaya: sambil berjalan (posisi berubah tiap pembaruan = kasus terburuk)
  const durasi = 5000;
  const ukurBiaya = async (nama) => {
    await J(`const m = ${MM}; m.resetStats(); m.stats.on = true; return 1;`);
    await tombol('KeyW', 'keydown'); await tidur(durasi); await tombol('KeyW', 'keyup');
    const r = await J(`const m = ${MM}, s = m.stats; s.on = false; return { ticks: s.ticks, draws: s.draws, skipped: s.skipped, drawMs: s.drawMs, tickMs: s.tickMs, mem: m.memBytes(), lite: m.state().lite, dpr: m.state().dpr, cv: m.canvas.width };`);
    const per = r.draws ? r.drawMs / r.draws : 0, perFrame = r.ticks ? r.tickMs / r.ticks : 0, hz = (r.draws + r.skipped) / (durasi / 1000);
    ukur[nama] = { ...r, msPerDraw: +per.toFixed(3), msPerFrame: +perFrame.toFixed(4), checksPerSec: +hz.toFixed(2), drawsPerSec: +(r.draws / (durasi / 1000)).toFixed(2), memKB: Math.round(r.mem / 1024) };
    return ukur[nama];
  };
  await J(`${MM}.setLite(false); return 1;`); await tidur(800);   // mesin uji ini sendiri sudah Ringan: paksa lite=false untuk mengukur kasus normal
  const nrm = await ukurBiaya('normal');
  cek(`normal: laju pembaruan <= 10/dtk (diukur ${nrm.checksPerSec}/dtk)`, nrm.checksPerSec <= 10.6 && nrm.draws > 0, JSON.stringify({ draws: nrm.draws, skipped: nrm.skipped, ticks: nrm.ticks }));
  cek(`normal: biaya per penggambaran <= 1.5 ms (diukur ${nrm.msPerDraw} ms), rata-rata per bingkai <= 0.15 ms (${nrm.msPerFrame} ms)`, nrm.msPerDraw <= 1.5 && nrm.msPerFrame <= 0.15, `kanvas ${nrm.cv}px dpr ${nrm.dpr}`);
  cek(`normal: memori kanvas minimap <= 2.5 MB (diukur ${nrm.memKB} KB)`, nrm.mem <= 2.5 * 1024 * 1024 && !nrm.lite);
  await J(`${MM}.setLite(null); return 1;`);
  await c.eval(`window.dispatchEvent(new CustomEvent('raiverse:kualitas', { detail: { pilihan: 'hemat' } }))`); await tidur(2500);
  const hm = await J(`return { hemat: document.documentElement.dataset.hemat, lite: ${MM}.state().lite };`);
  cek('mode Ringan (hemat) aktif dan terbaca oleh minimap', hm.hemat === '1' && hm.lite, JSON.stringify(hm));
  const lit = await ukurBiaya('ringan');
  cek(`Ringan: laju pembaruan <= 6/dtk (diukur ${lit.checksPerSec}/dtk)`, lit.checksPerSec <= 6.4 && lit.draws > 0, JSON.stringify({ draws: lit.draws, skipped: lit.skipped, ticks: lit.ticks }));
  cek(`Ringan: biaya per penggambaran <= 1.5 ms (diukur ${lit.msPerDraw} ms), memori <= 1.5 MB (diukur ${lit.memKB} KB)`, lit.msPerDraw <= 1.5 && lit.mem <= 1.5 * 1024 * 1024, `kanvas ${lit.cv}px dpr ${lit.dpr}`);
  cek('tidak ada galat skrip selama pengujian', c.galat.length === 0, c.galat.slice(0, 2).join(' | '));
  if (process.env.MM_JSON) fs.writeFileSync(process.env.MM_JSON, JSON.stringify(ukur, null, 2));
  console.log('UKUR ' + JSON.stringify(ukur));
  console.log(gagal ? 'ADA GAGAL ' + gagal : 'semua lolos');
} catch (e) { console.log('GALAT', e.message); gagal++; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } process.exitCode = gagal ? 1 : 0; }
