// Kontrak rapat -> klien Kantor 3D: bentuk (perorangan, divisi, antar-divisi, semua), ruang nyata, kapasitas, tanpa AI, id valid, sinyal selesai. Model tiruan; tanpa biaya.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-rruang-'));
process.env.GROQ_API_KEY = ''; process.env.ANTHROPIC_API_KEY = '';

const store = await import('../server/penyimpanan/store.js');
const pm = await import('../server/pemandu.js');
const ce = await import('../server/chat-engine.js');
const rr = await import('../server/ruang-rapat.js');
store.load();
import { beforeEach } from 'node:test';
beforeEach(async () => { for (const c of Object.values(store.get().chat?.convs || {})) if (c.rapatAktif) await ce.turn({ userId: 'owner', sessionId: c.id, input: 'akhiri rapat' }); });   // satu rapat aktif per pengguna: tiap kasus mulai dari nol
const db = () => store.get();
const mock = async () => ({ balasan: 'Menurutku ini perlu dibahas bersama.', saran: [], alat: 'tidak', kueri: '', tambahan: [], kerja: false, judul: '', pilihan: false, kutipan: [] });
pm.setChat(mock);
const kirim = (input, extra = {}) => { const ev = []; return ce.turn({ userId: 'owner', sessionId: ce.create('owner', {}).id, input, emit: (e) => ev.push(e), ...extra }).then((r) => ({ r, ev })); };
const valid = (rap) => { for (const id of rap.peserta) assert.ok(db().employees.some((e) => e.id === id), `id agen valid: ${id}`); };
const KEYS = ['id', 'judul', 'bentuk', 'ketua', 'peserta', 'pesertaDetail', 'duduk', 'berdiri', 'tidakMuat', 'divisi', 'divisiNama', 'pemain', 'ruang', 'selesai', 'mulaiAt'];

test('kapasitas ruang di server cocok dengan kursi sungguhan di office3d.js (penjaga denah)', () => {
  const sumber = fs.readFileSync(new URL('../public/js/office3d.js', import.meta.url), 'utf8');
  const blok = sumber.slice(sumber.indexOf("if (r.kind === 'conference')"), sumber.indexOf("if (r.kind === 'library')"));
  const kursi = Number(/for \(let k = 0; k < (\d+); k\+\+\) for \(const s2 of \[-1, 1\]\)/.exec(blok)?.[1]) * 2;
  const berdiri = (blok.match(/'stand', 'meeting'/g) || []).length;
  assert.equal(rr.RUANG_RAPAT[0].kursi, kursi, 'kursi duduk'); assert.equal(rr.RUANG_RAPAT[0].berdiri, berdiri, 'titik berdiri');
  assert.match(sumber, /id: 'conference', kind: 'conference'/);
});

test('perorangan: "rapat dengan Maya" = rapat berdua, Maya ketuanya, ruang nyata, pemain ikut, selesai di hasil akhir', async () => {
  const { r, ev } = await kirim('rapat dengan Maya soal promosi');
  const rap = r.rapat; for (const k of KEYS) assert.ok(k in rap, `field ${k}`);
  assert.equal(rap.bentuk, 'perorangan'); assert.deepEqual(rap.peserta, ['maya']); assert.equal(rap.ketua.id, 'maya'); assert.equal(rap.pemain, true); assert.equal(rap.selesai, false, 'rapat tetap berjalan sampai diakhiri');
  assert.equal(rap.ruang.id, 'conference'); valid(rap); assert.equal(r.thread.length, 1);
  const mulai = ev.find((e) => e.jenis === 'rapat'); assert.equal(mulai.rapat.selesai, false); assert.equal(mulai.rapat.id, rap.id, 'id sama di kedua penyampaian');
});

