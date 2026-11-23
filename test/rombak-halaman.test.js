// Rombak visual halaman satu per satu: tiap bagian menjaga perilaku yang diubah pada halaman itu (markup dan logika, tanpa peramban).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const baca = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('Umum: koordinator tampil sebagai "Aray" (data lama "Aria" dirapikan di layar) dan KPI kanan bawah punya arti jelas', () => {
  const c = baca('public/js/core.js'); const v = baca('public/js/views.js');
  assert.match(c, /const rapikanNama = /); assert.match(c, /\(S\.data\.employees \|\| \[\]\)\.forEach\(rapikanNama\)/); assert.match(c, /if \(msg\.coll === 'employees'\) rapikanNama\(msg\.item\)/);
  assert.match(v, /AI sedang bekerja/); assert.match(v, /<i>AI siaga<\/i>/, 'nol AI = "AI siaga", bukan angka 0 yang membingungkan');
  assert.match(v, /\$\{wk \? \`<b>\$\{wk\}<\/b><i>AI<\/i>\`/, 'ada yang bekerja: angka + AI (arti lengkap di keterangan)');
});

test('Hasil Saya: saring cepat (Semua/Perlu kamu/Sedang jalan/Selesai), Salin, Unduh, Simpan ke Catatan, Ulangi, pilih banyak, teks bersih', () => {
  const h = baca('public/js/hasil-view.js'); const c = baca('public/css/office-layout.css');
  assert.match(h, /id="hfil"/); assert.match(h, /\['perlu', 'Perlu kamu'/); assert.match(h, /\['jalan', 'Sedang jalan'/); assert.match(h, /\['selesai', 'Selesai'/);
  assert.match(h, /filter\(\(g\) => this\.f\.g === 'semua' \|\| this\.f\.g === g\)/, 'chip menyaring kelompok');
  assert.match(h, /data-salin=/); assert.match(h, /data-unduhteks=/); assert.match(h, /Simpan ke Catatan/); assert.match(h, /data-ulang=/); assert.match(h, /id="hpilih"/);
  assert.match(h, /replace\(\/\\\*\\\*\|__\|`\/g, ''\)/, 'tanda markdown mentah dibuang dari judul dan ringkasan');
  assert.match(c, /\.hasil-detail \.hasil-a \{ position: sticky; bottom: 0;/, 'bilah aksi detail selalu terlihat');
  assert.match(c, /grid-template-rows: auto auto auto auto 1fr/);
});

