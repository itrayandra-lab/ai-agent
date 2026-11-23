// Ukur titik tunggu yang dirasakan: dari aksi (ganti halaman/panel) sampai DOM tenang, plus penahan utas utama terpanjang dan celah bingkai terbesar.
// Pakai: UJI_GPU=1 node scripts/ukur-tunggu.mjs <port>
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const port = process.argv[2] || '4552';
const c = await bukaChrome({ dbgPort: 9100 + Math.floor(Math.random() * 400) });
const PROBE = (aksi) => `new Promise((ok) => { const t0 = performance.now(); let lastMut = t0, firstMut = null, maxGap = 0, last = t0, lt = 0;
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => { lt = Math.max(lt, e.duration); })).observe({ type: 'longtask' }); } catch (e) {}
  const mo = new MutationObserver(() => { const n = performance.now(); if (firstMut === null) firstMut = n - t0; lastMut = n; }); mo.observe(document.body, { subtree: true, childList: true, attributes: true });
  (function f(n) { maxGap = Math.max(maxGap, n - last); last = n; if (n - t0 < 4500) requestAnimationFrame(f); })(t0);
  ${aksi};
  const fin = () => { const n = performance.now(); if (n - lastMut > 400 || n - t0 > 4000) { mo.disconnect(); ok(JSON.stringify({ mulaiMs: firstMut === null ? null : Math.round(firstMut), tenangMs: Math.round(lastMut - t0), tugasPanjangMaks: Math.round(lt), celahBingkaiMaks: Math.round(maxGap) })); } else setTimeout(fin, 50); }; setTimeout(fin, 100); })`;
const aksi = [
  ['nav: Pesan', `location.hash = '#pesan'`],
  ['nav: Obrolan (dashboard)', `location.hash = '#dashboard'`],
  ['nav: Hasil (#tasks)', `location.hash = '#tasks'`],
  ['nav: Catatan (#brain)', `location.hash = '#brain'`],
  ['nav: Tim (#team)', `location.hash = '#team'`],
  ['nav: Pengaturan', `location.hash = '#settings'`],
  ['kembali ke Kantor', `location.hash = '#office'`],
  ['laci detail agen', `document.querySelector('[data-nav]') && 0; import('/js/views.js').then((m) => m.agentDrawer((window.__ray3dId) || 'owner'))`],
  ['mode jalan (Play)', `document.querySelector('[data-cam="play"]')?.click()`],
  ['keluar mode jalan (Esc)', `dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape', bubbles: true }))`],
];
try {
  await c.ukuran(1600, 900);
  await c.buka(`http://127.0.0.1:${port}/#office`);
  for (let i = 0; i < 200; i++) { await tidur(300); if (await c.eval(`!!window.__ray3d?.ambien && !document.querySelector('[data-loading]') && !document.getElementById('pembuka')`).catch(() => false)) break; }
  await tidur(9000);
  const hasil = [];
  for (const [nama, kode] of aksi) {
    const r = JSON.parse(await c.eval(PROBE(kode)));
    hasil.push([nama, r]); console.log(nama.padEnd(28), JSON.stringify(r));
    await tidur(1200);
  }
  console.log('galat', JSON.stringify(c.galat.slice(0, 3)));
} finally { await c.tutup(); }
