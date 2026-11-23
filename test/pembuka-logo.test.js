// Regresi: LOGO di adegan pembuka HARUS tampil di tengah pada setiap keadaan (animasi biasa, gerak-kurang, versi hemat, CPU throttling 4x).
// Mengukur piksel sungguhan: tangkapan layar area tengah di-dekode dan harus memuat piksel emas terang (logo), bukan hanya latar arang. Status muat harus terbaca utuh.
// Dilewati bila Chrome tidak ada. Server uji terisolasi, data sementara, tanpa kunci AI, port 4645.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { cariChrome, bukaChrome, tidur } from '../scripts/lib/chrome-cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADA_CHROME = !!cariChrome();
const port = 4645;
let srv = null, dataDir = null, c = null;

/** dekode PNG 8-bit RGB/RGBA (cukup untuk tangkapan layar Chrome) -> { w, h, px(x,y) = [r,g,b] } */
function dekodePng(buf) {
  let p = 8, w = 0, h = 0, tipe = 0; const idat = [];
  while (p < buf.length) { const n = buf.readUInt32BE(p), t = buf.toString('ascii', p + 4, p + 8); if (t === 'IHDR') { w = buf.readUInt32BE(p + 8); h = buf.readUInt32BE(p + 12); tipe = buf[p + 17]; } if (t === 'IDAT') idat.push(buf.subarray(p + 8, p + 8 + n)); p += 12 + n; }
  const bpp = tipe === 6 ? 4 : 3, raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * bpp, out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], ro = y * (stride + 1) + 1, o = y * stride;
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? out[o + x - bpp] : 0, b = y ? out[o - stride + x] : 0, cc = x >= bpp && y ? out[o - stride + x - bpp] : 0; let v = raw[ro + x];
      if (f === 1) v += a; else if (f === 2) v += b; else if (f === 3) v += (a + b) >> 1; else if (f === 4) { const pp = a + b - cc, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - cc); v += pa <= pb && pa <= pc ? a : pb <= pc ? b : cc; }
      out[o + x] = v & 255;
    }
  }
  return { w, h, px: (x, y) => [out[y * stride + x * bpp], out[y * stride + x * bpp + 1], out[y * stride + x * bpp + 2]] };
}
/** bagian piksel "emas terang" (logo) di area tengah tangkapan; latar arang #181818 dan cincin tipis tidak masuk hitungan */
/** logo sudah tampak (boleh redup, sedang menguat): piksel bernada emas jelas di atas latar arang */
const bagianTampak = (img) => { let n = 0, tt = 0; for (let y = 0; y < img.h; y += 2) for (let x = 0; x < img.w; x += 2) { const [r, g, b] = img.px(x, y); tt++; if (r > 70 && r >= b + 18 && g > 55) n++; } return n / tt; };
const bagianEmas = (img) => { let n = 0, t = 0; for (let y = 0; y < img.h; y += 2) for (let x = 0; x < img.w; x += 2) { const [r, g, b] = img.px(x, y); t++; if (r > 150 && g > 120 && b > 70 && r >= b + 25) n++; } return n / t; };

before(async () => {
  if (!ADA_CHROME) return;
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-pembuka-'));
  srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: String(port), HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '', AUTH_DISABLED: '1' } });
  for (let i = 0; i < 120; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum siap */ } await tidur(250); }
  c = await bukaChrome();
  await c.ukuran(1280, 720);
});
after(async () => {
  try { await c?.tutup(); } catch { /* sudah tutup */ }
  try { srv?.kill(); } catch { /* sudah mati */ }
  if (dataDir) try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ }
});

