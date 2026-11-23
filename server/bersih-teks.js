// Sanitasi keluaran model (tanpa <br>/tag HTML, tanda baca ganda, tabel markdown valid). Modul tersendiri supaya mesin tugas dan obrolan memakai satu pembersih.
/** merapikan tabel markdown: baris pipa berurutan = satu tabel; jumlah kolom disamakan, baris pemisah header dijamin ada */
export function perbaikiTabel(teks) {
  const baris = String(teks).split('\n'); const hasil = []; let i = 0;
  const sel = (b) => b.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  const pemisah = (cs) => cs.length > 0 && cs.every((c) => /^:?-{2,}:?$/.test(c));
  while (i < baris.length) {
    if (!/^\s*\|/.test(baris[i])) { hasil.push(baris[i++]); continue; }
    const blok = []; while (i < baris.length && /^\s*\|/.test(baris[i])) blok.push(sel(baris[i++]));
    const isi = blok.filter((cs) => !pemisah(cs) && cs.some(Boolean));
    if (!isi.length) continue;
    const n = Math.max(...isi.map((cs) => cs.length), 1); const rata = (cs) => Array.from({ length: n }, (_, k) => cs[k] || '');
    if (hasil.length && hasil.at(-1).trim()) hasil.push('');   // tabel butuh baris kosong di atasnya
    hasil.push(`| ${rata(isi[0]).join(' | ')} |`, `| ${Array(n).fill('---').join(' | ')} |`);
    for (const cs of isi.slice(1)) hasil.push(`| ${rata(cs).join(' | ')} |`);
    if (i < baris.length && baris[i].trim()) hasil.push('');
  }
  return hasil.join('\n');
}
/** sanitasi keluaran model: <br> dan tag HTML (dalam sel tabel jadi spasi), tanda baca ganda, spasi sebelum tanda baca, tabel markdown valid */
export function bersihkanKeluaran(teks) {
  let t = String(teks ?? '');
  t = t.split('\n').map((b) => (/^\s*\|/.test(b) ? b.replace(/<br\s*\/?>/gi, ' ') : b.replace(/<br\s*\/?>/gi, '\n'))).join('\n');
  t = t.replace(/<\/?(?:p|div|span|b|i|u|strong|em|ul|ol|li|table|tr|td|th|thead|tbody|h[1-6])(?:\s[^>]*)?>/gi, ' ').replace(/[ \t]{2,}/g, ' ');
  t = t.replace(/(?<![.\d])\.{2}(?!\.)(?=\s*\p{Ll})/gu, '').replace(/(?<![.\d])\.{2}(?!\.)/g, '.').replace(/([,;:!?])\1+/g, '$1').replace(/[ \t]+([.,;:!?])(?=\s|$)/g, '$1').replace(/([.!?])\s*,/g, '$1');
  if (/^\s*\|/m.test(t)) t = perbaikiTabel(t);
  return t;
}
