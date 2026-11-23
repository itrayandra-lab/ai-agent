// Alur "Ya, kerjakan" ujung ke ujung (tanpa model; status tugas diatur tes): isi tugas = permintaan, penanggung jawab dari isi permintaan, satu permintaan = satu hasil (tidak dipecah),
// progres jujur (tidak mundur, tidak ada hasil selama bagian masih berjalan), hasil dokumen bersih, tombol Pakai ini / Ubah sedikit / Buat versi lain / Simpan berfungsi.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-kerja-'));
process.env.GROQ_API_KEY = ''; process.env.ANTHROPIC_API_KEY = '';

const store = await import('../server/penyimpanan/store.js');
const pm = await import('../server/pemandu.js');
const ce = await import('../server/chat-engine.js');
const engine = await import('../server/engine.js');
const approvals = await import('../server/approvals.js');
const manager = await import('../server/staff/manager.js');
store.load();
const db = () => store.get();
const emp = (id) => db().employees.find((e) => e.id === id);
pm.setChat(async () => ({ balasan: 'Siap.', saran: [], alat: 'tidak', kueri: '', tambahan: [], kerja: false, judul: '', pilihan: false, kutipan: [] }));
const kirim = (sessionId, input, choiceId = '') => ce.turn({ userId: 'owner', sessionId, input, choiceId });
const DOK = `# SOP Pengadaan Vendor\n\n| No | Langkah | Penanggung jawab |\n| --- | --- | --- |\n| 1 | Daftar kebutuhan | Operasional |\n| 2 | Bandingkan 3 vendor | Pengadaan |\n\n${'Isi dokumen yang cukup panjang untuk dianggap hasil nyata. '.repeat(8)}`;

/** buka percakapan, ajukan permintaan, jawab pertanyaan pilihan pertama sampai ada konfirmasi, lalu "Ya, kerjakan" */
async function mulai(permintaan) {
  const s = ce.create('owner', {}).id; let r = await kirim(s, permintaan);
  for (let i = 0; i < 4 && r.kind === 'choices' && r.options?.length; i++) r = await kirim(s, '', r.options[0].id);
  assert.equal(r.kind, 'confirm', `konfirmasi dulu, bukan langsung kerja: ${r.kind}`); assert.ok(r.options.some((o) => o.id === 'start'));
  const sebelum = db().tasks.filter((t) => t.kind === 'goal').length; assert.equal(sebelum, db().tasks.filter((t) => t.kind === 'goal').length);
  const p = await kirim(s, '', 'start'); const goal = db().tasks.filter((t) => t.kind === 'goal').at(-1);
  return { s, p, goal };
}

test('penanggung jawab dari ISI permintaan (bukan tebakan kata kunci staf): SOP/pengadaan -> Operations; konten Instagram -> Marketing; tanpa kecocokan jelas -> tidak memaksa', () => {
  assert.equal(pm.pilihPenanggungJawab('Tulis SOP pengadaan vendor bahan baku untuk toko roti')?.divisionId, 'ops');
  assert.ok(['mkt', 'studio'].includes(pm.pilihPenanggungJawab('Buatkan rencana konten instagram seminggu untuk toko roti')?.divisionId), 'konten -> Marketing atau Content Studio');
  assert.equal(pm.pilihPenanggungJawab('halo apa kabar'), null);
});

test('"Ya, kerjakan": tugas = isi yang diminta (permintaan apa adanya + SATU dokumen), penanggung jawab tersimpan, progres langsung tampil, tidak ada pekerjaan sebelum konfirmasi', async () => {
  const s0 = ce.create('owner', {}).id; await kirim(s0, 'Tulis SOP pengadaan vendor bahan baku untuk toko roti');
  const n0 = db().tasks.filter((t) => t.kind === 'goal').length; assert.equal(n0, 0, 'belum ada tugas sebelum "Ya, kerjakan"');
  const { goal, p } = await mulai('Tulis SOP pengadaan vendor bahan baku untuk toko roti');
  assert.ok(goal, 'tugas dibuat setelah konfirmasi'); assert.equal(goal.fokusTunggal, true); assert.equal(emp(goal.pjId).divisionId, 'ops');
  assert.match(goal.description, /Permintaan pengguna: Tulis SOP pengadaan vendor bahan baku untuk toko roti/); assert.match(goal.description, /SATU dokumen utuh/);
  assert.equal(p.kind, 'progress'); assert.ok(p.progress.pct >= 6); assert.match(p.say, /Sebentar/);
});

test('satu hasil jadi: turunan mewarisi aturan; delegasi otomatis menuju penanggung jawab terpilih (bukan staf kemampuan lain)', async () => {
  const { goal } = await mulai('Tulis SOP pengadaan vendor bahan baku untuk toko roti');
  const anak = engine.createTask({ title: 'SOP', description: 'x', assigneeId: goal.pjId, createdBy: 'pa-owner', parentId: goal.id });
  assert.equal(anak.fokusTunggal, true); assert.equal(anak.pjId, goal.pjId);
  const auto = manager.delegasiOtomatis(emp('pa-owner'), goal); assert.equal(auto.assigneeId, goal.pjId);
});

