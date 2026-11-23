// Kontrak: bawaan percakapan = OBROLAN BEBAS. Wizard/kartu rencana hanya untuk niat kerja eksplisit. "nanti saja" kembali ngobrol.
// Satu pintu klasifikasi: pemandu-chat.niat (dipakai chat-engine.turn). Model tiruan; tanpa biaya.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-bebas-'));
process.env.GROQ_API_KEY = ''; process.env.ANTHROPIC_API_KEY = '';

const store = await import('../server/penyimpanan/store.js');
const pm = await import('../server/pemandu.js');
const ce = await import('../server/chat-engine.js');
const chat = await import('../server/pemandu-chat.js');
store.load();
const db = () => store.get();
const aray = () => db().employees.find((e) => e.isMaster);

let modelDipanggil = 0;
pm.setChat(async () => { modelDipanggil++; return { balasan: 'Lagi santai, kamu sendiri?', saran: [], alat: 'tidak', kueri: '', tambahan: [], kerja: true, judul: '', pilihan: false, kutipan: [] }; });   // kerja:true sengaja: model tidak boleh membuka wizard sendiri
let n = 0; const sid = () => `bebas-${++n}-${Date.now()}`;
const kirim = (s, input, extra = {}) => ce.turn({ userId: 'owner', sessionId: s, input, ...extra });
const tugasGoal = () => db().tasks.filter((t) => t.kind === 'goal').length;
const bukanWizard = (r, teks) => {
  assert.notEqual(r.kind, 'confirm', teks); assert.notEqual(r.kind, 'ask', teks); assert.notEqual(r.kind, 'topic', teks);
  assert.ok(!(r.options || []).some((x) => /^(delegate|other|start)$/.test(x.id)), `${teks}: tidak ada tombol wizard`);
  assert.doesNotMatch(JSON.stringify([r.say, r.notes, r.question]), /memecah ini menjadi tugas|Berapa banyak tim|Mau aku kerjakan sekarang|Serahkan ke kamu/i, teks);
};

const SANTAI = ['aray', '@aray', 'hi', 'halo', 'kamu lagi apa', 'kmau lagi apa', 'lagi ngapain nih', 'aku lagi capek banget hari ini', 'kepikiran bikin kafe kecil, menurutmu gimana', 'brainstorming yuk soal ide produk baru', 'bayangin kalau semua toko punya asisten sendiri', 'apa kabar', 'ide dong buat weekend'];
const KERJA = ['buatkan caption instagram untuk promo kopi', 'tolong susun rencana konten minggu depan', 'jadwalkan posting setiap senin', 'kerjakan laporan penjualan bulan ini', 'tugaskan Reno audit funnel', 'jalankan promo akhir pekan', 'mulai proyek peluncuran produk baru'];

test('klasifikasi niat terpusat: ucapan santai = obrolan, perintah kerja eksplisit = kerja, "nanti saja" = tunda', () => {
  for (const t of SANTAI) assert.equal(chat.niat(t), 'obrolan', t);
  for (const t of KERJA) assert.equal(chat.niat(t), 'kerja', t);
  for (const t of ['nanti saja', 'nanti aja deh', 'gak jadi', 'belum dulu', 'nggak usah']) assert.equal(chat.niat(t), 'tunda', t);
});

test('ucapan santai, sapaan, nama saja, curhat, brainstorming: mode obrolan tanpa kartu rencana/wizard dan tanpa pekerjaan', async () => {
  const sebelum = tugasGoal();
  for (const t of SANTAI) { const r = await kirim(sid(), t); bukanWizard(r, t); assert.ok(r.say && r.say.length > 0, t); }
  assert.equal(tugasGoal(), sebelum, 'tidak ada pekerjaan tanpa niat kerja');
});

test('bug Owner: "aray" lalu "kmau lagi apa" tetap obrolan (urutan persis), model tidak membuka wizard walau menandai kerja', async () => {
  const s = sid(); modelDipanggil = 0;
  const a = await kirim(s, 'aray'); bukanWizard(a, 'aray'); assert.equal(a.speaker.id, aray().id);
  const b = await kirim(s, 'kmau lagi apa'); bukanWizard(b, 'kmau lagi apa'); assert.equal(b.speaker.id, aray().id);
  assert.equal(pm.stageOf('owner', s), 'start', 'sesi tetap di awal, bukan di tengah wizard');
});

