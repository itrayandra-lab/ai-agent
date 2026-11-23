// Mesin keadaan rapat: transisi sah/tidak sah, satu rapat per pengguna, idempoten, pemilihan peserta (pemilih, kapasitas, dilewati), jalannya rapat (urutan, duplikasi, model lambat/gagal, galat tengah jalan),
// akhiri dari mana pun, kedaluwarsa/restart/hapus percakapan, kontrak ke klien (rapatAktif/rapatFase/versi), pemisahan pengguna. Model tiruan; tanpa biaya.
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-rmesin-'));
process.env.GROQ_API_KEY = ''; process.env.ANTHROPIC_API_KEY = '';
process.env.RAPAT_GILIRAN_MS = '250';   // batas waktu per giliran dipendekkan agar uji "model lambat" cepat

const store = await import('../server/penyimpanan/store.js');
const pm = await import('../server/pemandu.js');
const ce = await import('../server/chat-engine.js');
const chat = await import('../server/pemandu-chat.js');
store.load();
const db = () => store.get();
const emp = (id) => db().employees.find((e) => e.id === id);
const hasil = (balasan) => ({ balasan, saran: [], alat: 'tidak', kueri: '', tambahan: [], kerja: false, judul: '', pilihan: false, kutipan: [] });
let n = 0;
const normal = async ({ text }) => { n++; return hasil(`Menurutku poin ${n} perlu ditindaklanjuti dari sisi peranku.`); };
pm.setChat(normal);
const sesi = () => ce.create('owner', {}).id;
const kirim = (s, input, extra = {}) => { const ev = []; return ce.turn({ userId: 'owner', sessionId: s, input, emit: (e) => ev.push(e), ...extra }).then((r) => ({ r, ev })); };
const conv = (s) => db().chat.convs[s];
const catatNotulen = () => db().notes.length;
beforeEach(async () => {
  pm.setChat(normal);
  for (const c of Object.values(db().chat?.convs || {})) if (c.rapatAktif) await ce.turn({ userId: 'owner', sessionId: c.id, input: 'akhiri rapat' });
  db().meetings = db().meetings.filter((m) => m.id !== 'm-uji'); for (const e of db().employees) if (e.status === 'offline' && e.id !== 'x') e.status = 'idle';
});
const mkt = () => db().employees.filter((e) => e.divisionId === 'mkt' && e.type === 'ai');

test('A. klik ganda / pesan ganda bersamaan: hanya SATU rapat (serial per percakapan), yang kedua = "sudah berjalan", idempoten pada id rapat', async () => {
  const s = sesi(); const [a, b] = await Promise.all([kirim(s, 'rapat tim sales'), kirim(s, 'rapat tim sales')]);
  assert.equal(a.ev.filter((e) => e.jenis === 'rapat').length + b.ev.filter((e) => e.jenis === 'rapat').length, 1, 'satu peristiwa teleport saja');
  assert.match(b.r.say, /sudah berjalan/); assert.equal(b.r.rapat.id, a.r.rapat.id);
  const c = await kirim(s, '', { rapatPilihan: { divisi: ['sales'], permintaan: 'klik-1' } }); assert.match(c.r.say, /sudah berjalan/, 'permintaan sama persis (peserta sama) tidak memulai rapat baru');
});

test('A. transisi tidak sah ditolak dengan pesan jelas: akhiri saat idle, ganti tanpa menunggu, pilihan tak dikenal, nomor di luar daftar; tak ada yang membuka rapat', async () => {
  const s = sesi();
  const a = await kirim(s, 'akhiri rapat'); assert.match(a.r.say, /Tidak ada rapat/); assert.equal(a.r.rapatFase, 'idle');
  const b = await kirim(s, '', { choiceId: 'rapat:ganti' }); assert.match(b.r.say, /Tidak ada rapat pengganti/);
  const c = await kirim(s, '', { choiceId: 'rapat:xyz-tidak-ada' }); assert.match(c.r.say, /tidak dikenali/); assert.ok(!conv(s).rapatAktif);
  await kirim(s, 'ayo rapat'); assert.equal((await kirim(s, 'ayo rapat')).r.rapatFase, 'memilih');
  const d = await kirim(s, '99'); assert.match(d.r.say, /Nomor itu tidak ada/); assert.equal(conv(s).rapatTunggu !== null, true, 'masih memilih');
  const e = await kirim(s, 'rapat marketing dan sales'); assert.equal(e.r.rapat.bentuk, 'antar-divisi', 'ketikan "rapat ..." eksplisit saat memilih memulai rapat itu (bukan pesan nyasar)'); assert.equal(e.r.rapatFase, 'berjalan');
  assert.ok(!conv(s).rapatTunggu);
});

