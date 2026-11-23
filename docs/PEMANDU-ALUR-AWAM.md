# PEMANDU: rancangan alur untuk pengguna awam

Status: rancangan, direvisi 2026-11-18 setelah koreksi Owner. Bahasa: Indonesia.

**Koreksi Owner (berlaku di seluruh dokumen):** satu antarmuka untuk semua orang. Tidak ada mode apa pun (tidak ada Mode Anak, Mode Besar, Mode Lengkap, atau Mode Mahir). Kecanggihan sepenuhnya ada di otak dan backend; layar depan dibuat sesederhana mungkin dan semuanya dipandu pilihan tombol. Satu desain yang cukup nyaman untuk semua usia.

## 0. Ringkasan satu menit

Pengguna akhir RAIVERSE adalah orang awam dari segala usia (Gen Alpha sampai boomers). Mereka tidak tahu apa itu agen, tool, MCP, goal, atau persetujuan. Mereka hanya tahu "aku mau ini".

Yang dibangun adalah **Pemandu**: satu teman bicara yang *memimpin* percakapan, bukan menunggu perintah.

1. Pengguna mengatakan keinginannya, dengan ketikan, suara, foto, atau ketuk kartu awal.
2. Pemandu bertanya balik **maksimal 2 pertanyaan**, masing-masing dengan **2–4 tombol jawaban**. Selalu ada "Serahkan ke kamu" dan "Lainnya (ketik)".
3. Pemandu menawarkan **3 pilihan rencana** (cepat, seimbang, lengkap) dengan bahasa hasil, bukan bahasa teknis.
4. Baru setelah pengguna memilih, tim AI bekerja di belakang layar.
5. Hasil datang dengan tombol sederhana: **Pakai ini · Ubah sedikit · Ulangi · Simpan**.
6. Pemandu menutup dengan "Selanjutnya mau apa?" berisi 3 pilihan.

Semua urusan teknis (memilih agen, mencari di Brain, web, browser, MCP, menyimpan catatan) diputuskan sistem. Pengguna tidak pernah memilih tool.

Perbedaan dengan ChatGPT: ChatGPT menunggu pengguna tahu apa yang diminta. Pemandu *mengusulkan* dan memberi pilihan tombol, jadi pengguna tidak harus pandai menulis perintah.

## 1. Pengguna dan konsekuensi desainnya

Catatan jujur: pembagian generasi di bawah adalah asumsi kerja, belum diuji. Bagian 9 mewajibkan uji dengan orang nyata sebelum dianggap benar.

| Kelompok | Kecenderungan | Yang harus disediakan |
|---|---|---|
| Gen Alpha (anak) | Cepat bosan, suka suara dan gambar, butuh keamanan | Kata sederhana, tombol besar, dan keamanan bawaan untuk semua pengguna (bagian 6.5), bukan mode terpisah |
| Gen Z | Terbiasa HP, tidak sabar, suka suara dan voice note | Input suara, hasil dalam hitungan detik, tampilan cepat |
| Milenial | Pragmatis, butuh hasil kerja nyata | Hasil siap pakai, simpan otomatis, lanjutkan yang kemarin |
| Gen X | Butuh kejelasan dan kontrol | Selalu ada "apa yang akan terjadi" sebelum eksekusi, bisa dibatalkan |
| Boomers dan di atasnya | Huruf kecil melelahkan, takut salah pencet | Huruf dasar yang nyaman untuk semua (16–18 px), kontras tinggi dan tombol besar sebagai desain standar, tidak ada tindakan yang tidak bisa dibatalkan, bahasa tanpa istilah asing |

Aturan lintas kelompok:

1. **Satu layar, satu keputusan.**
2. **Maksimal 4 tombol pilihan**, dan salah satunya diberi tanda "Disarankan".
3. **Tidak ada layar kosong.** Selalu ada tombol berikutnya.
4. **Kata sehari-hari.** Kamus di bagian 7.
5. **Semua bisa dibatalkan** ("Batalkan" dan "Kembali satu langkah").
6. **Biaya dalam bahasa manusia** ("Hemat", "Biasa", "Lengkap" dan sisa jatah hari ini), tidak pernah dalam dolar.
7. **Tidak ada kebuntuan.** Kalau AI gagal, Pemandu berkata apa yang terjadi dan menawarkan 2 jalan lain.

## 2. Mesin percakapan Pemandu

```
Tangkap → Pahami → Tanya (≤2) → Usul rencana (3 opsi) → Konfirmasi → Kerjakan → Tinjau → Simpan → Lanjut
```

### 2.1 Tangkap
Masukan: teks, suara (Web Speech API di browser, ringan), foto, atau ketukan kartu awal. Kartu awal di Beranda berubah menurut jam, riwayat, dan profil: "Lanjutkan yang kemarin", "Bantu aku menulis…", "Cari tahu soal…", "Atur rencana…".

