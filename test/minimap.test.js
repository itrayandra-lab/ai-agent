// Minimap Kantor 3D: kontrak kode (murah, tanpa Three.js, tanpa alokasi saat menggambar, aman tanpa localStorage, aksesibel, identitas warna) + pengukuran peramban nyata
// (scripts/uji-minimap.mjs: lima ukuran layar, tidak menimpa panel/kartu, berhenti saat tersembunyi/tertutup, anggaran ms/fps/memori). Peramban dilewati bila Chrome tidak ada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cariChrome } from '../scripts/lib/chrome-cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baca = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const mm = baca('public/js/minimap.js'), css = baca('public/css/minimap.css'), o3d = baca('public/js/office3d.js'), idx = baca('public/index.html');
const badan = (src, mulai, akhir) => { const a = src.indexOf(mulai), b = src.indexOf(akhir, a + 1); assert.ok(a > 0 && b > a, mulai + ' .. ' + akhir); return src.slice(a, b); };

test('ringan: tanpa Three.js, tanpa putaran animasi sendiri; dipanggil dari bingkai render sehingga berhenti saat tab tersembunyi', () => {
  assert.doesNotMatch(mm, /from 'three'|THREE\./);
  assert.doesNotMatch(mm, /requestAnimationFrame|setInterval/);
  assert.match(mm, /if \(disposed \|\| !on\) return;/, 'tersembunyi = keluar sebelum menghitung apa pun');
  assert.match(mm, /now - last >= per && !document\.hidden/);
  assert.match(mm, /const per = isLite\(\) \? 166 : 100;/, '6 fps Ringan, 10 fps normal');
  assert.match(o3d, /animateFloaters\(now \/ 1000, Math\.min\(\(now - lastT\) \/ 1000, 0\.1\)\); minimap\.tick\(now\);/);
  assert.match(o3d, /dispose: \(\) => \{ cancelAnimationFrame\(raf\); minimap\.dispose\(\);/);
  assert.match(mm, /sigOld\.set\(sigNow\)/, 'dilewati bila tidak ada yang berubah');
});

test('peta statik digambar sekali ke kanvas luar-layar; menggambar dinamis tidak mengalokasi', () => {
  assert.match(mm, /const st = document\.createElement\('canvas'\)/);
  assert.match(mm, /if \(!L \|\| api\.layoutKey\(\) !== key\) buildStatic\(\)/, 'dibangun ulang hanya saat tata letak berubah');
  const d = badan(mm, 'function draw()', '// ── tertutup panel');
  assert.match(d, /ctx\.drawImage\(st,/);
  assert.doesNotMatch(d, /\bnew \b|\.map\(|\.filter\(|\[\.\.\.|=> \{|`/, 'draw(): tanpa new/map/filter/spread/closure/template');
  const t = badan(mm, 'function tick(now)', 'place();\n  return {');
  assert.doesNotMatch(t, /\bnew \b|\.map\(|\.filter\(|\[\.\.\./, 'tick(): tanpa new/map/filter/spread');
  assert.match(mm, /const MAXDOT = 12;/);
});

test('aman tanpa penyimpanan, aksesibel, hormati gerak berkurang', () => {
  for (const baris of mm.split('\n').filter((l) => /localStorage/.test(l))) assert.match(baris, /try \{|catch/, 'localStorage selalu di dalam try/catch: ' + baris.trim().slice(0, 80));
  assert.match(mm, /role="img"/); assert.match(mm, /aria-label="Perkecil peta"/); assert.match(mm, /aria-label="Perbesar peta"/); assert.match(mm, /aria-label', 'Tampilkan minimap \(tombol N\)'/);
  assert.match(mm, /setAttribute\('aria-label', lb\)/, 'label kanvas diperbarui');
  assert.match(css, /prefers-reduced-motion: reduce/); assert.doesNotMatch(css, /animation\s*:|@keyframes/, 'tanpa animasi CSS');
  assert.match(css, /focus-visible/);
  assert.match(css, /html\[data-hemat="1"\] \.mm-disc::after \{ display: none; \}/, 'mode Ringan: tanpa lapisan hologram');
  assert.doesNotMatch(css, /backdrop-filter/, 'tanpa blur kaca (berat)');
});

test('identitas: krem/emas/cokelat di kaca gelap hangat, tanpa cyan dan tanpa merah', () => {
  const warna = (mm + css).toLowerCase();
  for (const x of ['#0ff', '#00ffff', '22d3ee', '38bdf8', '8fe9ff', '#f00', '#ff0000', 'ef4444', 'rgba(255,0,0', 'rgba(0,255']) assert.ok(!warna.includes(x), 'warna terlarang: ' + x);
  assert.match(mm, /EMAS = '230,200,138'/); assert.match(css, /230, 200, 138/);
});

test('tombol N (bukan M: M = suara) tidak bentrok dengan peta tombol; tersimpan; tidak aktif saat mengetik', () => {
  assert.doesNotMatch(o3d, /KeyN/); assert.match(o3d, /if \(e\.code === 'KeyM'\) \{ onToast\?\.\(sfx\.toggle\(\)/);
  assert.match(mm, /e\.code !== 'KeyN'/); assert.match(mm, /ketik\(e\.target\)/);
  assert.match(mm, /localStorage\.setItem\(LS, on \? '1' : '0'\)/);
  assert.match(idx, /<link rel="stylesheet" href="\/css\/minimap\.css">/);
});

test('peramban nyata: lima ukuran, tidak menimpa, berhenti saat tersembunyi/tertutup, anggaran ms/fps/memori', { skip: !cariChrome() && 'Chrome tidak ada', timeout: 520000 }, async () => {
  const keluar = await new Promise((res) => { const p = spawn(process.execPath, ['scripts/uji-minimap.mjs', '4700'], { cwd: ROOT, env: { ...process.env, UJI_GPU: process.env.UJI_GPU ?? '1' } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('close', (code) => res({ code, o })); });
  assert.equal(keluar.code, 0, keluar.o.split('\n').filter((l) => /GAGAL|GALAT/.test(l)).join('\n'));
  assert.match(keluar.o, /semua lolos/);
});
