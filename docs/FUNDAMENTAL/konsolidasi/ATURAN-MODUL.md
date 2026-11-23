# ATURAN MODUL (batas antar modul)

Tujuan: memperbaiki satu fitur tidak boleh diam-diam merusak fitur lain. Aturan ini dijaga mesin lewat `test/pagar-regresi.test.js`
(satu kontrak per perilaku kunci) ditambah tes spesifik yang disebut di sana. Jika sebuah aturan harus berubah, ubah aturan DAN tes penjaganya di commit yang sama.

## 1. Peta modul dan satu-satunya pemilik tiap hal

| Hal | Pemilik tunggal | Yang TIDAK boleh |
|---|---|---|
| Routing penerima pesan (chip > nama > fokus 3D > topik > peserta > aray) | `server/chat-router.js` + `server/chat-engine.js` | UI/kanal memilih penerima sendiri; menambah jalur `turn` baru |
| Satu pintu pesan | `pemandu.turn` → `front` (`setFront` oleh chat-engine) | Telegram/Discord/dock/web memanggil mesin lain |
| Logika komposer (penerima, izin tiga kata, mention, riwayat, status mengetik) | `public/js/komposer-core.js` (modul murni, dites di Node) | Menyalin logika itu ke halaman; komposer kedua untuk Obrolan |
| Tampilan Obrolan (utas, gelembung, `#pmIn`, popup penerima) | `public/js/obrolan-view.js` (`mountObrolan`) | Halaman lain menggambar komposer/utas sendiri; Pesan memakai `mountObrolan` |
| Halaman Pesan (kontak, grup, ruang) | `public/js/pesan-view.js` + `server/chat-kontak.js` | Mengubah routing; `#admin-chat` hanya mengalihkan ke `#pesan` |
| Popup/panel melayang | `public/js/office-panels.js` (`buatPengatur`), satu instance di `views.js`, maksimum 1 terbuka | Popup dengan listener Esc/klik-luar sendiri |
| Panel kiri (`#lpage`) dan dock (`#odock`) | `views.js` (kelas `lp-ob`/`lp-dock`/`has-left`, variabel `--lw`) | Panel kedua; geser kamera memakai angka tetap |
| Teks UI awam (label, sapaan, istilah) | `public/js/kamus-ui.js` + `awam.js` | Istilah teknis (id agen, "orchestrator", nama model) tampil ke pengguna |
| Suara | `public/js/tts.js` (mendengar `raiverse:balasan`) | Halaman memanggil `speechSynthesis` langsung |
| Mode sinema | satu keadaan `intro` di `views.js` → `body.sinema` | Fitur lain menyembunyikan HUD lewat mekanisme sendiri |
| 3D (karakter, kamera, gerak) | `office3d.js`, `assets3d.js`; aset di `public/assets/characters/agents/` | Menyentuh konstanta kamera/kecepatan/geometri (lihat aturan V4.2) |
| Konfigurasi server | `server/config.js` | `process.env` tersebar |
| Gaya | `app.css` < `glass.css` < `identity.css` (urutan muat), tata letak Kantor di `office-layout.css` | Lapis versi baru (`v13`…); `!important` bertambah |

## 2. Arah ketergantungan (hanya ke bawah)

```
UI per halaman (*-view.js)  →  komposer-core / kamus-ui / core.js / icons / md
views.js (kantor 3D + panel) →  office3d, office-panels, obrolan-view, pesan-view
server/index.js (rute HTTP)  →  chat-engine, chat-kontak, channels/core, ...
chat-engine                  →  chat-router, pemandu-chat, chat-staf, chat-sources, otak/*, penyimpanan/*
```

- Modul `*-view.js` tidak saling mengimpor kecuali lewat komponen bersama: `pesan-view` → `obrolan-view` (satu-satunya pengecualian, disengaja).
- `komposer-core.js`, `ambien.js`, `chat-router.js` bersifat murni: tanpa DOM, tanpa jaringan, tanpa store. Tidak boleh mengimpor modul yang bergantung DOM/store.
- Server tidak mengimpor apa pun dari `public/` selain modul murni yang memang dibagi (`komposer-core`, `ambien`) dan hanya untuk tes.
- Peristiwa lintas modul memakai `CustomEvent` bernama dengan awalan `raiverse:` (`raiverse:balasan`, `raiverse:fokus-3d`). Nama peristiwa adalah kontrak; mengganti nama = mengubah tes.

## 3. Aturan perubahan

1. Satu perilaku = satu pemilik. Sebelum menambah kode, cari pemiliknya di tabel; jangan membuat versi kedua.
2. Kode mati dipindah ke `_arsip-kode/` (dengan `DAFTAR.md`), tidak dihapus. `scripts/inventaris.mjs` harus menunjukkan 0 modul server tanpa pemanggil (dijaga `test/konsolidasi.test.js`).
3. Tiap perilaku kunci wajib punya tes kontrak di `test/pagar-regresi.test.js`. Menghapus/mengganti nama tes penjaga akan membuat tes pagar gagal — itu disengaja.
4. Perubahan CSS: bandingkan `node scripts/snapshot-gaya.mjs rekam … / banding …` sebelum/sesudah, jalankan `scripts/uji-tata-letak-kantor.mjs` (lima ukuran layar).
5. Sebelum dan sesudah menyentuh `views.js`/`office3d.js`/`assets3d.js`: `node docs/mascot-v4-2/verify-v42.mjs` (109 lolos, 0 masalah).
6. Serah-terima: `npm test` hijau; laporkan yang tak teruji (3D sungguhan, HP, mode gelap).

## 4. Cara mendeteksi pelanggaran

- `node --test test/pagar-regresi.test.js` — kontrak per perilaku (routing, komposer, popup, panel kiri, kamera geser, suara, sinema, Pesan, pagar CSS).
- `node scripts/inventaris.mjs` — modul yatim, rute yatim, id DOM ganda, selektor ganda, jumlah `!important`.
- Uji sabotase (dilakukan saat pagar dibuat): mengubah `maks: () => 1` menjadi `2` di `views.js` membuat kontrak 3 gagal.
