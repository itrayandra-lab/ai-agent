// Ukur panel Pesan vs dock Obrolan (getBoundingClientRect + gaya terhitung) pada 1440x900 dan 1920x1080; server uji terisolasi.
// Pakai: node scripts/ukur-dock.mjs [port] -> JSON
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = process.argv[2] || '4649';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-ukurdock-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; const hasil = {};
const denyut = () => c.kirim('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 5 + (Date.now() % 7), y: 5 }).catch(() => {});
const tunggu = async (expr, batas = 120000) => { const s = Date.now(); while (Date.now() - s < batas) { try { if (await c.eval(expr)) return true; } catch { /* ulangi */ } await denyut(); await tidur(400); } return false; };
const jeda = async (ms) => { const s = Date.now(); while (Date.now() - s < ms) { await denyut(); await tidur(200); } };
const R = (e) => { if (!e) return null; const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return { l: Math.round(r.left), t: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), pad: [cs.paddingTop, cs.paddingRight, cs.paddingBottom, cs.paddingLeft].join(' '), rad: cs.borderTopLeftRadius, bg: cs.backgroundColor, blur: cs.backdropFilter, gap: cs.rowGap }; };
const JS = `(() => { const R = ${R.toString()}; const q = (s) => document.querySelector(s);
  const lp = q('#lpage'), th = q('#pmThread') || q('.psn-thread'), pg = q('#lpb > .page, #lpb > div') ;
  const bub = [...document.querySelectorAll('.pm-row.guide .pm-bubble, .pm-row.me .pm-bubble')].slice(0, 4).map((b) => { const r = b.getBoundingClientRect(), t = (th || lp).getBoundingClientRect(); return { kind: b.classList.contains('me') ? 'me' : 'guide', kiri: Math.round(r.left - t.left), kanan: Math.round(t.right - r.right), w: Math.round(r.width) }; });
  const chip = ['#obKe', '#obStatus', '#obIzin', '.od-foot'].map((s) => { const e = q(s); if (!e) return null; const r = e.getBoundingClientRect(); return { s, t: Math.round(r.top), h: Math.round(r.height), l: Math.round(r.left) }; });
  return JSON.stringify({ lpage: R(lp), thread: R(th), body: R(q('#lpb')), compose: R(q('.pm-compose, .pm-dock')), bubbles: bub, chips: chip, w: innerWidth, h: innerHeight }); })()`;
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum siap */ } await tidur(250); }
  c = await bukaChrome();
  for (const [w, h] of [[1440, 900], [1920, 1080]]) {
    await c.ukuran(w, h, { tema: 'light' });
    for (const hal of ['pesan', 'office']) {
      await c.buka('about:blank'); await tidur(300); await c.buka(`http://127.0.0.1:${port}/?nointro#${hal}`);
      await tunggu(`!!document.querySelector('#lpage') && !document.querySelector('#lpage').hidden && ${hal === 'office' ? "!!document.querySelector('#pmIn')" : "!!document.querySelector('.psn-list, #psnList')"}`, 90000); await jeda(2500);
      if (hal === 'office') { await c.eval(`import('/js/obrolan-view.js').then((m) => m.ObrolanView.ctl.send({ input: 'Halo, singkat saja ya' }))`); await jeda(6000); }
      hasil[`${w}x${h}-${hal}`] = JSON.parse(await c.eval(JS));
    }
  }
} catch (e) { hasil.galat = e.message; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } }
console.log(JSON.stringify(hasil, null, 1));
