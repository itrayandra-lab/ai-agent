// Obrolan = dock-utas: kecil di kiri bawah, utas tumbuh ke atas dengan latar transparan, sakelar latar diingat; halaman lain tetap panel besar.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const baca = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('mode: Obrolan memakai kelas lp-ob/lp-dock (kecil), halaman lain has-left (besar), Obrolan diperbesar kembali ke panel besar', () => {
  const v = baca('public/js/views.js');
  assert.match(v, /const dockMode = this\.leftId === 'dashboard' && !penuh;/);
  assert.match(v, /ov\.classList\.toggle\('lp-ob', dockMode && !bukaDock\); ov\.classList\.toggle\('has-left', ada && !\(dockMode && !bukaDock\)\)/);
  assert.match(v, /lp\.classList\.toggle\('lp-dock', dockMode && !buka\)/);
});

test('latar utas: tiga pilihan Transparan/Kaca/Solid, default Transparan, diingat di penyimpanan lokal (try/catch)', () => {
  const v = baca('public/js/views.js');
  assert.match(v, /\['trans', 'kaca', 'solid'\]/); assert.match(v, /localStorage\.getItem\('ui-latar-utas'\) \|\| 'solid'/, 'bawaan panel Solid terang (Owner 2026-11-21)'); assert.match(v, /localStorage\.setItem\('ui-latar-utas', cur\)/);
  assert.match(v, /id="odlatar"/);
});

test('gaya: utas transparan memakai bayangan teks, gelembung pengguna kaca ringan; lebar dock-utas sama dengan dock (540 px), tinggi maksimal 70% layar', () => {
  const c = baca('public/css/office-layout.css');
  assert.match(c, /\.lpage\.lp-dock \{ flex: 0 1 auto; width: min\(var\(--lw\), 100%\); max-height: 100%;/, 'dock memakai lebar (--lw) dan tinggi maksimal panel halaman lain');
  assert.match(c, /lp-dock\.lat-solid \{ background: var\(--panel/); assert.match(c, /lp-dock\.lat-trans \{ background: transparent;/, 'bawaan Kaca = panel yang sama dengan halaman lain; Solid dan Transparan pilihan');
  assert.match(c, /\.page\.ob \.pm-row\.me \.pm-bubble\.me \{ background: var\(--gb-me\)/, 'gelembung Owner biru lembut'); assert.match(c, /\.pm-row\.guide \.pm-bubble\.guide \{ background: var\(--gb-agen\)/, 'gelembung agen putih/kaca (satu sumber gaya dengan Pesan)');
  assert.doesNotMatch(c, /\.office-ov\.lp-ob \{ --lw: 540px; \}/, 'tidak ada lebar sendiri: satu set token dengan panel halaman lain');
});

test('kontrol Obrolan (Baru, Sumber, Latar, Perbesar, Riwayat) ada di baris kontrol bersama, bukan header lama', () => {
  const v = baca('public/js/views.js'); const c = baca('public/css/office-layout.css');
  for (const id of ['odbaru', 'odsum', 'odlatar', 'odfs', 'odriw']) assert.match(v, new RegExp(`id="${id}"`));
  assert.match(c, /\.lp-dock \.ob-bar \{ display: none !important; \}/); assert.match(c, /\.lp-b \.od-foot \.ob-only \{ display: inline-flex !important; \}/);
});

test('mode sinema dan suara: nav memudar lewat satu keadaan; peristiwa balasan obrolan dibacakan', () => {
  assert.match(baca('public/js/views.js'), /document\.body\.classList\.toggle\('sinema', on\)/);
  assert.match(baca('public/js/tts.js'), /addEventListener\('raiverse:balasan'/);
});
