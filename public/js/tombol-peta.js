// Pemetaan tombol tambahan (logika murni, tanpa DOM): "ganti mode karakter <-> kursor" dan "ngobrol".
// Tombol aksi lain di mode karakter (lompat, bicara, beri pekerjaan, lambai, pindah cepat, suara, bantuan) diatur di office3d.js (KEYACT);
// modul ini hanya menambah dua aksi yang ditangani views.js, plus pemeriksaan bentrok lintas keduanya.
// Disimpan di localStorage (try/catch), dibaca oleh logika tombol dan teks Petunjuk tombol.

export const AKSI_EKSTRA = Object.freeze([
  { id: 'mode', def: 'Space', label: 'Ganti kamera: dekat ⇄ orang pertama' },
  { id: 'ngobrol', def: 'Enter', label: 'Ngobrol (buka kolom ketik)' },
  { id: 'kamerabebas', def: 'KeyF', label: 'Kamera bebas (melayang / orbit)' },
]);
export const KUNCI_SIMPAN = 'office-keys-extra-v1';
/** tombol yang tidak boleh dipakai ulang: Esc milik peramban, pengubah, Tab (cadangan tetap), panah, F1-F12 */
const DILARANG = /^(Escape|Control|Alt|Meta|Shift|F\d+|Backspace|ContextMenu|CapsLock|Arrow|Tab|Numpad|Page|Home|End|Insert|Delete)/;

export const bolehDipakai = (code) => typeof code === 'string' && code.length > 0 && code.length < 24 && !DILARANG.test(code);

const aksi = (id) => AKSI_EKSTRA.find((a) => a.id === id);
/** tombol yang berlaku untuk aksi ekstra (bawaan bila belum diatur) */
export const kodeAksi = (custom, id) => { const a = aksi(id); if (!a) return null; const v = custom && custom[id]; return bolehDipakai(v) ? v : a.def; };
export const bersihkan = (o) => { const out = {}; for (const a of AKSI_EKSTRA) { const v = o && o[a.id]; if (bolehDipakai(v) && v !== a.def) out[a.id] = v; } return out; };
export const cocok = (custom, id, code) => !!code && kodeAksi(custom, id) === code;

/** siapa yang sudah memakai tombol ini? aksiPlay = office.keyActions() (semua mode; yang dipakai hanya mode 'play'). null bila bebas */
export function cariPemakai(code, custom, aksiPlay = [], kecuali = null) {
  for (const a of AKSI_EKSTRA) if (a.id !== kecuali && kodeAksi(custom, a.id) === code) return { jenis: 'ekstra', id: a.id, label: a.label };
  for (const a of aksiPlay) if (a.mode === 'play' && a.key === code && !(kecuali && kecuali.jenis === 'play' && kecuali.id === a.id)) return { jenis: 'play', id: a.id, label: a.label };
  return null;
}

/** pasang tombol untuk aksi ekstra; ditolak bila dilarang atau bentrok (tidak diam-diam menimpa). */
export function tetapkan(custom, id, code, aksiPlay = []) {
  const a = aksi(id); const lama = bersihkan(custom);
  if (!a) return { ok: false, alasan: 'aksi-tidak-dikenal', custom: lama };
  if (!bolehDipakai(code)) return { ok: false, alasan: 'dilarang', custom: lama };
  if (kodeAksi(lama, id) === code) return { ok: true, custom: lama };
  const pakai = cariPemakai(code, lama, aksiPlay, id);
  if (pakai) return { ok: false, alasan: 'bentrok', pemakai: pakai, custom: lama };
  const baru = { ...lama }; if (code === a.def) delete baru[id]; else baru[id] = code;
  return { ok: true, custom: baru };
}

/** untuk aksi play di office3d: apakah tombol itu dipegang aksi ekstra? (office3d.setKey menukar sesama aksinya, tidak lintas modul) */
export const dipakaiEkstra = (code, custom) => AKSI_EKSTRA.find((a) => kodeAksi(custom, a.id) === code) || null;

export const bawaan = () => ({});

/** nama tombol untuk orang awam */
export function namaTombol(code) {
  const c = String(code || '');
  if (c === 'Space') return 'Spasi';
  if (c === 'Enter') return 'Enter';
  return c.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Arrow/, 'Panah ');
}

/** kolom ketik yang sedang menerima ketikan: tombol karakter (termasuk Spasi) tidak boleh dicegat */
export const sedangMengetik = (tag, editable) => /^(INPUT|TEXTAREA|SELECT)$/i.test(tag || '') || !!editable;

export function muat(storage) {
  try { const s = storage || (typeof localStorage !== 'undefined' ? localStorage : null); const raw = s?.getItem(KUNCI_SIMPAN); return raw ? bersihkan(JSON.parse(raw)) : {}; } catch { return {}; }
}
export function simpan(custom, storage) {
  try { const s = storage || (typeof localStorage !== 'undefined' ? localStorage : null); s?.setItem(KUNCI_SIMPAN, JSON.stringify(bersihkan(custom))); return true; } catch { return false; }
}
