// Logika keadaan mode karakter <-> mode kursor (tanpa pointer lock asli).
import test from 'node:test';
import assert from 'node:assert/strict';
import { langkah, petunjukSatuBaris, PEMICU } from '../public/js/mode-kursor.js';

test('Tab bolak-balik antara karakter dan kursor tanpa Esc', () => {
  let r = langkah('karakter', 'tab'); assert.deepEqual(r, { state: 'kursor', aksi: 'lepas' });
  r = langkah(r.state, 'tab'); assert.deepEqual(r, { state: 'karakter', aksi: 'kunci' });
});

test('Enter atau "/" membuka komposer; Esc dari komposer kembali ke karakter tanpa keluar kantor', () => {
  for (const e of ['enter', 'slash']) { const r = langkah('karakter', e); assert.deepEqual(r, { state: 'mengetik', aksi: 'fokusKomposer' }); assert.deepEqual(langkah('kursor', e), { state: 'mengetik', aksi: 'fokusKomposer' }); }
  assert.deepEqual(langkah('mengetik', 'enter'), { state: 'mengetik', aksi: null }, 'Enter saat mengetik tidak berbuat apa-apa (dikirim oleh komposer)');
  const r = langkah('mengetik', 'esc'); assert.deepEqual(r, { state: 'karakter', aksi: 'blurKomposer' }); assert.notEqual(r.aksi, 'keluar');
  assert.deepEqual(langkah('mengetik', 'tab'), { state: 'karakter', aksi: 'blurKomposer' });
});

test('Esc dari kursor bebas atau komposer kembali ke mode karakter (kunci lagi), tidak pernah keluar ke kamera bebas; klik di area kosong mengunci lagi', () => {
  assert.deepEqual(langkah('karakter', 'esc'), { state: 'karakter', aksi: null }, 'terkunci: peramban yang melepas, halaman tidak menerima Esc');
  assert.deepEqual(langkah('kursor', 'esc'), { state: 'karakter', aksi: 'kunci' });
  for (const st of ['karakter', 'kursor', 'mengetik']) assert.notEqual(langkah(st, 'esc').aksi, 'keluar', 'Esc tidak keluar dari mode karakter');
  assert.deepEqual(langkah('kursor', 'klik-kosong'), { state: 'karakter', aksi: 'kunci' });
  assert.deepEqual(langkah('mengetik', 'klik-kosong'), { state: 'mengetik', aksi: null }, 'klik saat mengetik tidak mencuri fokus');
});

test('kursor dilepas peramban: mode kursor, kecuali sedang mengetik; masukan aneh jatuh ke karakter', () => {
  assert.deepEqual(langkah('karakter', 'kunci-hilang'), { state: 'kursor', aksi: null });
  assert.deepEqual(langkah('mengetik', 'kunci-hilang'), { state: 'mengetik', aksi: null });
  assert.deepEqual(langkah(undefined, 'tab'), { state: 'kursor', aksi: 'lepas' });
  assert.deepEqual(langkah('x', 'acara-aneh'), { state: 'karakter', aksi: null });
});

test('pemicu tidak bentrok dengan tombol gerak dan pintasan karakter; petunjuk satu baris menyebut pemicunya', () => {
  const dipakai = new Set(['W', 'A', 'S', 'D', 'E', 'F', 'V', 'G', 'M', 'H', 'P', 'Q', 'R', 'Spasi', 'Shift', 'Space']);
  for (const k of [PEMICU.tab, ...PEMICU.ngetik, PEMICU.kembali]) assert.ok(!dipakai.has(k.toUpperCase()) && !dipakai.has(k), `pemicu ${k} tidak bentrok`);
  // Spasi kini pemicu utama (bisa diatur); Tab tetap cadangan di logika (lihat test/tombol-peta.test.js)
  assert.match(petunjukSatuBaris('karakter'), /Spasi: ganti kamera/); assert.match(petunjukSatuBaris('karakter'), /Enter/);
  assert.match(petunjukSatuBaris('kursor'), /Esc: kembali ke karakter/); assert.match(petunjukSatuBaris('mengetik'), /Esc/);
});

