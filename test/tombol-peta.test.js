// Pemetaan tombol (Spasi = ganti mode, Lompat = J, semua bisa diatur) dan transisi keadaan saat mengklik kontak di mode karakter.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as TP from '../public/js/tombol-peta.js';
import { langkah, fokusKontak, panelButuhKursor, petunjukSatuBaris } from '../public/js/mode-kursor.js';

const baca = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const memori = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }; };
// aksi mode karakter seperti dikembalikan office.keyActions()
const play = [{ mode: 'play', id: 'Space', key: 'KeyX', label: 'Lompat' }, { mode: 'play', id: 'KeyE', key: 'KeyE', label: 'Panggil & bicara' }, { mode: 'play', id: 'KeyV', key: 'KeyV', label: 'Pindah cepat' }, { mode: 'free', id: 'KeyP', key: 'KeyP', label: 'Main' }];

test('bawaan: Spasi = ganti mode, Enter = ngobrol; Tab tetap cadangan', () => {
  assert.equal(TP.kodeAksi({}, 'mode'), 'Space'); assert.equal(TP.kodeAksi({}, 'ngobrol'), 'Enter');
  assert.ok(TP.cocok({}, 'mode', 'Space')); assert.ok(!TP.cocok({}, 'mode', 'KeyJ'));
  assert.equal(langkah('karakter', 'tab').state, 'kursor', 'Tab cadangan tetap bekerja');
});

test('Spasi memutar kamera karakter dan tidak pernah keluar dari mode karakter; saat mengetik tidak berbuat apa-apa', () => {
  assert.deepEqual(langkah('karakter', 'ganti'), { state: 'karakter', aksi: 'putarKamera' });
  assert.deepEqual(langkah('kursor', 'ganti'), { state: 'karakter', aksi: 'putarKamera' });
  assert.deepEqual(langkah('mengetik', 'ganti'), { state: 'mengetik', aksi: null }, 'Spasi di kolom ketik hanyalah spasi');
  let s = 'karakter'; for (let i = 0; i < 5; i++) s = langkah(s, 'ganti').state; assert.equal(s, 'karakter', 'Spasi berulang tetap di mode karakter');
});

test('Spasi tidak mencegat ketikan: kolom ketik, area ketik, dan elemen yang bisa disunting', () => {
  assert.ok(TP.sedangMengetik('INPUT')); assert.ok(TP.sedangMengetik('TEXTAREA')); assert.ok(TP.sedangMengetik('SELECT')); assert.ok(TP.sedangMengetik('DIV', true));
  assert.ok(!TP.sedangMengetik('CANVAS')); assert.ok(!TP.sedangMengetik('BUTTON'));
});

test('mengatur ulang tombol: tersimpan, dibaca lagi, dan bawaan bisa dikembalikan', () => {
  const r = TP.tetapkan({}, 'mode', 'KeyN', play); assert.ok(r.ok); assert.equal(TP.kodeAksi(r.custom, 'mode'), 'KeyN');
  const m = memori(); assert.ok(TP.simpan(r.custom, m)); assert.equal(TP.kodeAksi(TP.muat(m), 'mode'), 'KeyN');
  const balik = TP.tetapkan(r.custom, 'mode', 'Space', play); assert.ok(balik.ok); assert.deepEqual(balik.custom, {}, 'memilih tombol bawaan menghapus aturan khusus');
  assert.deepEqual(TP.bawaan(), {});
});

test('bentrok terdeteksi lintas aksi (ganti mode, ngobrol, lompat, bicara, pindah cepat) dan tidak menimpa diam-diam', () => {
  let r = TP.tetapkan({}, 'mode', 'KeyX', play); assert.ok(!r.ok); assert.equal(r.alasan, 'bentrok'); assert.equal(r.pemakai.id, 'Space', 'tombol dipakai Lompat');
  r = TP.tetapkan({}, 'mode', 'KeyE', play); assert.ok(!r.ok); assert.equal(r.pemakai.label, 'Panggil & bicara');
  r = TP.tetapkan({}, 'mode', 'Enter', play); assert.ok(!r.ok); assert.equal(r.pemakai.id, 'ngobrol');
  r = TP.tetapkan({}, 'ngobrol', 'Space', play); assert.ok(!r.ok); assert.equal(r.pemakai.id, 'mode');
  r = TP.tetapkan({}, 'mode', 'KeyP', play); assert.ok(r.ok, 'KeyP milik mode bebas, bukan mode karakter: tidak bentrok');
  assert.equal(TP.dipakaiEkstra('Space', {}).id, 'mode'); assert.equal(TP.dipakaiEkstra('KeyJ', {}), null);
  assert.equal(TP.dipakaiEkstra('KeyX', { mode: 'KeyX' }).id, 'mode', 'tombol yang sudah dipindah ikut terdeteksi');
});

