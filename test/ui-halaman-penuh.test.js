// Penjaga statis: pop-up singkat memudar, petunjuk 9 detik, pemicu mode kursor, perbesar halaman, slot Pesan, Hasil Saya dua panel.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const baca = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('pop-up singkat memudar (toast sekitar 3 detik), petunjuk tombol 9 detik, pemicu mode kursor terpasang dan terdokumentasi', () => {
  const v = baca('public/js/views.js');
  assert.match(v, /2800\);   \/\/ ±3 detik, lalu hilang halus/);
  assert.match(v, /sig === this\._phSig\) return;/, 'petunjuk objek tidak muncul lagi bila keadaan sama');
  assert.match(v, /petunjukOtomatis\(9000\)/); assert.match(v, /langkahMK\(state\(\), acara\)/);
  assert.match(v, /<kbd data-kx="mode">Spasi<\/kbd>Ganti kamera: dekat ⇄ orang pertama/); assert.match(v, /<kbd data-kx="ngobrol">Enter<\/kbd>Ngobrol \/ ketik \(kursor bebas\)/);
});

test('kartu Petunjuk (H) sesuai aturan final dan pemetaan; tidak ada teks lama', async () => {
  const v = baca('public/js/views.js'), TP = await import('../public/js/tombol-peta.js'), { petunjukSatuBaris } = await import('../public/js/mode-kursor.js');
  const kartu = v.slice(v.indexOf('id="phud"'), v.indexOf('</div></div>', v.indexOf('id="phud"')));
  for (const lama of ['Kursor bebas ⇄ kunci', 'Ngobrol (Esc kembali)', '<kbd>Esc</kbd>Keluar<', 'keluar mode jalan']) assert.ok(!kartu.includes(lama) && !v.includes(lama), 'teks lama hilang: ' + lama);
  // tiap tombol di kartu = bawaan pemetaan (data-kx → nama tombol bawaan)
  const bawaan = { mode: TP.namaTombol(TP.kodeAksi({}, 'mode')), ngobrol: TP.namaTombol(TP.kodeAksi({}, 'ngobrol')), kamerabebas: TP.namaTombol(TP.kodeAksi({}, 'kamerabebas')), kerja: 'T', lompat: 'X' };
  for (const [kx, nama] of Object.entries(bawaan)) { const m = new RegExp('<kbd data-kx="' + kx + '">([^<]+)</kbd>').exec(kartu); assert.ok(m, 'kartu memuat ' + kx); assert.equal(m[1], nama, 'tombol ' + kx + ' di kartu = pemetaan'); }
  assert.equal(TP.kodeAksi({}, 'kamerabebas'), 'KeyF', 'kamera bebas = F');
  const o = baca('public/js/office3d.js'); assert.ok(o.includes("['play', 'KeyF', 'KeyT', 'Beri tugas']"), 'Beri tugas pindah ke T (F dipakai kamera bebas)');
  assert.match(kartu, /Ganti kamera/); assert.match(kartu, /Esc<\/kbd>Kembali ke mode karakter/); assert.match(kartu, /Kamera bebas/);
  assert.match(petunjukSatuBaris('karakter'), /Spasi: ganti kamera/); assert.match(petunjukSatuBaris('kursor'), /Esc: kembali ke karakter/);
});

test('berkomunikasi dari mode karakter: otomatis orang pertama menghadap agen, kembali setelah selesai atau Esc', () => {
  const v = baca('public/js/views.js');
  assert.ok(v.includes("office.setCamMode('fp'); fpv = true;") && v.includes('OfficeView._camAuto = office.camMode?.()'), 'kontak/mention agen di mode karakter → orang pertama, mode lama diingat');
  assert.ok(v.includes('OfficeView.pulihKamera?.()') && v.includes("if (acara === 'esc') { this.akhiriFollow(); this.pulihKamera(); }"), 'selesai atau Esc memulihkan kamera sebelumnya');
  assert.ok(v.includes('if (office?.isPlayer?.() && ids.length && !fpv)'), 'hanya bila sedang di mode karakter');
  assert.ok(v.includes("TP.cocok(this.kx(), 'kamerabebas', e.code)") && v.includes('office.exitPlayer(); this.playerUI(false);'), 'F = kamera bebas (keluar mode karakter), satu-satunya selain tombol KELUAR');
});

test('perbesar halaman: tombol di kepala panel, ingatan per halaman (try/catch), kamera tidak digeser saat penuh; slot Pesan siap', () => {
  const v = baca('public/js/views.js'); const a = baca('public/js/app.js');
  assert.match(v, /id="lpfs"/); assert.match(v, /ui-penuh-' \+ this\.leftId/); assert.match(v, /const geser = buka && !penuh && \(!this\.dockBawaan \|\| this\.obrolanBuka \|\| this\.sedangNgobrol\) && innerWidth > 900/);
  assert.match(a, /const LEFT = \['dashboard', 'pesan', 'tasks', 'brain', 'team', 'settings'\]/);
});

test('Hasil Saya: dua panel (daftar kompak kiri, isi hasil kanan) bila panel lebar; satu kolom bila sempit; pilih banyak tetap ada', () => {
  const h = baca('public/js/hasil-view.js'); const c = baca('public/css/office-layout.css');
  assert.match(h, /id="hdetail"/); assert.match(h, /this\.lebar = this\.root\.clientWidth >= 640/); assert.match(h, /ResizeObserver/);
  assert.match(c, /\.page\.hasil\.dua \{ display: grid !important; grid-template-columns: minmax\(300px, 2fr\) minmax\(0, 3fr\)/);
  assert.match(h, /id="hpilih"/); assert.match(h, /data-m="hapus"/);
});

test('muat langsung lewat #hash: pergeseran kamera dihitung ulang begitu Kantor 3D siap; sinyal fokus-kontak memakai pusat pandangan ruang kanan', () => {
  const v = baca('public/js/views.js');
  assert.match(v, /if \(!office\) return;   \/\/ Kantor 3D belum siap/); assert.match(v, /office\.setVisible\(true\); OfficeView\.syncInset\?\.\(\);/);
  assert.match(v, /raiverse:fokus-kontak/); assert.match(v, /sisi === 'kanan' \|\| ids\.length\) OfficeView\.syncInset/);
});

test('mode sinema: navigasi, bilah bawah, toast ikut disembunyikan lewat keadaan intro yang sama, dan kembali sesudahnya; tidak menyentuh Lewati/Esc', () => {
  const v = baca('public/js/views.js'); const c = baca('public/css/office-layout.css');
  assert.match(v, /ov\.classList\.toggle\('intro', on\); document\.body\.classList\.toggle\('sinema', on\)/);
  assert.match(v, /document\.body\.classList\.remove\('sinema'\)/, 'dibersihkan saat meninggalkan Kantor');
  assert.match(c, /body\.sinema \.sidebar, body\.sinema \.bottomnav, body\.sinema \.topbar, body\.sinema #toasts[^{]*\{ opacity: 0 !important; pointer-events: none !important; \}/);
  assert.doesNotMatch(c, /body\.sinema[^{]*(keydown|Escape|lewati)/i);
});