test('Pengaturan: menu samping + kartu di kolom kanan (aturan kuat melawan aturan lama), kartu Tombol dan karakter dengan jalan pintas', () => {
  const p = baca('public/js/pengaturan-view.js'); const c = baca('public/css/office-layout.css'); const v = baca('public/js/views.js');
  assert.match(c, /\.lp-b \.page\.pengaturan > section \{ grid-column: 2;/); assert.match(c, /\.lp-b \.page\.pengaturan > \.set-nav \{ grid-column: 1;/);
  assert.match(p, /id="sTombol"/); assert.match(p, /id="sTombolBtn"/); assert.match(p, /bukaEditorKarakter\(\)/, 'Ubah karakter membuka editor robot (bukan halaman yang tidak ada)');
  for (const id of ['sTamp', 'sAkun', 'sRuang', 'sChat', 'sMemori', 'sData', 'sSamb']) assert.match(p, new RegExp(`id="${id}"`), `kartu ${id} tetap ada`);
  assert.match(v, /raiverse:buka-atur-tombol/); assert.match(v, /#ohelp \[data-hp="keys"\]/);
});

test('Tim Saya: kartu AI padat per divisi, saringan divisi/keadaan/pencarian, rincian di samping (tugas, riwayat, Beri pekerjaan, Ngobrol), aray paling atas', () => {
  const t = baca('public/js/tim-view.js'); const c = baca('public/css/office-layout.css');
  assert.match(t, /id="timDv"/); assert.match(t, /id="timFil"/); assert.match(t, /\['bekerja', 'Sedang bekerja'\]/); assert.match(t, /\['kendala', 'Ada kendala'\]/);
  assert.match(t, /sort\(\(a, b\) => \(b\.isMaster \? 1 : 0\) - \(a\.isMaster \? 1 : 0\)\)/, 'aray (koordinator) diurutkan paling atas');
  assert.match(t, /data-ngobrol=/); assert.match(t, /data-kasih=/); assert.match(t, /Sedang dikerjakan/); assert.match(t, /Riwayat terbaru/);
  assert.match(t, /\$\{semua\.length\} AI/, 'istilah awam: "AI", bukan "orang"');
  assert.doesNotMatch(t, /\borang<\/small>|\$\{semua\.length\} orang/);
  assert.match(c, /\.tim-isi\.ada-det \{ grid-template-columns: minmax\(0, 3fr\) minmax\(220px, 2fr\)/);
});

test('Catatan: pohon ramping tanpa judul terpotong, baris atas tidak meluap, panel lebar menampilkan tautan balik di sisi', () => {
  const c = baca('public/css/office-layout.css'); const v = baca('public/js/views.js');
  assert.match(c, /\.lp-b \.brain \.note-item \{ white-space: normal;/); assert.match(c, /@container lp \(min-width: 900px\) \{\s*:root\[data-theme\] \.lp-b \.brain \{ grid-template-columns: 190px minmax\(0, 1fr\) 240px;/);
  assert.match(c, /\.lp-b \.brain \.side-r \{ display: grid;/, 'tautan balik (side-r) tampil di panel lebar');
  assert.doesNotMatch(v, /disusun otomatis per Divisi\/Jenis/);
});

test('Pesan: filter membungkus; "AI" bukan "orang"; kontak koordinator tampil sebagai Aray (T-18)', () => {
  const p = baca('public/js/pesan-view.js'); const c = baca('public/css/office-layout.css');
  assert.match(p, /\['orang', 'AI'\]/); assert.match(p, /const rapikanKontak = /); assert.match(p, /\(d\.kontak \|\| \[\]\)\.map\(rapikanKontak\)/);
  assert.match(c, /:root\[data-theme\] \.psn-filter \{ flex-wrap: wrap; overflow: visible;/);
});

// ── Tes kontrak fungsi: pengungkapan bertahap tidak boleh menghilangkan fungsi. Tiap penanda di bawah adalah satu fungsi yang harus tetap ada di kode halaman.
const KONTRAK = {
  'public/js/pengaturan-view.js': ['id="sTamp"', 'id="sTombol"', 'id="sAkun"', 'id="sRuang"', 'id="sChat"', 'id="sMemori"', 'id="sData"', 'id="sSamb"', 'data-th="light"', 'data-th="dark"', 'id="sSuara"', 'id="sTes"', 'data-su=', 'id="sTombolBtn"', 'id="sKarBtn"'],
  'public/js/hasil-view.js': ['id="hq"', 'id="hbaru"', 'id="hpilih"', 'id="hfil"', 'data-salin=', 'data-unduhteks=', 'data-simpan=', 'data-ulang=', 'data-ubah=', 'data-pakai=', 'data-ya=', 'data-tidak=', 'data-lihat=', 'data-m="simpan"', 'data-m="hapus"'],
  'public/js/tim-view.js': ['id="timQ"', 'id="timDv"', 'id="timFil"', 'data-pilih=', 'data-kasih=', 'data-ngobrol=', 'data-tutup'],
  'public/js/pesan-view.js': ["['', 'Aktif']", "['orang', 'AI']", "['divisi', 'Divisi']", "['grup', 'Grup']", "['ruang', 'Ruang']", "['rapat', 'Rapat']", 'id="psnCari"', 'id="psnList"'],
  'public/js/views.js': ['id="borg"', 'id="bgraph"', 'id="bnew"', 'id="bq"'],
};
test('Kontrak fungsi: semua kontrol tiap halaman tetap ada setelah pengungkapan bertahap', () => {
  for (const [berkas, penanda] of Object.entries(KONTRAK)) { const s = baca(berkas); for (const p of penanda) assert.ok(s.includes(p), `${berkas} kehilangan fungsi: ${p}`); }
});

test('Pengungkapan bertahap: Pengaturan satu bagian per tab, aksi sekunder Hasil di menu Lainnya, filter Pesan dan menu Catatan terlipat, saringan Tim terlipat', () => {
  const p = baca('public/js/pengaturan-view.js'); const h = baca('public/js/hasil-view.js'); const m = baca('public/js/pesan-view.js'); const v = baca('public/js/views.js'); const t = baca('public/js/tim-view.js');
  assert.match(p, /const tampil = \(id\) =>/); assert.match(p, /s\.hidden = s\.querySelector\('h3'\)\?\.id !== id/); assert.match(p, /class="set-lanjut"/); assert.match(p, /S\.params\?\.bagian/);
  assert.match(h, /export function lipatAksi/); assert.match(h, /lipatAksi\(det\.querySelector\('\.hasil-a'\)\)/);
  assert.match(m, /filter\(\(x\) => x\.i < 3\)/); assert.match(m, /class="lainnya"/);
  assert.match(v, /<details class="lainnya"><summary aria-label="Menu catatan"/);
  assert.match(t, /<details class="tim-saring">/);
});