### 2.2 Pahami (tiga jenjang hemat token)
- **L0, tanpa token:** aturan dan templat. Dipakai untuk niat yang sering (konten, riset, rencana, tulis pesan, ringkas, belajar). Fungsi pembantu yang sudah ada di `server/engine.js`: `looksLikeWork()`, `meetingIntent()`, `namesIn()`.
- **L1, model kecil (`openai/gpt-oss-20b`):** menggolongkan niat yang tidak terduga dan menyusun pertanyaan dan pilihan. Keluaran wajib JSON ketat (model gpt-oss sudah masuk daftar `GROQ_STRICT` di `server/llm.js`). Hasil di-cache per niat.
- **L2, model besar (`openai/gpt-oss-120b`):** hanya untuk menghasilkan karya (tulisan, rencana, analisis).

Niat: `ngobrol`, `tanya`, `buat`, `cari-tahu`, `rencanakan`, `urus` (aksi nyata), `ingat` (simpan). Kalau ragu, Pemandu bertanya dengan pilihan, tidak menebak.

### 2.3 Tanya (maksimal 2)
Aturan:
- Lewati pertanyaan bila jawabannya sudah ada di kalimat pengguna atau di profil (bagian 5.1).
- Setiap pertanyaan: 2–4 pilihan konkret, satu "Disarankan", plus **Serahkan ke kamu** dan **Lainnya (ketik)**.
- Pertanyaan pertama biasanya *tujuan/untuk siapa*, kedua *gaya atau ukuran*.

Contoh, pengguna: "bikinin aku konten buat jualan kopi".
> Konten ini untuk apa?
> [Menarik pembeli baru] [Promo minggu ini] [Cerita tentang usahaku] [Serahkan ke kamu]
>
> Mau lewat mana?
> [Instagram] [WhatsApp] [Keduanya, disarankan] [Lainnya]

### 2.4 Usul rencana (3 pilihan)
Kartu rencana, bukan daftar tugas teknis.

| Pilihan | Isi | Perkiraan |
|---|---|---|
| Cepat | "1 caption + 1 ide gambar" | sekitar 20 detik, hemat |
| Seimbang (disarankan) | "5 caption dan jadwal 1 minggu" | sekitar 1 menit |
| Lengkap | "Rencana 30 hari + 15 caption + ide visual" | beberapa menit |

Di bawahnya: "Hasilnya akan kamu terima sebagai: …". Waktu dan biaya memakai kata ("sebentar", "hemat"), dan angka hanya sebagai perkiraan.

### 2.5 Konfirmasi
Satu tombol besar: **Mulai**. Di sebelahnya **Ubah pilihan**. Untuk aksi berdampak (kirim pesan, posting, beli, hapus) konfirmasi menampilkan *pratinjau persis* apa yang akan dikirim dan ke siapa.

### 2.6 Kerjakan
Pemandu berbicara dengan kalimat manusia ("Sinta lagi menyusun caption…"), tidak dengan log teknis. Bisa dijeda atau dihentikan. Kalau agen terhambat, Pemandu bertanya dengan pilihan ("Harga belum ada. [Aku isi nanti] [Pakai perkiraan] [Tanya aku]").

### 2.7 Tinjau
Kartu hasil dengan empat tombol:
- **Pakai ini**
- **Ubah sedikit**, yang membuka pilihan *lebih singkat · lebih santai · lebih resmi · lebih lengkap · lainnya*. Ini memakai alur revisi yang sudah ada (`decideApproval` dengan `reject` dan `feedback` di `server/engine.js`), jadi tidak perlu mesin baru.
- **Ulangi**
- **Simpan**

### 2.7b Simpan dan lanjut
Hasil disimpan otomatis ke Catatan (judul dan folder diberikan sistem lewat `server/librarian.js`). Pemandu menutup dengan tiga langkah lanjut yang relevan ("Buat versi WhatsApp", "Jadwalkan", "Selesai dulu").

## 3. Kontrak data pilihan (supaya UI dan server sepakat)

Setiap giliran Pemandu mengembalikan satu objek:

```json
{
  "say": "Konten ini untuk apa?",
  "kind": "choices",
  "options": [
    { "id": "new-buyers", "label": "Menarik pembeli baru", "hint": "Cocok untuk akun baru", "recommended": true },
    { "id": "promo", "label": "Promo minggu ini" }
  ],
  "delegate": true,
  "freeText": true,
  "step": { "now": 1, "of": 4 },
  "undo": true
}
```

`kind` bernilai `choices | plan | confirm | progress | result | done | error`. Server menolak keluaran model yang tidak sesuai skema dan memakai templat L0 sebagai cadangan, sehingga model kecil yang salah format tidak pernah menampilkan layar rusak.

Rute baru yang disarankan: `POST /api/pemandu/turn` dengan `{sessionId, input?, choiceId?}`. Status percakapan disimpan di koleksi baru, dan baru pada langkah **Kerjakan** server memanggil `orchestrate()` atau `submitGoal()` yang sudah ada. Pilihan pengguna ikut sebagai *brief* pada tugas, sehingga agen tahu apa yang sudah diputuskan.

## 4. Sistem pintar di belakang layar (pengguna tidak mengurus apa pun)

