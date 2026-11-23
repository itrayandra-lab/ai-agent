// Tes kontrak gaya percakapan Obrolan/Pesan (rujukan app Claude): balasan agen tanpa kotak, aksi tersembunyi sampai hover,
// saran teks polos maksimal 3 dan berada di dalam balasan terakhir. Membaca sumber CSS/JS (tanpa peramban).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = fs.readFileSync(path.join(ROOT, 'public/css/obrolan.css'), 'utf8');
const js = fs.readFileSync(path.join(ROOT, 'public/js/obrolan-view.js'), 'utf8');

/** isi blok aturan pertama yang selectornya memuat `penanda` */
function aturan(penanda) {
  const i = css.indexOf(penanda);
  assert.ok(i >= 0, `aturan tidak ditemukan: ${penanda}`);
  const a = css.indexOf('{', i), b = css.indexOf('}', a);
  return css.slice(a + 1, b);
}

test('balasan agen (guide, kind-chat): latar dan border dinetralkan dengan spesifisitas yang menang', () => {
  const body = aturan('.pm-row.guide .pm-bubble.guide.kind-chat');
  assert.match(body, /background:\s*none/);
  assert.match(body, /border:\s*0/);
  assert.match(body, /box-shadow:\s*none/);
  assert.match(body, /border-radius:\s*0/);
});

test('baris aksi: opacity 0 secara default, tampil saat hover/fokus, tanpa latar pada tiap ikon', () => {
  const base = aturan(':root[data-theme] .page.ob .ob-aksi-jawab {');
  assert.match(base, /opacity:\s*0/);
  assert.match(base, /transition:\s*opacity 120ms/);
  assert.match(aturan('.pm-row.guide:hover .ob-aksi-jawab'), /opacity:\s*1/);
  assert.match(aturan('@media (hover: none)'), /opacity:\s*1/);
  const ik = aturan(':root[data-theme] .page.ob .btn.ob-ik, :root[data-theme] .page.ob .btn.ob-ik:hover');
  assert.match(ik, /background:\s*none/);
  assert.match(ik, /border:\s*0/);
});

test('saran lanjutan: teks polos tanpa latar/border/kapsul', () => {
  const body = aturan(':root[data-theme] .page.ob .pm-chips .btn.pm-chip, :root[data-theme] .page.ob .pm-chips .btn.pm-chip.ghost');
  assert.match(body, /background:\s*none/);
  assert.match(body, /border:\s*0/);
  assert.match(body, /box-shadow:\s*none/);
  assert.match(body, /border-radius:\s*0/);
});

test('markup: saran dibatasi 3 dan baris aksi ditaruh setelah saran, di dalam balasan terakhir', () => {
  assert.match(js, /saranTampil\(r\.options\)/);
  const fn = js.slice(js.indexOf('const actions = (r) =>'), js.indexOf('/** panel hasil di samping'));
  assert.ok(fn.indexOf('ob-saran') < fn.indexOf('return h + barisAksi(r)'), 'saran harus sebelum baris aksi');
  assert.match(js, /\$\{body\(m\.r\)\}\$\{i === li \? actions\(m\.r\) : ''\}<\/div><\/div>/, 'aksi & saran di dalam pm-bubble guide');
});

// ───── saran bernomor: logika pilihan angka (fungsi murni) dan markup/style ─────
import { pilihanDariAngka, saranTampil } from '../public/js/saran-angka.js';

const S3 = [{ id: 'a', label: 'Satu' }, { id: 'b', label: 'Dua' }, { id: 'c', label: 'Tiga' }];

test('angka: "2" dan "2." memilih saran ke-2; angka di luar jangkauan atau teks lain bukan pilihan', () => {
  assert.deepEqual(pilihanDariAngka('2', S3), { id: 'b', label: 'Dua' });
  assert.deepEqual(pilihanDariAngka(' 3. ', S3), { id: 'c', label: 'Tiga' });
  assert.equal(pilihanDariAngka('0', S3), null);
  assert.equal(pilihanDariAngka('4', S3), null);
  assert.equal(pilihanDariAngka('2 orang', S3), null);
  assert.equal(pilihanDariAngka('tolong', S3), null);
  assert.equal(pilihanDariAngka('1', []), null);
  assert.equal(pilihanDariAngka('123', S3), null);
});

test('saran tampil dibatasi 3 dan tanpa saran tidak ada pilihan', () => {
  assert.equal(saranTampil([1, 2, 3, 4, 5]).length, 3);
  assert.deepEqual(saranTampil(undefined), []);
  assert.equal(pilihanDariAngka('1', saranTampil(undefined)), null);
});

