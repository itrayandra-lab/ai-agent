// Ukur kehalusan adegan pembuka (#pembuka) pada kondisi lemah: throttling CPU (4x/6x), bingkai yang BENAR-BENAR diproduksi kompositor (Page.screencast),
// bingkai utas utama (rAF), tugas panjang, dan waktu sampai kantor siap. Pakai: UJI_GPU=1 node scripts/ukur-pembuka.mjs <port> [throttle=4] [label] [mode=auto|hemat|penuh]
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const [port = '4552', thr = '4', label = 'x', mode = 'auto'] = process.argv.slice(2);
const dbg = 9100 + Math.floor(Math.random() * 400);
const c = await bukaChrome({ dbgPort: dbg });
const PROBE = `(() => { const T = window.__pb = { t0: performance.timeOrigin, lt: [], raf: [], pergi: null, hilang: null, ok: null };
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => { T.lt.push(Math.round(e.duration)); (T.ltw = T.ltw || []).push([Math.round(e.startTime), Math.round(e.duration)]); })).observe({ type: 'longtask' }); } catch (e) {}
  let last = performance.now(); (function f(n) { T.raf.push(Math.round(n - last)); last = n; if (!T.hilang) requestAnimationFrame(f); })(last);
  const poll = () => { const n = performance.timeOrigin + performance.now(); const e = document.getElementById('pembuka');
    if (!T.pergi && e && e.classList.contains('pergi')) T.pergi = n; if (e) T.seen = true; if (T.seen && !e && !T.hilang) T.hilang = n;
    if (!T.ok && window.__ray3d && window.__ray3d.ambien && !document.querySelector('[data-loading]')) T.ok = n; if (!T.hilang) setTimeout(poll, 10); }; poll(); })();`;
let ws2;
const frames = [];
try {
  await c.ukuran(1920, 1080);
  const tgt = (await (await fetch(`http://127.0.0.1:${dbg}/json`)).json()).find((t) => t.type === 'page');
  ws2 = new WebSocket(tgt.webSocketDebuggerUrl); await new Promise((r, j) => { ws2.onopen = r; ws2.onerror = j; });
  let sid = 0; const kirim2 = (method, params = {}) => ws2.send(JSON.stringify({ id: ++sid, method, params }));
  ws2.onmessage = (m) => { const d = JSON.parse(m.data); if (d.method === 'Page.screencastFrame') { frames.push(d.params.metadata.timestamp * 1000); kirim2('Page.screencastFrameAck', { sessionId: d.params.sessionId }); } };
  const init = (mode === 'hemat' ? `try{localStorage.setItem('pembuka-mode','hemat')}catch(e){}` : mode === 'penuh' ? `try{localStorage.setItem('pembuka-mode','penuh')}catch(e){}` : `try{localStorage.removeItem('pembuka-mode')}catch(e){}`);
  const cssx = process.env.CSSX ? `document.addEventListener('DOMContentLoaded',()=>{const s=document.createElement('style');s.textContent=${JSON.stringify(process.env.CSSX)};document.head.appendChild(s)});` : '';   // eksperimen A/B: CSS tambahan
  await c.kirim('Page.addScriptToEvaluateOnNewDocument', { source: init + cssx + PROBE });
  await c.kirim('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: process.env.RM || 'no-preference' }] });   // mesin ini melaporkan gerak-kurang (animasi Windows mati): paksa agar jalur animasi terukur
  await c.kirim('Network.enable'); await c.kirim('Network.setCacheDisabled', { cacheDisabled: true });
  await c.kirim('Emulation.setCPUThrottlingRate', { rate: +thr });
  kirim2('Page.startScreencast', { format: 'jpeg', quality: 20, maxWidth: 320, maxHeight: 180, everyNthFrame: 1 });
  const t0 = Date.now(); await c.buka(`http://127.0.0.1:${port}/#office`);
  for (let i = 0; i < 2400; i++) { await tidur(100); if (await c.eval(`!!window.__pb && !!window.__pb.hilang`).catch(() => false)) break; }
  await tidur(800); kirim2('Page.stopScreencast');
  const P = JSON.parse(await c.eval(`JSON.stringify(window.__pb)`));
  const mulai = frames[0] ?? P.t0, akhir = P.hilang ?? frames.at(-1);
  const w = frames.filter((t) => t >= mulai && t <= akhir), gap = w.slice(1).map((t, i) => t - w[i]).sort((a, b) => a - b);
  const q = (p) => Math.round(gap[Math.min(gap.length - 1, Math.floor(gap.length * p))] ?? 0);
  const lt = P.lt, raf = P.raf.slice(2).sort((a, b) => a - b);
  if (process.env.RINCI) { const gl = w.slice(1).map((t, i) => [Math.round(w[i] - P.t0), Math.round(t - w[i])]).filter((x) => x[1] > 150); console.log('GAP kompositor [mulai ms, lama ms]:', JSON.stringify(gl)); console.log('TUGAS PANJANG [mulai ms, lama ms]:', JSON.stringify(P.ltw)); }
  console.log(JSON.stringify({ label, throttle: +thr, mode, durasiPembukaDtk: +((akhir - mulai) / 1000).toFixed(1), bingkaiKompositor: w.length, fpsRata2: +(w.length / ((akhir - mulai) / 1000)).toFixed(1), gapP50: q(0.5), gapP95: q(0.95), gapMaks: Math.round(gap.at(-1) ?? 0), gapLebih32: gap.filter((g) => g > 32).length, fpsP5: +(1000 / Math.max(1, q(0.95))).toFixed(1),
    utasUtama: { rafGapLebih32: raf.filter((g) => g > 32).length, rafBingkai: raf.length, tugasPanjang: lt.length, tugasPanjangTotalMs: lt.reduce((a, b) => a + b, 0), tugasPanjangMaks: Math.max(0, ...lt) }, kantorSiapDtk: P.ok ? +((P.ok - P.t0) / 1000).toFixed(1) : null, pergiDtk: P.pergi ? +((P.pergi - P.t0) / 1000).toFixed(1) : null }));
} finally { try { ws2?.close(); } catch { /* ignore */ } await c.tutup(); }
