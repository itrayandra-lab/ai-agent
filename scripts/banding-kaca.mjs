// Bandingkan gambar scene dengan/tanpa forceSinglePass pada material transparan dua sisi (bingkai yang sama, kamera yang sama).
// Pakai: UJI_GPU=1 node scripts/banding-kaca.mjs <port>
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
const port = process.argv[2] || '4552';
const c = await bukaChrome({ dbgPort: 9500 + Math.floor(Math.random() * 90) });
try {
  await c.ukuran(1600, 900);
  await c.kirim('Page.addScriptToEvaluateOnNewDocument', { source: `try{localStorage.setItem('kualitas','tinggi');localStorage.setItem('suasana-hidup','mati')}catch(e){}` });
  await c.buka(`http://127.0.0.1:${port}/#office`);
  for (let i = 0; i < 300; i++) { await tidur(500); if (await c.eval(`!!window.__ray3d?.ambien`).catch(() => false)) break; }
  await tidur(6000);
  const r = await c.eval(`(async () => {
    const R = window.__ray3d, sc = R.scene, cam = R.camera, ctl = R.controls, cv = R.renderer.domElement;
    const mats = new Set(); sc.traverse((o) => { for (const m of [].concat(o.material || [])) if (m && m.transparent && m.side === 2 && (${process.env.KAIN} )) mats.add(m); });
    const hasil = { materialDuaSisi: mats.size, forceAwal: [...mats].filter((m) => m.forceSinglePass).length, tampilan: [] };
    const k2 = document.createElement("canvas"); const rend = () => { R.renderer.render(sc, cam); k2.width = cv.width; k2.height = cv.height; const g = k2.getContext("2d"); g.drawImage(cv, 0, 0); return g.getImageData(0, 0, k2.width, k2.height).data; };
    const muat = async (d) => d;
    const pos0 = cam.position.clone(), tg0 = ctl.target.clone();
    const sudut = [[0,0,0,1],[25,0,0,0.5],[-25,0,10,0.5],[0,0,-30,0.4],[40,0,40,0.35]];
    for (const [dx, dy, dz, f] of sudut) {
      cam.position.set(tg0.x + (pos0.x - tg0.x) * f + dx, pos0.y * (f < 1 ? 0.55 : 1) + dy, tg0.z + (pos0.z - tg0.z) * f + dz); ctl.update(); cam.updateMatrixWorld();
      for (const m of mats) { m.forceSinglePass = false; }
      const a = await muat(rend());
      for (const m of mats) { m.forceSinglePass = true; }
      const b = await muat(rend()); for (const m of mats) { m.forceSinglePass = false; } const k = await muat(rend()); let kn = 0, km = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i]-k[i]), Math.abs(a[i+1]-k[i+1]), Math.abs(a[i+2]-k[i+2])); if (d > 2) kn++; if (d > km) km = d; }
      let n = 0, maks = 0, jml = 0; for (let i = 0; i < a.length; i += 4) { const d = Math.max(Math.abs(a[i]-b[i]), Math.abs(a[i+1]-b[i+1]), Math.abs(a[i+2]-b[i+2])); if (d > 0) { n++; if (d > maks) maks = d; } if (d > 2) jml++; }
      hasil.tampilan.push({ kamera: [dx, dz, f], pikselBeda: n, dari: a.length / 4, selisihMaks: maks, lebihDari2: jml, kontrolLebihDari2: kn, kontrolMaks: km });
    }
    for (const m of mats) m.forceSinglePass = false; cam.position.copy(pos0); ctl.update();
    return JSON.stringify(hasil);
  })()`);
  console.log(r);
} finally { await c.tutup(); }
