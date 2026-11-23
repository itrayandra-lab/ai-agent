// PAGAR REGRESI: satu kontrak per perilaku kunci. Gunanya: memperbaiki fitur A yang merusak B/C/D langsung terdeteksi.
// Tiap kontrak (1) memeriksa invarian lintas-modul secara langsung, dan (2) memastikan tes penjaga spesifiknya tidak diam-diam hilang/diganti nama.
// Aturan batas modul: docs/FUNDAMENTAL/konsolidasi/ATURAN-MODUL.md
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const baca = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const hitung = (teks, re) => (teks.match(re) || []).length;
// penjaga: berkas tes dan potongan judul tes yang menjaga perilaku itu harus tetap ada
const penjaga = (berkas, ...judul) => { const t = baca('test/' + berkas); for (const j of judul) assert.ok(t.includes(j), `tes penjaga hilang di ${berkas}: "${j}"`); };

const views = baca('public/js/views.js'); const obrolan = baca('public/js/obrolan-view.js'); const pesan = baca('public/js/pesan-view.js');
const office = baca('public/js/office3d.js'); const idx = baca('server/index.js'); const css = baca('public/css/office-layout.css');

test('1 routing: semua pintu pesan masuk ke satu mesin (pemandu.turn -> chat-engine), tanpa jalur kembar', () => {
  assert.match(baca('server/pemandu.js'), /export const turn = \(args\) => \(front && !args\._inner \? front\(args\) : innerTurn\(args\)\)/);
  assert.match(baca('server/chat-engine.js'), /setFront\(/);
  assert.match(baca('server/channels/core.js'), /turnImpl\(/, 'Telegram/Discord lewat turn yang sama');
  assert.match(idx, /fokus: b\.fokus \|\| undefined/, '/api/orchestrate meneruskan fokus 3D');
  penjaga('penerima-chat.test.js', 'semua jalur memakai logika yang sama', 'tujuan eksplisit', 'fokus Kantor 3D jadi penerima bawaan');
  penjaga('konsolidasi.test.js', 'satu pintu');
});

test('2 komposer: satu komponen bersama (komposer-core); tidak ada komposer kedua untuk Obrolan', () => {
  assert.match(obrolan, /buatKomposer/); assert.match(obrolan, /id="pmIn"/);
  assert.equal(hitung(views + obrolan, /id="pmIn"/g), 1, 'tepat satu kolom ketik Obrolan');
  assert.doesNotMatch(views, /id="odin"|id="odtext"/, 'komposer lama di dock tidak boleh kembali');
  penjaga('komposer-core.test.js', 'izin tiga kata');
  penjaga('ui-obrolan-sederhana.test.js', 'satu pemilih penerima');
});

test('3 popup tunggal: satu pengatur popup, maksimum satu terbuka; Esc dan klik luar menutup', () => {
  assert.equal(hitung(views, /buatPengatur\(/g), 1, 'hanya satu pengatur popup di views.js');
  assert.match(views, /buatPengatur\(ov, \{ maks: \(\) => 1 \}\)/);
  assert.match(views, /e\.key === 'Escape' && \[\.\.\.pn\.daftar\.values\(\)\]\.some/);
  penjaga('ui-popup-kamera.test.js', 'popup: satu manajer, maksimum SATU terbuka');
});

test('4 panel kiri: Obrolan = dock kecil, halaman lain = panel besar; perbesar kembali; satu panel pada satu waktu', () => {
  assert.match(views, /id="lpage"/); assert.match(views, /id="odock"/);
  assert.equal(hitung(views, /id="lpage"/g), 1, 'satu panel halaman'); assert.equal(hitung(views, /id="odock"/g), 1, 'satu dock obrolan');
  penjaga('ui-dock-utas.test.js', 'mode: Obrolan memakai kelas lp-ob/lp-dock');
  penjaga('ui-halaman-penuh.test.js', 'perbesar halaman');
  penjaga('ui-tata-letak.test.js');
});

test('5 kamera geser: pergeseran dihitung dari lebar panel sebenarnya; konstanta kamera 3D tidak berubah', () => {
  assert.match(views, /const geser = buka && !penuh && \(!this\.dockBawaan \|\| this\.obrolanBuka \|\| this\.sedangNgobrol\) && innerWidth > 900 \? Math\.round\(pl \+ lw\) : 0/);
  assert.match(views, /width:var\(--lw\)/);
  assert.match(office, /PLAY_FOV\s*=\s*38/, 'FOV mode karakter tetap 38 (aturan V4.2)');
  penjaga('ui-popup-kamera.test.js', 'kamera: pergeseran dihitung dari lebar panel sebenarnya');
  penjaga('ui-halaman-penuh.test.js', 'muat langsung lewat #hash');
});

test('6 suara: balasan chat diumumkan sekali lewat raiverse:balasan dan dibacakan oleh tts; giliran bicara tidak tumpang tindih', () => {
  assert.match(baca('public/js/tts.js'), /addEventListener\('raiverse:balasan'/);
  assert.match(obrolan, /raiverse:balasan/);
  penjaga('tts.test.js', 'giliran: Owner mengetik lalu 3 balasan datang', 'giliran: agen sedang bicara lalu Owner mengetik', 'teks yang sampai ke suara 3D sama dengan pesan asli');
  penjaga('penerima-chat.test.js', 'suara: tiap balasan chat yang selesai diumumkan sekali');
});

test('7 mode sinema: satu keadaan intro menyembunyikan UI; tidak menyentuh Lewati/Esc', () => {
  assert.match(views, /document\.body\.classList\.toggle\('sinema', on\)/);
  assert.match(views, /ov\.classList\.contains\('intro'\) !== on/);
  penjaga('ui-halaman-penuh.test.js', 'mode sinema: navigasi, bilah bawah');
  penjaga('ui-dock-utas.test.js', 'mode sinema dan suara');
});

test('8 Pesan: layar terdaftar, memakai komponen Obrolan yang sama, #admin-chat mengalihkan, API kontak terdaftar', () => {
  assert.match(pesan, /ChatView|obrolan-view|buatKomposer/, 'Pesan memakai komponen Obrolan, bukan komposer sendiri');
  assert.match(idx, /chatKontak\.routes/);
  assert.match(views + baca('public/js/core.js') + baca('public/js/app.js'), /admin-chat/);
  penjaga('pesan-kontak.test.js', 'rute terdaftar dan tampilan Pesan memakai komponen Obrolan yang sama', 'hak akses: pengguna lain tidak melihat');
});

test('9 pagar CSS: tidak ada penanda versi lapisan, !important tidak membengkak, urutan lapis CSS app < glass < identity tetap', () => {
  assert.equal(hitung(css, /\/\*[^*]*\bv\d+\b[^*]*\*\//g), 0, 'office-layout.css tanpa lapis v4..v12');
  assert.ok(hitung(css, /!important/g) <= 60, '!important office-layout.css tidak boleh bertambah dari 56 (batas 60)');
  const html = baca('public/index.html'); const links = [...html.matchAll(/<link[^>]*href="([^"]+\.css)/g)].map((m) => m[1]);
  const at = (n) => links.findIndex((l) => l.endsWith(n));
  assert.ok(at('identity.css') > at('glass.css') && at('glass.css') > at('app.css'), 'urutan lapis: app < glass < identity');
});

test('10 satu komposer di semua keadaan, dan target (penerima) bertahan saat komposer difokus/diklik/diketik', () => {
  assert.doesNotMatch(views, /id="goalq"|class="cmdbar"|dockSend\(/, 'tidak ada komposer kedua (dock lama) di Kantor 3D');
  assert.equal(hitung(views + obrolan, /id="pmIn"/g), 1, 'tepat satu kolom ketik di seluruh antarmuka');
  assert.match(baca('public/js/app.js'), /office\.setLeft\(next === 'office' \? 'dashboard' : next, next === 'office'\)/, 'dock tertutup/mode karakter/mode bebas semuanya memakai komponen Obrolan');
  assert.match(views, /bagiTarget\(id\);/, 'E/bicara membagikan target ke komponen Obrolan lewat satu sumber');
  penjaga('komposer-satu.test.js', 'E dengan Aldi, lalu fokus, klik, ketik, kirim: tetap Aldi', 'pilihan eksplisit pengguna mengalahkan fokus');
});

test('11 kamera dan percakapan: fokus di depan wajah, agen yang diajak muncul di depan Owner dan kembali ke meja, framing menyesuaikan jumlah; satu balasan = satu jawaban', () => {
  assert.match(office, /function frameFront\(list,/); assert.match(office, /frameFront\(\[a\]\);/, 'focus() memakai kamera depan wajah');
  assert.match(office, /function converse\(ids, meId = 'owner'\)/); assert.match(office, /a\.tele = \{ t0: performance\.now\(\), phase: 'out', land, drop: 0, [^}]*diam: true \}/, 'agen muncul di depan Owner lewat dissolve (teleport yang sudah ada), tanpa pop mendadak');
  assert.match(office, /const HEAD_K = 0\.64/, 'kamera ke tinggi kepala, bukan kaki'); assert.match(office, /followPrev/, 'kamera hanya mengikuti gerak agen, tidak memaku target ke kakinya');
  assert.match(office, /function endConverse\(\)/); assert.match(office, /for \(const id of ids\) endTalk\(id\);/, 'selesai: agen kembali ke meja lewat jalur yang sudah ada');
  assert.match(office, /\(list\.length - 1\) \* 1.5/, 'jarak kamera bertambah menurut jumlah agen');
  assert.match(views, /office\?\.converse\?\.\(ids, S\.me\)/); assert.match(views, /OfficeView\.sedangNgobrol/);
  assert.match(views, /\(!this\.dockBawaan \|\| this\.obrolanBuka \|\| this\.sedangNgobrol\)/, 'panel chat di kiri, kamera digeser agar agen di kanan tidak tertutup');
  penjaga('chat-persona.test.js', 'balasan ganda', 'persona: awalan nama sendiri dibuang', 'akar di mesin');
});

test('12 dock Obrolan = bahasa visual Pesan: satu sumber gaya gelembung (.page.ob), nama pengirim terlihat, latar bawaan Kaca, aksi sekunder dalam satu menu, hemat tanpa blur', () => {
  assert.match(css, /\.page\.ob \.pm-row\.guide \.pm-bubble\.guide \{ background: var\(--gb-agen\)/); assert.match(css, /\.page\.ob \.pm-row\.me \.pm-bubble\.me \{ background: var\(--gb-me\)/);
  assert.doesNotMatch(css, /lp-dock \.ob-kepala[^{]*\{ display: none/, 'nama dan avatar pengirim tidak lagi disembunyikan di dock');
  assert.match(views, /localStorage\.getItem\('ui-latar-utas'\) \|\| 'solid'/);
  assert.match(views, /<details class="lainnya od-menu">/, 'baru, sumber, latar, perbesar, riwayat dalam satu menu kecil');
  const hemat = baca('public/css/hemat.css'); assert.match(hemat, /html\[data-hemat="1"\] \* \{|html\[data-hemat="1"\] \*, /, 'mode Hemat mematikan semua blur');
  assert.match(css, /\.lpage\.lp-dock \{ flex: 0 1 auto; width: min\(var\(--lw\), 100%\); max-height: 100%;/, 'dock = panel halaman lain: lebar (--lw), tinggi maksimal, latar kaca, radius, bayangan diwarisi');
  assert.doesNotMatch(css, /office-ov\.lp-ob \{ --lw: 540px/, 'tanpa lebar sendiri');
  assert.match(css, /\.ob-kontrol > \* \{ box-sizing: border-box; height: 26px;/, 'baris kontrol: semua pil setinggi 26 px dan sejajar');
  assert.match(baca('scripts/uji-tata-letak-kantor.mjs'), /lebar dock Obrolan \(.*berbeda dari panel halaman lain/, 'tes tata letak membandingkan ukuran dock dengan panel halaman lain di 5 ukuran layar');
  assert.match(baca('public/js/obrolan-view.js'), /class="ob-kepala">\$\{avatar\(r\.speaker\)\}<b class="ob-nama">\$\{esc\(r\.speaker\?\.nama \|\| 'aray'\)\}<\/b><\/div><p>/, 'balasan non-chat juga memuat avatar dan nama pengirim');
});
