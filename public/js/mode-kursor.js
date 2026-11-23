// Mesin keadaan sederhana untuk berpindah antara MODE KARAKTER (kursor terkunci, jalan-jalan) dan MODE KURSOR (kursor bebas, klik dan ketik)
// tanpa menekan Esc berulang. Murni logika (tanpa DOM dan tanpa pointer lock asli) supaya mudah diuji.
//
// Keadaan:   'karakter' = kursor terkunci, WASD/E/F/V/G/M/H aktif
//            'kursor'   = kursor bebas (klik panel, geser jendela); gerak mati sementara
//            'mengetik' = fokus di komposer (Enter atau "/"); ketikan TIDAK bocor ke tombol gerak
// Pemicu (aturan ala GTA):
//   Spasi (bisa diatur) di luar kolom ketik = memutar kamera karakter: close-up <-> orang pertama; Spasi TIDAK keluar dari mode karakter.
//   Enter atau "/" = kursor bebas dan fokus ke komposer (karakter tetap ada di kantor); Esc (saat mengetik atau di kursor bebas) = kembali ke mode karakter terakhir, kursor terkunci lagi.
//   Esc tidak lagi meluncurkan kamera bebas; kamera bebas hanya lewat tombol KELUAR di HUD. Tab = cadangan bolak-balik karakter <-> kursor.
//   Chrome tidak mengirim Esc ke halaman saat kursor terkunci (itu melepas kunci): Esc pertama = kursor bebas (peramban), Esc berikutnya = kunci lagi; klik layar juga mengunci.
// Lompat ada di X dan lihat-sekitar di J L I K (bisa diatur). Spasi tidak bekerja saat mengetik di kolom ketik.
export const PEMICU = Object.freeze({ tab: 'Tab', ngetik: ['Enter', '/'], kembali: 'Esc' });

/** @returns {{ state: string, aksi: ('kunci'|'lepas'|'fokusKomposer'|'blurKomposer'|'keluar'|null) }} */
export function langkah(state, acara) {
  const s = state === 'kursor' || state === 'mengetik' ? state : 'karakter';
  switch (acara) {
    case 'tab':
      if (s === 'mengetik') return { state: 'karakter', aksi: 'blurKomposer' };   // Tab saat mengetik: kembali ke karakter
      return s === 'karakter' ? { state: 'kursor', aksi: 'lepas' } : { state: 'karakter', aksi: 'kunci' };
    case 'ganti':                                                                  // tombol Spasi (atau yang diatur): putar kamera karakter (close-up <-> orang pertama) dan kunci kursor; tidak berlaku saat mengetik
      if (s === 'mengetik') return { state: s, aksi: null };
      return { state: 'karakter', aksi: 'putarKamera' };
    case 'enter': case 'slash':
      return s === 'mengetik' ? { state: s, aksi: null } : { state: 'mengetik', aksi: 'fokusKomposer' };
    case 'esc':
      if (s === 'mengetik') return { state: 'karakter', aksi: 'blurKomposer' };    // dari komposer: kembali ke karakter, tetap di kantor
      if (s === 'karakter') return { state: 'karakter', aksi: null };              // kursor terkunci: peramban sendiri yang melepas kunci (halaman tidak menerima Esc)
      return { state: 'karakter', aksi: 'kunci' };                                 // kursor bebas (setelah Enter atau Esc peramban): kembali ke mode karakter, kursor terkunci
    case 'klik-kosong':
      return s === 'mengetik' ? { state: s, aksi: null } : { state: 'karakter', aksi: 'kunci' };
    case 'kunci-hilang':                                                           // peramban melepas kursor (mis. Esc): mode kursor
      return s === 'mengetik' ? { state: s, aksi: null } : { state: 'kursor', aksi: null };
    default: return { state: s, aksi: null };
  }
}

/** satu baris petunjuk kecil sesuai keadaan */
export function petunjukSatuBaris(state, nama = {}) {
  if (state === 'mengetik') return 'Esc: kembali ke karakter';
  if (state === 'kursor') return 'Kursor bebas · Esc: kembali ke karakter · ' + (nama.mode || 'Spasi') + ': ganti kamera';
  return (nama.mode || 'Spasi') + ': ganti kamera · ' + (nama.ngobrol || 'Enter') + ': ketik / kursor';
}

/** Klik kontak/agen (Pesan, Obrolan, daftar tim) saat sedang di MODE KARAKTER: kursor dilepas, karakter jalan-jalan berhenti, lalu kamera memfokus ke agen.
 *  @param {boolean} bermain apakah mode karakter aktif */
export function fokusKontak(bermain) {   // bermain = mode karakter close-up (orang pertama tidak keluar: kamera menoleh ke agen, lihat views.js)
  if (!bermain) return { lepasKursor: false, keluarKarakter: false, fokus: true, toast: null };
  return { lepasKursor: true, keluarKarakter: true, fokus: true, toast: 'Karaktermu berhenti jalan-jalan agar kamu bisa memilih rekan. Kamu tetap hadir; tekan Main untuk jalan lagi.' };
}
/** Membuka panel/halaman yang butuh kursor saat kursor terkunci: cukup lepas kursor (karakter tetap ada). */
export function panelButuhKursor(bermain, terkunci) {
  return { lepasKursor: !!bermain && !!terkunci, toast: bermain && terkunci ? 'Kursor dilepas agar bisa dipakai di panel' : null };
}