test('tombol terlarang ditolak (Esc, Shift, Ctrl, Alt, Tab, panah, F1-F12); data simpanan rusak diabaikan', () => {
  for (const k of ['Escape', 'ShiftLeft', 'ControlLeft', 'AltRight', 'Tab', 'ArrowUp', 'F5', 'MetaLeft', '', null]) assert.equal(TP.bolehDipakai(k), false, String(k));
  assert.equal(TP.tetapkan({}, 'mode', 'Escape', play).alasan, 'dilarang');
  const m = memori(); m.setItem(TP.KUNCI_SIMPAN, '{"mode":"Escape","ngobrol":123,"x":"KeyA"}'); assert.deepEqual(TP.muat(m), {});
  m.setItem(TP.KUNCI_SIMPAN, 'bukan json'); assert.deepEqual(TP.muat(m), {});
  assert.deepEqual(TP.muat({ getItem() { throw new Error('diblokir'); } }), {}, 'penyimpanan diblokir: tetap bawaan');
});

test('nama tombol awam dan teks petunjuk mengikuti pemetaan', () => {
  assert.equal(TP.namaTombol('Space'), 'Spasi'); assert.equal(TP.namaTombol('KeyJ'), 'J'); assert.equal(TP.namaTombol('Digit4'), '4');
  assert.match(petunjukSatuBaris('karakter', { mode: 'X', ngobrol: 'Y' }), /X: ganti kamera · Y: ketik/);
  assert.match(petunjukSatuBaris('kursor', { mode: 'X' }), /Esc: kembali ke karakter · X: ganti kamera/);
  assert.match(petunjukSatuBaris('karakter'), /Spasi: ganti kamera/);
});

test('klik kontak/agen saat mode karakter: lepas kursor, karakter berhenti, lalu fokus ke agen (dengan toast singkat)', () => {
  const r = fokusKontak(true);
  assert.deepEqual([r.lepasKursor, r.keluarKarakter, r.fokus], [true, true, true]); assert.match(r.toast, /tetap hadir/);
  const b = fokusKontak(false); assert.deepEqual([b.lepasKursor, b.keluarKarakter, b.fokus, b.toast], [false, false, true, null], 'di luar mode karakter: hanya fokus');
});

test('membuka panel saat kursor terkunci: kursor dilepas tanpa mengeluarkan karakter', () => {
  assert.equal(panelButuhKursor(true, true).lepasKursor, true);
  assert.equal(panelButuhKursor(true, false).lepasKursor, false); assert.equal(panelButuhKursor(false, true).lepasKursor, false);
});

test('pemasangan: Lompat pindah ke J (Spasi bebas), semua aksi bisa diatur, logika dan teks memakai pemetaan yang sama', () => {
  const o = baca('public/js/office3d.js'); const v = baca('public/js/views.js');
  assert.match(o, /\['play', 'Space', 'KeyX', 'Lompat'\]/, 'Lompat = X secara bawaan (J/L/I/K dipakai lihat-sekitar)');
  assert.match(o, /\['play', 'KeyM', 'KeyM', 'Suara nyala \/ mati'\]/);
  assert.match(o, /k !== a\.id\) rev\[a\.mode\]\[k\] = a\.id/, 'pengendali menerjemahkan tombol pilihan ke nama bawaan');
  assert.match(v, /TP\.cocok\(this\.kx\(\), 'mode', e\.code\)/); assert.match(v, /TP\.cocok\(this\.kx\(\), 'ngobrol', e\.code\)/);
  assert.match(v, /TP\.sedangMengetik\(e\.target\?\.tagName/); assert.match(v, /data-bindx/); assert.match(v, /raiverse:tombol-berubah/);
  assert.match(v, /fokusKontakMK\(!!office\?\.isPlayer\?\.\(\) && !fpv\)/, 'klik kontak memakai logika transisi yang diuji');
  assert.match(v, /panelButuhKursorMK\(/);
  assert.doesNotMatch(v, /<kbd>Spasi<\/kbd>Lompat/, 'teks petunjuk lama (Spasi = Lompat) sudah diganti');
  assert.match(v, /data-kx="lompat"/);
});

test('berkas JS yang disunting sintaksnya utuh (komentar di akhir baris tidak boleh menelan kurung penutup)', async () => {
  const { spawnSync } = await import('node:child_process');
  for (const f of ['public/js/office3d.js', 'public/js/views.js', 'public/js/tombol-peta.js', 'public/js/mode-kursor.js']) {
    const r = spawnSync(process.execPath, ['--check', fileURLToPath(new URL('../' + f, import.meta.url))], { encoding: 'utf8' });
    assert.equal(r.status, 0, `${f}: ${r.stderr.slice(0, 200)}`);
  }
});
