// Kontrak niat RAPAT: niat tersendiri (bukan obrolan/kerja), divisi nyata, ketua membuka, anggota nyata bicara, ketua meringkas; balasan orang pertama; cadangan tanpa AI.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-rapat-'));
process.env.GROQ_API_KEY = ''; process.env.ANTHROPIC_API_KEY = '';

const store = await import('../server/penyimpanan/store.js');
const pm = await import('../server/pemandu.js');
const ce = await import('../server/chat-engine.js');
const chat = await import('../server/pemandu-chat.js');
const router = await import('../server/chat-router.js');
store.load();
import { beforeEach } from 'node:test';
beforeEach(async () => { for (const c of Object.values(store.get().chat?.convs || {})) if (c.rapatAktif) await ce.turn({ userId: 'owner', sessionId: c.id, input: 'akhiri rapat' }); });   // satu rapat aktif per pengguna: tiap kasus mulai dari nol
const db = () => store.get();
const aray = () => db().employees.find((e) => e.isMaster);
const kirim = (s, input, extra = {}) => ce.turn({ userId: 'owner', sessionId: s, input, ...extra });
const baru = () => ce.create('owner', {}).id;
const mkt = () => db().employees.filter((e) => e.divisionId === 'mkt' && e.type === 'ai');
const goals = () => db().tasks.filter((t) => t.kind === 'goal').length;
const isiLeak = 'Pastikan semua materi review disiapkan. Kirim undangan sekarang.';
let balasModel = isiLeak;
pm.setChat(async () => ({ balasan: balasModel, saran: [], alat: 'tidak', kueri: '', tambahan: [], kerja: false, judul: '', pilihan: false, kutipan: [] }));

test('niat rapat terdeteksi sebagai niat tersendiri; pertanyaan/hasil rapat lama bukan', () => {
  for (const t of ['siapkan rapat sekarang', 'rapat tim marketing', 'ajak marketing rapat', 'meeting', 'briefing pagi', 'standup tim', 'kumpul tim', 'mana teman temanmu marketing gimana sih disuruh rapat malah ngejawab sendiri']) assert.equal(router.niatRapat(t), true, t);
  for (const t of ['kapan rapat terakhir?', 'buat notulensi rapat', 'hasil rapat kemarin gimana', 'halo', 'kamu lagi apa']) assert.equal(router.niatRapat(t), false, t);
});

test('"siapkan rapat sekarang" tanpa divisi: satu pertanyaan pendek dengan pilihan divisi nyata bernomor, tanpa "hasilnya berupa apa", tanpa pekerjaan', async () => {
  const sebelum = goals(); const r = await kirim(baru(), 'siapkan rapat sekarang');
  assert.match(r.say, /^Rapat mana\?/); assert.doesNotMatch(r.say, /hasilnya berupa apa|Siap, aku bisa mengerjakan/i);
  const label = r.options.map((x) => x.label); assert.ok(!/^\d+\. /.test(label[0]) && label.at(-1) === 'Semua divisi', label.join('|')); assert.ok(r.say.length < 120, 'teks hanya pertanyaan pendek (tanpa daftar dobel)');
  for (const x of r.options.filter((y) => y.id !== 'rapat:semua')) { assert.match(x.id, /^rapat:/); assert.ok(db().divisions.some((d) => `rapat:${d.id}` === x.id), `divisi nyata: ${x.id}`); }
  assert.equal(goals(), sebelum); assert.notEqual(r.kind, 'confirm');
});

test('memilih divisi dari tombol menjalankan rapat sungguhan', async () => {
  const s = baru(); const q = await kirim(s, 'siapkan rapat sekarang');
  const r = await kirim(s, '', { choiceId: q.options[0].id });
  assert.ok(r.thread.length >= 4, `ketua + anggota + ringkasan: ${r.thread.length}`); assert.equal(r.rapat.divisiNama, db().divisions.find((d) => `rapat:${d.id}` === q.options[0].id).name);
});

