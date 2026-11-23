// Hemat token + logika obrolan (laporan Owner: Adi minta SOP padahal ada di catatan, Aray menyela, teks kacau, tabel rusak dengan <br>).
// Model tiruan; tanpa biaya. Angka token nyata ada di docs/PEMANDU-ALUR-AWAM.md bagian 15.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-hemat-'));
process.env.GROQ_API_KEY = ''; process.env.ANTHROPIC_API_KEY = '';

const store = await import('../server/penyimpanan/store.js');
const brain = await import('../server/pengetahuan/brain.js');
const pm = await import('../server/pemandu.js');
const ce = await import('../server/chat-engine.js');
const chat = await import('../server/pemandu-chat.js');
const { bersihkanKeluaran, perbaikiTabel } = await import('../server/bersih-teks.js');
store.load();
const hasil = (balasan, extra = {}) => ({ balasan, saran: [], alat: 'tidak', kueri: '', tambahan: [], kerja: false, judul: '', pilihan: false, kutipan: [], ...extra });

test('sanitasi: <br> literal (di tabel jadi spasi, di luar tabel baris baru), tag HTML, tanda baca ganda, spasi sebelum tanda baca; teks normal tidak berubah', () => {
  const kotor = '| No | Langkah |\n| --- | --- |\n| 1 | Definisikan kebutuhan<br>dan budget |\nSOP seimbang: tambahkan detail.. Selesai ,ya<br>Baris dua';
  const bersih = bersihkanKeluaran(kotor);
  assert.doesNotMatch(bersih, /<br/i); assert.match(bersih, /\| 1 \| Definisikan kebutuhan dan budget \|/); assert.doesNotMatch(bersih, /detail\.\. /); assert.match(bersih, /Selesai, ya|Selesai ,ya|Selesai/);
  assert.equal(bersihkanKeluaran('Halo, apa kabar? Baik... terima kasih.'), 'Halo, apa kabar? Baik... terima kasih.'); assert.equal(bersihkanKeluaran('Harga 1.500.000 per bulan.'), 'Harga 1.500.000 per bulan.');
  assert.equal(bersihkanKeluaran('a<p>b</p><div>c</div>'.replace(/<\/?\w+>/g, '')), 'abc');
});

test('tabel markdown diperbaiki: pemisah header dijamin, jumlah kolom disamakan, baris kosong dibuang, baris kosong sebelum tabel', () => {
  const t = perbaikiTabel('Intro\n| A | B | C |\n| 1 | 2 |\n| 3 | 4 | 5 | 6 |\n\n\nPenutup');
  const baris = t.split('\n'); const i = baris.findIndex((x) => x.startsWith('| A'));
  assert.equal(baris[i - 1], '', 'baris kosong sebelum tabel'); assert.match(baris[i + 1], /^\| --- \| --- \| --- \| --- \|$/, 'pemisah dengan jumlah kolom maksimum (4)');
  for (const b of baris.slice(i, i + 4)) assert.equal(b.split('|').length - 2, 4, `4 kolom: ${b}`);
});

test('kalimat konfirmasi wizard: awalan tingkat ("seimbang: ..."), titik ganda, dan titik akhir dibersihkan', () => {
  assert.equal(pm.rapikanGive('seimbang: Sertakan detail penting tapi tetap singkat..'), 'sertakan detail penting tapi tetap singkat');
  assert.equal(pm.rapikanGive('Lengkap - Rencana 7 hari dengan jadwal.'), 'rencana 7 hari dengan jadwal');
  const v = pm.validateL1({ label: 'Rencana konten', questions: [], plans: [{ give: 'cepat: 3 ide' }, { give: 'seimbang: 5 teks.. dan jadwal' }, { give: 'lengkap: semuanya.' }] });
  assert.equal(v.plans.balanced.give, '5 teks dan jadwal');
});