test('satu divisi: ketua + anggota nyata Marketing, urutan tempat ketua dulu, status meeting dipasang lalu dipulangkan', async () => {
  const { r, ev } = await kirim('rapat tim marketing');
  const rap = r.rapat; assert.equal(rap.bentuk, 'divisi'); assert.deepEqual(rap.divisi, ['mkt']); assert.equal(rap.peserta[0], rap.ketua.id); assert.ok(rap.peserta.length >= 3 && rap.peserta.length <= 4);
  for (const id of rap.peserta) assert.equal(db().employees.find((e) => e.id === id).divisionId, 'mkt'); valid(rap);
  assert.deepEqual(rap.duduk, rap.peserta); assert.deepEqual(rap.berdiri, []); assert.deepEqual(rap.tidakMuat, []);
  for (const id of rap.peserta) { const e = db().employees.find((x) => x.id === id); assert.equal(e.status, 'meeting', `${e.name} berstatus rapat`); assert.ok(e.meetingUntil > Date.now() + 60000, 'tetap di ruang selama rapat berjalan'); }
  assert.equal(ev.filter((e) => e.jenis === 'rapat').length, 1);
});

test('antar divisi: "rapat marketing dan sales" memanggil aray sebagai ketua + wakil kedua divisi', async () => {
  const { r } = await kirim('rapat marketing dan sales');
  const rap = r.rapat; assert.equal(rap.bentuk, 'antar-divisi'); assert.deepEqual([...rap.divisi].sort(), ['mkt', 'sales']); assert.equal(rap.ketua.id, db().employees.find((e) => e.isMaster).id);
  const div = new Set(rap.peserta.map((id) => db().employees.find((e) => e.id === id).divisionId)); assert.ok(div.has('mkt') && div.has('sales')); assert.ok(rap.peserta.length <= 9); valid(rap);
});

test('semua divisi dibatasi sensible: 8 divisi, ketua saja, sisanya dilaporkan', async () => {
  const { r } = await kirim('rapat semua divisi');
  const rap = r.rapat; assert.equal(rap.bentuk, 'semua'); assert.equal(rap.divisi.length, 8); assert.equal(rap.peserta.length, 9, 'aray + 8 ketua'); assert.ok(rap.dibatasi.divisiTersisih.length > 0, 'Owner diberi tahu divisi yang belum ikut'); valid(rap);
  for (const id of rap.peserta.slice(1)) assert.ok(db().employees.find((e) => e.id === id).isLead);
});

test('kapasitas melebihi kursi: daftar berdiri lalu tidakMuat; ruang yang muat dipilih, bila tak ada pakai yang terbesar', () => {
  const ids = Array.from({ length: 16 }, (_, i) => `p${i}`); const ruang = rr.pilihRuang(16, null);
  const t = rr.tataTempat(ids, ruang); assert.equal(t.duduk.length, 12); assert.equal(t.berdiri.length, 2); assert.deepEqual(t.tidakMuat, ['p14', 'p15']); assert.equal(t.duduk[0], 'p0', 'ketua dulu');
  const kecil = [{ id: 'k', nama: 'K', tipe: 'rapat', kursi: 4, berdiri: 0 }, { id: 'b', nama: 'B', tipe: 'rapat', kursi: 10, berdiri: 2 }];
  assert.equal(rr.pilihRuang(3, null, { ruang: kecil }).id, 'k', 'terkecil yang muat'); assert.equal(rr.pilihRuang(9, null, { ruang: kecil }).id, 'b'); assert.equal(rr.pilihRuang(50, null, { ruang: kecil }).id, 'b', 'terbesar bila tak ada yang muat');
  assert.equal(rr.pilihRuang(5, { divisionId: 'mkt' }, { ruang: [], divisions: db().divisions }).tipe, 'divisi', 'tanpa ruang rapat: ruang divisi ketua');
});

test('tanpa AI: kontrak sama dan rapat tetap berjalan (cadangan deterministik)', async () => {
  pm.setChat(null);
  try { const { r } = await kirim('rapat tim marketing'); assert.equal(r.rapat.bentuk, 'divisi'); assert.equal(r.rapat.selesai, false); assert.ok(r.thread.length >= 4); valid(r.rapat); }
  finally { pm.setChat(mock); }
});
