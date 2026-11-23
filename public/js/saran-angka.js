// Pilihan saran dengan angka: fungsi murni (tanpa impor) agar mudah dites.
// Dipakai jalur kirim Obrolan dan Pesan: klik saran dan mengetik "2" lalu Enter menghasilkan pilihan yang sama.
// Hanya berlaku bila teks berisi angka saja (boleh diakhiri titik) dan angka berada dalam jangkauan daftar saran.

/**
 * @param {string} teks isi komposer
 * @param {Array<{id: string, label: string}>} saran saran lanjutan balasan terakhir (yang ditampilkan, maksimal 3)
 * @returns {{id: string, label: string} | null} saran yang dipilih, atau null bila teks bukan pilihan angka yang valid
 */
export function pilihanDariAngka(teks, saran = []) {
  const m = /^\s*(\d{1,2})\.?\s*$/.exec(String(teks ?? ''));
  if (!m || !Array.isArray(saran)) return null;
  const n = Number(m[1]);
  if (n < 1 || n > saran.length) return null;
  return saran[n - 1] || null;
}

/** saran yang ditampilkan pada balasan: maksimal 3 */
export function saranTampil(options = []) {
  return (Array.isArray(options) ? options : []).slice(0, 3);
}