test('markup: setiap saran diberi nomor dan aria-label "Saran n: ..."', () => {
  assert.match(js, /chip\(o, '', i \+ 1\)/);
  assert.match(js, /class="pm-num" aria-hidden="true">\$\{n\}\.<\/span>/);
  assert.match(js, /'Saran ' \+ n \+ ': ' \+ o\.label/);
});

test('jalur kirim: angka dipetakan ke pilihan lewat pilihanDariAngka (klik dan ketik sama)', () => {
  assert.match(js, /pilihanDariAngka\(v, saranTampil\(sebelum\.r\?\.options\)\)/);
  assert.match(js, /if \(pilihan\) return send\(\{ choiceId: pilihan\.id, label: pilihan\.label \}\)/);
});

test('style saran: teks 14px weight 400 warna utama, tanpa latar/border/bayangan (aturan spesifisitas tinggi)', () => {
  const body = aturan(':root[data-theme] .page.ob .pm-chips .btn.pm-chip, :root[data-theme] .page.ob .pm-chips .btn.pm-chip.ghost');
  assert.match(body, /font-size:\s*14px/);
  assert.match(body, /font-weight:\s*400/);
  assert.match(body, /color:\s*var\(--text\)/);
  assert.match(body, /background:\s*none/);
  assert.match(body, /box-shadow:\s*none/);
  assert.match(body, /padding:\s*2px 0/);
});


test('saran bernomor: tanpa blok latar/pil (background transparan, tanpa border, tanpa radius pil) di Obrolan dan Pesan', () => {
  const body = aturan(':root[data-theme] .page .pm-chips.ob-saran .btn.pm-chip, :root[data-theme] .page .pm-chips.ob-saran .btn.pm-chip:hover');
  assert.match(body, /background:\s*transparent !important/);
  assert.match(body, /border:\s*0 !important/);
  assert.match(body, /box-shadow:\s*none !important/);
  assert.match(body, /border-radius:\s*0 !important/);
  assert.match(body, /padding:\s*2px 0 !important/);
});

// ───── chip layar awal: bernomor, gaya identik dengan saran, pilihan angka lewat jalur yang sama ─────
test('layar awal: chip bernomor (pm-num) dengan aria-label "Saran n: ..." dan tanpa ikon', () => {
  assert.match(js, /class="btn ob-chip" role="listitem" aria-label="\$\{esc\('Saran ' \+ \(i \+ 1\) \+ ': ' \+ c\.label\)\}"/);
  assert.match(js, /<span class="pm-num" aria-hidden="true">\$\{i \+ 1\}\.<\/span>/);
  assert.doesNotMatch(js, /ob-chip-ik/, 'ikon lama dihapus');
});

test('layar awal: klik dan angka memakai pilihHome yang sama', () => {
  assert.match(js, /const pilihHome = \(c\) =>/);
  assert.match(js, /return pilihHome\(c\);/);
  assert.match(js, /const chipPilih = pilihanDariAngka\(v, st\.home\.chips\);\s*if \(chipPilih\) return pilihHome\(chipPilih\);/);
});

test('layar awal: chip netral di segala lebar (background transparan !important, tanpa border/pil)', () => {
  const body = aturan(':root[data-theme] .ob-blok .ob-chips .btn.ob-chip, :root[data-theme] .ob-blok .ob-chips .btn.ob-chip:hover');
  assert.match(body, /background:\s*transparent !important/);
  assert.match(body, /border:\s*0 !important/);
  assert.match(body, /box-shadow:\s*none !important/);
  assert.match(body, /border-radius:\s*0 !important/);
  assert.match(body, /font-size:\s*14px/);
  assert.match(body, /color:\s*var\(--text\)/);
});


// ───── baris aksi: ikon polos tanpa latar bulat (Obrolan dan Pesan) ─────
test('baris aksi: ikon polos (background transparan, tanpa border/bayangan/radius), area 28px, hover hanya warna', () => {
  const body = aturan(':root[data-theme] .page .ob-aksi-jawab .btn.ob-ik, :root[data-theme] .page .ob-aksi-jawab .btn.ob-ik:hover');
  assert.match(body, /background:\s*transparent !important/);
  assert.match(body, /border:\s*0 !important/);
  assert.match(body, /box-shadow:\s*none !important/);
  assert.match(body, /border-radius:\s*0 !important/);
  assert.match(body, /width:\s*28px !important/);
});

test('cache-bust: obrolan.css versi v=8', () => {
  assert.match(js, /obrolan\.css\?v=8/);
});
