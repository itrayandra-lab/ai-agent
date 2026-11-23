// Ukur kesan muat awal #office: waktu bingkai bermakna pertama, kantor interaktif, bingkai >50 ms, tugas panjang, dan tangkapan layar di titik waktu tetap.
// Pakai: UJI_GPU=1 node scripts/ukur-muat-awal.mjs <port> [label=sebelum] [dingin=1]
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
import fs from 'node:fs';
const [port = '4552', label = 'sebelum', dingin = '1'] = process.argv.slice(2);
const c = await bukaChrome({ dbgPort: 9100 + Math.floor(Math.random() * 400) });
const dir = process.env.TEMP + '/muat-' + label; fs.mkdirSync(dir, { recursive: true });
const PROBE = `(() => { const T = window.__muat = { fcp: null, lt: [], fr: [], mark: {}, t0: performance.now() };
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.name === 'first-contentful-paint') T.fcp = e.startTime; }).observe({ type: 'paint', buffered: true }); } catch (e) {}
  try { new PerformanceObserver((l) => { for (const e of l.getEntries()) T.lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ type: 'longtask', buffered: true }); } catch (e) {}
  let last = performance.now(); (function f(n) { const g = n - last; last = n; if (g > 50) T.fr.push([Math.round(n), Math.round(g)]); T.n = (T.n || 0) + 1; requestAnimationFrame(f); })(last); requestAnimationFrame(function f() {});
  const poll = () => { const n = performance.now(), m = T.mark; const R = window.__ray3d;
    if (!m.pembuka && document.getElementById('pembuka')) m.pembuka = n;
    if (!m.ruang3d && document.querySelector('.canvas-host canvas')) m.ruang3d = n;
    if (!m.interaktif && R?.ambien && !document.querySelector('[data-loading]')) m.interaktif = n;
    if (!m.intro && document.querySelector('.canvas-host .it')) m.intro = n;
    if (!m.pembukaPergi && document.getElementById('pembuka')?.classList.contains('pergi')) m.pembukaPergi = n;
    if (!m.pembukaHilang && m.pembuka && !document.getElementById('pembuka')) m.pembukaHilang = n;
    setTimeout(poll, 20); }; poll(); })();`;
try {
  await c.ukuran(1600, 900);
  await c.kirim('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('kualitas','tinggi');localStorage.setItem('suasana-hidup','ringan')}catch(e){}` + PROBE });
  if (dingin === '1') { await c.kirim('Network.enable'); await c.kirim('Network.setCacheDisabled', { cacheDisabled: true }); }
  const t0 = Date.now();
  await c.buka(`http://127.0.0.1:${port}/#office`);
  const titik = [300, 700, 1500, 3000, 5000, 8000, 12000, 16000]; let k = 0;
  while (Date.now() - t0 < 18000) {
    if (k < titik.length && Date.now() - t0 >= titik[k]) { await c.foto(`${dir}/t${String(titik[k]).padStart(5, '0')}.png`); k++; } else await tidur(50);
  }
  const r = JSON.parse(await c.eval(`JSON.stringify(window.__muat && { fcp: window.__muat.fcp, mark: window.__muat.mark, lt: window.__muat.lt, fr: window.__muat.fr, n: window.__muat.n })`));
  const lt = r.lt, dur = lt.reduce((a, [, d]) => a + d, 0), mx = lt.reduce((a, [, d]) => Math.max(a, d), 0);
  const fr = r.fr.filter(([t]) => t < (r.mark.interaktif ?? 1e9) + 1000);
  console.log(JSON.stringify({ label, fcp_ms: Math.round(r.fcp ?? -1), pembuka_ms: Math.round(r.mark.pembuka ?? -1), canvas3d_ms: Math.round(r.mark.ruang3d ?? -1), interaktif_ms: Math.round(r.mark.interaktif ?? -1), intro_ms: Math.round(r.mark.intro ?? -1), pembukaMulaiPudar_ms: Math.round(r.mark.pembukaPergi ?? -1), pembukaHilang_ms: Math.round(r.mark.pembukaHilang ?? -1), tugasPanjang: lt.length, tugasPanjangTotal_ms: dur, tugasPanjangMaks_ms: mx, bingkaiLambat50: fr.length, bingkaiTerlama_ms: fr.reduce((a, [, g]) => Math.max(a, g), 0), galat: c.galat.slice(0, 3) }, null, 1));
  console.log('foto di', dir);
} finally { await c.tutup(); }
