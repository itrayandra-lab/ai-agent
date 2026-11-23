// Kontrak follow grup: yang diikuti kamera = ketua/manager grup (atau satu orang itu), bisa diganti, dan tidak ada follow tertinggal.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { pilihKetua, dariKontak, berikutnya } from '../public/js/follow-grup.js';
const baca = (p) => fs.readFileSync(new URL('../public/js/' + p, import.meta.url), 'utf8');

const employees = [
  { id: 'aria', type: 'ai', isMaster: true, divisionId: 'exec' },
  { id: 'hendra', type: 'ai', divisionId: 'sales', isLead: true },
  { id: 'fina', type: 'ai', divisionId: 'sales' },
  { id: 'dewi', type: 'ai', divisionId: 'mkt' },
  { id: 'budi', type: 'ai', divisionId: 'mkt' },
  { id: 'pa1', type: 'ai', isPA: true, divisionId: 'mkt' },
  { id: 'owner', type: 'human' },
];
const divisions = [{ id: 'sales', leadId: 'hendra' }, { id: 'mkt', leadId: 'dewi' }];

test('satu orang: yang diikuti orang itu; manusia atau asisten pribadi tidak bisa diikuti', () => {
  assert.deepEqual(pilihKetua({ jenis: 'orang', id: 'fina', employees }), { ketua: 'fina', anggota: ['fina'] });
  assert.equal(pilihKetua({ jenis: 'orang', id: 'owner', employees }).ketua, null);
  assert.equal(pilihKetua({ jenis: 'orang', id: 'pa1', employees }).ketua, null);
});

test('divisi: ketuanya = pimpinan divisi dari data; tanpa leadId jatuh ke yang bertanda lead, lalu anggota pertama', () => {
  assert.equal(pilihKetua({ jenis: 'divisi', id: 'sales', employees, divisions }).ketua, 'hendra');
  assert.deepEqual(pilihKetua({ jenis: 'divisi', id: 'mkt', employees, divisions }).anggota, ['dewi', 'budi'], 'ketua di depan, tanpa asisten pribadi');
  assert.equal(pilihKetua({ jenis: 'divisi', id: 'sales', employees, divisions: [] }).ketua, 'hendra', 'tanpa data divisi: yang isLead');
  assert.equal(pilihKetua({ jenis: 'divisi', id: 'mkt', employees, divisions: [{ id: 'mkt', leadId: 'x' }] }).ketua, 'dewi', 'tanpa pimpinan valid: anggota pertama');
});

test('grup/ruang/rapat: koordinator, lalu ketua/pembuat/pemilik rapat, lalu pimpinan divisi, lalu anggota pertama', () => {
  assert.equal(pilihKetua({ jenis: 'grup', anggota: ['fina', 'aria', 'dewi'], employees, divisions }).ketua, 'aria', 'koordinator menang');
  assert.equal(pilihKetua({ jenis: 'ruang', anggota: ['fina', 'budi'], kanal: { createdBy: 'budi' }, employees, divisions }).ketua, 'budi', 'pembuat ruang');
  assert.equal(pilihKetua({ jenis: 'ruang', anggota: ['fina', 'budi', 'dewi'], rapat: { chairId: 'fina' }, kanal: { createdBy: 'budi' }, employees, divisions }).ketua, 'fina', 'pemimpin rapat mengalahkan pembuat');
  assert.equal(pilihKetua({ jenis: 'grup', anggota: ['fina', 'dewi'], employees, divisions }).ketua, 'dewi', 'pimpinan divisi');
  assert.equal(pilihKetua({ jenis: 'grup', anggota: ['budi', 'fina'], employees: employees.filter((e) => e.id !== 'dewi' && e.id !== 'hendra'), divisions: [] }).ketua, 'budi', 'anggota pertama');
  assert.deepEqual(pilihKetua({ jenis: 'grup', anggota: ['owner', 'pa1'], employees, divisions }), { ketua: null, anggota: [] }, 'tanpa AI yang bisa diikuti');
  const r = pilihKetua({ jenis: 'grup', anggota: ['fina', 'aria', 'fina', 'dewi'], employees, divisions }); assert.deepEqual(r.anggota, ['aria', 'fina', 'dewi'], 'ketua di depan, tanpa duplikat');
});

test('dari kontak Pesan: orang, divisi, grup, ruang, rapat', () => {
  const d = { employees, divisions, channels: [{ id: 'c1', kind: 'channel', members: ['fina', 'hendra'], createdBy: 'fina' }, { id: 'm1', kind: 'meeting', members: [], meetingId: 'mt1' }], meetings: [{ id: 'mt1', participantIds: ['budi', 'fina'], chairId: 'budi' }] };
  assert.equal(dariKontak({ orangId: 'fina' }, d).id, 'fina');
  assert.equal(dariKontak({ jenis: 'divisi', id: 'divisi:sales' }, d).id, 'hendra');
  assert.equal(dariKontak({ jenis: 'grup', anggota: [{ id: 'dewi' }, { id: 'fina' }] }, d).id, 'dewi');
  assert.equal(dariKontak({ jenis: 'ruang', id: 'ruang:c1' }, d).id, 'fina', 'pembuat ruang, kontak tanpa objek ruang dicari di data');
  assert.equal(dariKontak({ jenis: 'ruang', id: 'ruang:m1' }, d).id, 'budi', 'pemimpin rapat dari data rapat');
  assert.equal(dariKontak(null, d), null);
});