test('A. satu rapat aktif per pengguna: rapat di percakapan lain DITAWARKAN ganti (tidak menutup); "Lanjutkan" menjaga rapat lama; "Akhiri dulu" menutup tanpa memulai yang baru', async () => {
  const s1 = sesi(); const a = await kirim(s1, 'rapat tim marketing'); const s2 = sesi();
  const b = await kirim(s2, 'rapat tim sales'); assert.deepEqual(b.r.options.map((x) => x.id), ['rapat:ganti', 'rapat:akhiri', 'rapat:lanjut']); assert.ok(conv(s1).rapatAktif, 'rapat lama utuh'); assert.ok(!conv(s2).rapatAktif);
  const c = await kirim(s2, '', { choiceId: 'rapat:lanjut' }); assert.equal(c.r.rapat.id, a.r.rapat.id); assert.ok(!conv(s2).rapatGanti);
  await kirim(s2, 'rapat tim sales'); const d = await kirim(s2, '', { choiceId: 'rapat:akhiri' }); assert.equal(d.r.rapat.selesai, true, 'Akhiri dulu dari percakapan lain menutup rapat pengguna'); assert.ok(!conv(s1).rapatAktif); assert.ok(!conv(s2).rapatAktif);
  assert.equal(Object.values(db().chat.convs).filter((c0) => c0.rapatAktif).length <= 1, true);
});

test('A. Ganti rapat: peserta bersama tidak dipulangkan (selesai(lama) tidak memuat mereka); yang tidak ikut pulang', async () => {
  const s = sesi(); const a = await kirim(s, 'rapat tim marketing'); await kirim(s, 'rapat marketing dan sales'); const c = await kirim(s, '', { choiceId: 'rapat:ganti' });
  const selesaiLama = c.ev.find((e) => e.jenis === 'rapat' && e.rapat.id === a.r.rapat.id && e.rapat.selesai).rapat; const bersama = a.r.rapat.peserta.filter((id) => c.r.rapat.peserta.includes(id));
  assert.ok(bersama.length > 0); for (const id of bersama) assert.ok(!selesaiLama.peserta.includes(id), `${id} tidak berkedip pulang-lalu-datang`);
  for (const id of bersama) assert.ok(emp(id).meetingUntil > Date.now() + 60000, 'tetap di rapat baru');
});

test('B. pemilih klien: semua divisi nyata + anggota AI aktif, kapasitas ruang, rapat aktif milik pengguna itu saja', async () => {
  const p0 = ce.pemilihRapat('owner'); assert.equal(p0.divisi.length, db().divisions.length); assert.equal(p0.divisi[0].id, 'exec'); assert.equal(p0.kapasitas, 14); assert.equal(p0.rapatAktif, null); assert.equal(p0.versi, 2);
  for (const d of p0.divisi) { assert.equal(d.aktif, d.anggota.length); for (const a of d.anggota) assert.equal(emp(a.id).type, 'ai'); }
  const s = sesi(); const r = await kirim(s, 'rapat tim marketing');
  assert.equal(ce.pemilihRapat('owner').rapatAktif.id, r.r.rapat.id); assert.equal(ce.pemilihRapat('pengguna-lain').rapatAktif, null, 'tidak bocor antar pengguna');
  await assert.rejects(() => ce.turn({ userId: 'pengguna-lain', sessionId: s, input: 'akhiri rapat' }), (e) => e.code === 404);
});

