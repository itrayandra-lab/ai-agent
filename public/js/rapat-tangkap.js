// Penangkap kontrak rapat (docs/PEMANDU-ALUR-AWAM.md bagian 14) tanpa menyentuh layar obrolan: membungkus fetch SEKALI, menyalin respons POST /api/chat/conversations/:id/(stream|send)
// (clone, jadi layar obrolan tetap membaca respons aslinya) dan, bila memuat `rapat` (atau `rapatAktif.kontrak`), menyiarkan CustomEvent 'raiverse:rapat' (detail = kontrak) + menyimpan yang terakhir di window.__rapatTerakhir.
// Giliran bicara (SSE `mulai`/`delta` dengan speaker.id) disiarkan sebagai 'raiverse:rapat-bicara' supaya Kantor 3D menyelaraskan gelembung, tatapan, dan kamera dengan pembicara.
// Pemulihan: pulihkanRapat() membaca GET /api/chat/rapat/pemilih (rapatAktif.kontrak = kontrak rapat yang sedang berjalan di SERVER) saat muat, saat tab terlihat lagi, dan saat jaringan pulih;
// bila server tidak punya rapat aktif, 'raiverse:rapat-bersih' menyuruh klien membersihkan rapat yang tersisa (kedaluwarsa/restart/ditutup di tempat lain).
const RUTE = /\/api\/chat\/conversations\/[^/]+\/(stream|send)(\?|$)/;

/** ambil objek `rapat` dari satu pesan SSE ({jenis:'rapat', rapat} atau {jenis:'selesai', respons:{rapat}}), dari JSON respons /send, atau dari banner rapatAktif.kontrak */
export function ambilRapat(o) {
  if (!o || typeof o !== 'object') return null;
  const r = o.rapat || o.respons?.rapat || o.hasil?.rapat || o.rapatAktif?.kontrak || o.respons?.rapatAktif?.kontrak || null;
  return r && typeof r === 'object' && Array.isArray(r.peserta) && r.id ? r : null;
}

function siarkan(win, r) {
  try { win.__rapatTerakhir = r; win.dispatchEvent(new win.CustomEvent('raiverse:rapat', { detail: r })); } catch { /* tanpa DOM */ }
}
const kabar = (win, nama, detail) => { try { win.dispatchEvent(new win.CustomEvent(nama, { detail })); } catch { /* tanpa DOM */ } };

async function bacaSalinan(win, res) {
  try {
    const tipe = res.headers.get('content-type') || '';
    if (/json/i.test(tipe)) { const r = ambilRapat(await res.json()); if (r) siarkan(win, r); return; }
    if (!res.body) return;
    const rd = res.body.getReader(), dec = new TextDecoder(); let buf = '', bicara = null, teks = '';
    const tutup = () => { if (bicara && teks.trim()) kabar(win, 'raiverse:rapat-bicara', { id: bicara, teks: teks.trim(), selesai: true }); teks = ''; };
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf('\n\n')) >= 0) {
        const baris = buf.slice(0, i).trim(); buf = buf.slice(i + 2);
        if (!baris.startsWith('data:')) continue;
        let ev; try { ev = JSON.parse(baris.slice(5)); } catch { continue; }
        const r = ambilRapat(ev); if (r) siarkan(win, r);
        if (ev.jenis === 'mulai' && ev.speaker?.id) { tutup(); bicara = ev.speaker.id; kabar(win, 'raiverse:rapat-bicara', { id: bicara, mulai: true }); }
        else if (ev.jenis === 'delta' && ev.speaker?.id) { if (ev.speaker.id !== bicara) { tutup(); bicara = ev.speaker.id; kabar(win, 'raiverse:rapat-bicara', { id: bicara, mulai: true }); } teks += ev.teks || ''; }
      }
    }
    tutup();
  } catch { /* penangkap tidak boleh mengganggu obrolan */ }
}

/** baca rapat aktif dari SERVER dan selaraskan klien: ada -> 'raiverse:rapat' (idempoten menurut id); tidak ada -> 'raiverse:rapat-bersih'. Mengembalikan kontrak atau null; undefined bila gagal (jaringan). */
export async function pulihkanRapat(win = window, ambil = null) {
  try {
    const res = await (ambil || win.fetch.bind(win))('/api/chat/rapat/pemilih', { method: 'GET', headers: { accept: 'application/json' } });
    if (!res.ok) return undefined;
    const j = await res.json(); const r = ambilRapat({ rapat: j?.rapatAktif?.kontrak });
    if (r && !r.selesai) { siarkan(win, r); return r; }
    win.__rapatTerakhir = null; try { win.sessionStorage?.removeItem('rapat-aktif'); } catch { /* ignore */ } kabar(win, 'raiverse:rapat-bersih', { sebab: 'server' }); return null;   // simpanan sesi basi dibuang agar tidak menghidupkan rapat hantu setelah muat ulang
  } catch { return undefined; }
}

export function pasangTangkapRapat(win = window) {
  if (!win || win.__rapatTap || typeof win.fetch !== 'function') return false;
  win.__rapatTap = true;
  const asli = win.fetch.bind(win);
  win.fetch = async (input, init) => {
    const res = await asli(input, init);
    try {
      const url = typeof input === 'string' ? input : input?.url || String(input || '');
      const metode = String(init?.method || input?.method || 'GET').toUpperCase();
      if (metode === 'POST' && RUTE.test(url) && res.ok) bacaSalinan(win, res.clone());
    } catch { /* abaikan */ }
    return res;
  };
  // selaraskan dengan server: sekali saat muat, lalu saat tab terlihat lagi dan saat jaringan pulih (tanpa memulai ulang rapat: idempoten menurut id)
  const selaras = () => pulihkanRapat(win, asli);
  try {
    win.document?.addEventListener?.('visibilitychange', () => { if (win.document.visibilityState === 'visible') selaras(); });
    win.addEventListener?.('online', selaras);
  } catch { /* tanpa DOM */ }
  if (win.document) setTimeout(selaras, 0);
  return true;
}
