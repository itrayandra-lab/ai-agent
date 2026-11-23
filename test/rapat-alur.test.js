// Alur rapat ujung ke ujung (laporan Owner): "ayo rapat" -> daftar SEMUA divisi nyata -> nomor/nama diketik atau tombol -> rapat berjalan (kontrak ke klien) -> Owner menyela -> "akhiri rapat" (notulen tersimpan, peserta pulang). Model tiruan; tanpa biaya.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-ralur-'));
process.env.GROQ_API_KEY = ''; process.env.ANTHROPIC_API_KEY = '';

const store = await import('../server/penyimpanan/store.js');
const pm = await import('../server/pemandu.js');
const ce = await import('../server/chat-engine.js');
const { ambilRapat } = await import('../public/js/rapat-tangkap.js');
store.load();
import { beforeEach } from 'node:test';
beforeEach(async () => { for (const c of Object.values(store.get().chat?.convs || {})) if (c.rapatAktif) await ce.turn({ userId: 'owner', sessionId: c.id, input: 'akhiri rapat' }); });   // satu rapat aktif per pengguna: tiap kasus mulai dari nol
const db = () => store.get();
const dipanggil = [];
pm.setChat(async ({ text }) => { dipanggil.push(text); return { balasan: 'Menurutku ini perlu dibahas bersama; datanya belum ada di sini.', saran: [], alat: 'tidak', kueri: '', tambahan: [], kerja: false, judul: '', pilihan: false, kutipan: [] }; });
const sesi = () => ce.create('owner', {}).id;
const kirim = (s, input, extra = {}) => { const ev = []; return ce.turn({ userId: 'owner', sessionId: s, input, emit: (e) => ev.push(e), ...extra }).then((r) => ({ r, ev })); };

for (const t of ['ayo rapat', 'rapat', 'mulai rapat', 'rapat sekarang']) {
  test(`"${t}" langsung rapat: satu pertanyaan pilihan divisi, bukan jadwal/undangan/agenda generik, tanpa model`, async () => {
    const n = dipanggil.length; const { r } = await kirim(sesi(), t);
    assert.match(r.say, /^Rapat mana\?/); assert.doesNotMatch(r.say, /jadwal|undang|agenda|waktu dan durasi/i); assert.equal(dipanggil.length, n, 'tidak memanggil model');
    const dv = db().divisions; const opsi = r.options.filter((x) => x.id.startsWith('rapat:'));
    assert.equal(opsi.length, dv.length + 1, 'SEMUA divisi nyata + Semua divisi, tidak terpotong');
    assert.equal(opsi[0].id, 'rapat:exec', 'Executive Office di depan'); assert.equal(opsi.at(-1).id, 'rapat:semua');
    for (const d of dv) assert.ok(opsi.some((x) => x.id === `rapat:${d.id}`), d.name);
    assert.ok(opsi.every((x) => !/^\d+\. /.test(x.label)), 'label polos (klien yang menomori; tidak ada "1. 1.")'); assert.ok(r.say.length < 120 && !r.say.includes('Marketing'), 'teks hanya pertanyaan pendek: tidak dobel dengan tombol'); assert.equal(r.pemilihRapat, true);
  });
}

test('mengetik nomor atau nama divisi menjawab pertanyaan (bukan dijawab model sebagai obrolan); rapat berjalan dengan kontrak klien', async () => {
  const s = sesi(); const q = await kirim(s, 'ayo rapat'); const idx = q.r.options.findIndex((x) => x.id === 'rapat:sales') + 1;
  const { r, ev } = await kirim(s, String(idx));
  assert.equal(r.rapat.bentuk, 'divisi'); assert.deepEqual(r.rapat.divisi, ['sales']); assert.equal(r.rapat.selesai, false); assert.ok(r.thread.length >= 4);
  assert.equal(r.rapat.ruang.id, 'conference'); assert.equal(r.rapat.pemain, true); assert.ok(r.rapat.peserta.length >= 3);
  assert.deepEqual(ev.filter((e) => e.jenis === 'rapat').map((e) => e.rapat.selesai), [false], 'SSE rapat dikirim sebelum percakapan');
  assert.equal(ambilRapat({ jenis: 'selesai', respons: r })?.id, r.rapat.id, 'penangkap klien membaca kontrak dari hasil giliran');
  assert.equal(ambilRapat(ev.find((e) => e.jenis === 'rapat'))?.id, r.rapat.id, 'penangkap klien membaca peristiwa SSE');
  await kirim(s, 'akhiri rapat'); const s2 = sesi(); await kirim(s2, 'rapat'); const { r: r2 } = await kirim(s2, 'marketing'); assert.deepEqual(r2.rapat.divisi, ['mkt'], 'nama divisi diketik');
  await kirim(s2, 'akhiri rapat'); const s3 = sesi(); await kirim(s3, 'rapat'); const { r: r3 } = await kirim(s3, 'semua divisi'); assert.equal(r3.rapat.bentuk, 'semua');
});