test('B. rapatPilihan: satu, beberapa, semua, perorangan; id tidak dikenal dilewati dengan keterangan (bukan galat); kosong ditolak jelas', async () => {
  let s = sesi(); let x = await kirim(s, '', { rapatPilihan: { divisi: ['mkt'], permintaan: 'p1' } }); assert.equal(x.r.rapat.bentuk, 'divisi'); assert.deepEqual(x.r.rapat.divisi, ['mkt']);
  await kirim(s, 'akhiri rapat'); s = sesi(); x = await kirim(s, '', { rapatPilihan: { divisi: ['mkt', 'sales', 'bukan-divisi'], orang: ['kenzo', 'tidak-ada'] } });
  assert.equal(x.r.rapat.bentuk, 'antar-divisi'); assert.ok(x.r.rapat.dilewati.some((d) => /tidak ditemukan/.test(d.alasan)), 'keterangan dilewati'); assert.ok(x.r.rapat.peserta.includes('kenzo')); assert.equal(new Set(x.r.rapat.peserta).size, x.r.rapat.peserta.length);
  await kirim(s, 'akhiri rapat'); s = sesi(); x = await kirim(s, '', { rapatPilihan: { semua: true } }); assert.equal(x.r.rapat.bentuk, 'semua');
  await kirim(s, 'akhiri rapat'); s = sesi(); x = await kirim(s, '', { rapatPilihan: { orang: ['maya'] } }); assert.equal(x.r.rapat.bentuk, 'perorangan');
  await kirim(s, 'akhiri rapat'); s = sesi(); x = await kirim(s, '', { rapatPilihan: { divisi: [], orang: [] } }); assert.match(x.r.say, /Belum ada peserta/); assert.equal(x.r.rapat, undefined); assert.ok(!conv(s).rapatAktif);
});

test('B. agen offline / sedang di rapat mesin lain dilewati dengan keterangan; ketua offline digantikan anggota; tidak ada galat', async () => {
  const lead = mkt().find((e) => e.isLead); lead.status = 'offline';
  const a = await kirim(sesi(), 'rapat tim marketing');
  assert.ok(a.r.rapat.dilewati.some((d) => d.id === lead.id && /offline/.test(d.alasan))); assert.ok(!a.r.rapat.peserta.includes(lead.id)); assert.ok(a.r.thread[0].say.includes('Tidak ikut'), 'Owner diberi tahu di balasan'); lead.status = 'idle';
  await kirim(Object.keys(db().chat.convs).at(-1), 'akhiri rapat');
  const lead2 = mkt().find((e) => e.isLead); db().meetings.push({ id: 'm-uji', status: 'running', participants: [lead2.id], createdAt: Date.now() });
  const b = await kirim(sesi(), 'rapat tim marketing'); assert.ok(b.r.rapat.dilewati.some((d) => d.id === lead2.id && /rapat lain/.test(d.alasan)));
});

test('B. melebihi kapasitas ruang: dibatasi ke 14 (ketua + yang berperan didahulukan), Owner diberi tahu yang tersisih; duduk+berdiri = 14, tidakMuat kosong', async () => {
  const orang = db().employees.filter((e) => e.type === 'ai' && !e.isPA && !e.isMaster && !['mkt', 'sales', 'eng'].includes(e.divisionId)).slice(0, 20).map((e) => e.id);
  const { r } = await kirim(sesi(), '', { rapatPilihan: { divisi: ['mkt', 'sales', 'eng'], orang } });
  assert.equal(r.rapat.peserta.length, 14); assert.equal(r.rapat.dibatasi.jadi, 14); assert.ok(r.rapat.dibatasi.dari > 14 && r.rapat.dibatasi.tersisih.length > 0);
  assert.equal(r.rapat.duduk.length + r.rapat.berdiri.length, 14); assert.deepEqual(r.rapat.tidakMuat, []); assert.ok(r.thread[0].say.includes('dibatasi'));
});