### 4.1 Pemilih alat otomatis
Urutan dari yang paling murah:
1. Brain (ingatan sendiri)
2. `web_search` dan `visit_url` (ringan, di server Groq)
3. `buka_browser` (Chrome sungguhan, hanya bila perlu klik atau isi form)
4. MCP/koneksi luar (Gmail, Drive, dll.), hanya setelah pengguna menyambungkannya
5. Bertanya kepada pengguna

Pola router yang sama dengan Browser Agen: model hanya melihat satu pintu kecil, tool lengkap terbuka bila alasan valid. Nama tool tidak pernah tampil ke pengguna.

### 4.2 Pengetahuan yang mengatur dirinya
- Setiap hasil dan fakta penting otomatis disimpan dengan judul, folder, dan tautan (sudah ada: `librarian.js`).
- Tampilan untuk pengguna adalah **jawaban**, bukan berkas: "Kamu pernah menyimpan menu dan harga bulan lalu. Pakai itu?"
- Status kepercayaan (`kb`: verified/draft/arsip) ditampilkan sebagai dua kata, **Sudah dicek** dan **Masih draf**. Hari ini status ini belum tampil sama sekali di antarmuka.
- Perapian berkala berjalan sebagai tugas latar tanpa model (gabung duplikat, beri judul).

### 4.3 Koneksi (MCP, Drive, email) sebagai toko kecil
Tidak ada formulir URL dan JSON. Hanya kartu: "Hubungkan Gmail untuk kirim email?" dengan satu tombol masuk akun. Pemandu *menyarankan* koneksi tepat saat dibutuhkan ("Untuk kirim ini, hubungkan Gmail dulu. Mau?"). Konfigurasi mentah tetap ada di Lanjutan untuk yang paham.

### 4.4 Persetujuan menjadi konfirmasi biasa
Bahasa "Persetujuan/Approval" hilang dari wajah pengguna. Yang tampil: "Aku mau kirim ini ke Budi. Boleh?" dengan pratinjau. Aksi berisiko rendah berjalan otomatis; aksi berdampak selalu bertanya.

### 4.5 Jatah dan biaya
Bar "Sisa jatah hari ini" menggantikan angka dolar. Saat hampir habis, Pemandu menawarkan mode Hemat. Penjaga yang sudah ada (`server/governor.js`) tetap menjadi pagar.

## 5. Memori yang ramah

### 5.1 "Yang aku tahu tentang kamu"
Satu catatan sistem yang dapat dibaca dan diubah pengguna (nama usaha, gaya bahasa, target, hal yang tidak disukai). Pemandu mengisinya dari percakapan dan *selalu memberi tahu*: "Aku catat kamu suka bahasa santai. Betul?" [Betul] [Ubah]. Tujuan: tidak pernah menanyakan hal yang sama dua kali.

### 5.2 Lanjutkan kemarin
Kartu paling atas di Beranda bila ada pekerjaan belum selesai.

## 6. Perubahan antarmuka

Prinsip: pakai identity.css, komponen, dan ikon yang sudah ada (lihat `VISUAL-LOCK.md`). Tidak ada gaya baru yang liar.

1. **Beranda menjadi percakapan.** Sapaan, kartu awal, kolom ketik dengan tombol mikrofon. Setelah pengguna mengirim, percakapan terjadi di halaman yang sama dengan tombol pilihan besar bertumpuk (di HP satu kolom, mudah dijangkau jempol).
2. **Penunjuk langkah** di atas: *Ceritakan → Pilih → Dikerjakan → Hasil* (sudah ada versi awal berupa tiga tombol di Beranda).
3. **Navigasi awam:** hanya Beranda, Hasil Saya (nama baru untuk Pekerjaan), Catatan. Kantor 3D, Tim, Studio, Pengetahuan, Browser, dan Pengaturan teknis berada di "Lainnya". Spesialis muncul kontekstual ("Dibantu: Sinta dari Marketing"), bukan daftar 22 divisi.
4. **Satu tampilan untuk semua:** huruf dasar besar (16–18 px), kontras memenuhi 7:1 untuk teks utama, area ketuk minimal 48 px, tanpa pilihan tampilan yang harus dipahami. Pengguna tetap bisa memperbesar lewat pengaturan peramban.
5. **Suara:** masukan suara (Web Speech) dan bacaan hasil (TTS yang sudah ada).
6.5. **Keamanan bawaan untuk semua, tanpa mode:** tidak ada pembayaran atau aksi tak terbalikkan tanpa konfirmasi dengan pratinjau; konten berbahaya ditolak dengan sopan dan diarahkan ke bantuan; data pribadi tidak diminta kecuali perlu dan selalu dijelaskan kenapa. Karena anak-anak akan ikut memakai, tinjau aturan pelindungan data pribadi (termasuk data anak) sebelum rilis publik.

## 7. Kamus bahasa (wajib, diuji otomatis)

| Hindari | Pakai |
|---|---|
| Agen / karyawan AI | Pembantu, atau nama orangnya |
| Goal / task | Pekerjaan |
| Approval / persetujuan | Konfirmasi ("Boleh?") |
| MCP / tool / capability | Kemampuan (hanya bila harus disebut) |
| Brain / knowledge base | Catatan / ingatan |
| Workspace | Ruang kerja |
| Token / model / prompt | tidak disebut |
| Error | "Ada yang belum berhasil" + dua jalan keluar |