test('"nanti saja" / batal menutup pertanyaan rapat; ketikan lain setelahnya bukan jawaban pertanyaan lama', async () => {
  const s = sesi(); await kirim(s, 'ayo rapat'); const { r } = await kirim(s, 'nanti saja');
  assert.doesNotMatch(r.say, /Rapat mana/); assert.equal(r.rapat, undefined); assert.equal(db().chat.convs[s].rapatTunggu, null);
  const { r: r2 } = await kirim(s, '2'); assert.equal(r2.rapat, undefined, 'angka setelah batal bukan pilihan divisi');
});

test('"rapat executive": aray memimpin, Kenzo dan Dewi hadir, divisi exec; topik tidak memuat kata "executive"', async () => {
  const { r } = await kirim(sesi(), 'rapat executive');
  assert.equal(r.rapat.ketua.id, db().employees.find((e) => e.isMaster).id); assert.deepEqual(r.rapat.divisi, ['exec']);
  assert.ok(r.rapat.peserta.includes('kenzo') && r.rapat.peserta.includes('dewi')); assert.doesNotMatch(r.rapat.judul, /executive: executive/i);
});

test('Owner menyela rapat berjalan: ketua (atau yang disebut namanya) menjawab dalam rapat, rapat tetap aktif, id sama, tidak ada rapat baru', async () => {
  const s = sesi(); const a = await kirim(s, 'rapat tim marketing'); const id = a.r.rapat.id; const ketua = a.r.rapat.ketua.id;
  const b = await kirim(s, 'kenapa engagement turun?');
  assert.equal(b.r.rapat.id, id); assert.equal(b.r.rapat.selesai, false); assert.equal(b.r.thread[0].speaker.id, ketua, 'ketua menjawab'); assert.equal(b.ev.filter((e) => e.jenis === 'rapat').length, 0, 'tidak menteleport ulang');
  const anggota = a.r.rapat.peserta[1]; const nama = db().employees.find((e) => e.id === anggota).name.split(' ')[0];
  const c = await kirim(s, `${nama}, apa pendapatmu soal itu?`); assert.equal(c.r.thread[0].speaker.id, anggota, 'yang disebut menjawab'); assert.equal(c.r.rapat.id, id);
  assert.ok(db().chat.convs[s].rapatAktif.catatan.some((x) => /Pemilik: kenapa engagement/.test(x)));
});

test('"akhiri rapat" (ketikan atau tombol rapat:akhiri): notulen tersimpan di Catatan, selesai:true + selesaiAt, peserta dipulangkan ~25 dtk, SSE selesai, ketua yang bicara', async () => {
  const s = sesi(); const a = await kirim(s, 'rapat tim marketing'); await kirim(s, 'apa tindak lanjutnya?');
  const sebelum = db().notes.length; const { r, ev } = await kirim(s, '', { choiceId: 'rapat:akhiri' });
  assert.equal(r.rapat.id, a.r.rapat.id); assert.equal(r.rapat.selesai, true); assert.ok(r.rapat.selesaiAt >= r.rapat.mulaiAt); assert.equal(r.thread[0].speaker.id, a.r.rapat.ketua.id);
  assert.equal(db().notes.length, sebelum + 1); assert.match(r.saved.title, /^Notulen Rapat Marketing/); assert.match(db().notes.at(-1).content || db().notes.find((n) => n.title === r.saved.title)?.content || '', /Pembicaraan/);
  assert.deepEqual(ev.filter((e) => e.jenis === 'rapat').map((e) => e.rapat.selesai), [true]);
  for (const id of r.rapat.peserta) { const e = db().employees.find((x) => x.id === id); assert.ok(e.meetingUntil <= Date.now() + 30000, 'pulang ~25 dtk'); }
  const lagi = await kirim(s, 'akhiri rapat'); assert.equal(lagi.r.rapat, undefined, 'tidak ada rapat lagi'); assert.match(lagi.r.say, /Tidak ada rapat/);
  const t = await kirim(sesi(), 'rapat tim sales'); const u = await kirim(db().chat ? Object.keys(db().chat.convs).at(-1) : '', 'selesai'); assert.equal(u.r.rapat.selesai, true, '"selesai" mengakhiri rapat aktif');
});

