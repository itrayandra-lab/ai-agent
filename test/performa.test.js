// Anggaran performa pemuatan: kompresi, cache/304, dan jalur muat awal bebas Three.js. Tanpa peramban, tanpa kunci AI.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { kirimJson, kirimBerkas, pilihSandi } from '../server/http-perf.js';

const PUB = path.resolve('public');
const srv = http.createServer(async (req, res) => {
  const u = new URL(req.url, 'http://x');
  if (u.pathname === '/besar.json') return kirimJson(req, res, 200, { a: 'x'.repeat(200_000) });
  if (u.pathname === '/kecil.json') return kirimJson(req, res, 200, { ok: true });
  const ada = await kirimBerkas(req, res, path.join(PUB, u.pathname), u.pathname.endsWith('.js') ? 'text/javascript' : 'application/octet-stream', { kebijakan: /[?&]v=/.test(req.url) ? 'public, max-age=31536000, immutable' : 'no-cache' });
  if (!ada) { res.writeHead(404); res.end(); }
});
await new Promise((r) => srv.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${srv.address().port}`;
test.after(() => srv.close());
const ambil = (p, h = {}) => new Promise((ok, no) => http.get(base + p, { headers: h, agent: false }, (r) => { const c = []; r.on('data', (d) => c.push(d)); r.on('end', () => ok({ status: r.statusCode, headers: r.headers, body: Buffer.concat(c) })); }).on('error', no));

test('pilihSandi: br diutamakan, lalu gzip, lalu tanpa kompresi', () => {
  assert.equal(pilihSandi({ headers: { 'accept-encoding': 'gzip, deflate, br' } }), 'br');
  assert.equal(pilihSandi({ headers: { 'accept-encoding': 'gzip' } }), 'gzip');
  assert.equal(pilihSandi({ headers: {} }), null);
});

test('JS statis: brotli dan gzip jauh lebih kecil, isi tetap sama, tanpa kompresi bila tak diminta', async () => {
  const mentah = fs.readFileSync(path.join(PUB, 'js/views.js'));
  const plain = await ambil('/js/views.js'); assert.equal(plain.status, 200); assert.ok(!plain.headers['content-encoding']); assert.equal(plain.body.length, mentah.length);
  const br = await ambil('/js/views.js', { 'accept-encoding': 'br' }); assert.equal(br.headers['content-encoding'], 'br');
  assert.ok(br.body.length < mentah.length * 0.4, `br ${br.body.length} vs ${mentah.length}`); assert.deepEqual(zlib.brotliDecompressSync(br.body), mentah);
  const gz = await ambil('/js/views.js', { 'accept-encoding': 'gzip' }); assert.equal(gz.headers['content-encoding'], 'gzip'); assert.deepEqual(zlib.gunzipSync(gz.body), mentah);
  assert.match(br.headers.vary, /Accept-Encoding/i);
});

test('ETag dan 304: validasi ulang tidak mengirim isi; berkas berubah = ETag berubah', async () => {
  const a = await ambil('/js/core.js', { 'accept-encoding': 'br' }); assert.ok(a.headers.etag);
  const b = await ambil('/js/core.js', { 'accept-encoding': 'br', 'if-none-match': a.headers.etag }); assert.equal(b.status, 304); assert.equal(b.body.length, 0);
  const c = await ambil('/js/core.js', { 'if-none-match': '"lain"' }); assert.equal(c.status, 200);
});

test('aset berversi (?v=) abadi, berkas tak ada = 404', async () => {
  const a = await ambil('/js/core.js?v=1'); assert.match(a.headers['cache-control'], /immutable/);
  assert.equal((await ambil('/js/tidak-ada.js')).status, 404);
});

test('JSON besar dikompres dan sama persis; JSON kecil tidak dikompres; GET besar punya ETag dan 304', async () => {
  const k = await ambil('/kecil.json', { 'accept-encoding': 'br' }); assert.ok(!k.headers['content-encoding']); assert.deepEqual(JSON.parse(k.body), { ok: true });
  const b = await ambil('/besar.json', { 'accept-encoding': 'br' }); assert.equal(b.headers['content-encoding'], 'br'); assert.ok(b.body.length < 2000);
  assert.equal(JSON.parse(zlib.brotliDecompressSync(b.body)).a.length, 200_000);
  assert.ok(b.headers.etag); const n = await ambil('/besar.json', { 'accept-encoding': 'br', 'if-none-match': b.headers.etag }); assert.equal(n.status, 304);
});

// ── anggaran jalur muat awal (statis, dari kode sumber)
function graf(awal) {
  const lihat = new Set(); const antri = [awal];
  while (antri.length) {
    const f = antri.pop(); if (lihat.has(f)) continue; lihat.add(f);
    const src = fs.readFileSync(path.join(PUB, f), 'utf8');
    for (const m of src.matchAll(/^\s*(?:import|export)\s[^'"\n]*?from\s+['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/gm)) {   // hanya import statis di awal baris
      const s = m[1] || m[2]; if (s.startsWith('./')) antri.push('js/' + s.slice(2)); else lihat.add(s);
    }
  }
  return lihat;
}
test('anggaran: jalur muat awal (app.js) TIDAK menarik Three.js, assets3d, office3d, maupun editor 3D', () => {
  const g = graf('js/app.js');
  for (const terlarang of ['three', 'js/assets3d.js', 'js/office3d.js', 'js/karakter-view.js', 'js/environment.js', 'js/furniture.js']) assert.ok(!g.has(terlarang), `${terlarang} masuk jalur muat awal`);
  assert.ok(g.size < 60, `terlalu banyak modul di jalur awal: ${g.size}`);
});

test('anggaran: index.html tidak memblokir tampilan (font tak memblokir, ada kerangka, data diunduh dini, modul di-preload)', () => {
  const h = fs.readFileSync(path.join(PUB, 'index.html'), 'utf8');
  const tanpaNoscript = h.replace(/<noscript>[\s\S]*?<\/noscript>/g, '');
  for (const l of tanpaNoscript.match(/<link[^>]+rel="stylesheet"[^>]+fonts\.googleapis\.com[^>]*>/g) || []) assert.match(l, /media="print"/, 'font Google memblokir render');
  assert.match(h, /boot-skel/); assert.match(h, /boot-awal\.js/); assert.match(fs.readFileSync(path.join(PUB, 'js/boot-awal.js'), 'utf8'), /__state0 = fetch\('\/api\/state'\)/); assert.match(h, /rel="modulepreload" href="\/js\/views\.js"/);
  assert.ok((h.match(/stylesheet/g) || []).length <= 12, 'terlalu banyak stylesheet');
});

test('anggaran: sambungan SSE pertama tidak mengunduh ulang seluruh state', () => {
  const a = fs.readFileSync(path.join(PUB, 'js/app.js'), 'utf8');
  assert.match(a, /sambungPertama/);
});

// ── pagar regresi anggaran (statis, murah; tanpa peramban supaya tidak membebani mesin). Naikkan angka HANYA dengan alasan tertulis di docs/FUNDAMENTAL/performa/HASIL.md.
const baca = (f) => fs.readFileSync(path.join(PUB, f), 'utf8');
const semua = (dir, ext) => fs.readdirSync(path.join(PUB, dir)).filter((f) => f.endsWith(ext)).map((f) => baca(path.join(dir, f)));
test('pagar: jumlah deklarasi backdrop-filter blur tidak naik (tiap satu memburamkan ulang latar di atas kanvas WebGL)', () => {
  const n = semua('css', '.css').join('\n').match(/backdrop-filter:\s*blur/g).length;
  assert.ok(n <= 60, `backdrop-filter blur: ${n} (batas 60)`);
});
test('pagar: ukuran kode klien dan aset karakter tidak membengkak', () => {
  const js = semua('js', '.js').reduce((s, x) => s + Buffer.byteLength(x), 0);
  assert.ok(js <= 1.35e6, `JS klien ${js} B (batas 1,35 MB)`);
  assert.ok(Buffer.byteLength(baca('js/office3d.js')) <= 410e3, 'office3d.js > 410 KB');
  let aset = 0; const jalan = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) e.isDirectory() ? jalan(path.join(d, e.name)) : (aset += fs.statSync(path.join(d, e.name)).size); };
  jalan(path.join(PUB, 'assets/characters')); assert.ok(aset <= 56e6, `aset karakter ${aset} B (batas 56 MB)`);
});
test('pagar: satu loop render; jeda saat tab tersembunyi/tak fokus/panel penuh; tingkat idle; mode hemat 30 FPS', () => {
  const o = baca('js/office3d.js');
  assert.equal((o.match(/raf = requestAnimationFrame\(frame\)/g) || []).length, 1, 'harus tepat satu loop rAF');
  assert.match(o, /const off = !visible \|\| document\.hidden/); assert.match(o, /winDim && now - lastDraw < 66/); assert.match(o, /!document\.hasFocus\(\) && now - lastDraw < 100/);
  assert.match(o, /idle > 120000 \? 200 : idle > 45000 \? 100 : idle > 12000 \? 50 : 32/); assert.match(o, /\(gfx === 'eco' \|\| hemat\) && now - lastDraw < 30/);
});
test('pagar: pendengar peristiwa jendela di office3d dibatasi (kebocoran = bertambah tiap pindah halaman)', () => {
  const n = (baca('js/office3d.js').match(/addEventListener\(/g) || []).length;
  assert.ok(n <= 26, `addEventListener di office3d.js: ${n} (batas 26)`);
});
test('pagar: satu-lintasan hanya untuk geometri datar (kaca melengkung/tertutup tidak boleh disentuh; bukti piksel di scripts/banding-kaca.mjs)', () => {
  const o = baca('js/office3d.js');
  assert.match(o, /FLAT = \/\^\(Plane\|Ring\|Circle\)Geometry\$\//); assert.match(o, /if \(datar\) m\.forceSinglePass = true/);
  assert.equal((o.match(/forceSinglePass = true/g) || []).length, 1, 'forceSinglePass hanya boleh diset lewat aturan geometri datar');
});
test('pagar: karakter jauh/tersembunyi tidur (tanpa penelusuran tulang), bangun sebelum animate, tetap penuh bila terlihat', () => {
  const o = baca('js/office3d.js');
  assert.match(o, /function ownOnlyUMW/); assert.match(o, /function tidurkan\(a, on\)/);
  assert.match(o, /if \(a\.ran\) \{ tidurkan\(a, false\); animate\(/, 'bangun HARUS sebelum animate (IK memakai matriks dunia)');
  assert.match(o, /a\.woke \|\| \(frameNo/); assert.match(o, /const diam = a\.hid && a\.ran === false && !jalan/);
  assert.match(o, /k = a\.hid \? 64 :/); assert.match(o, /g\.visible = fl <= viewFloor && !a\.hid && !a\.fpHide/);
  assert.match(o, /let LOD3_SEMBUNYI = 60/); assert.match(o, /gfx === 'eco' \? Math\.min\(LOD3_SEMBUNYI, 35\)/);
  // yang disembunyikan hanya lod 4 atau lod 3 (di luar layar); lod 0-2 (dekat, bicara, jalan, terlihat) tidak pernah
  assert.ok(o.includes("const hid = (lod === 4 && !(a.amb && a.mode !== 'desk' && gfx !== 'eco')) || (lod === 3 &&"));   // lod 4 tersembunyi kecuali agen ambien aktif (anggaran dibatasi)
});

test('anggaran taman hidup: tidak ada karakter/mesh baru, jumlah aktif dibatasi, yang di luar pandangan pulang, yang jauh dianimasikan jarang', async () => {
  const o = fs.readFileSync(new URL('../public/js/office3d.js', import.meta.url), 'utf8');
  const { KUOTA, SELANG, kuotaUntuk, pilihAgen } = await import('../public/js/ambien.js');
  assert.ok(KUOTA.penuh <= 14 && KUOTA.ringan <= 10 && KUOTA.ringan < KUOTA.penuh && KUOTA.mati === 0, 'aktif bersamaan di taman paling banyak 14 (Penuh) dan 10 (Ringan)');
  assert.ok(kuotaUntuk('penuh', { hp: true }) <= 2 && kuotaUntuk('mati') === 0, 'HP paling banyak 2, mati nol');
  assert.ok(SELANG.ringan >= 1500 && SELANG.penuh >= 1000, 'satu agen baru per detak: laju penjadwalan tidak lebih rapat dari sekitar 1 detik');
  const kand = []; for (let i = 0; i < 40; i++) kand.push({ id: 'a' + i, jarak: 5 + i, bebas: true, diMeja: true, lod: i % 2 ? 4 : 1, ambien: i < KUOTA.ringan });
  assert.equal(pilihAgen(kand, { kuota: KUOTA.ringan }), null, 'kuota penuh: tidak menambah agen aktif');
  assert.ok(pilihAgen(kand.map((k, i) => (i === 0 ? { ...k, ambien: false } : k)), { kuota: KUOTA.ringan }), 'ada kuota: memilih satu');
  assert.equal(pilihAgen([{ id: 'x', jarak: 5, bebas: true, diMeja: true, lod: 3, ambien: false }], { kuota: 8 }), null, 'agen di luar pandangan (lod 3) tidak pernah dijadwalkan');
  assert.ok(o.includes('if (crowdNow >= crowdCap()) return;'), 'ambien ikut batas crowdCap (14, Hemat 6): total jalan-jalan konstan');
  assert.ok(o.includes("a.amb && a.lod === 3 && a.mode !== 'desk' && !a.path.length) a.until = 1;"), 'agen ambien yang keluar dari pandangan kembali ke meja/tidur');
  assert.ok(o.includes('a.lod !== 3 && now > a.nextIdle'), 'jalan-jalan spontan hanya untuk agen yang ada di pandangan');
  assert.ok(o.includes('a.lod === 4 ? (mv ? 3 : 8)'), 'agen jauh yang terlihat dianimasikan jarang (1 dari 3 bingkai saat jalan)');
  const tick = o.slice(o.indexOf('function ambientTick'), o.indexOf('function ambientTick') + 4500);
  assert.ok(!tick.includes('new Avatar') && !tick.includes('buildAvatar(') && !tick.includes('new THREE.'), 'ambientTick tidak membuat karakter atau mesh baru');
  assert.ok(o.includes('20000 + Math.random() * 40000'), 'rotasi tinggal 20-60 detik');
});

// ───── muat progresif: adegan pembuka instan, kompilasi shader di latar, sinematik menyambung tanpa jeda
test('muat progresif: adegan pembuka di bingkai pertama (CSS murni, tanpa teks "Memuat", hormati gerak-kurang)', () => {
  const h = fs.readFileSync('public/index.html', 'utf8'), body = h.slice(h.indexOf('<body>'));
  assert.ok(body.indexOf('id="pembuka"') > 0 && body.indexOf('id="pembuka"') < body.indexOf('id="app"'), '#pembuka adalah anak pertama body, sebelum #app');
  assert.ok(h.indexOf('id="pb-css"') > 0 && h.indexOf('id="pb-css"') < h.indexOf('<link rel="stylesheet" href="/css/app.css">'), 'CSS kritis pembuka inline dan lebih awal dari stylesheet lain');
  const css = h.slice(h.indexOf('id="pb-css"'), h.indexOf('</style>', h.indexOf('id="pb-css"')));
  for (const k of css.matchAll(/@keyframes [\w-]+\{([^@]*?\}\})/g)) assert.ok(!/(left|top|width|height|margin)\s*:/.test(k[1]), 'animasi pembuka hanya transform/opacity (jalan di kompositor walau utas utama sibuk)');
  assert.ok(css.includes('prefers-reduced-motion:reduce'), 'ada varian gerak-kurang');
  assert.ok(!css.includes('backdrop-filter') && !css.includes('drop-shadow'), 'tanpa filter mahal di bingkai pertama');
  assert.ok(!/Memuat kantor 3D/.test(fs.readFileSync('public/js/views.js', 'utf8').replace(/'WebGL tidak tersedia[^']*'/, '')), 'tidak ada teks "Memuat kantor 3D" yang diam');
  assert.ok(/scene-loading::after \{ content: none;/.test(fs.readFileSync('public/css/office-layout.css', 'utf8')), 'pil "Memuat kantor 3D…" di atas kanvas dimatikan');
});
test('muat progresif: boot-awal mengendalikan pembuka (tahap halus, jaring pengaman) dan memuat aset setelah cat pertama', () => {
  const b = fs.readFileSync('public/js/boot-awal.js', 'utf8');
  assert.ok(/__pembuka\s*=/.test(b) && b.includes('tahap:') && b.includes('selesai:'), 'API pembuka: tahap() dan selesai()');
  assert.ok(b.includes('setTimeout(P.selesai, 40000)'), 'pembuka tidak pernah menutup aplikasi selamanya');
  assert.ok(b.includes("e.classList.add('pergi')") && b.includes("propertyName === 'opacity'"), 'memudar (cross-fade) lalu dilepas dari DOM');
  const i = b.indexOf("import('/js/assets3d.js')"); assert.ok(i > 0, 'aset karakter mulai diunduh sejajar dengan /api/state');
  assert.ok(b.slice(i - 400, i + 60).includes('rAF(function () { rAF(function () { setTimeout(mulaiAset, 0)') || b.includes('rAF(function () { rAF('), 'dimulai setelah bingkai pertama dicat (mengevaluasi three lebih awal menunda tampilan pertama)');
});
test('muat progresif: bingkai pertama menunggu shader siap; kompilasi paralel + pemanasan program diiris', () => {
  const o = fs.readFileSync('public/js/office3d.js', 'utf8'), v = fs.readFileSync('public/js/views.js', 'utf8');
  assert.ok(o.includes('if (!raf && siap) frame();'), 'setVisible tidak menggambar sebelum siap');
  assert.ok(o.includes('function tandaiSiap()') && o.includes('setTimeout(() => tandaiSiap(), 20000)'), 'ada jaring pengaman bila siapkan() tak dipanggil');
  assert.ok(o.includes('siapkan: async () =>') && o.includes('await kompilasi();') && o.includes('p.getUniforms(); p.getAttributes();'), 'siapkan = kompilasi paralel lalu pemakaian-pertama tiap program diiris');
  assert.ok(o.includes("await new Promise((r) => setTimeout(r, 0))"), 'pemanasan memberi napas utas utama');
  const e = v.slice(v.indexOf('async function ensureOffice'), v.indexOf('export const officeApi'));
  assert.ok(e.indexOf('office.sync(D())') > 0 && e.indexOf('await office.siapkan()') > e.indexOf('office.sync(D())'), 'siapkan() dipanggil SETELAH sync() membuat karakter (semua material ikut dikompilasi)');
  assert.ok(e.indexOf("querySelector('[data-loading]')?.remove()") > e.indexOf('await office.siapkan()'), 'penanda memuat dilepas hanya setelah siap');
});
test('muat progresif: sinematik langsung menyambung sekali saja, pembuka memudar di atasnya', () => {
  const v = fs.readFileSync('public/js/views.js', 'utf8'), a = fs.readFileSync('public/js/app.js', 'utf8');
  const m = v.slice(v.indexOf('export const OfficeView'), v.indexOf('export const OfficeView') + 3500);
  assert.ok(!/setTimeout\(\(\) => \{ if \(office\.isPlayer\(\)\) return; window\.__rayIntroPlayed/.test(m), 'tidak ada lagi jeda 1,8 dtk + polling sebelum sinematik');
  assert.ok(m.includes('!window.__rayIntroPlayed') && m.includes('window.__rayIntroPlayed = true;') && (m.match(/cinematicIntro\(/g) || []).length === 1, 'sinematik dimulai paling banyak sekali per muat halaman');
  assert.ok(m.indexOf('window.__rayIntroPlayed = true;') < m.indexOf('cinematicIntro('), 'ditandai sebelum dimulai (tidak bisa dobel)');
  assert.ok(m.includes('window.__pembuka?.selesai()'), 'pembuka memudar setelah kantor tergambar');
  assert.ok(a.includes("window.__pembuka?.tahap(0.35, 'Tim dimuat')") && a.includes("S.view === 'office' || (desktop() && LEFT.includes(S.view))"), 'layar tanpa Kantor 3D langsung membuka pembuka');
  assert.ok((a.match(/__pembuka\?\.selesai\(\)/g) || []).length >= 3, 'jalur gagal/masuk/tanpa-3D semuanya melepas pembuka');
});

test('pembuka identitas RAIVERSE: logo emas besar, hanya warna token identitas, tanpa label pojok, ringan, status dari tahap nyata', () => {
  const h = fs.readFileSync('public/index.html', 'utf8'), b = fs.readFileSync('public/js/boot-awal.js', 'utf8'), v = fs.readFileSync('public/js/views.js', 'utf8'), a = fs.readFileSync('public/js/app.js', 'utf8');
  const blok = h.slice(h.indexOf('id="pb-css"'), h.indexOf('<div id="app">'));
  assert.ok(Buffer.byteLength(blok) < 30 * 1024, 'seluruh adegan pembuka (CSS+SVG inline) < 30 KB: ' + Buffer.byteLength(blok));
  // palet: setiap warna heks harus token identitas (identity.css: arang/krem/muted; ikon emas raiverse-gold: emas dan mutiara)
  const token = new Set(['#181818', '#ececec', '#b4b4b4', '#fbe6af', '#dcc08d', '#af8b70', '#fff5d6', '#fff']);
  const dipakai = [...new Set(blok.split('#').slice(1).map((x) => '#' + x.slice(0, 6).toLowerCase()).map((x) => (/^#[0-9a-f]{6}$/.test(x) ? x : /^#[0-9a-f]{3}[^0-9a-f]/.test(x) ? x.slice(0, 4) : null)).filter(Boolean))];
  assert.deepEqual(dipakai.filter((x) => !token.has(x)), [], 'warna di luar token identitas: ' + dipakai.filter((x) => !token.has(x)).join(', '));
  assert.ok(['rgba(95,', 'rgba(107,', 'rgba(232,', 'rgba(154,'].every((k) => !blok.includes(k)), 'tanpa cyan/biru dingin');
  assert.ok(blok.includes('font-family:Inter,ui-sans-serif') && !/monospace|Consolas|Cascadia/.test(blok) && !blok.includes('text-transform:uppercase'), 'font identitas aplikasi (Inter), bukan monospace terminal, status huruf kecil rapi');
  for (const k of ['Sistem', 'Koneksi', 'Waktu', 'pb-n', 'pb-q', 'pb-ko', 'pb-jm']) assert.ok(!blok.includes(k), 'tidak ada pembacaan/braket pojok: ' + k);
  assert.ok((blok.match(/<canvas/g) || []).length === 1 && !/<img/.test(blok) && blok.includes('/assets/brand/logo-mark-white.webp'), 'satu canvas; logo yang sudah ada sebagai topeng CSS');
  assert.ok(blok.includes('linear-gradient(135deg,#FBE6AF,#DCC08D 46%,#AF8B70)') && blok.includes('class="pb-sc"'), 'logo bergradasi emas identitas dengan garis pindai holografik (elemen tipis yang di-translate)');
  assert.ok((blok.match(/class="pb-p /g) || []).length >= 2, 'kilau sparkle emas kecil sebagai motif identitas');
  assert.ok(['blur(', 'box-shadow', 'backdrop-filter', 'drop-shadow', '<filter', 'perspective:', 'pb-au'].every((k) => !blok.includes(k)), 'tanpa blur, bayangan, filter SVG, grid lantai, aurora');
  assert.ok(blok.includes('<div class="pb-t">RAIVERSE AGENT</div>') && blok.includes('<div class="pb-s2"><span class="on">Menyiapkan ruang kerja</span>') && (blok.match(/class="pb-s2"/g) || []).length === 1, 'wordmark dan satu garis status (tumpukan span, tahap pertama aktif secara default)');
  for (const tt of ['Tim dimuat', 'Menyusun kantor 3D', 'Menghidupkan tim', 'Menyiapkan cahaya dan bayangan', 'Hampir siap', 'Selamat datang']) assert.ok(blok.includes('<span>' + tt + '</span>'), 'baris status sudah dirender: ' + tt);
  assert.ok(!blok.includes('text-overflow') && !blok.includes('.pb-s2{') || !/.pb-s2{[^}]*overflow/.test(blok), 'status tidak dipotong (tanpa overflow/ellipsis)');
  assert.ok(blok.includes('prefers-reduced-motion:reduce') && blok.includes('animation:none!important') && blok.includes('.pb-v{display:none}'), 'gerak-kurang: diam dan tanpa canvas');
  assert.ok(b.includes('N = 110') && b.includes('t - t0 < 33') && b.includes('document.hidden') && b.includes('if (P.stop) P.stop()'), 'partikel <= 120, <= 30 fps, berhenti saat tersembunyi, dihentikan saat dilepas');
  assert.ok(['95,216,255', '154,184,255', '232,201,138'].every((k) => !b.includes(k)), 'partikel hanya warna emas/krem identitas');
  for (const [f, tt] of [[a, "tahap(0.35, 'Tim dimuat')"], [v, "tahap(0.55, 'Menyusun kantor 3D')"], [v, "tahap(0.7, 'Menghidupkan tim')"], [v, "tahap(0.82, 'Menyiapkan cahaya dan bayangan')"], [v, "tahap(0.95, 'Hampir siap')"]]) assert.ok(f.includes(tt), 'tahap nyata: ' + tt);
  assert.ok(!/setInterval/.test(b), 'tanpa progres palsu');
});
test('sinematik pembuka: zoom-in cepat tanpa tahan di ketinggian dan tanpa letterbox; jalur lain tidak rusak', () => {
  const v = fs.readFileSync('public/js/views.js', 'utf8'), o = fs.readFileSync('public/js/office3d.js', 'utf8');
  const ix = v.indexOf('cinematicIntro(', v.indexOf('export const OfficeView')), opt = v.slice(v.indexOf('}, {', ix), v.indexOf('});', ix + 20)); assert.ok(ix > 0 && opt.includes('hold: 0'), 'panggilan sinematik pembuka ada, tanpa tahan');

  const dur = +opt.split('dur: ')[1].split(/[,} ]/)[0]; assert.ok(dur >= 2.6 && dur <= 3.4, 'durasi zoom 2,6-3,4 dtk: ' + dur);
  assert.ok(opt.includes('bars: false') && o.includes("opts.bars === false ? '0' : '8%'"), 'tanpa letterbox');
  assert.ok(o.includes('I.dur < 4 ? 4 * Math.sin(Math.PI * u)'), 'dorongan FOV ekstra pada zoom pendek, menetap di FOV Jalan');
  assert.ok(o.includes('opts.hold ?? 3.4') && o.includes('opts.dur ?? 9.5'), 'bawaan lama utuh bagi pemanggil lain');
  assert.ok(v.includes('cinematicIntro(enter, { hold: 0, dur: 5.2, id: S.me, title: false })'), 'jalur masuk mode jalan tetap memakai parameternya sendiri');
  assert.ok(o.includes('window.__introT') && o.includes('I.t === 0 && I.dur < 4 ? 0.016'), 'langkah pertama tidak memakan zoom oleh bingkai pertama yang berat');
});

test('koreografi pembuka: MUNCUL (partikel menyatu ke kontur logo, cincin tumbuh), HIDUP (denyut, pindai, kilap, orbit), MASUK (penyalaan, gelombang kejut, iris, warp); gerak-kurang = fade', () => {
  const h = fs.readFileSync('public/index.html', 'utf8'), b = fs.readFileSync('public/js/boot-awal.js', 'utf8'), v = fs.readFileSync('public/js/views.js', 'utf8');
  const blok = h.slice(h.indexOf('id="pb-css"'), h.indexOf('<div id="app">'));
  assert.ok(Buffer.byteLength(blok) < 40 * 1024, 'blok pembuka < 40 KB: ' + Buffer.byteLength(blok));
  assert.ok(b.includes('pts[(i * 7919) % pts.length]') && b.includes('getImageData') && b.includes('A(xx, y - 1) < 128'), 'MUNCUL: titik kontur logo disampel dari gambar logo dan jadi sasaran partikel');
  assert.ok(blok.includes('@keyframes pb-gr') && blok.includes('class="pb-rw w1"') && blok.includes('class="pb-rw w4"'), 'MUNCUL: empat lapis cincin tumbuh dari titik dengan jeda berbeda');
  assert.ok(['pb-r 42s linear infinite reverse', 'pb-r 24s linear infinite', 'pb-r 58s linear infinite reverse', 'pb-r 15s linear infinite'].every((k) => blok.includes(k)), 'cincin berputar dengan kecepatan dan arah berbeda');
  assert.ok(blok.includes('--mx') && b.includes("'--mx'") && b.includes('passive: true'), 'paralaks halus mengikuti mouse');
  assert.ok(blok.includes('.pb-u{') && blok.includes('@keyframes pb-pu') && blok.includes('class="pb-sc"') && blok.includes('class="pb-gt"'), 'HIDUP: denyut dari pusat, garis pindai, kilau ujung garis kemajuan');
  assert.ok(b.includes("classList.add('on')") && !b.includes('textContent = teks') && !b.includes('setTimeout(function () { st.') && blok.includes('.pb-s2 span.on{opacity:1;transform:none}') && blok.includes('transition:opacity .25s ease,transform .25s ease'), 'status berganti per tahap nyata dengan kelas + crossfade/translateY CSS murni (JS tidak menulis teks)');
  for (const k of ['.pb-fl', '.pb-sw', '.pergi .pb-ex.x1', '.pergi .pb-ex.x2', '.pergi .pb-ex.x3', '.pergi .pb-kz', '@keyframes pb-fl', '@keyframes pb-sw']) assert.ok(blok.includes(k), 'MASUK: ' + k);
  assert.ok(blok.includes('rotate(36deg)') && blok.includes('rotate(-52deg)'), 'cincin membuka berputar berlawanan arah seperti iris');
  assert.ok(b.includes('P.masuk = function') && b.includes('fase === 1') && b.includes('if (P.masuk) P.masuk()'), 'MASUK: partikel melesat radial (warp) bersamaan dengan transisi');
  assert.ok(blok.includes('@media (prefers-reduced-motion:no-preference){') && blok.indexOf('.pergi .pb-fl') > blok.indexOf('@media (prefers-reduced-motion:no-preference){'), 'koreografi MASUK hanya untuk gerak biasa; gerak-kurang hanya fade');
  assert.ok(b.includes('P.lewati = true') && b.includes("classList.add('cepat')") && v.includes('window.__pembuka?.lewati'), 'tombol/klik apa saja = lewati (transisi cepat, langsung mode Jalan)');
  assert.ok(b.includes('window.removeEventListener') && b.includes('e.parentNode.removeChild(e)') && b.includes('if (P.stop) P.stop()'), 'node, canvas, dan pendengar dibuang setelah transisi');
  const anim = blok.split('@keyframes ').slice(1).map((x) => x.slice(0, x.indexOf('}}') + 2)).join(' ');
  assert.ok(['left:', 'top:', 'width:', 'height:', 'margin:', 'box-shadow', 'filter:'].every((p) => !anim.replace(/clip-path:[^;}]*/g, '').includes(p)), 'animasi hanya transform/opacity (clip-path hanya sekali untuk reveal logo)');
});

test('pembuka ringan: tanpa mix-blend/filter/topeng beranimasi; versi hemat adaptif; anggaran layer; utas utama tidak diminta saat sibuk', () => {
  const h = fs.readFileSync('public/index.html', 'utf8'), b = fs.readFileSync('public/js/boot-awal.js', 'utf8'), o = fs.readFileSync('public/js/office3d.js', 'utf8'), v = fs.readFileSync('public/js/views.js', 'utf8');
  const blok = h.slice(h.indexOf('id="pb-css"'), h.indexOf('<div id="app">'));
  assert.ok(!blok.includes('mix-blend-mode') && !blok.includes('<filter') && !blok.includes('filter:') && !blok.includes('backdrop-filter'), 'tanpa mix-blend-mode dan filter');
  assert.ok(!blok.includes('pb-m s') && !blok.includes('pb-m d'), 'tidak ada lagi anak beranimasi di dalam topeng logo (garis pindai = elemen tipis yang di-translate)');
  assert.ok((blok.match(/class="pb-m /g) || []).length <= 4, 'lapisan topeng logo <= 4 (dua aberasi statis, isi emas, garis pindai statis)');
  assert.ok((blok.match(/class="pb-rw /g) || []).length <= 4 && (blok.match(/class="pb-p /g) || []).length <= 3 && (blok.match(/class="pb-u/g) || []).length <= 2, 'anggaran lapisan kompositor: <= 4 cincin, <= 3 sparkle, <= 2 denyut');
  assert.ok(!blok.includes('will-change'), 'tanpa will-change berlebihan (peramban mempromosikan hanya yang bergerak)');
  assert.ok(blok.includes('#pembuka.hemat .pb-v') && blok.includes('#pembuka.hemat .pb-m.c') && blok.includes('.pb-sc') && blok.includes('#pembuka.hemat .pb-rw.w3') && blok.includes('#pembuka.nocv .pb-v{display:none}'), 'versi hemat: tanpa canvas, aberasi, garis pindai, denyut, sparkle, cincin ke-3/4');
  assert.ok(blok.includes('.pergi.hemat .pb-fl') && blok.includes('.pergi.hemat .pb-sw.b'), 'versi hemat tetap punya transisi masuk (gelombang kejut + skala + fade) tanpa efek berlebih');
  assert.ok(b.includes('pasang: function (e)') && b.includes('hardwareConcurrency <= 4') && b.includes('deviceMemory <= 4') && b.includes("kq === 'hemat'") && b.includes('|| kurang'), 'adaptif awal: <=4 inti, <=4 GB, mode Hemat, atau gerak-kurang');
  assert.ok(b.includes('tot / n') && b.includes('rata > 55') && b.includes('rata > 24') && b.includes("localStorage.setItem('pembuka-mode', 'hemat')"), 'pemantau 20 bingkai pertama: >24 ms partikel mati, >55 ms hemat penuh, hasil diingat');
  assert.ok(b.includes('if (!cv || kurang || P.hemat) return;') && h.includes("__pembuka.pasang(document.getElementById('pembuka'))"), 'canvas tidak dibuat di versi hemat; mode ditentukan sebelum cat pertama');
  assert.ok(o.includes("localStorage.setItem('pembuka-mode', 'hemat')") && o.includes('perangkat sederhana terdeteksi'), 'office3d menyimpan deteksi perangkat sederhana untuk pembuka berikutnya');
  assert.ok(v.includes('const jedaBingkai') && (v.match(/await jedaBingkai()/g) || []).length === 2, 'jeda satu bingkai di antara tahap berat (GPU/kompositor mendapat giliran)');
  const reduce = blok.slice(blok.indexOf('@media (prefers-reduced-motion:reduce)'));
  assert.ok(!reduce.includes('.pb-r{') && !reduce.includes('.pb-r,') && reduce.includes('.pb-v{display:none}'), 'gerak-kurang: cincin tetap berputar sangat pelan (bukan layar mati), tanpa canvas, keluar hanya fade');
});

test('logo tidak pernah tertahan tak terlihat: keadaan akhir default = terlihat, tidak ada reveal utas utama', () => {
  const h = fs.readFileSync('public/index.html', 'utf8'), blok = h.slice(h.indexOf('id="pb-css"'), h.indexOf('<div id="app">'));
  const k = blok.slice(blok.indexOf('.pb-k{position'), blok.indexOf('}', blok.indexOf('.pb-k{position')));
  assert.ok(!k.includes('opacity:0') && !k.includes('clip-path'), 'dasar .pb-k terlihat (tanpa opacity:0 / clip-path)');
  assert.ok(k.includes('pb-b .3s') && k.includes(' both'), 'animasi muncul <= 0,4 dtk, fill both (hanya menambah efek)');
  assert.ok(blok.includes('@keyframes pb-b{from{opacity:.35;transform:scale(.97)}}') && blok.includes('@keyframes pb-fi{from{opacity:.35}}'), 'keyframes hanya from (keadaan akhir = gaya dasar)');
  assert.ok(!h.includes('hemat .pb-k{clip-path:none;opacity:0') && !blok.includes('color:#ececec;opacity:0;overflow:hidden'), 'versi hemat dan wordmark tidak dimulai dari opacity:0 (gerak-kurang mematikan animasi)');
  assert.ok(h.includes('<link rel="preload" as="image" href="/assets/brand/logo-mark-white.webp" crossorigin'), 'preload logo cocok dengan mode CORS topeng CSS (tanpa peringatan konsol)');
});

test('sinematik awal: dimulai sesudah gerbang pembuka terbuka; akhir = bingkai awal mode Jalan', () => {
  const v = fs.readFileSync('public/js/views.js', 'utf8'), o = fs.readFileSync('public/js/office3d.js', 'utf8');
  assert.ok(v.includes('const JEDA_SINEMA_MS = 1500') && v.includes('}, JEDA_SINEMA_MS);') && v.includes('dur: 3.0'), 'zoom ±3 dtk dengan jeda 1,5 dtk setelah pembuka mulai membuka');
  assert.ok(v.indexOf('window.__rayIntroPlayed = true;') < v.indexOf('setTimeout(() => { try { if (!office.isPlayer()) office.cinematicIntro('), 'ditandai sekali sebelum jeda (tidak bisa dobel)');
  assert.ok(o.includes('pitchAkhir = I.dur < 4 ? bingkai().pitchDasar : 0.42') && o.includes('(a.topY || 1.3) * HEAD_K'), 'ujung zoom pendek = pitch dasar dan titik bidik kepala mode Jalan (tanpa lonjakan)');
  assert.ok(o.includes('window.__introT.d0') && o.includes('window.__introT.d1') && o.includes('window.__introT.h1'), 'jarak/ketinggian awal dan akhir terekam untuk pengukuran');
});