test('B. "executive dan marketing": aray ketua SEKALI (tanpa peserta dobel); judul tanpa nama divisi dobel', async () => {
  const { r } = await kirim(sesi(), 'rapat executive dan marketing'); assert.equal(new Set(r.rapat.peserta).size, r.rapat.peserta.length); assert.equal(r.rapat.peserta.filter((id) => emp(id).isMaster).length, 1); assert.equal(r.thread.filter((m) => m.speaker.utama && /Ringkasan/.test(m.say)).length, 1);
  assert.doesNotMatch(r.rapat.judul, /Marketing: Marketing|Executive Office: executive/i);
  await kirim(r.sessionId, 'akhiri rapat'); const t = await kirim(sesi(), 'rapat marketing soal promosi akhir tahun'); assert.match(t.r.rapat.judul, /promosi akhir tahun/); assert.doesNotMatch(t.r.rapat.judul, /Marketing: .*marketing/i);
});

test('C. giliran berurutan tanpa tumpang tindih: peristiwa mulai/delta per pembicara berurutan, tidak ada delta pembicara lama sesudah yang baru mulai; teks gelembung = teks tersimpan', async () => {
  const s = sesi(); const { r, ev } = await kirim(s, 'rapat tim marketing'); const urut = ev.filter((e) => e.jenis === 'mulai').map((e) => e.speaker.id);
  assert.deepEqual(urut, r.thread.map((m) => m.speaker.id), 'urutan pembicara = urutan giliran');
  let terakhir = null; const sudah = new Set(); for (const e of ev.filter((x) => x.jenis === 'mulai' || x.jenis === 'delta')) { if (e.jenis === 'mulai') { terakhir = e.speaker.id; sudah.add(terakhir); } else assert.equal(e.speaker.id, terakhir, 'delta hanya dari pembicara yang sedang giliran'); }
  for (const [i, m] of r.thread.entries()) { const teks = ev.filter((e) => e.jenis === 'delta' && e.speaker.id === m.speaker.id).map((e) => e.teks); assert.ok(teks.some((t) => m.say.includes(t.replace(/^\*\*Ringkasan rapat\*\*\n/, ''))) || m.say.includes('Ringkasan') || i === 0, `gelembung ${i} = teks tersimpan`); }
});

test('C. jawaban kembar antar anggota terdeteksi: diminta ulang sekali lalu cadangan spesifik peran; tidak ada dua anggota dengan kalimat sama; tanpa kalimat imperatif', async () => {
  pm.setChat(async () => hasil('Pastikan semua materi review disiapkan sebelum jumat. Kirim undangan sekarang.'));
  const { r } = await kirim(sesi(), 'rapat tim marketing'); const anggota = r.thread.slice(1, -1).map((m) => m.say);
  assert.equal(new Set(anggota).size, anggota.length, 'tiap anggota berbeda'); for (const m of r.thread) assert.doesNotMatch(m.say.replace('**Ringkasan rapat**', ''), /(^|\n|\.\s)(Pastikan|Kirim)\b/);
  for (const m of r.thread.slice(1, -1)) assert.ok(m.say.length <= 900, 'batas panjang');
});

test('D. model lambat (melewati batas waktu giliran) atau gagal: rapat tetap jalan dengan cadangan, tanpa galat mentah', async () => {
  pm.setChat(() => new Promise(() => {}));   // tak pernah selesai
  const t0 = Date.now(); const a = await kirim(sesi(), 'rapat tim marketing'); assert.equal(a.r.rapat.aktif, true); assert.ok(a.r.thread.length >= 4); assert.doesNotMatch(JSON.stringify(a.r), /waktu habis|Error|undefined/); assert.ok(Date.now() - t0 < 15000);
  await kirim(a.r.sessionId, 'akhiri rapat'); pm.setChat(async () => { throw new Error('429 kuota'); });
  const b = await kirim(sesi(), 'rapat tim sales'); assert.ok(b.r.thread.length >= 4); assert.doesNotMatch(JSON.stringify(b.r.thread), /429|kuota/);
});

