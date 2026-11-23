// Memeriksa kamera karakter ala GTA dan dialog sinkron di peramban tanpa layar. Pakai: node scripts/uji-kamera-karakter.mjs [port]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [, , port = '4674'] = process.argv;
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-kam-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; let gagal = 0;
const cek = (nama, ok, info = '') => { console.log((ok ? 'OK    ' : 'GAGAL ') + nama + (info ? '  ' + info : '')); if (!ok) gagal++; };
const denyut = () => c.kirim('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5 + (Date.now() % 7), y: 5 }).catch(() => {});
const jeda = async (ms) => { const s = Date.now(); while (Date.now() - s < ms) { await denyut(); await tidur(150); } };
const J = async (js) => JSON.parse(await c.eval(`(async () => JSON.stringify(await (async () => { ${js} })()))()`));
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum siap */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1440, 900, { tema: 'light' });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  for (let i = 0; i < 90; i++) { if (await c.eval(`!!document.querySelector('#pmIn')`).catch(() => false)) break; await jeda(500); } await jeda(3000);
  const kunci = (code, key = code) => c.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { code: '${code}', key: '${key}', bubbles: true, cancelable: true }))`);
  const st = () => J(`const m = await import('/js/views.js'); const o = m.officeApi(); return { p: o.isPlayer(), fp: o.isFirstPerson(), cam: o.camMode(), hint: document.querySelector('#odkeyhint')?.textContent || '' };`);

  for (let i = 0; i < 120; i++) { if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) break; await jeda(1000); }
  let s = await st(); cek('awal: mode kursor/orbit (belum karakter)', !s.p);
  await c.eval(`document.activeElement?.blur?.()`); await kunci('Space', ' '); for (let i = 0; i < 60; i++) { await jeda(1000); if ((await st()).p) break; } await jeda(500); s = await st(); cek('Spasi 1: masuk mode karakter close-up', s.p && !s.fp && s.cam === 'dekat', JSON.stringify(s));
  await kunci('Space', ' '); await jeda(400); s = await st(); cek('Spasi 2: orang pertama', s.p && s.fp && s.cam === 'fp', JSON.stringify(s));
  await kunci('Space', ' '); await jeda(400); s = await st(); cek('Spasi 3: kembali close-up, tetap mode karakter', s.p && !s.fp && s.cam === 'dekat', JSON.stringify(s));
  await kunci('Space', ' '); await jeda(300); s = await st(); cek('Spasi tidak pernah keluar dari mode karakter', s.p);
  await kunci('Escape', 'Escape'); await jeda(500); s = await st(); cek('Esc tidak keluar ke kamera melayang', s.p, JSON.stringify(s));

  // orang pertama: agen tidak teleportasi, kamera menoleh
  const r = await J(`const m = await import('/js/views.js'); const o = m.officeApi();
    if (!o.isFirstPerson()) o.setCamMode('fp');
    const st0 = await (await fetch('/api/state')).json(); const me0 = o.inspect('owner').pos; const dj = (id) => Math.hypot(o.inspect(id).pos[0] - me0[0], o.inspect(id).pos[2] - me0[2]);
    const NID = st0.employees.filter((e) => e.type === 'ai' && !e.isPA && o.inspect(e.id)).sort((x, y) => dj(x.id) - dj(y.id))[0].id;   // agen terdekat: orang pertama tidak memindahkan agen yang sudah dekat
    const sebelum = o.inspect(NID); const R = window.__ray3d; const ukur = () => ({ kamera: R.camera.position.toArray(), target: R.controls.target.toArray() });
    const ok = o.converse([NID], 'owner'); await new Promise((r) => setTimeout(r, 2500));
    const sesudah = o.inspect(NID); const k1 = { ...ukur(), agenDunia: sesudah.pos };
    return { ok, sebelum: sebelum.pos, sesudah: sesudah.pos, tele: sesudah.tele, kam1: k1.kamera, tgt: k1.target, agen: k1.agenDunia };`);
  const dpos = Math.hypot(...r.sebelum.map((v, i) => v - r.sesudah[i]));
  cek('FP: converse berhasil, agen TIDAK berpindah/teleportasi', r.ok && dpos < 0.3 && !r.tele, `geser=${dpos.toFixed(2)}`);
  const v = [r.tgt[0] - r.kam1[0], r.tgt[2] - r.kam1[2]], a = [r.agen[0] - r.kam1[0], r.agen[2] - r.kam1[2]];
  const cos = (v[0] * a[0] + v[1] * a[1]) / (Math.hypot(...v) * Math.hypot(...a) || 1);
  cek('FP: kamera menghadap agen (sudut < 15 derajat)', cos > 0.966, `cos=${cos.toFixed(3)}`);

  // dialog sinkron: kalimat yang diucapkan tampil di agen itu, celoteh umum tidak menimpa
  const d = await J(`const m = await import('/js/views.js'); const o = m.officeApi();
    window.dispatchEvent(new CustomEvent('raiverse:ucap', { detail: { agentId: 'hendra', fase: 'mulai', text: 'Ini kalimat jawaban pertama.' } }));
    await new Promise((r) => setTimeout(r, 400));
    const a = o.inspect('hendra'); const b = o.inspect('fina') || {};
    return { a: { bubble: a.bubble, dialog: a.dialog }, lain: { bubble: !!b.bubble && !b.dialog } };`);
  cek('dialog: gelembung muncul di agen yang benar (hendra) sebagai dialog', d.a.bubble && d.a.dialog, JSON.stringify(d));
  // agen JAUH (kantor lain/bangunan lain): harus datang ke depan Owner dan dihadapi kamera, baik dari close-up maupun orang pertama, kontak tunggal maupun grup
  for (const mode of ['dekat', 'fp']) for (const grup of [false, true]) {
    const f = await J(`const m = await import('/js/views.js'); const o = m.officeApi(); const R = window.__ray3d; o.endConverse(); await new Promise((r) => setTimeout(r, 600)); o.setCamMode('${mode}');
      const st = await (await fetch('/api/state')).json(); const me = o.inspect('owner').pos;
      const jauh = st.employees.filter((e) => e.type === 'ai' && !e.isPA && o.inspect(e.id)).map((e) => ({ id: e.id, d: Math.hypot(o.inspect(e.id).pos[0] - me[0], o.inspect(e.id).pos[2] - me[2]) })).sort((x, y) => y.d - x.d);
      const ids = jauh.slice(0, 3).map((x) => x.id); const d0 = jauh[0].d;
      window.dispatchEvent(new CustomEvent('raiverse:fokus-kontak', { detail: { id: ids[0], anggota: ${grup} ? ids : [ids[0]], sisi: 'kanan' } }));
      await new Promise((r) => setTimeout(r, 6000));
      const ag = o.inspect(ids[0]); const cam = R.camera.position.toArray(), tg = R.controls.target.toArray(); const me2 = o.inspect('owner').pos;
      const v = [tg[0] - cam[0], tg[2] - cam[2]], a = [ag.pos[0] - cam[0], ag.pos[2] - cam[2]];
      return { d0: Math.round(d0), dekatOwner: Math.hypot(ag.pos[0] - me2[0], ag.pos[2] - me2[2]), cos: (v[0] * a[0] + v[1] * a[1]) / ((Math.hypot(...v) * Math.hypot(...a)) || 1), fp: o.isFirstPerson(), chip: (document.querySelector('#ochipfollow') || {}).hidden === false ? document.querySelector('#ochipfollow').textContent : null };`);
    cek(`agen jauh (${mode}, ${grup ? 'grup' : 'tunggal'}): datang ke depan Owner, kamera menghadap, chip hanya bila berhasil`, f.d0 > 12 && f.dekatOwner < 4 && f.cos > 0.95 && !!f.chip, JSON.stringify(f));
  }
  await kunci('Enter', 'Enter'); await jeda(500); s = await st(); cek('Enter: kursor bebas, karakter tetap ada', s.p, JSON.stringify(s));
  const g = await J(`const m = await import('/js/views.js'); const o = m.officeApi(); const st = await (await fetch('/api/state')).json(); const ids = st.employees.filter((e) => e.type === 'ai' && !e.isPA).slice(0, 3).map((e) => e.id);
    window.dispatchEvent(new CustomEvent('raiverse:fokus-kontak', { detail: { id: ids[0], anggota: ids, sisi: 'kanan' } })); await new Promise((r) => setTimeout(r, 800));
    const el = document.querySelector('#ochipfollow'); const t1 = el && !el.hidden ? el.textContent : null; el?.click(); await new Promise((r) => setTimeout(r, 800));
    const t2 = el && !el.hidden ? el.textContent : null; o.endConverse(); await new Promise((r) => setTimeout(r, 500));
    return { ids, t1, t2, setelah: !document.querySelector('#ochipfollow') || document.querySelector('#ochipfollow').hidden };`);
  cek('grup: chip menampilkan yang diikuti, klik mengganti, hilang setelah selesai', !!(g.t1 && g.t2 && g.t1 !== g.t2 && g.setelah), JSON.stringify(g));
  console.log(gagal ? 'ADA GAGAL ' + gagal : 'semua lolos');
} catch (e) { console.log('GALAT', e.message); gagal++; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } process.exitCode = gagal ? 1 : 0; }
