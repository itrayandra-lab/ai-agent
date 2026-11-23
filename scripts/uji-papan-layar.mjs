// Papan layar Kantor 3D di peramban nyata: (1) orientasi teks: penanda merah di KIRI kanvas dan kuning di KANAN harus tampil merah-kiri/kuning-kanan dari sisi depan DAN belakang
// untuk ketiga layar (Command Deck lengkung, Comms lengkung, Papan Pekerjaan datar); (2) bingkai hologram: tanpa tiang/casing logam; (3) kartu "Kamu berada di": kontras >= 4.5
// di tema gelap/terang/hemat, dan tidak menimpa kartu petunjuk "E gunakan" di 1440x900, 820x900, 390x844.
// Pakai: node scripts/uji-papan-layar.mjs [port]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
process.env.UJI_GPU ??= '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , port = '4698'] = process.argv;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-pl-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; let gagal = 0;
const cek = (n, ok, i = '') => { console.log((ok ? 'OK    ' : 'GAGAL ') + n + (i ? '  ' + i : '')); if (!ok) gagal++; };
const J = async (js) => JSON.parse(await c.eval(`(async () => JSON.stringify(await (async () => { ${js} })()))()`));
const NAMA = ['Command Deck (lengkung)', 'Papan Pekerjaan (datar)', 'Comms Aktivitas (lengkung)'];
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1280, 720, { tema: 'dark' });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  for (let i = 0; i < 120; i++) { if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) break; await tidur(1000); }
  await tidur(4000);

  // ── 1) orientasi teks dari depan dan belakang
  const daftar = await J(`const R = window.__ray3d, V = R.camera.position.constructor, out = [];
    R.scene.traverse((o) => { if (o.isMesh && o.material?.customProgramCacheKey?.() === 'hitechscreen') { const p = o.getWorldPosition(new V()), q = o.getWorldQuaternion(new R.camera.quaternion.constructor()), g = o.geometry.parameters || {}; out.push({ tipe: o.geometry.type, p: [p.x, p.y, p.z], yaw: 2 * Math.atan2(q.y, q.w), ts: g.thetaStart, tl: g.thetaLength, r: g.radiusTop }); } });
    return out;`);
  cek('ditemukan 3 layar papan (Command Deck, Papan Pekerjaan, Comms)', daftar.length === 3, 'jumlah ' + daftar.length);
  for (let i = 0; i < daftar.length; i++) for (const sisi of ['depan', 'belakang']) {
    const s = daftar[i]; let cam, tg;
    if (s.tipe === 'CylinderGeometry') { const th = s.ts + s.tl / 2 + s.yaw, d = [Math.sin(th), Math.cos(th)]; tg = [s.p[0] + d[0] * s.r, s.p[1], s.p[2] + d[1] * s.r]; cam = sisi === 'depan' ? [s.p[0] - d[0] * 0.6, s.p[1], s.p[2] - d[1] * 0.6] : [tg[0] + d[0] * 5, s.p[1], tg[2] + d[1] * 5]; }
    else { const d = [Math.sin(s.yaw), Math.cos(s.yaw)], k = sisi === 'depan' ? 5.5 : -5.5; tg = s.p; cam = [s.p[0] + d[0] * k, s.p[1], s.p[2] + d[1] * k]; }
    const atur = `(() => { const R = window.__ray3d; R.controls.enabled = false; R.camera.position.set(${cam}); R.controls.target.set(${tg}); R.camera.lookAt(${tg}); R.camera.updateMatrixWorld(); })()`;
    await c.eval(atur); await tidur(1500); await c.eval(atur); await tidur(700);
    const h = await J(`const R = window.__ray3d, o = []; R.scene.traverse((m) => { if (m.isMesh && m.material?.customProgramCacheKey?.() === 'hitechscreen') o.push(m); });
      const m = o[${i}], cv = m.material.map.image, g = cv.getContext('2d'), W = cv.width, H = cv.height;
      g.clearRect(0, 0, W, H); g.fillStyle = '#ff0000'; g.fillRect(0, 0, W * 0.22, H); g.fillStyle = '#ffff00'; g.fillRect(W * 0.78, 0, W * 0.22, H); m.material.map.needsUpdate = true;
      R.composer().render();
      const src = R.renderer.domElement, cw = src.width, ch = src.height, t = document.createElement('canvas'); t.width = cw; t.height = ch; const tg = t.getContext('2d'); tg.drawImage(src, 0, 0);
      const px = tg.getImageData(0, 0, cw, ch).data; let rn = 0, rx = 0, yn = 0, yx = 0;
      for (let y = 0; y < ch; y += 2) for (let x = 0; x < cw; x += 2) { const k = (y * cw + x) * 4, r = px[k], gg = px[k + 1], b = px[k + 2];
        if (r > 190 && gg < 70 && b < 70) { rn++; rx += x; } else if (r > 170 && gg > 150 && b < gg * 0.6) { yn++; yx += x; } }
      return { rn, yn, rxm: rn ? rx / rn / cw : -1, yxm: yn ? yx / yn / cw : -1 };`);
    cek(`${NAMA[i]}, dari ${sisi}: merah (kiri kanvas) tampil di kiri, kuning (kanan kanvas) di kanan, bukan mirror`, h.rn > 150 && h.yn > 150 && h.rxm < h.yxm, JSON.stringify(h));
  }

  // ── 2) bingkai hologram, tanpa casing logam gelap
  const bingkai = await J(`const R = window.__ray3d; let frames = 0, casing = 0, posts = 0; R.scene.traverse((o) => { if (o.userData?.holoFrame) frames++; const m = o.material; if (o.isMesh && m && !Array.isArray(m) && m.color && m.color.getHex() === 0x0f172a && m.metalness >= 0.7) casing++; });
    return { frames, casing };`);
  cek('tiga bingkai hologram ada (Command Deck, Comms, Papan Pekerjaan)', bingkai.frames === 3, JSON.stringify(bingkai));
  cek('tidak ada lagi casing logam gelap (0x0f172a metalik) di adegan', bingkai.casing === 0, JSON.stringify(bingkai));

  // ── 3) kartu "Kamu berada di"
  await J(`document.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', bubbles: true, cancelable: true })); return 1;`);
  for (let i = 0; i < 40; i++) { await tidur(1000); if (await J(`const o = (await import('/js/views.js')).officeApi(); return o.isPlayer() && !o.introActive()`)) break; }
  const lum = (r, g, b) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const rasio = (a, b) => { const la = lum(...a), lb = lum(...b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
  const tampil = () => J(`const { OfficeView } = await import('/js/views.js'); OfficeView.lower({ title: 'Papan Pekerjaan', sub: 'Pekerjaan perusahaan', color: '#22d3ee' }); await new Promise((r) => setTimeout(r, 800));   // animasi masuk .6 dtk selesai dulu
    for (let t = 0; t < 5; t++) { OfficeView.playerHint({ type: 'poi', id: 'uji-' + Math.random(), label: 'Sudut konten kreator', sub: 'E: gunakan' }); await new Promise((r) => setTimeout(r, 450)); if (!document.querySelector('#phint').hidden) break; }   // logika permainan bisa menyembunyikan petunjuk di antaranya: ulangi   // kartu E hidup 3 dtk: ukur segera
    const l = document.querySelector('#olower'), h = document.querySelector('#phint'), rc = (e) => { const b = e.getBoundingClientRect(); return { x: b.left, y: b.top, w: b.width, h: b.height, b: b.bottom, r: b.right, vis: !e.hidden && getComputedStyle(e).display !== 'none' }; };
    const rgb = (s) => (s.match(/[\\d.]+/g) || []).slice(0, 4).map(Number), cs = (e) => getComputedStyle(e);
    return { l: rc(l), h: rc(h), tema: document.documentElement.dataset.theme, k: rgb(cs(l.querySelector('.l3-k')).color), t: rgb(cs(l.querySelector('.l3-t')).color), s: rgb(cs(l.querySelector('.l3-s')).color), bg: rgb(cs(l).backgroundColor), tekst: l.querySelector('.l3-t').textContent };`);
  for (const [w, h] of [[1440, 900], [820, 900], [390, 844]]) {
    await c.ukuran(w, h, { tema: 'dark' }); await tidur(600);
    for (const mode of ['gelap', 'terang', 'hemat-terang']) {
      await J(`document.documentElement.dataset.theme = '${mode === 'gelap' ? 'dark' : 'light'}'; if ('${mode}'.startsWith('hemat')) document.documentElement.dataset.hemat = '1'; else delete document.documentElement.dataset.hemat; return 1;`);
      await tidur(300);
      const r = await tampil(); const nm = `${w}x${h} ${mode}`;
      cek(`${nm}: kartu lokasi dan kartu "E gunakan" sama-sama tampil`, r.l.vis && r.h.vis, JSON.stringify({ l: r.l.vis, h: r.h.vis }));
      const sela = r.h.y - r.l.b, bertumpu = !(r.l.r <= r.h.x || r.h.r <= r.l.x || r.l.b <= r.h.y || r.h.b <= r.l.y);
      cek(`${nm}: kedua kartu tidak saling menimpa, jarak vertikal >= 8px`, !bertumpu && sela >= 8, `jarak ${sela.toFixed(1)}px, lokasi y ${r.l.y.toFixed(0)}-${r.l.b.toFixed(0)}, E ${r.h.y.toFixed(0)}-${r.h.b.toFixed(0)}`);
      const bgc = r.bg.slice(0, 3), kt = rasio(r.t.slice(0, 3), bgc), kk = rasio(r.k.slice(0, 3), bgc), ks = rasio(r.s.slice(0, 3), bgc);
      cek(`${nm}: latar kartu pekat (alpha 1) sehingga kontras tidak bergantung pada pemandangan`, (r.bg[3] ?? 1) >= 0.99, JSON.stringify(r.bg));
      cek(`${nm}: judul lokasi kontras >= 7 (teks ${r.t.slice(0, 3)} di atas ${bgc}), label dan sub >= 4.5`, kt >= 7 && kk >= 4.5 && ks >= 4.5, `judul ${kt.toFixed(1)}, label ${kk.toFixed(1)}, sub ${ks.toFixed(1)}`);
      if (mode === 'gelap') cek(`${nm}: judul krem terang (#ececec)`, r.t[0] >= 230 && r.t[1] >= 230 && r.t[2] >= 230, JSON.stringify(r.t));
    }
  }
  console.log(gagal ? 'ADA GAGAL ' + gagal : 'semua lolos');
} catch (e) { console.log('GALAT', e.message); gagal++; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } process.exitCode = gagal ? 1 : 0; }