test('D. galat di tengah rapat (klien putus saat streaming): rapat DITUTUP BERSIH (selesai, notulen, peserta pulang), bukan yatim', async () => {
  const s = sesi(); let k = 0; const sebelum = catatNotulen();
  const r = await ce.turn({ userId: 'owner', sessionId: s, input: 'rapat tim marketing', emit: (e) => { if (e.jenis === 'delta' && ++k === 3) throw new Error('klien putus'); } });
  assert.equal(r.rapat.selesai, true); assert.ok(!conv(s).rapatAktif); assert.equal(catatNotulen(), sebelum + 1); assert.match(r.say, /kendala teknis|Rapat selesai/);
  for (const id of r.rapat.peserta) assert.ok(emp(id).meetingUntil <= Date.now() + 30000);
});

test('D/A. "Akhiri" dari mana pun: menyela putaran yang masih sibuk (tanpa menunggu semua giliran), selesai terkirim TEPAT sekali, notulen tersimpan', async () => {
  pm.setChat(async () => { await new Promise((ok) => setTimeout(ok, 120)); n++; return hasil(`Giliran ${n} dari sisi peranku.`); });
  const s = sesi(); const sebelum = catatNotulen(); const jalan = kirim(s, 'rapat tim marketing');
  await new Promise((ok) => setTimeout(ok, 300)); const ack = await kirim(s, 'akhiri rapat'); assert.match(ack.r.say, /kututup/);
  const { r, ev } = await jalan; assert.equal(r.rapat.selesai, true); assert.ok(r.thread.length < 6); assert.equal(ev.filter((e) => e.jenis === 'rapat' && e.rapat.selesai).length, 1, 'selesai dipancarkan sekali'); assert.equal(catatNotulen(), sebelum + 1); assert.ok(!conv(s).rapatAktif);
});

test('C. Owner menyela: dijawab dalam rapat (ketua + rekan bergiliran), tidak memicu rapat kedua atau chat acak; "ayo rapat" saat berjalan = tawaran, bukan rapat baru', async () => {
  const s = sesi(); const a = await kirim(s, 'rapat tim marketing'); const b = await kirim(s, 'bagaimana strategi promosi akhir tahun?');
  assert.equal(b.r.rapat.id, a.r.rapat.id); assert.ok(b.r.thread.length >= 2, 'ketua + minimal satu rekan'); assert.equal(b.r.thread[0].speaker.id, a.r.rapat.ketua.id); assert.equal(b.ev.filter((e) => e.jenis === 'rapat').length, 0);
  const c = await kirim(s, 'ayo rapat'); assert.deepEqual(c.r.options.map((x) => x.id), ['rapat:akhiri', 'rapat:gantipilih', 'rapat:lanjut']); assert.equal(conv(s).rapatAktif.kontrak.id, a.r.rapat.id);
  const d = await kirim(s, '', { choiceId: 'rapat:gantipilih' }); assert.equal(d.r.pemilihRapat, true); const e = await kirim(s, 'sales'); assert.deepEqual(e.r.rapat.divisi, ['sales']); assert.notEqual(e.r.rapat.id, a.r.rapat.id);
});

test('D. pemulihan: rapat menggantung 10 menit, melewati 60 menit, atau tertinggal dari server sebelum restart -> ditutup bersih lewat sapuan/detail dengan notulen; klien membaca rapatTutup', async () => {
  for (const [nama, ubah] of [['diam', (ra) => { ra.terakhir = 0; }], ['terlalu lama', (ra) => { ra.kontrak.mulaiAt = Date.now() - 61 * 60000; ra.terakhir = Date.now(); }], ['restart server', (ra) => { ra.boot = 1; ra.sibuk = true; }]]) {
    const s = sesi(); const r = await kirim(s, 'rapat tim marketing'); const sebelum = catatNotulen(); ubah(conv(s).rapatAktif);
    const d = ce.detail('owner', s); assert.equal(d.rapatAktif, null, nama); assert.equal(d.rapatFase, 'idle'); assert.equal(d.rapatTutup.id, r.r.rapat.id); assert.equal(d.rapatTutup.selesai, true); assert.equal(catatNotulen(), sebelum + 1, `notulen ${nama}`);
    for (const id of r.r.rapat.peserta) assert.ok(emp(id).meetingUntil <= Date.now() + 30000, `${nama}: peserta pulang`);
  }
});