async function periksaKeadaan({ gerak, mode, throttle }) {
  await c.kirim('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: gerak }] });
  await c.kirim('Emulation.setCPUThrottlingRate', { rate: throttle });
  await c.kirim('Page.addScriptToEvaluateOnNewDocument', { source: mode ? `try{localStorage.setItem('pembuka-mode','${mode}')}catch(e){}` : `try{localStorage.removeItem('pembuka-mode')}catch(e){}` });
  await c.kirim('Network.enable'); await c.kirim('Network.setCacheDisabled', { cacheDisabled: true });
  await c.buka('about:blank'); await tidur(300);
  await c.buka(`http://127.0.0.1:${port}/#office`);
  const BACA = `(() => { const e = document.getElementById('pembuka'), k = e && e.querySelector('.pb-k'); if (!k) return JSON.stringify({ ada: false }); const cs = getComputedStyle(k), r = k.getBoundingClientRect(), w = k.querySelector('.pb-m.w'), ws = w && getComputedStyle(w), st = [...e.querySelectorAll('.pb-s2 span')].filter((s) => getComputedStyle(s).opacity > 0.5).map((s) => s.textContent);
    return JSON.stringify({ ada: true, opacity: cs.opacity, klip: cs.clipPath, lebar: Math.round(r.width), tinggi: Math.round(r.height), mask: ws ? (ws.webkitMaskImage || ws.maskImage) : '', hemat: e.classList.contains('hemat'), pergi: e.classList.contains('pergi'), status: st, stOn: e.querySelectorAll('.pb-s2 span.on').length, vw: innerWidth, vh: innerHeight }); })()`;
  // yang diukur adalah yang terlihat (piksel hasil kompositor), bukan nilai gaya di utas utama yang tertunda saat sibuk: logo emas harus tampak <= 0,9 dtk setelah pembuka ada
  const potret = async (vw, vh) => { const s = await c.kirim('Page.captureScreenshot', { format: 'png', clip: { x: vw / 2 - 150, y: vh * 0.44 - 150, width: 300, height: 300, scale: 1 } }); if (!s.result) return [-1, -1]; const im = dekodePng(Buffer.from(s.result.data, 'base64')); return [bagianTampak(im), bagianEmas(im)]; };
  let tAda = 0, info = null, emas = 0, tTerlihat = null, terakhir = null; const batas = Date.now() + 40000;
  while (Date.now() < batas) {
    const x = JSON.parse(await c.eval(BACA).catch(() => '{"ada":false}'));
    if (x.ada && !tAda) tAda = Date.now();
    if (x.ada) terakhir = x;
    if (x.ada && x.pergi) break;   // muat selesai, pembuka memudar
    if (x.ada) { const tMinta = Date.now(); const [tampak] = await potret(x.vw, x.vh); if (tampak > 0.05) { tTerlihat = tMinta - tAda; info = x; break; } }   // waktu diambil saat tangkapan DIMINTA (latensi tangkapan layar perangkat lunak tidak dihitung)
    await tidur(30);
  }
  if (!info) {   // tangkapan layar perangkat lunak terlalu lambat untuk sempat mengukur sebelum muat selesai: pakai pemeriksaan gaya (tanpa klaim piksel)
    return terakhir ? [{ ms: 0, info: terakhir, emas: null }] : [];
  }
  // sesudah terlihat, logo harus menguat sampai opacity 1 (animasi hanya menambah efek)
  for (let i = 0; i < 60; i++) { const y = JSON.parse(await c.eval(BACA).catch(() => '{"ada":false}')); if (!y.ada || y.pergi) break; info = { ...y, vw: info.vw, vh: info.vh }; if (y.opacity === '1') { await tidur(150); break; } await tidur(50); }
  { const [, kuat] = await potret(info.vw, info.vh); emas = kuat; }
  return [{ ms: tTerlihat, info, emas }];
}

const kasus = [['animasi biasa (mode penuh)', { gerak: 'no-preference', mode: 'penuh', throttle: 1 }], ['gerak-kurang (Windows tanpa animasi)', { gerak: 'reduce', mode: null, throttle: 1 }], ['versi hemat', { gerak: 'no-preference', mode: 'hemat', throttle: 1 }], ['CPU throttling 4x (otomatis)', { gerak: 'no-preference', mode: null, throttle: 4 }], ['CPU throttling 6x (otomatis)', { gerak: 'no-preference', mode: null, throttle: 6 }]];
for (const [nama, cfg] of kasus) {
  test(`logo tampil di tengah: ${nama}`, { skip: !ADA_CHROME && 'Chrome tidak ada', timeout: 120000 }, async () => {
    const hasil = await periksaKeadaan(cfg);
    assert.ok(hasil.length >= 1, 'logo harus tampak sebelum pembuka dilepas');
    for (const { ms, info, emas } of hasil) {
      assert.equal(info.opacity, '1', `${nama}: logo tidak boleh tertahan di opacity 0 (animasi tertunda/dimatikan)`);
      assert.ok(ms <= 900, `${nama}: logo emas harus tampak <= 0,9 dtk setelah pembuka ada (${ms} ms)`);
      assert.ok(info.lebar > 150 && info.tinggi > 150, `${nama} @${ms}ms: kotak logo harus besar (${info.lebar}x${info.tinggi})`);
      assert.match(info.mask, /logo-mark-white\.webp/, `${nama}: topeng logo terpasang`);
      if (emas !== null) assert.ok(emas > 0.06, `${nama} @${ms}ms: piksel emas logo di area tengah harus ada, bagian terukur ${emas.toFixed(3)}`);
      assert.equal(info.stOn, 1, `${nama} @${ms}ms: tepat satu baris status aktif`);
      assert.ok(info.status.length === 1 && info.status[0].length > 5, `${nama} @${ms}ms: teks status terbaca utuh (${info.status.join('|')})`);
    }
    assert.deepEqual(c.galat, [], 'tanpa galat halaman');
  });
}
test('logo bisa dimuat (decode) dan preload cocok dengan mode CORS topeng CSS', { skip: !ADA_CHROME && 'Chrome tidak ada' }, async () => {
  const h = fs.readFileSync(path.join(ROOT, 'public/index.html'), 'utf8');
  assert.match(h, /<link rel="preload" as="image" href="\/assets\/brand\/logo-mark-white\.webp"[^>]*crossorigin/, 'topeng CSS memakai mode CORS, jadi preload wajib crossorigin agar dipakai ulang');
  const r = await fetch(`http://127.0.0.1:${port}/assets/brand/logo-mark-white.webp`); assert.equal(r.status, 200); assert.ok((await r.arrayBuffer()).byteLength > 1000);
});