test('ganti follow ke anggota berikutnya di grup yang sama (melingkar); satu orang tidak berganti', () => {
  assert.equal(berikutnya(['aria', 'fina', 'dewi'], 'aria'), 'fina'); assert.equal(berikutnya(['aria', 'fina', 'dewi'], 'dewi'), 'aria');
  assert.equal(berikutnya(['fina'], 'fina'), 'fina'); assert.equal(berikutnya([], 'x'), 'x');
});

test('sambungan: Pesan dan Obrolan mengirim ketua + anggota; chip kecil mengganti; follow dilepas saat selesai atau Esc; Owner tetap mengendalikan kamera', () => {
  const p = baca('pesan-view.js'), o = baca('obrolan-view.js'), v = baca('views.js'), c = baca('office3d.js');
  assert.ok(p.includes('dariKontak(k,') && p.includes('detail: { id: g.id, anggota: g.anggota'), 'Pesan: kontak grup/divisi/ruang/rapat → ketua');
  assert.ok(p.includes("fokus({ jenis: 'ruang', id: rid"), 'Pesan: membuka ruang/rapat memfokuskan ketuanya');
  assert.ok(o.includes("pilihKetua({ jenis: 'grup', anggota: ids"), 'Obrolan: beberapa penerima → ketua');
  assert.ok(v.includes('pasangChipFollow?.(ids.length === 1 ? ids[0] : null, ev.detail?.anggota)'), 'handler fokus: satu orang diikuti, chip dipasang');
  assert.ok(v.includes("followBerikutnya(f.anggota, f.id)") && v.includes("'Mengikuti: '"), 'chip: nama yang diikuti dan klik = ganti anggota');
  // target berganti: converse hanya memegang SATU agen; yang lama dikembalikan (endTalk)
  assert.ok(c.includes('for (const id of [...talkSet]) if (!ids.includes(id)) endTalk(id);'), 'follow berganti: agen lama dilepas');
  // tidak bocor
  assert.ok(v.includes("OfficeView.pasangChipFollow?.(null);"), 'percakapan selesai: chip dan follow dihapus');
  assert.ok(v.includes("if (acara === 'esc') { this.akhiriFollow(); this.pulihKamera(); }"), 'Esc di mode karakter: follow dilepas');
  assert.ok(v.includes("if (e.key === 'Escape' && this._follow) this.akhiriFollow();"), 'Esc di luar mode karakter juga melepas follow');
  assert.ok(v.includes('akhiriFollow() { if (this._follow || this._camAuto) { try { office?.endConverse?.()'), 'akhiriFollow mengakhiri percakapan (talkSet kosong, kamera tidak mengikuti lagi)');
  // follow harus benar-benar bertindak: agen jauh datang ke depan Owner (juga di orang pertama), kamera menghadap titik mendarat, chip hanya bila converse berhasil
  assert.ok(c.includes('FP_JARAK = 9') && (c.includes('perlu = fpMode ? list.filter((a) => !dekatFp.includes(a)) : list') || c.includes('perlu = (fpMode ? list.filter((a) => !dekatFp.includes(a)) : list).filter((a) => !kunciList.includes(a))')), 'orang pertama: agen jauh tetap didatangkan ke depan Owner');
  assert.ok(c.includes('x.tele?.land ? toWorld(x.tele.land.clone()) : wp(x)'), 'kamera menghadap titik mendarat agen yang sedang datang');
  assert.ok(v.includes('const ok = !!office?.converse?.(ids, S.me); if (ok) { OfficeView.pasangChipFollow?.(') && v.includes('Belum tampil di kantor 3D'), 'chip hanya bila kamera benar-benar mengikuti; gagal = alasan singkat, bukan diam');
  assert.ok(!v.slice(v.indexOf("'raiverse:fokus-kontak', (ev)"), v.indexOf('export const OfficeView')).match(/pasangChipFollow\?\.\(ids\.length === 1[^;]*;\s*\n\s*let fpv/), 'chip tidak dipasang sebelum converse');
  // kendali
  assert.ok(c.includes('performance.now() - (player.lookT || 0) < 1500') && c.includes('player.lookT = performance.now()'), 'orang pertama: mouse mengendalikan arah pandang; kamera kembali mengikuti agen setelah diam');
  assert.ok(!c.slice(c.indexOf('function fpIkuti'), c.indexOf('function updatePlayer')).includes('a.path') && !c.slice(c.indexOf('function fpIkuti'), c.indexOf('function updatePlayer')).includes('routeTo'), 'follow tidak mengambil alih tubuh agen');
  assert.ok(v.includes('tubuh AI tidak diambil alih') && v.includes('<kbd>Chip</kbd>Ikuti ketua grup; klik = ganti</span>'), 'keputusan didokumentasikan di kartu dan bantuan Petunjuk');
});