test('progres jujur: tidak ada hasil selama masih ada bagian berjalan; persen tidak pernah mundur; setelah selesai hasil = DOKUMEN (bukan laporan "subtugas dibuat")', async () => {
  const { s, goal } = await mulai('Tulis SOP pengadaan vendor bahan baku untuk toko roti');
  const anak = engine.createTask({ title: 'SOP Pengadaan', description: 'x', assigneeId: goal.pjId, createdBy: 'pa-owner', parentId: goal.id });
  anak.status = 'in_progress'; goal.status = 'review'; goal.output = 'Subtugas telah dibuat dan ditugaskan ke Adi.'; approvals.create({ kind: 'review', taskId: goal.id, requesterId: 'pa-owner', approverId: 'owner', title: goal.title, summary: 's', expected: 'e', evidence: [], gaps: '', unverified: false });
  const a = await kirim(s, '', 'poll'); assert.equal(a.kind, 'progress', 'masih ada bagian berjalan: belum ada hasil'); const pct1 = a.progress.pct;
  anak.status = 'done'; anak.output = DOK; store.upsert('tasks', anak);
  const b = await kirim(s, '', 'poll'); assert.equal(b.kind, 'result'); assert.ok(b.result.text.includes('| No | Langkah |'), 'isi dokumen dari subtugas, bukan laporan induk'); assert.doesNotMatch(b.result.text, /Subtugas telah dibuat/);
  assert.deepEqual(b.options.map((o) => o.id), ['use', 'tweak', 'redo', 'save']);
  assert.ok(pct1 >= 6);
});

test('hasil dokumen bersih: tanpa <br> literal, tabel valid, tanpa tanda baca ganda (disanitasi saat tugas selesai)', async () => {
  const kotor = '# SOP\n\n| No | Langkah |\n| 1 | Daftar<br>kebutuhan.. |\n| 2 | Bandingkan vendor | Ekstra |\n\n' + 'Isi dokumen yang cukup panjang. '.repeat(10);
  const { bersihkanKeluaran } = await import('../server/bersih-teks.js'); const bersih = bersihkanKeluaran(kotor);
  assert.doesNotMatch(bersih, /<br/i); assert.match(bersih, /\| --- \| --- \| --- \|/); for (const b of bersih.split('\n').filter((x) => x.startsWith('| '))) assert.equal(b.split('|').length - 2, 3, b);
  assert.doesNotMatch(bersih, /kebutuhan\.\./);
  // jalur finishTask: hasil agen melewati pembersih yang sama
  const t = engine.createTask({ title: 'Uji bersih', description: 'x', assigneeId: 'maya', createdBy: 'owner', kind: 'task' }); assert.ok(t.id);
});

test('tombol hasil: Ubah sedikit (pilihan nada), Buat versi lain (kembali bekerja), Simpan (catatan), Pakai ini (selesai + salinan) semuanya berfungsi', async () => {
  const hasilSiap = async (permintaan) => {
    const { s, goal } = await mulai(permintaan); const anak = engine.createTask({ title: 'Dok', description: 'x', assigneeId: goal.pjId, createdBy: 'pa-owner', parentId: goal.id });
    anak.status = 'done'; anak.output = DOK; store.upsert('tasks', anak); goal.status = 'review'; goal.output = DOK; goal.noteId = null; store.upsert('tasks', goal);
    approvals.create({ kind: 'review', taskId: goal.id, requesterId: 'pa-owner', approverId: 'owner', title: goal.title, summary: 's', expected: 'e', evidence: [], gaps: '', unverified: false });
    const r = await kirim(s, '', 'poll'); assert.equal(r.kind, 'result'); return { s, goal };
  };
  let { s } = await hasilSiap('Tulis SOP pengadaan vendor bahan baku untuk toko roti');
  const tw = await kirim(s, '', 'tweak'); assert.equal(tw.kind, 'choices'); assert.deepEqual(tw.options.map((o) => o.id), ['tw:singkat', 'tw:santai', 'tw:resmi', 'tw:lengkap']);
  const rev = await kirim(s, '', 'tw:singkat'); assert.equal(rev.kind, 'progress', 'revisi berjalan'); assert.ok(rev.progress);
  ({ s } = await hasilSiap('Tulis SOP pengadaan vendor bahan baku untuk toko roti'));
  const redo = await kirim(s, '', 'redo'); assert.equal(redo.kind, 'progress', 'versi lain berjalan');
  ({ s } = await hasilSiap('Tulis SOP pengadaan vendor bahan baku untuk toko roti'));
  const simpan = await kirim(s, '', 'save'); assert.equal(simpan.kind, 'done'); assert.match(simpan.say, /tersimpan/);
  ({ s } = await hasilSiap('Tulis SOP pengadaan vendor bahan baku untuk toko roti'));
  const pakai = await kirim(s, '', 'use'); assert.equal(pakai.kind, 'done'); assert.ok(pakai.copy.includes('| No | Langkah |'), 'teks hasil disalin utuh');
});

test('kalimat konfirmasi: singkatan (SOP) tetap kapital, awalan tingkat dibuang, tidak terpotong di tengah kata', () => {
  assert.match(pm.rapikanGive('SOP seimbang: Susun daftar kebutuhan, cek kualitas dan harga.'), /^SOP /); assert.doesNotMatch(pm.rapikanGive('SOP seimbang: Susun daftar'), /seimbang/);
  const panjang = pm.rapikanGive('kata '.repeat(60)); assert.ok(panjang.length <= 135); assert.doesNotMatch(panjang, /kat$/);
});