Tes otomatis memindai teks antarmuka pengguna awam dan menandai kata dari kolom kiri.

## 8. Pemetaan ke kode saat ini

| Kebutuhan | Titik di kode | Catatan |
|---|---|---|
| Penerimaan niat | `orchestrate()` di `server/engine.js` | Hari ini teks yang terbaca seperti kerja langsung menjadi goal. Pemandu menyisipkan langkah tanya dan rencana *sebelum* itu |
| Membuat pekerjaan | `submitGoal()` | Dipanggil hanya pada langkah Kerjakan |
| Revisi | `decideApproval()` (`reject` + `feedback`) | Dipakai ulang untuk "Ubah sedikit" |
| Penyimpanan hasil | `server/librarian.js`, `server/brain.js` | Judul dan folder otomatis |
| Model dan JSON ketat | `server/llm.js` (`GROQ_STRICT`) | Untuk keluaran pilihan |
| Pemilih alat | `toolsFor()` di engine, router browser di `server/browser.js` | Perluas ke semua alat |
| UI Beranda | `DashboardView` di `public/js/views.js` | Diganti/diperluas jadi percakapan |
| Komponen pilihan | baru, `public/js/pemandu-view.js` | Pakai `.btn`, `icon()`, identity.css |
| Suara | `public/js/tts.js` (sudah ada), Web Speech untuk masukan | Masukan suara belum ada |

Aturan proyek tetap berlaku: baca `AGENTS.md` dan `VISUAL-LOCK.md`, jangan memperbarui `visual-lock.json` otomatis, jalankan `node docs/mascot-v4-2/verify-v42.mjs` dan `npm test`, uji hanya di salinan terisolasi.

## 9. Pengukuran dan uji dengan orang nyata

Target awal (perlu dikoreksi dengan data):
- Waktu sampai hasil pertama: di bawah 60 detik.
- Ketukan atau ketikan sebelum hasil: tidak lebih dari 4.
- Pertanyaan balik per permintaan: tidak lebih dari 2, dan 0 bila profil sudah cukup.
- Persentase sesi yang berakhir dengan hasil yang dipakai: dipantau mingguan.
- Biaya per sesi: dipantau, dengan ambang peringatan.
- Kata terlarang pada antarmuka: 0.

Uji pengguna: 5 orang per kelompok usia, tanpa bantuan, dengan tugas nyata ("buat promo untuk tokomu"). Yang diamati: di mana ragu, kata yang tidak dipahami, tombol yang dilewatkan. Hasil uji menentukan perubahan, bukan asumsi di dokumen ini.

## 10. Tahapan pembangunan (tiap tahap bisa dirilis sendiri)

| Tahap | Isi | Hasil yang terlihat |
|---|---|---|
| T0 | Kamus bahasa, sembunyikan istilah teknis, ganti nama menu | Wajah antarmuka bersih dari jargon |
| T1 | Pemandu di Beranda dengan **templat L0** untuk 5–6 niat umum, tombol pilihan, rencana 3 opsi, memanggil `submitGoal` | Alur tanya-pilih-kerjakan berjalan tanpa token ekstra untuk niat umum |
| T2 | Pilihan buatan model kecil (JSON ketat) untuk niat tak terduga, dengan cache dan cadangan templat | Pemandu paham permintaan apa pun |
| T3 | Kartu hasil: Pakai/Ubah sedikit/Ulangi/Simpan, simpan otomatis, langkah lanjut | Siklus lengkap sampai tersimpan |
| T4 | Profil "Yang aku tahu tentang kamu", onboarding 60 detik, kartu "Lanjutkan kemarin" | Tidak menanyakan hal yang sama dua kali |
| T5 | Koneksi sebagai kartu, pemilih alat otomatis penuh, konfirmasi pengganti persetujuan | Pengguna tidak pernah menyentuh MCP |
| T6 | Masukan suara, huruf dan kontras standar yang nyaman, keamanan bawaan | Kenyamanan lintas usia tanpa mode |
| T7 | Uji dengan pengguna nyata dan perbaikan | Angka bagian 9 terukur |

Rekomendasi: kerjakan **T0 dan T1 lebih dulu**. Keduanya paling terlihat oleh pengguna, hampir tanpa biaya token, dan memvalidasi seluruh kerangka.

## 11. Keputusan yang masih terbuka (perlu jawaban Owner)

1. Aksi berisiko rendah (menulis, meringkas, riset) berjalan otomatis tanpa konfirmasi. Setuju?
2. Nama Pemandu: tetap "Pemandu", memakai nama asisten pribadi yang sudah ada (mis. Sora), atau nama baru?

Keputusan yang sudah ditetapkan Owner: tidak ada mode apa pun, satu antarmuka untuk semua; halaman teknis lama tidak menjadi "mode" terpisah, melainkan kemampuannya diserap ke dalam percakapan Pemandu (pengguna cukup meminta, otaknya yang mengerjakan).

## 12. Risiko