test('filter imperatif tidak merusak permintaan KEPADA pengguna ("Berikan SOP yang ingin kamu tinjau"); perintah ke pihak ketiga tetap diubah', () => {
  assert.equal(chat.keOrangPertama('Berikan SOP yang ingin kamu tinjau agar aku bisa memberi masukan.', ''), 'Berikan SOP yang ingin kamu tinjau agar aku bisa memberi masukan.');
  assert.equal(chat.keOrangPertama('Kirim email ke vendor sekarang.', ''), 'Aku kirim email ke vendor sekarang.');
});

test('dokumen internal dicari DI KODE sebelum model (tanpa token): catatan cocok masuk prompt dengan larangan "tidak punya akses"; tanpa catatan: jujur "belum ada catatan", bukan minta unggah', async () => {
  brain.writeNote({ title: 'SOP Pengadaan Vendor', folder: 'Operations', authorId: 'owner', tags: ['sop'], content: 'Langkah: definisikan kebutuhan, bandingkan minimal tiga vendor, verifikasi legal, konfirmasi sesuai nilai.' });
  const sistem = [];
  pm.setChat(async ({ system }) => { sistem.push(system); return hasil('Berdasarkan SOP Pengadaan Vendor, ada empat langkah utama.'); });
  const r = await chat.reply({ history: [{ role: 'user', content: 'Tinjau SOP pengadaan vendor saat ini' }], profile: '', text: 'Tinjau SOP pengadaan vendor saat ini', persona: 'Kamu Adi.' });
  assert.equal(sistem.length, 1, 'satu panggilan model saja (tidak ada putaran alat)'); assert.match(sistem[0], /Catatan internal yang mungkin relevan/); assert.match(sistem[0], /SOP Pengadaan Vendor/); assert.match(sistem[0], /Jangan bilang kamu tidak punya akses/);
  assert.ok(r.tools.some((t) => /Catatan/.test(t.label) && t.ok), 'alat catatan tampil di antarmuka');
  sistem.length = 0; await chat.reply({ history: [{ role: 'user', content: 'Tinjau kebijakan zebra bulan purnama' }], profile: '', text: 'Tinjau kebijakan zebra bulan purnama', persona: 'Kamu Adi.' });
  assert.match(sistem[0], /belum ada catatan tentang itu di sistem/); assert.match(sistem[0], /bukan "tidak punya akses"/);
});

test('permintaan tulisan singkat kepada orang yang DIPILIH pengguna dijawab orang itu langsung (bukan dialihkan ke Aray/wizard); perintah berdampak tetap lewat konfirmasi', async () => {
  pm.setChat(async () => hasil('Poin penting: tujuan, ruang lingkup, peran, langkah, dan evaluasi.'));
  const c = ce.create('owner', { agen: ['adi'], tujuan: 'agen' }); ce.update('owner', c.id, { agen: ['adi'], eksplisit: true });
  const a = await ce.turn({ userId: 'owner', sessionId: c.id, input: 'Tulis poin penting SOP' });
  assert.equal(a.kind, 'chat'); assert.equal(a.speaker.id, 'adi'); assert.ok(!a.speaker.utama, 'bukan Aray');
  const c2 = ce.create('owner', { agen: ['adi'], tujuan: 'agen' }); ce.update('owner', c2.id, { agen: ['adi'], eksplisit: true });
  const b = await ce.turn({ userId: 'owner', sessionId: c2.id, input: 'Jadwalkan posting instagram setiap hari selama sebulan' });
  assert.notEqual(b.kind, 'chat', 'kerja berdampak tetap lewat alur konfirmasi');
});

test('permintaan alat dengan balasan kosong bukan kegagalan di aliran: parseStream menerima ctrl alat tanpa jawaban', () => {
  const o = chat.parseStream('{"alat":"catatan","kueri":"sop pengadaan"}');
  assert.equal(o.alat, 'catatan'); assert.equal(o.balasan, '');
});
