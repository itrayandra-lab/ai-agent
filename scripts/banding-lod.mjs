// Bandingkan satu bingkai yang sama: karakter yang disembunyikan (g.visible=false, lod 3 jauh) vs dibuat terlihat sementara. Beda = pengaruh penyembunyian (mis. bayangan karakter di luar layar).
// Pakai: UJI_GPU=1 node scripts/banding-lod.mjs <port>
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const port = process.argv[2] || '4552';
const c = await bukaChrome({ dbgPort: 9100 + Math.floor(Math.random() * 400) });
try {
  await c.ukuran(1600, 900);
  await c.kirim('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('kualitas','tinggi');localStorage.setItem('suasana-hidup','mati')}catch(e){}` });
  await c.buka(`http://127.0.0.1:${port}/#office`);
  for (let i = 0; i < 300; i++) { await tidur(500); if (await c.eval(`!!window.__ray3d?.lods`).catch(() => false)) break; }
  await tidur(5000);
  await c.eval(`(async () => { const s = await (await fetch('/api/state')).json(); const e = s.employees.find((x) => x.type === 'ai'); __ray3d.play(e.id); __ray3d.walk(true); })()`); await tidur(3000);
  const r = await c.eval(`(async () => {
    const R = __ray3d, cv = R.renderer.domElement, k2 = document.createElement('canvas');
    const snap = () => { R.renderer.render(R.scene, R.camera); k2.width = cv.width; k2.height = cv.height; const g = k2.getContext('2d'); g.drawImage(cv, 0, 0); return g.getImageData(0, 0, k2.width, k2.height).data; };
    const beda = (a, b) => { let n = 0, mx = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i]-b[i]), Math.abs(a[i+1]-b[i+1]), Math.abs(a[i+2]-b[i+2])); if (d > 2) n++; if (d > mx) mx = d; } return [n, mx]; };
    const pos0 = R.camera.position.clone(), out = [];
    const gs = new Set(R.lod3g());
    for (const [dx, dz, dy] of [[0,0,0],[30,0,10],[-40,20,25],[0,-60,40],[20,30,3],[-30,-30,2]]) {
      R.camera.position.set(pos0.x + dx, pos0.y + dy, pos0.z + dz); R.camera.updateMatrixWorld();
      const a = snap(); const a2 = snap();
      const rev = []; const mm = R.camera.projectionMatrix.clone().multiply(R.camera.matrixWorldInverse); for (const g of gs) { const pw = g.getWorldPosition(g.position.clone()); const v = pw.clone().setY(pw.y + 0.9).applyMatrix4(mm); const dentro = Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15 && v.z < 1; if (!dentro) rev.push(g); } for (const g of rev) g.visible = true; const b = snap(); for (const g of rev) g.visible = false; 
      out.push({ cam: [dx, dz, dy], kontrol: beda(a, a2), sembunyi: beda(a, b), jumlahDisembunyikan: gs.size, diLuarLayar: rev.length });
    }
    R.camera.position.copy(pos0);
    return JSON.stringify(out);
  })()`);
  JSON.parse(r).forEach((x) => console.log(JSON.stringify(x)));
} finally { await c.tutup(); }