- **Model kecil salah format:** diatasi skema ketat dan cadangan templat.
- **Terlalu banyak bertanya membuat pengguna bosan:** batas 2 pertanyaan, dan tombol "Serahkan ke kamu" selalu ada.
- **Biaya token naik:** templat L0 untuk niat umum, cache, dan model besar hanya untuk karya.
- **Pengguna awam menekan aksi berdampak:** konfirmasi dengan pratinjau, aksi mudah dibatalkan.
- **Keamanan anak dan data pribadi:** keamanan bawaan untuk semua pengguna dan tinjauan hukum sebelum rilis publik.
- **Asumsi generasi keliru:** uji pengguna nyata (bagian 9) sebelum menyimpulkan.

## 13. Tambahan (Owner, 2026-11-18): otak yang serba bisa

Prinsip: antarmuka sangat sederhana, otak dan backend sangat kuat. Setiap kemampuan baru harus muncul bagi pengguna hanya sebagai pilihan tombol atau hasil jadi.

### 13.1 n8n sebagai "tangan" otomatisasi
Agen dapat merancang, memvalidasi, memasang, menjalankan, dan memantau alur kerja n8n lewat API n8n (kunci ada di `.env` sebagai `N8N_API_KEY`, tidak pernah dicetak atau di-commit). Bagi pengguna ini hanya terlihat sebagai: "Mau aku otomatiskan ini?" [Ya, setiap hari] [Ya, setiap minggu] [Tidak dulu], lalu "Sudah jalan. Aku akan kabari kalau ada yang bermasalah."
Contoh yang harus langsung berfungsi: catat data ke Google Sheets, kirim ringkasan ke email atau WhatsApp, jadwal harian, ambil data dari formulir. Alur dibuat dari templat tepercaya lebih dulu, baru dirakit dari awal bila perlu. Setiap alur dibuat dalam keadaan tidak aktif, diuji dengan data contoh, dan baru diaktifkan setelah pengguna mengonfirmasi pratinjaunya.

### 13.2 Skill yang bertambah sendiri
Agen belajar dari pengalaman: pekerjaan berhasil yang berulang dijadikan skill yang tersimpan dan terpasang ke agen itu, dengan jejak "dibuat dari tugas mana" dan bisa dicabut. Skill buatan sendiri berstatus draf sampai terbukti berhasil beberapa kali, dan tidak boleh memberi dirinya izin baru. Rincian pola mengikuti hasil riset Hermes Agent.

### 13.3 Cara berpikir seperti Claude
Perencanaan bertahap, memeriksa hasil sendiri sebelum menyerahkan, memakai alat yang tepat, mencatat apa yang dipelajari, dan bertanya hanya saat benar-benar perlu. Semuanya internal; pengguna cukup melihat jawaban yang tepat dan pilihan yang jelas.

## 14. Kontrak rapat untuk klien Kantor 3D (rapat teleport)
Sumber kebenaran: `server/chat-engine.js` (`rapatMasuk`, `rapatJalan`) dan `server/ruang-rapat.js`. Berlaku untuk hasil giliran `/api/chat/*` dan aliran SSE.

**Pemicu (niat rapat):** perorangan ("rapat dengan Maya", satu orang = rapat berdua), satu divisi ("rapat tim marketing"), antar divisi ("rapat marketing dan sales"; aray memimpin, ketua tiap divisi + paling banyak 1-2 anggota), semua divisi ("rapat semua divisi", dibatasi 4 divisi, ketua saja), atau penerima yang dipilih pengguna lewat chip. Bila belum jelas, pengguna ditanya satu kali dengan tombol divisi.

**Siklus rapat (diperbarui)**: rapat BERJALAN sampai diakhiri, bukan selesai di giliran pertama.
1. Pemicu ("ayo rapat", "rapat", "mulai rapat", "rapat sekarang", "rapat executive", tombol/chip **Mulai rapat**): bila divisi belum jelas, satu pertanyaan `Rapat mana?` dengan SEMUA divisi nyata (Executive Office di depan) + "Semua divisi", bernomor; dijawab dengan tombol `rapat:<id>`, atau ketikan nomor / nama divisi / "semua divisi"; "nanti saja"/"batal" menutup pertanyaan.
2. Peristiwa SSE `{ "jenis": "rapat", "rapat": { ..., "selesai": false } }` dikirim SEBELUM percakapan rapat mulai: klien memindahkan peserta dan pemain ke ruang. Hasil akhir giliran pembuka membawa `rapat` yang sama dengan `"selesai": false` (rapat masih aktif; klien mengabaikan id yang sama).
3. Selama aktif, ketikan pemilik = menyela: ketua (atau peserta yang disebut namanya, plus satu rekan yang keahliannya cocok) menjawab DI DALAM rapat; hasil giliran membawa `rapat` yang sama (selesai:false), tanpa peristiwa teleport ulang.
4. Mengakhiri: tombol/chip `rapat:akhiri` ("Akhiri rapat"), atau ketikan "akhiri rapat" / "selesai" / "tutup rapat". Server menyimpan notulen di Catatan (folder Meetings, `saved.title`), mengirim SSE `rapat` dan hasil giliran dengan `"selesai": true` + `selesaiAt`: klien memulangkan peserta ke meja. Tanpa kegiatan 10 menit, rapat berakhir sendiri. Menyebut rapat lain menutup yang lama (notulennya tersimpan) lalu memulai yang baru dengan `id` baru.
5. Untuk UI: selama `rapat.selesai === false`, komposer sebaiknya menampilkan `Ke: Rapat <divisiNama>` (penerima = `rapat.peserta` tanpa aray); setelah `selesai: true`, kembali ke otomatis. Pintu masuk backend: chip "Mulai rapat" di `/api/chat/awal`; opsi `rapat:akhiri` dan `rapat:mulai` ada di `options` balasan rapat.

