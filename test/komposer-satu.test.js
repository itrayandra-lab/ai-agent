// Satu komposer di semua keadaan, dan target (penerima) dari E/fokus 3D bertahan sampai pengguna menggantinya sendiri.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { buatKomposer } from '../public/js/komposer-core.js';

const baca = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const NAMA = { aldi: 'Aldi Pratama', dewi: 'Dewi', aray: 'Aray' };
const baru = () => buatKomposer({ nama: (x) => NAMA[x] || x, ambilData: () => ({ settings: {}, employees: [], tasks: [] }) });

test('target: E dengan Aldi, lalu fokus, klik, ketik, kirim: tetap Aldi; fokus ke agen lain: mengikuti; tanpa target: aray', () => {
  const k = baru();
  assert.equal(k.state.target.label, 'Ke: aray', 'tanpa target sama sekali: aray');
  k.setFokus('aldi'); assert.equal(k.state.target.label, 'Ke: Aldi'); assert.equal(k.state.target.sumber, 'fokus');
  // fokus/klik/ketik pada komposer tidak mengubah target
  k.setMengetik(true); k.sinkron(); k.setMengetik(false); k.sinkron(); k.setSibuk(true); k.setSibuk(false);
  assert.equal(k.state.target.label, 'Ke: Aldi', 'klik, ketik, dan kirim tidak mengembalikan penerima ke aray');
  k.setFokus('aldi'); assert.equal(k.state.target.label, 'Ke: Aldi', 'fokus yang sama berulang tidak mereset');
  k.setFokus('dewi'); assert.equal(k.state.target.label, 'Ke: Dewi', 'berpindah ke agen lain: mengikuti');
  k.setFokus(null); assert.equal(k.state.target.label, 'Ke: aray', 'fokus hilang dan tak ada target: aray');
});

test('target: pilihan eksplisit pengguna mengalahkan fokus, dan fokus kembali berlaku bila pilihan dikosongkan', async () => {
  const k = baru(); k.setFokus('aldi');
  await k.setTarget({ ids: ['dewi'] }); assert.equal(k.state.target.label, 'Ke: Dewi'); assert.equal(k.state.target.sumber, 'chip');
  k.setFokus('aldi'); k.setMengetik(true); k.sinkron(); assert.equal(k.state.target.label, 'Ke: Dewi', 'klik/fokus tidak menimpa pilihan pengguna');
  await k.setTarget({ ids: [] }); assert.equal(k.state.target.label, 'Ke: Aldi');
});

test('satu komposer: komposer dock lama (#goalq, cmdbar) sudah tidak ada; Kantor 3D tanpa halaman memakai dock Obrolan; E membagikan target ke komponen Obrolan', () => {
  const v = baca('public/js/views.js'); const a = baca('public/js/app.js'); const o = baca('public/js/obrolan-view.js');
  assert.doesNotMatch(v, /id="goalq"|id="goalgo"|class="cmdbar"|dockSend\(/, 'komposer versi A dihapus');
  assert.equal((v + o).match(/id="pmIn"/g)?.length, 1, 'tepat satu kolom ketik');
  assert.match(a, /office\.setLeft\(next === 'office' \? 'dashboard' : next, next === 'office'\)/, 'Kantor tanpa halaman = dock Obrolan');
  assert.match(v, /export function bagiTarget\(id\)/); assert.match(v, /bagiTarget\(id\);\s*\/\/ satu sumber/);
  assert.match(o, /window\.addEventListener\('raiverse:fokus-3d', dengarFokus\)/); assert.match(o, /kk\.setFokus\(window\.__raiverseFokus3d \|\| null\)/);
  assert.match(v, /this\.dockBawaan = !!bawaan && id === 'dashboard'/); assert.match(v, /\(!this\.dockBawaan \|\| this\.obrolanBuka \|\| this\.sedangNgobrol\) && innerWidth > 900/, 'dock bawaan tidak menggeser pemandangan, kecuali sedang ngobrol dengan agen');
});