test('Spasi di luar kolom ketik memutar kamera karakter (close-up, orang pertama, close-up); tidak keluar; di kolom ketik hanya mengetik', async () => {
  const fs = await import('node:fs'); const v = fs.readFileSync(new URL('../public/js/views.js', import.meta.url), 'utf8');
  const blok = v.slice(v.indexOf('this._mk = (e) => {'), v.indexOf("document.addEventListener('keydown', this._mk, true)"));
  assert.ok(blok.includes("TP.cocok(this.kx(), 'mode', e.code)"), 'tombol mode (Spasi) dipetakan lewat pemetaan yang bisa diubah');
  assert.ok(blok.includes('|| mengetik || !office) return;'), 'di kolom ketik: tidak ada aksi (hanya mengetik spasi)');
  assert.ok(blok.includes('if (!main) {') && blok.includes('this.togglePlayer(); }'), 'Spasi 1 masuk mode karakter (close-up)');
  assert.ok(blok.includes("else aksi(langkahMK(state(), 'ganti').aksi);"), 'Spasi berikutnya memutar kamera lewat mesin keadaan');
  assert.ok(!blok.slice(0, blok.indexOf('if (!office.isPlayer')).includes('exitPointerLock'), 'Spasi tidak lagi melepas kursor / keluar');
  assert.ok(v.includes("x === 'putarKamera'") && v.includes('office?.cycleCam?.()'), 'aksi putarKamera memanggil cycleCam di Kantor 3D');
  const o = fs.readFileSync(new URL('../public/js/office3d.js', import.meta.url), 'utf8');
  assert.ok(o.includes("const cycleCam = () => (player ? setCamMode(player.fp ? 'dekat' : 'fp') : null);"), 'siklus: dekat -> orang pertama -> dekat');
  assert.ok(!o.includes("if (e.code === 'Escape') exitPlayer();"), 'Esc tidak lagi memanggil exitPlayer (kamera melayang hanya lewat tombol KELUAR)');
  assert.ok(blok.includes("e.key === 'Escape' && state() === 'kursor'"), 'Esc dari kursor bebas (setelah Enter) kembali ke karakter');
});

test('orang pertama: agen tidak teleportasi, kamera menoleh ke agen; close-up tetap memakai teleportasi', async () => {
  const fs = await import('node:fs'); const o = fs.readFileSync(new URL('../public/js/office3d.js', import.meta.url), 'utf8');
  const conv = o.slice(o.indexOf('function converse('), o.indexOf('function endConverse'));
  const fpBlok = conv.slice(conv.indexOf('if (fpMode) {'), conv.indexOf('const yaw = player ? player.yaw'));
  assert.ok(fpBlok.length > 50 && !fpBlok.includes('a.tele =') && !fpBlok.includes('animateTo'), 'cabang orang pertama untuk agen dekat: tanpa teleportasi dan tanpa kamera animasi');
  assert.ok(conv.includes('FP_JARAK = 9') && conv.includes('if (fpMode) return true;'), 'agen jauh didatangkan, kamera orang pertama tidak dibingkai ulang');
  assert.ok(conv.includes('a.tele = {') && conv.includes('diam: true'), 'close-up: teleportasi dissolve yang ada dipertahankan');
  assert.ok(o.includes('fpIkuti(dt, p, eyeH);') && o.includes('function fpIkuti(') && o.includes('Math.atan2(dx, dz)'), 'kamera orang pertama menoleh ke kepala agen selama percakapan');
  const v = fs.readFileSync(new URL('../public/js/views.js', import.meta.url), 'utf8');
  assert.ok(v.includes('fokusKontakMK(!!office?.isPlayer?.() && !fpv)'), 'klik kontak di orang pertama tidak mengeluarkan karakter');
});