Selain itu server memasang `status: "meeting"`, `meetingUntil` dan `kickoff: true` pada pegawai peserta (`kickoff` wajib: tanpa tanda itu sapuan mesin `collab.sweepOrphanMeetings` memulangkan peserta beberapa detik setelah teleport). Setelah rapat berakhir, `meetingUntil` diperpendek menjadi 25 detik, lalu mesin memulangkan mereka.

**Bentuk `rapat`** (nama field persis)
```json
{
  "id": "rpt-mk2x9a-4fzq",
  "judul": "Rapat Marketing: strategi promosi akhir tahun",
  "bentuk": "divisi",
  "ketua": { "id": "maya", "nama": "Maya", "peran": "Head of Marketing", "divisi": "Marketing" },
  "peserta": ["maya", "reno", "arga", "raka"],
  "pesertaDetail": [{ "id": "maya", "nama": "Maya", "peran": "Head of Marketing" }],
  "duduk": ["maya", "reno", "arga", "raka"],
  "berdiri": [],
  "tidakMuat": [],
  "divisi": ["mkt"],
  "divisiNama": "Marketing",
  "pemain": true,
  "ruang": { "id": "conference", "nama": "Conference Hall", "tipe": "rapat", "kursi": 12, "berdiri": 2 },
  "selesai": false,
  "mulaiAt": 1795000000000
}
```
- `bentuk`: `perorangan` | `divisi` | `antar-divisi` | `semua`. `peserta` = id agen nyata (ketua pertama; urutan = urutan tempat).
- `duduk` / `berdiri` = pembagian tempat sesuai kursi sungguhan di `ruang` (12 duduk, 2 berdiri untuk Conference Hall). `tidakMuat` = peserta yang melebihi kursi dan titik berdiri (tetap hadir dalam percakapan; klien boleh menempatkan di sekitar ruang).
- `pemain: true` = karakter pemain (Owner) ikut teleport ke `ruang.id`. `ruang.id` = id fasilitas di `office3d.js` (`conference`); bila kantor tidak punya ruang rapat, `ruang.tipe = "divisi"` dan `id` = id divisi ketua.
- `selesai`: `false` selama rapat aktif (mulai dan setiap giliran sela), `true` hanya saat rapat diakhiri (bersama `selesaiAt`). `id` sama sepanjang rapat.
- Ketua bisa `aria` (aray) untuk antar-divisi, semua divisi, dan rapat beberapa orang. Untuk perorangan satu orang, ketuanya orang itu sendiri dan tidak ada ringkasan moderator.
- Tanpa AI: rapat tetap jalan dengan cadangan deterministik (agenda dari divisi, giliran dari peran) dan kontrak yang sama.
- Penjaga: `test/rapat-ruang.test.js` (termasuk pemeriksaan kapasitas terhadap sumber `office3d.js`).

### 14.1 Mesin keadaan rapat dan kontrak v2 (`versi: 2`)
Sumber: `server/chat-engine.js` (blok RAPAT). Klien lama aman: semua field v1 tetap; field baru hanya tambahan.

**Keadaan per percakapan** (`rapatFase` di tiap hasil giliran dan di `GET /api/chat/conversations/:id`): `idle` -> `memilih` (pertanyaan "Rapat mana?" menunggu) -> `berjalan` -> `menutup` -> kembali `idle` (`rapatTutup` menyimpan kontrak selesai terakhir). Satu rapat aktif per pengguna. Transisi tidak sah dijawab pesan jelas, tanpa efek ("Tidak ada rapat yang sedang berjalan", "Nomor itu tidak ada", "Pilihan rapat itu tidak dikenali").
- Giliran satu percakapan diserialkan: klik/pesan ganda tidak memulai dua rapat; rapat yang sama (peserta sama atau `permintaan` sama) = "sudah berjalan", tanpa teleport ulang.
- Memulai rapat saat rapat lain berjalan (di percakapan mana pun milik pengguna) TIDAK menutup apa pun; balasan menawarkan `options`: `rapat:ganti` (tutup lama + notulen, mulai baru), `rapat:akhiri` (akhiri dulu saja), `rapat:lanjut`. Peralihan lama->baru: peserta bersama tidak dipulangkan (peristiwa selesai lama hanya memuat peserta yang pulang), hasil giliran membawa `rapatSebelumnya` (kontrak selesai lama).
- "Akhiri" dari mana pun (ketikan "akhiri/selesai/tutup rapat" atau `rapat:akhiri`) boleh menyela putaran yang masih sibuk: rapat berhenti setelah giliran yang sedang bicara selesai; selesai dipancarkan satu kali.