test('D. detail percakapan memuat kontrak rapat aktif (klien bergabung kembali setelah reload): rapatAktif.kontrak lengkap + rapatFase; menghapus percakapan menutup rapat', async () => {
  const s = sesi(); const a = await kirim(s, 'rapat tim marketing'); const d = ce.detail('owner', s);
  assert.equal(d.rapatFase, 'berjalan'); assert.equal(d.rapatAktif.id, a.r.rapat.id); assert.equal(d.rapatAktif.ke, 'Rapat Marketing'); assert.equal(d.rapatAktif.aksi[0].id, 'rapat:akhiri'); assert.deepEqual(d.rapatAktif.kontrak.duduk, a.r.rapat.duduk); assert.equal(d.rapatAktif.kontrak.versi, 2); assert.equal(d.rapatAktif.kontrak.aktif, true);
  const sebelum = catatNotulen(); ce.remove('owner', s); assert.equal(catatNotulen(), sebelum + 1); for (const id of a.r.rapat.peserta) assert.ok(emp(id).meetingUntil <= Date.now() + 30000);
});

test('E. kontrak ke klien: setiap hasil giliran memuat rapatAktif (banner) dan rapatFase; berubah idle setelah akhir; field baru tidak mengubah field lama', async () => {
  const s = sesi(); const x = await kirim(s, 'halo'); assert.equal(x.r.rapatAktif, null); assert.equal(x.r.rapatFase, 'idle');
  const a = await kirim(s, 'rapat tim marketing'); for (const k of ['id', 'judul', 'bentuk', 'ketua', 'peserta', 'pesertaDetail', 'duduk', 'berdiri', 'tidakMuat', 'divisi', 'divisiNama', 'pemain', 'ruang', 'selesai', 'mulaiAt']) assert.ok(k in a.r.rapat, k);
  assert.equal(a.r.rapatFase, 'berjalan'); assert.equal(a.r.rapatAktif.sejak, a.r.rapat.mulaiAt); assert.equal(a.r.rapatAktif.peserta.length, a.r.rapat.peserta.length); assert.equal(a.r.rapat.aktif, true);
  const b = await kirim(s, 'akhiri rapat'); assert.equal(b.r.rapatAktif, null); assert.equal(b.r.rapatFase, 'idle'); assert.equal(b.r.rapat.aktif, false); assert.equal(b.r.rapat.selesai, true); assert.ok(b.r.rapat.notulen, 'judul notulen ikut di kontrak selesai');
  const note = db().notes.find((nn) => nn.title === b.r.rapat.notulen); assert.ok(note && /Pembicaraan/.test(note.content) && /Keputusan dan tindak lanjut/.test(note.content), 'notulen bisa dibuka lagi');
});

test('filter imperatif rapat memeriksa SETIAP kalimat; jalur obrolan biasa tetap hanya baris pertama', () => {
  assert.equal(chat.keOrangPertama('Menurutku bagus. Kirim email sekarang.', '', { semua: true }), 'Menurutku bagus. Aku kirim email sekarang.');
  assert.equal(chat.keOrangPertama('Menurutku bagus. Kirim email sekarang.', ''), 'Menurutku bagus. Kirim email sekarang.');
});

test('pembatalan pertanyaan memilih + nomor sah memilih divisi yang benar urut tombol', async () => {
  const s = sesi(); const q = await kirim(s, 'mulai rapat'); const idx = q.r.options.findIndex((x) => x.id === 'rapat:fin') + 1; const r = await kirim(s, String(idx)); assert.deepEqual(r.r.rapat.divisi, ['fin']);
  await kirim(s, 'akhiri rapat'); await kirim(s, 'ayo rapat'); const t = await kirim(s, 'batal'); assert.ok(!conv(s).rapatTunggu); assert.equal(t.r.rapatFase, 'idle');
});
