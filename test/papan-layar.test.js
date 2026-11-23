// Papan layar Kantor 3D: teks tidak mirror (kontrak kode + pengukuran peramban nyata), bingkai hologram tanpa tiang/casing, kartu "Kamu berada di" terbaca dan tidak menimpa kartu "E gunakan".
// Bagian peramban memakai scripts/uji-papan-layar.mjs (Chrome headless; dilewati bila Chrome tidak ada).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cariChrome } from '../scripts/lib/chrome-cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const baca = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const o3d = baca('public/js/office3d.js');
const fungsi = (nama) => { const a = o3d.indexOf(nama); assert.ok(a > 0, nama + ' ada'); const b = o3d.indexOf('return fr;', a); return o3d.slice(a, b > a ? b : a + 2600); };

test('shader layar: orientasi dari tata letak UV di layar, bukan gl_FrontFacing (dua lintasan transparan membalik winding)', () => {
  const m = fungsi('const mkScreenMat');
  assert.match(m, /dFdx\(uvm\.x\) \* dFdy\(uvm\.y\) - dFdx\(uvm\.y\) \* dFdy\(uvm\.x\) < 0\.0\) uvm\.x = 1\.0 - uvm\.x/);
  assert.doesNotMatch(m.split('\n').filter((l) => !l.trim().startsWith('*') && !l.trim().startsWith('/**')).join('\n'), /if \(!gl_FrontFacing\)/, 'tidak lagi bergantung pada gl_FrontFacing');
  assert.match(m, /transparent: true, opacity: 1, depthWrite: false \}/, 'kaca: pencampuran normal, alpha kanvas = kaca (bukan additive)');
  assert.doesNotMatch(m, /AdditiveBlending/);
});

test('bingkai layar: hanya garis hologram krem/emas, tanpa tiang, kaki, alas cincin atau casing logam', () => {
  const f = fungsi('function addCurvedFrame'), g = fungsi('function addFlatFrame');
  for (const s of [f, g]) { assert.doesNotMatch(s, /metalness|CylinderGeometry\(0\.07|BoxGeometry\(0\.14, H \+ 0\.28|TorusGeometry|ExtrudeGeometry|const post|const foot/); assert.match(s, /holoFrame = true/); }
  assert.match(o3d, /holoMats = \(\) => holoM \|\|= \{ edge: .*0xf4dca0/s, 'material tepi dipakai ulang, warna emas identitas');
  assert.match(o3d, /addFlatFrame\(g1, \{ w: 3\.9, h: 2\.13, pos: \[0, 2\.6, 0\] \}\)/, 'Papan Pekerjaan memakai bingkai hologram');
  assert.doesNotMatch(o3d, /for \(const sx of \[-2\.34, 2\.34\]\)/, 'tiang Papan Pekerjaan dihapus');
  assert.doesNotMatch(o3d, /const km = new THREE\.MeshStandardMaterial\(\{ color: 0x0f172a/, 'casing padat Papan Pekerjaan dihapus');
  for (const k of ['scr.renderOrder = 3', 'bd.renderOrder = 3', 'pl.renderOrder = 3']) assert.ok(o3d.includes(k), k + ': kaca digambar sesudah awan (renderOrder 2)');
});

test('kartu "Kamu berada di": token identitas, latar pekat, ditumpuk di atas kartu E gunakan', () => {
  const css = baca('public/css/office-layout.css');
  assert.match(css, /\.office-ov \.lower3 \{[^}]*top: 68px;[^}]*background: var\(--panel\)/);
  assert.match(css, /\.office-ov \.lower3 \.l3-t \{ color: var\(--text\); \}/);
  assert.match(css, /\.office-ov:has\(\.lower3:not\(\[hidden\]\)\) \.phint \{ top: 158px; \}/);
  assert.match(css, /html\[data-hemat="1"\] \.office-ov \.lower3 \{ background: var\(--panel\); \}/, 'mode hemat tidak menimpa latar kartu');
});

test('peramban nyata: teks papan tidak mirror dari depan dan belakang, bingkai tanpa casing, kartu terbaca dan tidak bertumpuk', { skip: !cariChrome() && 'Chrome tidak ada', timeout: 420000 }, async () => {
  const keluar = await new Promise((res) => { const p = spawn(process.execPath, ['scripts/uji-papan-layar.mjs', '4698'], { cwd: ROOT, env: { ...process.env, UJI_GPU: process.env.UJI_GPU ?? '1' } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('close', (code) => res({ code, o })); });
  assert.equal(keluar.code, 0, keluar.o.split('\n').filter((l) => /GAGAL|GALAT/.test(l)).join('\n'));
  assert.match(keluar.o, /semua lolos/);
});
