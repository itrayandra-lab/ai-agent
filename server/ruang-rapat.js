// Ruang rapat untuk kontrak "rapat" (chat-engine -> klien Kantor 3D). Server tidak memegang denah 3D; yang di sini hanya DAFTAR ruang rapat yang ada di kantor
// beserta kapasitasnya, dihitung dari kursi sungguhan di public/js/office3d.js (blok `r.kind === 'conference'`: 6 kursi x 2 sisi = 12 duduk, 2 titik berdiri di ujung meja).
// Tes test/rapat-ruang.test.js memeriksa angka ini terhadap sumber office3d.js, jadi bila denah berubah tes ikut gagal dan angka di sini harus disesuaikan.
export const RUANG_RAPAT = [
  { id: 'conference', nama: 'Conference Hall', tipe: 'rapat', kursi: 12, berdiri: 2 },
];

/**
 * Pilih ruang untuk n peserta: ruang rapat yang MUAT (duduk + berdiri), yang terkecil dulu; bila tak ada yang muat pakai yang terbesar (sisanya "tidakMuat").
 * Bila kantor tidak punya ruang rapat sama sekali: ruang divisi ketua.
 */
export function pilihRuang(n, ketua, { divisions = [], ruang = RUANG_RAPAT } = {}) {
  const muat = ruang.filter((r) => r.kursi + r.berdiri >= n).sort((a, b) => a.kursi - b.kursi)[0];
  const pilih = muat || [...ruang].sort((a, b) => b.kursi + b.berdiri - (a.kursi + a.berdiri))[0];
  if (pilih) return { ...pilih };
  const d = divisions.find((x) => x.id === ketua?.divisionId);
  return { id: ketua?.divisionId || 'exec', nama: d?.name || 'Ruang divisi', tipe: 'divisi', kursi: 6, berdiri: 0 };
}

/** urutan tempat: ketua pertama, lalu duduk sampai kursi habis, lalu berdiri; yang melebihi keduanya masuk tidakMuat (tetap hadir, tanpa titik) */
export function tataTempat(ids, ruang) {
  const unik = [...new Set(ids)];
  return { duduk: unik.slice(0, ruang.kursi), berdiri: unik.slice(ruang.kursi, ruang.kursi + ruang.berdiri), tidakMuat: unik.slice(ruang.kursi + ruang.berdiri) };
}
