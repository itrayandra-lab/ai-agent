// Memilih siapa yang diikuti kamera saat Owner berbicara dengan satu grup, divisi, ruang atau rapat: ketuanya. Logika murni (tanpa DOM), diuji di test/follow-grup.test.js.
// Aturan: SATU orang = orang itu. Divisi = pimpinan divisi (leadId). Grup/ruang/rapat = koordinator (isMaster), lalu ketua/pembuat/pemilik rapat bila anggota,
// lalu pimpinan sebuah divisi, lalu anggota pertama. Hanya agen AI yang bisa diikuti.

const ai = (employees) => new Map((employees || []).filter((e) => e && e.type === 'ai' && !e.isPA).map((e) => [e.id, e]));

/** @returns {{ ketua: string|null, anggota: string[] }} */
export function pilihKetua({ jenis = 'orang', id = '', anggota = [], kanal = null, rapat = null, employees = [], divisions = [] } = {}) {
  const A = ai(employees);
  if (jenis === 'orang') return A.has(id) ? { ketua: id, anggota: [id] } : { ketua: null, anggota: [] };
  if (jenis === 'divisi') {
    const d = (divisions || []).find((x) => x.id === id);
    const isi = [...A.values()].filter((e) => e.divisionId === id).map((e) => e.id);
    const ketua = d && A.has(d.leadId) ? d.leadId : ([...A.values()].find((e) => e.divisionId === id && (e.isLead || e.isManager))?.id || isi[0] || null);
    return { ketua, anggota: ketua ? [ketua, ...isi.filter((x) => x !== ketua)] : [] };
  }
  const ids = [...new Set((anggota || []).filter((x) => A.has(x)))];
  if (!ids.length) return { ketua: null, anggota: [] };
  const calon = [
    ids.find((x) => A.get(x).isMaster),
    ...[rapat?.chairId, kanal?.chairId, kanal?.createdBy, kanal?.ownerId, kanal?.creatorId].map((x) => (ids.includes(x) ? x : null)),
    ids.find((x) => (divisions || []).some((d) => d.leadId === x) || A.get(x).isLead),
  ];
  const ketua = calon.find(Boolean) || ids[0];
  return { ketua, anggota: [ketua, ...ids.filter((x) => x !== ketua)] };
}

/** dari objek kontak Pesan (orang/divisi/grup/ruang/rapat) menjadi { id: yang diikuti, anggota: semua yang bisa diganti } */
export function dariKontak(k, { employees = [], divisions = [], channels = [], meetings = [] } = {}) {
  if (!k) return null;
  if (k.orangId) { const r = pilihKetua({ jenis: 'orang', id: k.orangId, employees }); return r.ketua ? { id: r.ketua, anggota: r.anggota } : null; }
  const jenis = String(k.jenis || '');
  if (jenis === 'divisi') { const r = pilihKetua({ jenis, id: String(k.id || '').replace(/^divisi:/, ''), employees, divisions }); return r.ketua ? { id: r.ketua, anggota: r.anggota } : null; }
  if (jenis === 'ruang' || jenis === 'rapat') {
    const c = k.ruang || channels.find((x) => `ruang:${x.id}` === k.id) || null; if (!c) return null;
    const rapat = c.meetingId ? meetings.find((m) => m.id === c.meetingId) : null;
    const r = pilihKetua({ jenis: 'ruang', anggota: [...(c.members || []), ...(rapat?.participantIds || [])], kanal: c, rapat, employees, divisions });
    return r.ketua ? { id: r.ketua, anggota: r.anggota } : null;
  }
  const r = pilihKetua({ jenis: 'grup', anggota: (k.anggota || []).map((x) => x.id || x), employees, divisions });
  return r.ketua ? { id: r.ketua, anggota: r.anggota } : null;
}

/** anggota berikutnya dalam grup (untuk tombol ganti di chip); satu orang saja = tidak berganti */
export const berikutnya = (anggota = [], sekarang = '') => (anggota.length < 2 ? sekarang : anggota[(Math.max(0, anggota.indexOf(sekarang)) + 1) % anggota.length]);