test('"rapat tim marketing": ketua Marketing membuka, 2-3 anggota Marketing NYATA bicara satu kali, ketua meringkas; satu pesan = satu balon', async () => {
  const r = await kirim(baru(), 'rapat tim marketing');
  const ids = r.thread.map((m) => m.speaker.id); const ketua = mkt().find((e) => e.isLead);
  assert.equal(ids[0], ketua.id, 'ketua membuka'); assert.equal(ids.at(-1), ketua.id, 'ketua meringkas'); assert.match(r.thread.at(-1).say, /Ringkasan rapat/);
  const anggota = ids.slice(1, -1); assert.ok(anggota.length >= 2 && anggota.length <= 3, `anggota ${anggota.length}`); assert.equal(new Set(anggota).size, anggota.length, 'tiap anggota satu giliran');
  for (const id of anggota) { const e = db().employees.find((x) => x.id === id); assert.equal(e.divisionId, 'mkt', `${e.name} anggota Marketing nyata`); assert.ok(!e.isLead); }
  for (const m of r.thread) { const e = db().employees.find((x) => x.id === m.speaker.id); assert.equal(m.speaker.nama, e.name); assert.equal(m.speaker.peran, e.title); }
  assert.ok(!ids.includes('maya-lain') && r.thread.every((m) => !/legal|tiara/i.test(m.speaker.nama)), 'bukan agen divisi lain (bug Tiara/Legal)');
  const c = db().chat.convs[r.convId]; assert.equal(c.msgs.filter((m) => m.role === 'user').length, 1); assert.equal(c.msgs.filter((m) => m.role !== 'user').length, r.thread.length);
});

test('keluhan "disuruh rapat malah ngejawab sendiri" + marketing = rapat Marketing sungguhan, bukan jawaban satu agen', async () => {
  const r = await kirim(baru(), 'mana teman temanmu marketing gimana sih disuruh rapat malah ngejawab sendiri');
  assert.ok(r.thread.length >= 4); assert.ok(new Set(r.thread.map((m) => m.speaker.id)).size >= 3);
});

test('balasan model berpola imperatif ("Pastikan...", "Kirim...") diubah ke orang pertama tanpa panggilan model tambahan', async () => {
  let n = 0; pm.setChat(async () => { n++; return { balasan: isiLeak, saran: [], alat: 'tidak', kueri: '', tambahan: [], kerja: false, judul: '', pilihan: false, kutipan: [] }; });
  const r = await kirim(baru(), 'rapat tim marketing');
  for (const m of r.thread) assert.doesNotMatch(m.say.replace('**Ringkasan rapat**', ''), /(^|\n|\.\s)(Pastikan|Kirim|Berikan|Buat)\b/, m.say);
  assert.match(r.thread[0].say, /^Aku pastikan semua materi review disiapkan\. Aku kirim undangan sekarang\.$/);
  assert.ok(n >= r.thread.length && n <= r.thread.length + 3, `satu panggilan per giliran; ulang hanya untuk jawaban kembar (maks satu per anggota): ${n}`);
  const u = await kirim(baru(), 'pastikan semua materi review sudah disiapkan', { fokus: 'reno' });
  assert.doesNotMatch(JSON.stringify(u.thread || u.say), /"Pastikan|"Berikan/);
  assert.equal(chat.keOrangPertama('Langkah: 1. Buat daftar. 2. Kirim.', 'bagaimana cara membuat daftar'), 'Langkah: 1. Buat daftar. 2. Kirim.', 'jawaban cara-cara dibiarkan');
  assert.equal(chat.keOrangPertama('Menurutku Buat itu bagus.', ''), 'Menurutku Buat itu bagus.');
  pm.setChat(async () => ({ balasan: balasModel, saran: [], alat: 'tidak', kueri: '', tambahan: [], kerja: false, judul: '', pilihan: false, kutipan: [] }));
});

test('tanpa AI: cadangan deterministik tetap rapat yang masuk akal (agenda dari divisi, giliran dari peran), bukan teks generik', async () => {
  pm.setChat(null);
  const r = await kirim(baru(), 'rapat tim marketing');
  assert.ok(r.thread.length >= 4); assert.match(r.thread[0].say, /Aku buka rapat Marketing\. Agenda singkat/);
  for (const m of r.thread.slice(1, -1)) { const e = db().employees.find((x) => x.id === m.speaker.id); assert.ok(m.say.includes(e.title), `giliran ${e.name} berdasar perannya`); }
  assert.match(r.thread.at(-1).say, /Keputusan belum ada/); assert.doesNotMatch(JSON.stringify(r.thread), /belum tersambung/);
  pm.setChat(async () => ({ balasan: balasModel, saran: [], alat: 'tidak', kueri: '', tambahan: [], kerja: false, judul: '', pilihan: false, kutipan: [] }));
});

test('aturan lama tetap: nama orang tertentu + rapat memakai jalur lama; obrolan bebas tetap bawaan; prompt memuat prinsip orang pertama', async () => {
  const r = await kirim(baru(), 'halo kamu reno ya'); assert.deepEqual(r.thread ? r.thread.map((m) => m.speaker.id) : [r.speaker.id], ['reno']);
  const s = await kirim(baru(), 'kamu lagi apa'); assert.notEqual(s.kind, 'confirm');
  const p = await import('../server/otak/perilaku-obrolan.js'); assert.match(p.bangunSistem({}), /Jangan membuka dengan kalimat perintah kepada pihak lain/);
});