test('rapat lain disebut saat rapat berjalan: DITAWARKAN Ganti/Akhiri dulu (tidak menutup apa pun); setelah Ganti: id baru, notulen lama tersimpan, selesai(lama) lalu mulai(baru)', async () => {
  const s = sesi(); const a = await kirim(s, 'rapat tim marketing'); const sebelum = db().notes.length; const b = await kirim(s, 'rapat tim sales');
  assert.deepEqual(b.r.options.map((x) => x.id), ['rapat:ganti', 'rapat:akhiri', 'rapat:lanjut']); assert.equal(b.r.rapat.id, a.r.rapat.id, 'rapat lama masih aktif'); assert.equal(db().notes.length, sebelum);
  const c = await kirim(s, '', { choiceId: 'rapat:ganti' });
  assert.notEqual(a.r.rapat.id, c.r.rapat.id); assert.deepEqual(c.r.rapat.divisi, ['sales']); assert.equal(db().notes.length, sebelum + 1, 'notulen rapat lama tersimpan'); assert.equal(c.r.rapatSebelumnya.id, a.r.rapat.id); assert.equal(c.r.rapatSebelumnya.selesai, true, 'selesai lama ikut di hasil (non-stream)');
  assert.deepEqual(c.ev.filter((e) => e.jenis === 'rapat').map((e) => [e.rapat.id === a.r.rapat.id, e.rapat.selesai]), [[true, true], [false, false]], 'lama ditutup, baru dimulai');
});

test('tanpa AI: seluruh alur (pilih, sela, akhiri) tetap jalan dengan cadangan', async () => {
  pm.setChat(null);
  try {
    const s = sesi(); await kirim(s, 'ayo rapat'); const a = await kirim(s, '3'); assert.equal(a.r.rapat.selesai, false); assert.ok(a.r.thread.length >= 4);
    const b = await kirim(s, 'bagaimana kondisinya?'); assert.match(b.r.thread[0].say, /Aku catat pertanyaanmu/); const c = await kirim(s, 'akhiri rapat'); assert.equal(c.r.rapat.selesai, true);
  } finally { pm.setChat(async () => ({ balasan: 'Menurutku ini perlu dibahas bersama.', saran: [], alat: 'tidak', kueri: '', tambahan: [], kerja: false, judul: '', pilihan: false, kutipan: [] })); }
});

test('layar awal Obrolan punya chip "Mulai rapat" (pintu masuk eksplisit lewat backend)', () => {
  assert.ok(ce.awal('owner').chips.some((c) => c.label === 'Mulai rapat' && c.aksi === 'kirim'));
});

test('REGRESI titik putus nyata: peserta rapat Obrolan tidak dipulangkan oleh sapuan mesin (collab.sweepOrphanMeetings) selama rapat berjalan', async () => {
  const collab = await import('../server/collab.js');
  const { r } = await kirim(sesi(), 'rapat tim sales');
  collab.sweepOrphanMeetings();   // dijalankan tiap tick mesin; sebelumnya langsung mengembalikan semua peserta ke idle (klien: teleport lalu kembali ke meja dalam hitungan detik)
  for (const id of r.rapat.peserta) assert.equal(db().employees.find((e) => e.id === id).status, 'meeting', `${id} tetap di rapat`);
});
