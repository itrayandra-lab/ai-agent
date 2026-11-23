// Memeriksa mode awal: tanpa panel terbuka, karakter menghadap kamera dan tampil penuh. Pakai: node scripts/uji-mode-awal.mjs [port]
process.env.UJI_GPU ??= '1';
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const [, , port = '4698'] = process.argv;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-awl-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c, gagal = 0; const cek = (n, ok, i = '') => { console.log((ok ? 'OK    ' : 'GAGAL ') + n + (i ? '  ' + i : '')); if (!ok) gagal++; };
const J = async (js) => JSON.parse(await c.eval(`(async () => JSON.stringify(await (async () => { ${js} })()))()`));
const tombol = (jenis, code, key) => c.eval(`document.dispatchEvent(new KeyboardEvent('${jenis}', { code: '${code}', key: '${key}', bubbles: true, cancelable: true }))`);
const ukur = `const m = await import('/js/views.js'); const o = m.officeApi(); const R = window.__ray3d; const lp = document.querySelector('#lpage'); const a = o.inspect('owner');
  const kep = o.kepalaLayar('owner'), kaki = o.titikLayar ? o.titikLayar('owner', 0) : null, atas = o.titikLayar ? o.titikLayar('owner', 1) : null;
  const cam = R.camera.position.toArray(); const ae = document.activeElement; return { aktif: ae ? ae.tagName + '#' + ae.id : null, hint: document.querySelector('#odkeyhint')?.textContent || '', hash: location.hash, panelBuka: !!document.querySelector('#lpage.lp-buka'), lpW: lp ? Math.round(lp.getBoundingClientRect().width) : 0, mini: !!lp?.classList.contains('lp-mini'), player: o.isPlayer(), perk: o.perk ? o.perk() : null, kep, kaki, atas, cam, pos: a.pos, hadap: o.hadap ? o.hadap('owner') : null, lihat: o.lihat() };`;
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1920, 1080, { tema: 'light' });
  await c.buka(`http://127.0.0.1:${port}/?r=${Date.now()}`); await c.eval("localStorage.setItem('ui-penuh-dashboard','1'); localStorage.setItem('ui-latar-utas','kaca'); localStorage.setItem('ui-petunjuk','1'); localStorage.setItem('ui-bersih','0')"); // profil lama: panel diperbesar tersimpan
  for (const h of ['', '#dashboard', '#dashboard?untuk=aria']) {
    await c.buka("about:blank"); await c.buka(`http://127.0.0.1:${port}/?r=${Date.now()}${h}`);
    for (let i = 0; i < 60; i++) { await tidur(1000); if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) break; }
    await tidur(h ? 8000 : 4000);
    if (!h || h === '#dashboard') {
      // sinematik pembuka + masuk mode karakter otomatis (tanpa ?nointro)
      for (let i = 0; i < 60; i++) { await tidur(1000); if (await J(`const o = (await import('/js/views.js')).officeApi(); return o.isPlayer() && !o.introActive()`)) break; } await tidur(4500);
      const r = await J(ukur); const h2 = h || '(kosong)';
      cek(`muat ${h2}: panel Obrolan/Pesan tidak terbuka otomatis`, !r.panelBuka && r.mini, JSON.stringify({ hash: r.hash, panelBuka: r.panelBuka, lpW: r.lpW, mini: r.mini }));
      cek(`muat ${h || '(kosong)'}: komposer tidak terfokus (tidak ada petunjuk mengetik)`, !/^(TEXTAREA|INPUT)/.test(r.aktif || '') && r.hint !== 'Esc: kembali ke karakter', JSON.stringify({ aktif: r.aktif, hint: r.hint }));
      await tombol('keydown', 'KeyD', 'd'); await tidur(800); await tombol('keyup', 'KeyD', 'd'); { const r3 = await J(ukur); cek('menekan tombol jalan tidak membuka panel', !r3.panelBuka && r3.mini, JSON.stringify({ panelBuka: r3.panelBuka, aktif: r3.aktif })); }
      if (!h) {
        cek('mode awal: karakter menghadap kamera (selisih sudut < 30 derajat)', r.hadap != null && Math.abs(r.hadap) < 0.52, JSON.stringify({ hadap: r.hadap, perk: r.perk }));
        const tinggi = r.atas && r.kaki ? Math.abs(r.kaki.y - r.atas.y) : 0; cek('mode awal: seluruh badan terlihat (tinggi 45-85% layar, kepala dan kaki di dalam layar)', tinggi > 0.45 && tinggi < 0.8 && r.atas.y > 0 && r.kaki.y < 1, JSON.stringify({ tinggi: +tinggi.toFixed(2), atas: r.atas, kaki: r.kaki, kep: r.kep }));
        await tombol('keydown', 'KeyW', 'w'); await tidur(1500); await tombol('keyup', 'KeyW', 'w'); await tidur(2500);
        const s2 = await J(ukur); cek('setelah berjalan: perkenalan berakhir, kamera kembali third person normal', s2.perk === false, JSON.stringify({ perk: s2.perk, kep: s2.kep }));
      }
    } else { const r = await J(ukur); cek(`muat ${h}: hash dengan tujuan tetap membuka Obrolan (panel tidak mini)`, !r.mini, JSON.stringify({ panelBuka: r.panelBuka, hash: r.hash })); }
  }
  console.log(gagal ? 'ADA GAGAL ' + gagal : 'semua lolos');
} catch (e) { console.log('GALAT', e.message); gagal++; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } process.exitCode = gagal ? 1 : 0; }