test('perintah kerja eksplisit tetap membuka kerja lewat kalimat konfirmasi; tidak ada pekerjaan sebelum "Ya, kerjakan"', async () => {
  const sebelum = tugasGoal();
  for (const t of KERJA.slice(0, 4)) { const r = await kirim(sid(), t); assert.ok(['confirm', 'ask', 'topic', 'choices'].includes(r.kind), `${t} -> ${r.kind}`); }
  assert.equal(tugasGoal(), sebelum, 'konfirmasi tetap wajib');
});

test('sedang di tengah wizard: ucapan santai melepas wizard dan kembali ngobrol; jawaban wizard tetap diterima', async () => {
  const s = sid();
  const k = await kirim(s, 'buatkan caption instagram untuk promo kopi'); assert.notEqual(pm.stageOf('owner', s), 'start', `wizard terbuka (${k.kind})`);
  const r = await kirim(s, 'kmau lagi apa'); bukanWizard(r, 'santai di tengah wizard'); assert.equal(pm.stageOf('owner', s), 'start');
  const s2 = sid(); await kirim(s2, 'buatkan caption instagram untuk promo kopi');
  const st = pm.stageOf('owner', s2);
  if (st === 'ask') { const j = await kirim(s2, '3 tim'); assert.notEqual(pm.stageOf('owner', s2), 'start', 'jawaban angka diterima wizard'); assert.ok(j); }
});

test('"nanti saja" menghentikan tawaran dan lanjut ngobrol tanpa menagih lagi', async () => {
  const s = sid();
  await kirim(s, 'buatkan caption instagram untuk promo kopi');
  const r = await kirim(s, 'nanti saja'); bukanWizard(r, 'nanti saja'); assert.match(r.say, /nanti saja|lanjut ngobrol/i); assert.equal(pm.stageOf('owner', s), 'start');
  const l = await kirim(s, 'oh iya, cuacanya panas ya hari ini'); bukanWizard(l, 'lanjut ngobrol');
});

test('model yang menandai "kerja" tidak membuka wizard (obrolan bebas bawaan)', async () => {
  const r = await kirim(sid(), 'kayaknya aku perlu rencana promosi yang lebih serius deh'); bukanWizard(r, 'keluh santai'); assert.ok(modelDipanggil > 0);
});

test('bukti Owner: "hi", "aray", "sini", "puteri", "kamu lagi apa", "kenapa aray yang jawab" berurutan: natural, tanpa kartu, penjawab benar, satu pesan = satu gelembung', async () => {
  pm.setChat(async ({ system }) => ({ balasan: `${/Kamu (\w+),/.exec(system)?.[1]} menjawab santai.`, saran: [], alat: 'tidak', kueri: '', tambahan: [], kerja: false, judul: '', pilihan: false, kutipan: [] }));
  const v = ce.create('owner', {}); const hasil = [];
  for (const t of ['hi', 'aray', 'sini', 'puteri', 'kamu lagi apa', 'kenapa aray yang jawab']) { const r = await ce.turn({ userId: 'owner', sessionId: v.id, input: t }); bukanWizard(r, t); hasil.push([t, (r.thread || [r]).map((m) => m.speaker?.id)]); }
  const by = Object.fromEntries(hasil);
  assert.deepEqual(by['sini'], [aray().id], '"sini" bukan nama dan bukan perintah');
  assert.deepEqual(by['puteri'], ['putri'], 'satu kata mirip nama = memanggil orang itu, dan DIA yang menjawab');
  assert.deepEqual(by['kamu lagi apa'], ['putri'], 'Putri memegang percakapan, aray tidak menyela');
  assert.deepEqual(by['kenapa aray yang jawab'], [aray().id], 'aray disebut: aray menjelaskan, tanpa kartu aksi');
  const c = db().chat.convs[v.id]; assert.equal(c.msgs.length, 12, '6 pesan pengguna + 6 balasan, tanpa ganda');
  assert.equal(c.msgs.filter((m) => m.role === 'user').length, 6);
});

test('saran cepat: prompt melarang saran arah kerja di obrolan santai', async () => {
  const p = await import('../server/otak/perilaku-obrolan.js');
  assert.match(p.bangunSistem({}), /JANGAN menyarankan membuat notulensi, menghubungi tim/);
});
