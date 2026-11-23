// Ukur 3 keadaan Kantor 3D di peramban sungguhan: idle, panel Pesan terbuka, mode jalan (Play). Per keadaan: FPS rAF, waktu bingkai (rata-rata/p95),
// draw call, segitiga, memori JS, waktu CPU utas utama per detik, jumlah reflow/gaya, tugas panjang. Menutup Chrome di finally.
// Pakai: UJI_GPU=1 node scripts/ukur-keadaan.mjs <port> [kualitas=tinggi|otomatis|hemat] [detik=10]
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const [port = '4551', kual = 'tinggi', detik = '10'] = process.argv.slice(2);
const c = await bukaChrome({ dbgPort: 9100 + Math.floor(Math.random() * 400) });
const metrik = async () => { const r = await c.kirim('Performance.getMetrics'); return Object.fromEntries(r.result.metrics.map((m) => [m.name, m.value])); };
const SAMPEL = (s) => `new Promise((ok) => { const d = []; let t = performance.now(); const t0 = t; const lt = []; try { new PerformanceObserver((l) => lt.push(...l.getEntries().map((e) => e.duration))).observe({ type: 'longtask' }); } catch {} const f = (n) => { d.push(n - t); t = n; if (n - t0 < ${s * 1000}) requestAnimationFrame(f); else { d.shift(); d.sort((a, b) => a - b); const sum = d.reduce((a, b) => a + b, 0); const i = __ray3d.renderer.info; ok(JSON.stringify({ fps: +(1000 * d.length / sum).toFixed(1), msAvg: +(sum / d.length).toFixed(1), msP95: +d[Math.floor(d.length * 0.95)].toFixed(1), calls: i.render.calls, tris: i.render.triangles, heapMB: Math.round(performance.memory.usedJSHeapSize / 1048576), longtask: lt.filter((x) => x > 50).length, ltMax: Math.round(Math.max(0, ...lt)) })); } }; requestAnimationFrame(f); })`;
try {
  await c.ukuran(1600, 900);
  await c.kirim('Performance.enable');
  await c.kirim('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('kualitas','${kual}');localStorage.setItem('suasana-hidup','ringan')}catch(e){}` });
  await c.buka(`http://127.0.0.1:${port}/#office`);
  for (let i = 0; i < 300; i++) { await tidur(500); if (await c.eval(`!!window.__ray3d?.ambien && !document.querySelector('[data-loading]')`).catch(() => false)) break; }
  await tidur(8000);
  const keadaan = [
    ['idle Kantor 3D', async () => {}],
    ['panel Pesan terbuka', async () => { await c.eval(`location.hash = '#pesan'`); await tidur(3000); }],
    ['mode jalan (Play)', async () => { await c.eval(`location.hash = '#office'`); await tidur(1500); await c.eval(`(async () => { const s = await (await fetch('/api/state')).json(); const e = s.employees.find((x) => x.type === 'ai'); __ray3d.play(e.id); __ray3d.walk(true); })()`); await tidur(2500); await c.eval(`document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW', key: 'w', bubbles: true }))`); }],
  ];
  for (const [nama, siap] of keadaan) {
    await siap();
    const m0 = await metrik(); const w0 = Date.now();
    const s = JSON.parse(await c.eval(SAMPEL(+detik)));
    const m1 = await metrik(); const dt = (Date.now() - w0) / 1000;
    const per = (k) => +(((m1[k] - m0[k]) / dt)).toFixed(2);
    console.log(nama.padEnd(22), JSON.stringify({ ...s, cpuUtasUtamaPct: Math.round(per('TaskDuration') * 100), scriptPct: Math.round(per('ScriptDuration') * 100), layoutPerDetik: per('LayoutCount'), gayaPerDetik: per('RecalcStyleCount') }));
  }
  console.log('hemat?', await c.eval(`JSON.stringify(__ray3d.ambien())`));
} finally { await c.tutup(); }