**Field tambahan pada hasil giliran**: `rapatFase`, `rapatAktif` (banner; `null` bila tidak ada), `pemilihRapat: true` (balasan "Rapat mana?" -> klien membuka pemilih), `rapatSebelumnya`, `saved.title` (notulen).
```json
"rapatAktif": { "versi": 2, "id": "rpt-mk2x9a-4fzq", "judul": "Rapat Sales", "nama": "Sales", "fase": "berjalan", "sibuk": false,
  "ruang": { "id": "conference", "nama": "Conference Hall", "tipe": "rapat", "kursi": 12, "berdiri": 2 },
  "peserta": ["bima","laras","yoga","rafi"], "pesertaDetail": [], "ketua": { "id": "bima", "nama": "Bima" },
  "sejak": 1795000000000, "ke": "Rapat Sales",
  "aksi": [{ "id": "rapat:akhiri", "label": "Akhiri rapat" }, { "id": "rapat:gantipilih", "label": "Ganti rapat" }], "kontrak": { } }
```
Field `rapat` (v2) menambah: `versi`, `aktif` (true selama berjalan), `dilewati` (`[{id,nama,alasan}]`: offline / tidak ditemukan / sedang di rapat lain), `dibatasi` (`{dari,jadi,tersisih[],divisiTersisih[]}` bila melebihi kapasitas ruang nyata 14 atau "semua divisi" dibatasi 8 divisi), `notulen` (judul catatan, hanya saat selesai). `selesai:true` hanya saat rapat diakhiri (ketikan, tombol, kedaluwarsa, hapus percakapan, galat tengah jalan, restart).

**Pemilih (klien):** `GET /api/chat/rapat/pemilih` -> `{ versi, kapasitas, ruang[], divisi:[{id,nama,aktif,ketua,anggota:[{id,nama,peran}]}] (Executive di depan), rapatAktif, mulai }`. Memulai: `POST /api/chat/conversations/:id/stream` (atau `/send`) dengan badan `{ "rapatPilihan": { "divisi": ["mkt","sales"], "orang": ["kenzo"], "semua": false, "permintaan": "<id unik klik>" } }`. Tombol teks: `pilihan: "rapat:<id divisi>" | "rapat:semua" | "rapat:mulai" | "rapat:ganti" | "rapat:akhiri" | "rapat:lanjut" | "rapat:gantipilih"`. Label tombol pilihan divisi polos (tanpa nomor): klien yang menomori; mengetik nomor memilih sesuai urutan tombol.

**Jalannya rapat:** agenda dari tugas terbuka nyata divisi (bila ada; bila tidak, agen diminta mengaku belum ada data); giliran berurutan, tiap giliran tanpa aliran mentah (gelembung = teks tersimpan), batas waktu per giliran (25 dtk) dan anggaran total 120 dtk lalu cadangan spesifik peran; jawaban kembar antar anggota diminta ulang sekali lalu cadangan; kalimat imperatif tiap baris diubah ke orang pertama. Owner menyela: ketua (atau yang disebut) + sampai dua rekan bergiliran menjawab. Rapat menggantung 10 menit / lewat 60 menit / tertinggal dari restart server ditutup bersih (notulen) oleh sapuan 30 dtk dan saat `GET` detail; klien membaca `rapatAktif` atau `rapatTutup` untuk bergabung kembali.

## 15. Pemakaian token nyata dan penghematan (diukur 2026-11-22)
Cara ukur: server/salinan data terisolasi, model asli Groq `openai/gpt-oss-20b` (obrolan) dan 120b (rumit), angka dari `usage` yang dicatat `track()` (bukan perkiraan). Satu contoh per baris; variasi antar jalan nyata (model non-deterministik).

| Langkah | Panggilan model | Token masuk | Catatan |
|---|---|---|---|
| Pesan obrolan biasa ("kamu fungsinya apa") | 1 | ~2.300 | prompt sistem 7.9 rb karakter (~2 rb token) dikirim tiap panggilan; riwayat hanya 0,5 sampai 1,5 rb karakter (10 pesan terakhir, tiap pesan dipotong 400) |
| Chip saran / jawaban chip | 0 (diketik ulang sebagai pesan biasa) | sama dengan pesan biasa | chip `ces:` diputuskan lokal; tidak ada panggilan sendiri |
| Pesan yang butuh catatan ("Tinjau SOP saat ini") SEBELUM | 2 sampai 3 | 4.400 sampai 8.600 | aliran: permintaan alat dengan jawaban kosong dianggap gagal -> dua panggilan sia-sia; lalu pemeriksaan angka menambah satu |
| idem SESUDAH | 1 | ~2.700 | catatan dicari di kode (0 token) sebelum model; permintaan alat tidak lagi dianggap gagal; teks catatan jadi dasar pemeriksaan angka |
| Wizard (Aray bertanya/konfirmasi) | 0 sampai 1 | 185 sampai 300 | model kecil, hanya bila permintaan belum jelas |
| "Ya, kerjakan" (pelari tugas, contoh rencana konten IG) SEBELUM | 73 sampai 95 | 345.000 sampai 379.000 (keluar 32.000 sampai 36.000) | sekitar US$0,07 sampai 0,08; 161 dtk; subtugas kembar ke Maya (lima kali) dan satu pegawai tak relevan |
| idem SESUDAH (subtugas kembar dicegah) | 20 | 57.600 (keluar 9.200) | sekitar US$0,014; 40 dtk (satu contoh; belum diulang banyak kali) |
| Rapat | (anggota + 2) per putaran pembuka, 1 per sela (sampai 3 balasan), 1 penutup | ~2.500 per panggilan | dibatasi 25 dtk per giliran dan 120 dtk per rapat, lalu cadangan tanpa model |

