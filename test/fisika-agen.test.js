// Fisika/tabrakan kasar agen Kantor 3D: kontrak kode (murah, tanpa raycast per bingkai, tanpa alokasi per langkah, titik berdiri tidak jatuh di perabot) + pengukuran peramban nyata
// (scripts/uji-fisika-regresi.mjs: duduk, titik kunjungan semua agen, berjalan/berdiri dengan ambien dipaksa, biaya CPU). Peramban dilewati bila Chrome tidak ada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cariChrome } from '../scripts/lib/chrome-cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const o3d = fs.readFileSync(path.join(ROOT, 'public/js/office3d.js'), 'utf8');
const potong = (mulai, akhir) => { const a = o3d.indexOf(mulai), b = o3d.indexOf(akhir, a + 1); assert.ok(a > 0 && b > a, mulai); return o3d.slice(a, b); };

test('navigasi kasar: hash spasial footprint + A* sekali per waypoint terhalang; agen jauh/tidur tidak dihitung', () => {
  assert.match(o3d, /const NAV_R = 0\.27, NAV_C = 3, NAV_BEBAS = 0.55;/);
  assert.match(o3d, /function navBlok\(x, z\)[\s\S]*?navH\.get\(navKey/);
  assert.match(o3d, /if \(a\.navT !== a\.path\[0\] \|\| \(a\.navLewat && a\.lod < 3\)\) \{ a\.navT = a\.path\[0\]; a\.navLewat = false; navPerbaiki\(a\); \}/, 'dicek sekali saat waypoint baru dimulai');
  assert.match(o3d, /if \(a\.lod >= 3\) \{ a\.navLewat = true; return; \}/, 'lod >= 3 dilewati, dicek lagi begitu terlihat');
  assert.match(o3d, /world\.clear\(\); rooms\.clear\(\); avatars\.clear\(\); pickables\.length = 0; claimed\.clear\(\); solids\.length = 0; navH = null;/, 'hash dibuang saat dunia dibangun ulang');
  const step = potong('tmp.normalize(); steer(a, tmp); const ox', 'if (decks.length) a.g.position.y = elev');
  assert.doesNotMatch(step, /\bnew \b|\.map\(|\.filter\(|\[\.\.\./, 'langkah per bingkai tanpa alokasi');
  assert.doesNotMatch(step, /Raycaster|raycast|intersectObject/, 'tanpa raycast per bingkai');
  assert.match(step, /navBlok\(a\.g\.position\.x, a\.g\.position\.z\) && !navBlok\(ox, oz\)/, 'geser di tepi hanya bila dorongan menyeret masuk');
  assert.match(step, /\(a\.navMacet \|\| 0\) < 2\.5/, 'tidak pernah macet selamanya');
});

test('titik berdiri (kunjungan, mengikuti, bangkit dari kursi) digeser dari footprint perabot', () => {
  assert.match(o3d, /const p = navLepas\(b\.desk\.seat\.clone\(\)\.add\(new THREE\.Vector3\(0\.85, 0, 0\)\)\);/);
  assert.match(o3d, /const goal = navLepas\(t\.g\.position\.clone\(\)\.addScaledVector\(fwd, -1\.6\)\.add\(side\)\);/);
  assert.match(o3d, /a\.g\.position\.z \+= Math\.cos\(sp\.face\) \* 0\.7; navLepas\(a\.g\.position\);/);
  assert.match(o3d, /function navLepas\(v\)/);
});

test('peramban nyata: tidak ada agen duduk/berdiri/berjalan (terlihat) yang menembus perabot melebihi toleransi; biaya CPU kecil', { skip: !cariChrome() && 'Chrome tidak ada', timeout: 600000 }, async () => {
  const keluar = await new Promise((res) => { const p = spawn(process.execPath, ['scripts/uji-fisika-regresi.mjs', '4710', '90'], { cwd: ROOT, env: { ...process.env, UJI_GPU: process.env.UJI_GPU ?? '1' } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('close', (code) => res({ code, o })); });
  assert.equal(keluar.code, 0, keluar.o.split('\n').filter((l) => /GAGAL|GALAT|sisa:/.test(l)).join('\n'));
  assert.match(keluar.o, /semua lolos/);
});