Penghematan yang dipasang: (1) permintaan alat dengan jawaban kosong di aliran sah; (2) catatan internal dicari di kode untuk kata SOP/prosedur/kebijakan/panduan/dokumen/catatan; (3) angka dari catatan dihitung sebagai dasar sehingga tidak memicu panggilan pemeriksaan ulang; (4) subtugas kembar (penerima sama, judul mirip >= 55%) di pohon pekerjaan yang sama tidak dibuat; (5) permintaan tulisan singkat kepada orang yang dipilih pengguna dijawab orang itu langsung (tanpa wizard Aray). Cache prefix: persona + prinsip adalah awal prompt yang stabil per orang, bagian dinamis (profil, tanggal, sumber, ringkasan) di akhir, jadi percakapan panjang dengan orang yang sama mendapat manfaat cache penyedia; tidak diukur.

Belum dihemat/diaudit: prompt sistem 2 rb token per panggilan masih besar (bisa dipadatkan, risiko menurunkan kualitas); delegasi ke pegawai yang tidak relevan oleh pelari tugas; pemilihan model per tugas; kuota/governor harian dari panggilan obrolan (hanya `costToday` dicatat).

Sanitasi keluaran model (`server/bersih-teks.js`): `<br>`/tag HTML dibuang (di sel tabel jadi spasi), tanda baca ganda dirapikan, tabel markdown dijamin valid (pemisah header, jumlah kolom sama); dipakai `rapikan()` (semua balasan, dokumen) dan hasil tugas (`finishTask`). Kalimat konfirmasi wizard tidak lagi memuat awalan tingkat ("seimbang: ...") atau titik ganda.

## 16. Alur "Ya, kerjakan" yang benar (tawaran -> pelari tugas -> hasil -> tombol)
Diuji hidup (server terisolasi, model asli) dan di `test/alur-kerja.test.js`.
1. **Tawaran**: tidak ada tugas sebelum pengguna menekan "Ya, kerjakan". Kalimat konfirmasi dibersihkan (awalan tingkat, titik ganda, singkatan tetap kapital, tidak terpotong di tengah kata).
2. **Isi tugas = permintaan**: deskripsi memuat "Permintaan pengguna: <apa adanya>", jawaban pilihan, dan aturan "SATU dokumen utuh (isi dokumennya, bukan rencana atau laporan pembagian kerja)". Tugas induk ditandai `fokusTunggal`.
3. **Penanggung jawab dari isi permintaan** (`pilihPenanggungJawab`): divisi dengan skor jelas (>= 3, bukan Executive) -> ketuanya (`pjId`). Dulu penerima ditebak dari kata kunci kemampuan staf: "SOP pengadaan vendor" jatuh ke Supply Chain (Hadi) dan dipecah menjadi "perkiraan stok" dan "bandingkan vendor" (78 panggilan, 444 rb token, 282 dtk, tanpa hasil). Kini jatuh ke Operations (Adi).
4. **Satu hasil jadi**: turunan mewarisi `fokusTunggal`/`pjId`; maksimal SATU subtugas aktif per tugas; delegasi otomatis menuju `pjId`; saat sintesis tidak ada petunjuk delegasi (dulu menimbulkan subtugas kembar). Induk dengan satu subtugas selesai meneruskan hasil anak apa adanya (0 token, tanpa risiko "subtugas telah dibuat" menjadi hasil).
5. **Progres jujur**: persen tidak pernah mundur; tidak ada kartu hasil selama masih ada bagian berjalan; bila induk hanya melapor "subtugas dibuat", yang ditampilkan dokumen dari subtugas.
6. **Hasil bersih**: tabel valid, tanpa `<br>`, tanpa tanda baca ganda (`bersihkanKeluaran` saat tugas selesai dan di `rapikan`).
7. **Tombol hasil**: Pakai ini (selesai + salinan teks), Ubah sedikit (4 pilihan nada, lalu revisi berjalan), Buat versi lain (kembali bekerja), Simpan (catatan). Semua diuji.

Angka hidup setelah perbaikan: SOP pengadaan vendor 8 panggilan, 31 rb token masuk, 20 dtk, dikerjakan Adi (Operations); rencana konten Instagram 8 panggilan, 38 rb token, 16 dtk, dikerjakan Dirga (Content Studio). Sebelum: 46 sampai 95 panggilan, 281 rb sampai 444 rb token.
