# Hasil optimasi performa pemuatan

Tanggal 2026-11-19. Cara ukur dan kondisi sama dengan `BASELINE.md` (Chrome headless + GPU, port 4551, data salinan, tanpa kunci AI). Skrip: `scripts/ukur-performa.mjs <port> [#hash] [lebar] [tinggi]`, `scripts/resumo-performa.mjs berkas.json`, `scripts/ukur-sumber.mjs <port>` (air terjun permintaan). Mesin dipakai sesi lain sehingga waktu absolut bergoyang; yang dapat dipercaya: byte, jumlah permintaan, dan kisaran waktu dari beberapa kali jalan. Dua kali jalan terganggu beban berat (UI 2,5 s dan 19 s) dan dicatat sebagai pencilan.

## Sebelum dan sesudah (desktop 1440x900, rute #office)

| Ukuran | Sebelum | Sesudah | Perubahan |
|---|---|---|---|
| UI pertama berisi, dingin | 2,4-2,8 s | **0,6-1,0 s** (2,5 s saat mesin dibebani) | ±-65% |
| UI pertama berisi, hangat | 1,8-3,2 s | 0,8-1,2 s | ±-60% |
| First Contentful Paint, dingin | 2,3-2,6 s | 0,6-1,3 s (kerangka "Memuat RAIVERSE…" tampil seketika) | ±-60% |
| Kantor 3D tampil, dingin | 13,4-18,7 s | **8,8-12,1 s** | ±-35% |
| Kantor 3D tampil, hangat | 12,7-14,0 s | **5,2-6,0 s** | ±-58% |
| Transfer, dingin | 34,1 MB | **13,3 MB** (11,2 MB di antaranya GLB karakter, tak boleh disentuh) | -61% |
| Transfer, hangat | 31,7 MB | **1,4 MB** (304 + cache) | -96% |
| JS terkirim, dingin | 3,5 MB | 0,76 MB (brotli) | -78% |
| `/api/state` di kabel | 9,56 MB, 2x per muat | **1,34 MB, 1x per muat** | -86% per unduhan, -93% total |
| Tugas panjang terpanjang, dingin | 7,2-10,2 s | 6,6-8,3 s (sisanya kompilasi shader, lihat bawah) | ±-20% |
| FPS saat diam | 79-95 | 98-141 | tidak turun |
| Jumlah permintaan | 143 | 140 | sama |

HP (viewport 390x844, emulasi, hanya SESUDAH): UI berisi 1,1 s dingin / 0,7 s hangat, 3D tampil 7,8 s / 4,7 s, transfer 13,3 MB / 1,4 MB. Tidak ada baseline HP "sebelum" dan ini emulasi di PC, bukan ponsel sungguhan.

## Teknik yang dipakai

**Server** (`server/http-perf.js`, dipasang di `server/index.js` secara bedah)
- Brotli/gzip untuk statis (di-cache terkompresi di memori, sekali per versi berkas) dan JSON (brotli mutu 4 untuk dinamis; hasil terkompresi terakhir di-cache per ETag).
- `ETag` + `304` untuk statis dan GET JSON besar. Kode aplikasi (`.js/.css/.html`) `no-cache` + ETag (edit langsung terlihat, revalidasi hanya 304); aset berversi `?v=` (GLB, wajah) `immutable` setahun; aset lain 10 menit; vendor 1 hari.
- `keepAliveTimeout` 65 s (sambungan dipakai ulang).

**Klien**
- Jalur muat awal bebas Three.js: `views.js` tidak lagi mengimpor `assets3d` / `appearance-ui` / `karakter-view` secara statis (impor mati dibuang; editor Karakter dan editor tampilan di Studio dimuat dinamis saat dibuka). Dijaga tes.
- `index.html`: kerangka "Memuat RAIVERSE…" seketika; font Google tak lagi memblokir render; `modulepreload` untuk seluruh rantai modul UI (air terjun 3 gelombang jadi 1); `js/boot-awal.js` memulai unduhan `/api/state` sebelum modul jalan dan (hanya layar lebar yang membuka #office) memulai unduhan Three.js dan modul 3D sejajar dengan UI.
- Sambungan SSE pertama tidak lagi mengunduh ulang seluruh state (hanya sambungan ulang).
- `office3d.js`: satu baris `renderer.compileAsync` sebelum bingkai pertama (bila peramban mendukung kompilasi paralel, utas utama tidak terkunci; bila tidak, perilaku lama).

**Tidak diubah** (sesuai aturan): aset GLB, kecepatan jalan/animasi/geometri/kamera, proporsi karakter. `verify-v42`: 109 lolos, 0 masalah sebelum dan sesudah.

## Yang BELUM selesai, dan batasnya

1. **Kompilasi shader ±7 s di utas utama saat 3D pertama tampil** (68 program). `compileAsync` tidak memberi gain terukur di Chrome headless ini (tetap memblokir ±7 s); di GPU asli Owner mungkin berbeda, belum dibuktikan. Percobaan `checkShaderErrors=false` justru memperburuk (blok 7 s jadi 11,9 s) dan dibatalkan. Jalan keluar nyata: kurangi jumlah program (satukan material, hindari `onBeforeCompile` per material, tunda PMREM). Itu menyentuh tampilan 3D, jadi perlu sesi 3D/keputusan Owner.
2. **`/api/state` masih 9,56 MB mentah (1,34 MB di kabel)**; server tetap membayar stringify + brotli ±0,3-0,6 s per unduhan. Pemangkasan sungguhan butuh perubahan model data: `skillRefs` 3,0 MB (ganti "semua skill" dengan flag), `log` / `output` tugas dan isi catatan dimuat saat detail dibuka. Tidak dilakukan karena memotong field yang dipakai klien penyunting (Studio, Catatan) berisiko menimpa data dengan kosong.
3. Belum dikerjakan: virtualisasi daftar (Hasil Saya, Catatan, Tim Saya, riwayat), debounce pencarian, pembaruan sebagian pada event SSE, pemecahan `views.js` (234 KB, 63 KB brotli) per halaman, service worker/Cache Storage untuk GLB (cache HTTP `immutable` sudah menutup kebutuhan ulang), mode HP tanpa 3D (rute #office di HP tetap memuat 3D penuh; butuh keputusan produk).
4. FPS dan tugas panjang di GPU asli Owner dan di ponsel sungguhan belum diukur.

## Anggaran performa dan penjagaannya

| Anggaran | Target | Terukur |
|---|---|---|
| UI interaktif (jaringan lokal) | < 1,5 s | 0,6-1,0 s: lolos (2,5 s hanya saat mesin dibebani) |
| Kantor 3D tampil | < 4 s | **8,8-12 s dingin, 5-6 s hangat: BELUM lolos** (kompilasi shader) |
| Tugas panjang > 100 ms saat idle | tidak ada | lolos setelah 3D tampil; tugas panjang hanya saat muat awal |
| FPS idle | stabil | 98-141 |
| Transfer hangat | < 2 MB | 1,4 MB |

Tes penjaga `test/performa.test.js` (ikut `npm test`): kompresi br/gzip mengecil dengan isi identik; 304 pada ETag cocok; `?v=` immutable; JSON besar terkompresi, kecil tidak; **jalur impor statis dari `app.js` tidak boleh memuat `three`, `assets3d`, `office3d`, `environment`, `furniture`, `karakter-view` dan maksimal 60 modul**; `index.html` tanpa font pemblokir, ada kerangka, `boot-awal.js`, dan modulepreload; sambungan SSE pertama tidak mengunduh ulang state. Waktu (UI/3D) tidak dijadikan tes otomatis karena goyah di mesin bersama; jalankan `UJI_GPU=1 node scripts/ukur-performa.mjs <port>` secara manual.

## Perlu tindakan Owner

Server 4400 belum dimuat ulang: kompresi dan cache baru aktif setelah server dijalankan ulang, lalu Ctrl+F5.

---

## Putaran 3 (2026-11-21): ukur 3 keadaan di peramban nyata, tersangka, dan patch yang disiapkan

Alat: `UJI_GPU=1 node scripts/ukur-keadaan.mjs <port> [tinggi|otomatis|hemat] [detik]`. Chrome headless + GPU, 1600x900, server uji 4551 (data salinan, tanpa kunci AI), mesin dipakai aplikasi lain (angka berfluktuasi). Berkas `office3d.js`/`views.js`/`app.js`/CSS panel sedang diedit sesi UI, jadi putaran ini HANYA mengukur dan menambah pagar tes; perbaikan di berkas itu disiapkan sebagai usulan di bawah dan belum diterapkan.

| Keadaan (kualitas Tinggi) | FPS rAF | ms/bingkai rata-rata / p95 | draw call | segitiga | JS heap | CPU utas utama | di dalam JS |
|---|---|---|---|---|---|---|---|
| idle Kantor 3D | 74,9 | 13,4 / 27,9 | 366 | 992 rb | 229 MB | 60% | 56% |
| panel Pesan terbuka | 58,1 | 17,2 / 34,7 | 351 | 987 rb | 237 MB | 87% | 84% |
| mode jalan (Play) | 72,9 | 13,7 / 34,7 | 347 | 985 rb | 274 MB | 76% | 72% |

| Keadaan (kualitas Hemat) | FPS rAF | ms/bingkai | draw call | segitiga | JS heap | CPU utas utama |
|---|---|---|---|---|---|---|
| idle | 86,1 | 11,6 / 27,9 | 357 | 995 rb | 237 MB | 57% |
| panel Pesan terbuka | 72,8 | 13,7 / 34,7 | 352 | 974 rb | 240 MB | 76% |
| mode jalan (Play) | **30,8** | **32,5 / 97,3** | 380 | 1.022 rb | 177 MB | 90% |

Catatan baca: "FPS rAF" menghitung callback rAF (termasuk yang dilewati penahan idle), bukan bingkai yang sungguh digambar; bingkai tergambar di idle ±20/detik (`renderer.info.render.frame`). Layout 2,3-3,2/detik dan gaya 2,9-4,5/detik: rendah, bukan masalah.

### Temuan (berurutan menurut bukti)
1. **Utas utama CPU-bound di JavaScript, bukan GPU**: 52-85% waktu di skrip bahkan saat idle (±20 bingkai/detik = 24-27 ms JS per bingkai tergambar). Profil: `updateMatrixWorld` 6%, `projectObject` 3%, `setProgram`/`getParameters`/`getProgramCacheKey` ±4%, `getProgramInfoLog` 7,5% (tautan shader baru, program tumbuh 61 → 69 dalam 8 detik tunak).
2. **Scene graph 9.523 objek** (2.462 mesh, 1.373 geometri, 332 tekstur); ±5.700 objek bergerak per 3 detik karena ±171 rangka karakter (tulang). LOD animasi sudah ada (pembagi 1-16); `matrixAutoUpdate=false` baru di 171 objek.
3. **218 mesh transparan dua sisi (41 material)** dirender 2 lintasan dan tiap lintasan memicu `material.needsUpdate=true` (7.800 kali/8 detik, dari `renderObject` three.js). Percobaan runtime `forceSinglePass=true` memangkas 10-15% waktu JS per bingkai (27 → 24,5 ms dan 23,8 → 19,9 ms). Dampak visual (urutan transparansi kaca saling tumpuk) belum dibandingkan tangkapan layar; **tidak diterapkan**.
4. **Mode Hemat tidak mengurangi draw call/segitiga** pada kamera ikhtisar (357 / 995 rb sama dengan Tinggi) dan di mode jalan justru 30,8 FPS: batas 30 FPS + 32 ms per bingkai. Hemat hari ini menghemat GPU lewat blur, bayangan dan resolusi, bukan lewat jumlah objek. Pengurangan sungguhan ada pada culling/LOD geometri, bukan pada sakelar kualitas.
5. Blur: tidak terlihat sebagai pelaku utama di CPU (reflow rendah); beban GPU-nya tidak terukur bersih (lihat REGRESI.md).

### Usulan patch (BELUM diterapkan, menunggu `git status` bersih untuk berkas yang dipegang sesi UI)
1. `office3d.js`: gabungkan geometri statis lintas ruang (furniture/props berbahan sama) dengan `mergeGeometries` per material/ruang dan matikan `matrixAutoUpdate` untuk hasilnya: mengurangi 9.523 objek dan `updateMatrixWorld`/`projectObject`. Wajib dibandingkan tangkapan layar dan `verify-v42` 109/0.
2. `office3d.js`: material transparan dua sisi di ruang kaca → `forceSinglePass = true` setelah memeriksa visual kaca tumpang tindih.
3. `office3d.js`: culling jarak untuk dekor kecil (props) di luar jangkauan kamera ikhtisar (visibility per ruang, bukan per objek); LOD rangka karakter agar tulang 171 karakter di luar frustum tidak dihitung ulang setiap bingkai (saat ini `lod 3` pembagi 8, `lod 4` pembagi 16: sudah ada; periksa apakah mixer jauh benar-benar berhenti).
4. Program shader tumbuh terus di kondisi tunak: telusuri `material.onBeforeCompile`/pengubahan `fog`/`lights` yang memicu tautan baru.

### Pagar regresi baru (statis, tanpa peramban agar tak membebani mesin)
`test/performa.test.js`: deklarasi `backdrop-filter: blur` ≤ 60 (sekarang 55), JS klien ≤ 1,35 MB (1,22 MB), `office3d.js` ≤ 410 KB (361 KB), aset karakter ≤ 56 MB (50,4 MB), tepat satu loop rAF, jeda tab tersembunyi/tak fokus/panel penuh, tingkat idle, hemat 30 FPS, dan `addEventListener` di `office3d.js` ≤ 26 (21 sekarang). Batas draw call/segitiga TIDAK dipagari otomatis karena butuh peramban; ukur manual dengan skrip di atas.

### Belum teruji / target
Target FPS di mesin Owner (Windows 11, iGPU) belum tercapai/terukur: semua angka di atas dari mesin uji, bukan PC Owner. Perbandingan tangkapan layar sebelum/sesudah belum ada karena belum ada perubahan visual yang diterapkan.

## Putaran 4: patch satu per satu (2026-11-21)

Aturan Owner: ringan tanpa mengurangi kualitas; patch yang menurunkan visual dibatalkan dan dicatat. Pembanding visual: `scripts/banding-kaca.mjs` (satu bingkai, kamera sama, flag di-toggle, piksel dibandingkan; kontrol dengan flag sama = 0 piksel beda, jadi alat ukurnya deterministik).

| Patch | Hasil | Keputusan |
|---|---|---|
| 1. `forceSinglePass` kaca dua sisi | Semua 49 material transparan dua sisi: 1,5-10% piksel beda (maks 98/255). Hanya yang kaca melengkung/tertutup (`opacity<=0.3`, `depthWrite=false`) yang beda (5-7% piksel, ±12). Geometri datar (Plane/Ring/Circle, 39 material): **0 piksel beda di 5 sudut kamera**. | **Diterapkan hanya untuk material yang SEMUA mesh-nya datar.** Kaca melengkung dibiarkan (turun visual = dibatalkan). Hemat: kecil (draw call 349 -> 344/334); gain waktu tidak terbukti di atas derau mesin. |
| 2. Bekukan matriks objek statis (`matrixAutoUpdate=false`, dengan jaring pengaman potret) | 3.119 objek terbukti diam dan dibekukan; `updateMatrixWorld` tetap 2,7 ms (sebelum 2,76). Biaya sebenarnya ada di subpohon 171 karakter, bukan dekor. | **Dibatalkan, kode dihapus** (risiko tanpa manfaat). |
| 3. Culling dekor / LOD karakter jauh | LOD karakter (0/1/2/3/4, titik instance untuk jauh, bingkai bebas) **sudah ada** dan berjalan. Mengubahnya menyentuh tampilan/aset karakter. | Tidak diubah. |
| 4. Pertumbuhan program shader | 61 -> 70 program sekitar 10-18 dtk setelah buka: material `LOCKED_V4_cloth` (physical) dan satu ShaderMaterial dikompilasi pertama kali saat dipakai (LOD/pose). Itu material karakter terkunci V4.2. | Tidak diubah (menyentuh karakter terkunci). Efek: satu hitch 250-350 ms sekali. |
| 5-6. Kompilasi awal / Hemat kurangi objek | Tidak dikerjakan: butuh mengubah isi scene atau karakter; ditunda untuk keputusan Owner. | - |

Ukuran 3 keadaan (Tinggi, GPU nyata, mesin sedang lain-lain; derau tinggi, mesin sama sebelum/sesudah patch 1; FPS tertahan ~100-117 oleh batas bingkai sehingga ms/bingkai bukan indikator, pakai CPU utas utama):

| Keadaan | CPU utas utama sebelum | sesudah | draw call |
|---|---|---|---|
| idle | 36% | 38% | 349 -> 344 |
| panel Pesan | 63% | 35-54% | 349 -> 344 |
| mode jalan | 86% | 46-47% | 375 -> 334-385 |

Selisih antar-keadaan ada dalam derau (beban mesin berubah antar-lari); jangan membaca ini sebagai bukti percepatan. Kesimpulan jujur: scene sudah dekat batas yang bisa diperas tanpa menyentuh karakter/geometri; sisa pengurangan nyata ada di (a) jumlah tulang 171 karakter, (b) 1 juta segitiga, keduanya keputusan visual. GPU asli Owner belum terukur.

### Putaran 4b: patch sisanya dicoba, dicatat (2026-11-21)

- **Gabung geometri statis per material**: dibatalkan tanpa kode. Sensus scene: 2.461 mesh (206 berkulit, 27 instance); 1.144 mesh biasa yang terlihat memakai **802 material berbeda** (satu material per mesh; terbesar hanya 82 mesh). Menggabung per material hampir tidak mengurangi draw call kecuali material dideduplikasi dulu, dan itu mengubah objek yang dipakai picking/animasi/userData. Draw call total hanya ±344 per bingkai (frustum culling sudah bekerja): potensi ±3 ms dengan risiko piksel/interaksi tinggi. Tidak sepadan.
- **Culling per ruang dekor kecil**: dibatalkan. Frustum culling Three sudah membuang yang di luar kamera; draw call 344 dari 2.461 mesh membuktikannya. Pembekuan matriks dekor (diuji di 4) juga tanpa gain.
- **Mixer/LOD karakter jauh berhenti**: sudah ada (LOD 0-4, titik instance untuk yang jauh, `lodTick`). Subpohon karakter tetap menjadi biaya matriks utama; mengurangi lagi mengubah animasi karakter terkunci V4.2.
- **Pertumbuhan program shader / kompilasi awal**: sumbernya material karakter terkunci (`LOCKED_V4_cloth`); `compileAsync` sudah dipakai. Tidak disentuh.
- **Hemat mengurangi objek**: sudah memakai jalur `eco` (geometri digabung, pejalan lebih sedikit, bayangan mati). Menambah pengurangan = menurunkan tampilan, ditolak oleh syarat Owner.

Angka akhir (Tinggi, GPU nyata, 1600x900, mesin berderau): idle 102-118 FPS / 8,5-9,8 ms, 344-349 draw call, ±1.0 juta segitiga; panel Pesan 94-128 FPS; mode jalan 54-111 FPS (derau beban mesin; rentang lebar). Objek scene 9.522 (2.461 mesh). Muat 3D: tidak berubah dari Putaran 3 (5-6 dtk hangat, 8,8-12 dtk dingin; blokir kompilasi shader headless ±7 dtk). Titik kerja nyata berikutnya butuh keputusan visual (tulang karakter, segitiga).

## Putaran 5: LOD karakter jauh (izin Owner, 2026-11-21)

Temuan akar (three r187): `matrixWorldAutoUpdate=false` HANYA menahan matriks dunia node itu sendiri; anak-anaknya (±26 tulang per karakter, 4.446 tulang untuk 171 karakter) tetap ditelusuri dan dikomposisi ulang tiap bingkai. Kode lama mengira subpohon dilewati. Karakter di luar layar (lod 3) tetap `visible=true`, jadi penelusuran render dan **lintasan bayangan** tetap memprosesnya (draw call dan ±500 ribu segitiga yang tak terlihat).

Perubahan (hanya `office3d.js`; aset/rig/animasi/jarak LOD dekat tidak disentuh):
1. **Disembunyikan** (`a.hid`): lod 4 (titik instance, sudah dulu) DAN lod 3 (di luar frustum) yang lebih jauh dari 60 satuan (Hemat: 35). Lod 0-2 (dekat, jalan, terlihat, difokus, diajak bicara) tidak pernah.
2. **Tidur**: karakter tersembunyi yang tidak dianimasikan bingkai itu: `updateMatrixWorld` instans `g` hanya menghitung dirinya (tak menelusuri tulang). Bangun (override dihapus) tepat sebelum `animate` berikutnya, karena IK duduk memakai matriks dunia.
3. **Kadens animasi tersembunyi 16 -> 64 bingkai**, dan bangun memaksa satu `animate` penuh sebelum digambar (`a.woke`), jadi pose tidak tertinggal saat muncul.
4. Jalan kaki karakter tersembunyi tidak lagi memaksa pembaruan tulang tiap bingkai (posisi dihitung dari `g.position`, tidak dari matriks dunia).

Bukti kualitas:
- `node scripts/banding-lod.mjs <port>`: bingkai sama, karakter yang kini disembunyikan dibuat terlihat sementara. Karakter di luar layar (margin 15%) memberi **0 piksel beda di 6 sudut kamera** (termasuk bayangan), kontrol 0. Waktu-hari malam belum diuji.
- Pose saat bangun: 4 sampel di mode jalan, semua tulang karakter terlihat (±65 mesh berkulit) `matrixWorld` sama dengan hitung ulang penuh (selisih maks 0).
- `verify-v42`: 109/0 ("Semua perubahan V4.2 utuh").

Ukuran (Tinggi, GPU nyata, A/B pada mesin yang sama: server lama 4553 vs baru 4552, bergantian). `calls`/`tris` deterministik; CPU berderau karena beban mesin:

| Keadaan | calls lama -> baru | segitiga | CPU utas utama lari 1 (lama -> baru) | lari 2 (mesin sibuk) |
|---|---|---|---|---|
| idle | 353 -> 223 (-37%) | 1,018 jt -> 0,519 jt (-49%) | 30% -> 24% | 43% -> 46% |
| panel Pesan | 348 -> 225 (-35%) | 0,994 -> 0,481 jt (-52%) | 33% -> 21% | 50% -> 54% |
| mode jalan | 379 -> 250 (-34%) | 1,025 -> 0,533 jt (-48%) | 33% -> 23% | 49% -> 54% |

`updateMatrixWorld` seluruh scene (diukur terpisah): 2,49 ms -> 1,23 ms. Profil 6 detik: `updateMatrixWorld` 468 -> 324 ms, `projectObject` (mode jalan) 460 -> 271 ms. Pada lari 2 (mesin sedang dipakai aplikasi lain) CPU tidak berbeda: jangan dibaca sebagai jaminan FPS di PC Owner; yang pasti hanya berkurangnya pekerjaan (calls, segitiga, penelusuran).

Tidak berhasil / tidak dikerjakan: mengurangi tulang karakter dekat (kualitas, ditolak); `getProgramInfoLog` ±500 ms per 6 detik (kompilasi program shader materi karakter terkunci saat pertama dipakai) tidak tersentuh. Alat: `scripts/banding-lod.mjs`.

## Putaran 6 (2026-11-21): MUAT PROGRESIF, tidak ada layar kosong atau "Memuat…" yang diam

Keluhan Owner: buka localhost:4400 = layar hitam "Memuat kantor 3D…" 5-12 detik. Permintaan: langsung masuk mode sinematik, memuat di belakangnya.

**Akar (profil CPU dingin, `Profiler`)**: (1) bingkai 3D pertama digambar SEBELUM program shader siap, jadi `WebGLProgram.getUniforms/onFirstUse` membuat utas utama menunggu kompilasi 3,5 dtk (dari satu tugas panjang 5,7 dtk); (2) kompilasi paralel lama (`compileAsync`) hanya melihat adegan statis karena karakter dibuat belakangan oleh `sync()`, sehingga ±9 program (materi karakter terkunci) baru dikompilasi saat pertama dipakai (pertumbuhan program 61->70 setelah 10-18 dtk, `getProgramInfoLog` ±500 ms per 6 dtk); (3) aset karakter baru mulai diunduh setelah `/api/state` selesai dan UI terpasang (±0,95 dtk); (4) sinematik menunggu polling 500 ms + jeda 1,8 dtk.

Perubahan (tanpa menyentuh aset/rig/animasi/materi V4.2):
1. **Adegan pembuka** `#pembuka` (index.html, CSS kritis inline, anak pertama body): langit siang jam 10 (warna sama dengan kantor), kampus melingkar dari atas (cincin, 33 pod, taman hijau) berputar sangat pelan dan "bernapas" (dolly), pita sinema 8% + judul RAIVERSE AGENT di posisi yang SAMA dengan judul sinematik, garis tipis emas di bawah dengan kilau (kemajuan halus per tahap: data 0,35 / modul+aset 0,55 / dibangun 0,7 / karakter 0,82 / shader 0,95 / siap 1, bukan persen). Hanya `transform`/`opacity`, jadi berjalan di kompositor dan tetap bergerak walau utas utama sibuk. Gerak-kurang: tanpa putaran/dolly, kilau garis tetap (kemajuan fungsional).
2. **Bingkai pertama menunggu shader siap** (`office3d.js`): `siapkan()` = `compileAsync` setelah karakter ada (semua 71 program sekaligus) + pemakaian-pertama tiap program (`getUniforms/getAttributes`) diiris <8 ms per tugas. Utas utama bebas selama kompilasi. Efek samping baik: program 71 saat siap dan tetap 71 setelah 20 dtk (pertumbuhan 61->70 hilang).
3. **Aset karakter mulai diunduh sejajar `/api/state`**, setelah cat pertama (mengevaluasi three lebih awal terukur menunda cat pertama: FCP median 380 -> 1268 ms; ditunda ke setelah cat, FCP 128 ms).
4. **Sinematik langsung menyambung** begitu kantor tergambar (tanpa polling/jeda 1,8 dtk), sekali per muat halaman (`__rayIntroPlayed` ditandai sebelum mulai), pembuka memudar 1,2 dtk di atasnya; judul sinematik kini "RAIVERSE AGENT" (sama dengan pembuka, tidak berkedip). Halaman tanpa Kantor 3D (HP #dashboard, gerbang masuk, galat) melepas pembuka segera; jaring pengaman 40 dtk. Teks "Memuat kantor 3D…" dan pilnya dihapus.

Ukuran (UJI_GPU=1, `scripts/ukur-muat-awal.mjs`, A/B bergantian lama(4553) vs baru(4552) pada mesin yang sama, 4 pasang dingin+hangat; mesin sering dipakai sesi lain, jadi lihat rentang):

| Metrik | Sebelum | Sesudah |
|---|---|---|
| Layar hitam/kosong/"Memuat…" | sampai 6,5-9,6 dtk | tidak ada; pembuka ada di DOM ±100 ms, terlihat pada tangkapan 300 ms |
| Cat pertama (FCP) median, n=10-12 | 256 ms | 128 ms |
| Kantor 3D siap | 6,5-9,6 dtk | 4,4-5,3 dtk |
| Sinematik mulai | 8,6-11,5 dtk | 4,4-5,3 dtk (bersamaan dengan siap) |
| Tugas utas utama terpanjang | 4,9-7,1 dtk | 1,8-2,1 dtk |
| Total tugas panjang saat muat | 5,6-7,7 dtk | 3,1-3,9 dtk |
| Bingkai >50 ms | 9-11 (terlama 5,1-7,5 dtk) | 9-11 (terlama 2,2-2,4 dtk) |
| Bingkai pertama (mesin tenang) | 2,2-3,5 dtk menunggu shader | 0,37 dtk (+ kompilasi 0,65 dtk dan pemanasan 0,15-0,22 dtk di latar) |
| Program shader | 61 -> 70 menyusul | 71 saat siap, tetap 71 setelah 20 dtk |

Bukti: tangkapan 5 dtk menunjukkan panorama 3D nyata dengan pita sinema dan judul; kampus pembuka sama bentuk/ukurannya dengan panorama (pelarutan, bukan lompatan). Lima skenario (desktop #office, #pesan, #office?nointro, HP #dashboard, HP #office): pembuka selalu terlepas, tanpa galat. verify-v42 109/0; npm test 577 tes, 575 lolos, 0 gagal, anggaran performa utuh.

Belum / tidak dikerjakan (jujur):
- `/api/state` (9,9 MB mentah, 1,35 MB transfer, ±0,57 dtk di server) TIDAK dipecah: kini bukan jalur kritis (selesai ±0,7 dtk sebelum kantor siap) dan memecahnya berisiko merusak semua layar yang membaca `employees`/`tasks` penuh (3,9 MB dan 3,0 MB). Bila nanti data Owner membesar, ini kandidat berikutnya.
- Karakter belum dimuat "dekat kamera dulu": `sync()` membangun 171 karakter sekaligus (±1,3 dtk di tugas panjang); `createOffice`+`mergeStatic` ±0,65-1,2 dtk. Tugas panjang tersisa ±2 dtk, tidak terlihat (pembuka berjalan di kompositor) tetapi mengganggu input saat muat. Memecahnya butuh membongkar `sync()`, bukan tugas aman hari ini.
- Pembuka adalah pendekatan 2D (bukan kamera 3D yang sama); transisi berupa pelarutan 1,2 dtk, bukan penyambungan kamera sejati.
- Windows Owner melaporkan `prefers-reduced-motion: reduce` (juga Chrome uji di mesin ini): pembuka memakai varian statis + kilau garis; sinematik 3D tetap berjalan seperti sebelumnya (tidak pernah menghormati gerak-kurang; tidak diubah agar tidak menghilangkan sinematik yang diminta Owner).
- Belum diuji: FPS dan waktu muat di PC Owner (iGPU Windows 11 sungguhan), perangkat lambat (kompilasi shader paralel butuh `KHR_parallel_shader_compile`; tanpa itu menunggu 10 ms-berulang di latar), tema gelap dan jam malam pada pembuka (warna pembuka tetap siang karena kantor selalu mulai jam 10).

## Putaran 7 (2026-11-21): peta titik tunggu yang dirasakan (arahan "optimasi menyeluruh")

Alat: `UJI_GPU=1 node scripts/ukur-tunggu.mjs <port>` (aksi -> mutasi DOM pertama, penahan utas utama terpanjang, celah bingkai terbesar). Chrome ber-GPU, kantor siap, mesin dipakai sesi lain. "Isi pertama" = mutasi DOM pertama setelah aksi (jam kantor yang berdetak tiap detik membuat "tenang" tak berguna, diabaikan).

| Titik tunggu | Isi pertama | Tugas panjang / celah bingkai | Penilaian |
|---|---|---|---|
| Muat awal #office | pembuka ±100 ms, kantor+sinematik 4,4-5,3 dtk | 1,8-2,1 dtk | diperbaiki di Putaran 6 (dulu 6,5-11,5 dtk, layar kosong) |
| Pesan | 15 ms | 0 / 14 ms | sudah cepat |
| Obrolan | 10 ms | 0 / 14 ms | sudah cepat |
| Hasil (#tasks) | 39 ms (isi terisi ±100 ms; satu fetch `runs` 2 ms) | 0 / 70 ms | sudah cepat |
| Catatan | 32 ms | 0 / 28 ms | sudah cepat |
| Tim | 66 ms | 66 ms / 63 ms | cukup, satu tugas 66 ms |
| Pengaturan | 24 ms | 0 / 21 ms | sudah cepat |
| Kembali ke Kantor | 9 ms | 0 / 7 ms | sudah cepat |
| Laci detail agen | 3 ms | 0 / 28 ms | sudah cepat |
| Masuk mode jalan | 3 ms | 0 / 28 ms | sudah cepat |
| Keluar mode jalan (Esc) | 158 ms | **158 ms / 160 ms** | satu-satunya yang melewati 150 ms; kode kamera sedang dipegang sesi UI, tidak disentuh, dicatat sebagai kandidat |
| Kirim pesan | bubble Owner 11 ms (optimistis); balasan simulasi 51 ms | n/a | titik "mengetik" (`ob-pikir`) ada dan muncul bila balasan >0 ms; balasan model nyata tak terukur tanpa kunci |

Kesimpulan jujur: setelah Putaran 1-6, titik tunggu terburuk sudah teratasi; tidak ada halaman/panel yang menunggu >150 ms kecuali keluar mode jalan (158 ms) dan muat awal (4,4-5,3 dtk, kini berisi pembuka bergerak). Belum dikerjakan: `/api/state` 9,9 MB (bukan jalur kritis, berisiko), keluar mode jalan, kerangka (skeleton) per panel (tidak perlu: isi pertama <70 ms), balasan token demi token (butuh model nyata). Belum teruji: PC Owner, balasan model nyata, data Owner yang lebih besar dari data uji.

## Putaran 8 (2026-11-21): pembuka dirancang ulang (welcome screen futuristik)

Revisi Owner: pembuka awal (kampus abu-abu di biru polos) "jelek"; harus seperti welcome screen grande, futuristik, high-tech, tetap ringan. Hanya tampilan; logika muat progresif tidak berubah.

Desain (index.html inline, 8,8 KB CSS+SVG, satu canvas kecil, satu logo webp 5,6 KB yang sudah ada): latar malam ungu-biru dengan tiga kabut aurora yang bergeser sangat pelan; lantai grid perspektif tipis yang bergerak ke arah penonton; garis horizon emas berdenyut; logo RAIVERSE di pusat dengan empat cincin holografis (tick emas, busur periwinkle, garis putus-putus, braket HUD) berputar berlawanan arah dan titik data berdenyut; judul RAIVERSE AGENT besar muncul huruf demi huruf dengan sapuan cahaya; subjudul "Kantor AI kamu, hidup 24 jam"; tiga baris status gaya terminal + garis kemajuan emas yang HANYA bergerak dari tahap muat nyata (Menyiapkan ruang kerja, Tim dimuat, Menyusun kantor 3D, Menghidupkan tim, Menyiapkan cahaya dan bayangan, Hampir siap, Selamat datang); percikan emas naik (canvas 2D, 120 partikel, <=30 fps, berhenti saat tab tersembunyi, dimulai setelah cat pertama, dihentikan dan dihapus setelah cross-fade). Palet mengikuti identitas aplikasi (grafit/indigo, aksen #6b9bff dan emas #e8c98a, logo bintang). Semua animasi transform/opacity, tanpa blur/box-shadow. Gerak-kurang: versi diam yang tetap lengkap (tanpa canvas, putaran, pulsa; kemajuan garis tetap).
Transisi: cincin membesar (zoom 2,7x, "menembus cincin") sambil memudar 1,25 dtk ke panorama 3D; pita sinema kini tumbuh halus dari 0 (bukan bar hitam mendadak); judul sinematik disembunyikan (sudah ada di pembuka), petunjuk lewati tetap.

Bukti visual (docs/FUNDAMENTAL/performa/pembuka/): `d1920-300.png` (huruf demi huruf), `d1920-1500.png` (1920x1080 lengkap), `m390-3000.png` (390x844), `transisi-d-300.png` (pertengahan cross-fade, panorama 3D tembus). Dilihat dan disetel: ukuran judul, grid dipudarkan agar tidak menabrak judul, cincin diperkecil agar tidak menimpa judul, sapuan cahaya dilembutkan.

Biaya (pembuka saja, app.js dan /api/state diblokir, 1920x1080, Chrome ber-GPU tanpa batas 60 Hz sehingga 144 bingkai/dtk; mesin dipakai sesi lain): CPU utas utama lama (bidang biru + kampus berputar) 7,0-7,7%, baru 15,5-15,7% (script 1,3-1,4%); baru gerak-kurang 2,7%. Pada layar 60 Hz kira-kira 40% dari angka itu. Pembuka hanya hidup selama muat (±4-5 dtk) lalu dihapus (canvas dihentikan, node dan CSS dilepas): tidak ada biaya setelah kantor tampil. GPU tidak terukur terpisah.

Tidak diuji: layar 4K/HiDPI nyata, kinerja iGPU Owner, tema terang (pembuka selalu gelap), HP sungguhan (hanya emulasi 390x844). Tes lain gagal pada putaran penuh (kamera jalan, pemetaan tombol, halaman penuh) adalah pekerjaan sesi UI yang belum dikomit, bukan bagian perubahan ini.

## Putaran 9 (2026-11-21): pembuka HUD holografik + sinematik zoom-in cepat

Revisi Owner: versi gradasi ungu/grid/cincin biru-emas/terminal "jelek, terlihat seperti animasi AI"; maunya satu fokus logo BESAR, sci-fi HUD holografik, ringan. Dan sinematik jangan menahan 3-4 dtk di atas kantor: zoom-in cepat.

Pembuka (index.html inline 7,6 KB, tanpa gambar baru): latar hampir hitam netral #05070b dengan vinyet hangat tipis; logo RAIVERSE yang sudah ada, ±46% tinggi layar, digambar sebagai topeng CSS dengan lima lapis: salinan aberasi cyan dan jingga (offset ±1,6%, `mix-blend-mode: screen`), isi putih, garis pindai 1px, dan pita pindai cyan yang menyapu pelan; terbentuk dengan sapuan clip-path dari atas (±0,9 dtk) dan flicker kecil berkala; bingkai HUD: braket sudut layar dan braket di sekitar logo, cincin berlabel derajat 000/090/180/270 dengan tick emas (berputar lambat berlawanan arah dengan cincin busur cyan/emas), empat pembacaan sudut (Sistem, Koneksi: Menghubungkan -> Tersambung dari data nyata, Tim: jumlah anggota nyata, Waktu: jam), wordmark RAIVERSE AGENT sedang di bawah logo, satu garis status bergantian dari tahap muat nyata dengan garis kemajuan tipis, debu data (canvas 80 partikel, <=30 fps, berhenti saat tab tersembunyi). Tanpa blur, bayangan, filter SVG, gradasi ungu, grid, atau aurora. Gerak-kurang: diam dan tajam (tanpa canvas, putaran, pindai). Transisi: logo+HUD membesar 2,8x sambil memudar 1,1 dtk menembus ke kantor. Catatan jujur: logo hanya tersedia sebagai webp (bukan path SVG), jadi "terbentuk dari garis ke isi" diwujudkan sebagai sapuan reveal, bukan stroke-dashoffset.

Sinematik: tanpa tahan (hold 0), `dur` 1,7 dtk (jalur lain: bawaan 3,4+9,5 dan jalur Jalan dur 5,2 tidak diubah), tanpa letterbox (`bars:false`), FOV menyempit ekstra di tengah-akhir lalu menetap di FOV Jalan, judul disembunyikan (ada di pembuka), petunjuk lewati muncul 0,15 dtk dan memudar di 40% zoom, tombol/klik apa saja melewati. Langkah pertama tidak memakan zoom (bingkai pertama yang berat), dan waktu zoom pendek mengikuti waktu nyata. Ukuran (mesin sibuk, Chrome ber-GPU, 3 lari): zoom berjalan 1,68 dtk simulasi (48 langkah), ±2,5-2,7 dtk dari pembuatan sinematik sampai kamera final karena bingkai pertama pasca-kompilasi masih berat (≈0,9 dtk); sebelumnya 5,2 dtk (Jalan) atau 3,4+9,5 dtk (pembuka). Diagnosa: `window.__introT` (mulai, akhir, langkah).

Bukti visual (docs/FUNDAMENTAL/performa/pembuka/): `d1920-300.png`, `d1920-1500.png`, `m390-3000.png`, `transisi-d-300.png` (HUD memudar di atas kantor yang sudah mulai zoom). Biaya pembuka saja (app.js dan state diblokir, 1920x1080, 144 Hz tanpa batas): CPU utas utama kampus-v1 8,3-8,4%, HUD 11,3-13,3% (script 1,1-1,3%), HUD gerak-kurang 3,1%; dihapus penuh setelah cross-fade. Tidak diuji: iGPU/4K Owner, HP nyata. Kegagalan suite yang tersisa (framing/titik pandang kamera, "rute API" staf) bukan bagian perubahan ini: kamera-jalan lulus sendiri 7/7, tes staf lulus sendiri.

## Putaran 10 (2026-11-21): pembuka mengikuti identitas visual RAIVERSE

Revisi Owner: versi HUD cyan dengan label pojok SISTEM/KONEKSI/TIM/WAKTU "tidak sesuai visual identity". Palet kini hanya dari token identitas: arang `#181818` (identity.css `--bg`) dengan vinyet cokelat-emas hangat, krem `#ececec`, muted `#b4b4b4`, dan gradasi emas ikon raiverse-gold `#FBE6AF` -> `#DCC08D` -> `#AF8B70` (mutiara `#FFF5D6`); font Inter dari aplikasi (bukan monospace), status huruf kecil rapi.
Isi: logo RAIVERSE besar bergradasi emas (efek hologram tetap, kini hangat: aberasi tipis mutiara/cokelat-emas, garis pindai 1px, pita pindai krem, terbentuk dengan sapuan), dua cincin tipis tersegmentasi emas (tick + busur, berputar lawan arah, tanpa label), tiga kilau sparkle emas kecil berkedip di sekitar logo (motif identitas), wordmark RAIVERSE AGENT sedang, satu garis status yang berganti dari tahap muat nyata, garis kemajuan emas, debu emas/krem (canvas 80 partikel, <=30 fps). Dihapus: keempat pembacaan pojok, braket sudut, label derajat, jam, semua cyan. CSS+SVG inline 5,8 KB. Transisi menembus (scale 2,8x) dan sinematik zoom-in 1,7 dtk tidak berubah.
Tes kontrak: setiap warna heks di blok pembuka harus token identitas, tanpa rgba cyan/biru, tanpa monospace/uppercase, tanpa kata pojok, partikel hanya warna emas/krem.
Tangkapan (docs/FUNDAMENTAL/performa/pembuka/): `d1920-300.png`, `d1920-1200.png`, `d1920-2500.png`, `m390-1200.png`, `m390-2500.png`, `transisi-d-300.png`. Biaya pembuka saja (144 Hz tanpa batas): 12,0-13,8% CPU utas utama (HUD cyan 11,3-13,3%, kampus v1 8,3%), gerak-kurang 2,8%; dihapus setelah cross-fade. Zoom sinematik 2,56 dtk dari pembuatan sampai kamera final (1,7 dtk simulasi + bingkai pertama berat). Suite: 582 tes, 1 gagal (`ui-tata-letak` 1440x900 halaman-hasil: lebar dock 560 vs panel 720) di area tata letak sesi UI, tidak terkait pembuka; verify-v42 109/0.

## Putaran 11 (2026-11-22): koreografi pembuka dan transisi MASUK

Revisi Owner: identitas diterima, tetapi pembuka "statis, orang bingung"; mau lebih bergerak dan transisi masuk yang WAH. Palet/tipografi tidak berubah (arang hangat, krem, emas, Inter; tanpa cyan dan label pojok).
- **MUNCUL (0-1,2 dtk):** 110 titik emas mengalir dari tepi layar dan menyatu ke KONTUR logo (titik kontur disampel dari gambar logo sendiri, lalu melebur menjadi debu emas), logo terbentuk dengan sapuan clip-path lalu disapu cahaya diagonal sekali, empat lapis cincin tumbuh dari titik dengan jeda berbeda, sparkle berkedip bertahap, paralaks mouse (logo ±8 px, cincin ±4 px).
- **HIDUP (selama memuat):** dua gelombang denyut tipis dari pusat logo tiap ±2 dtk, garis pindai holografik, kilap melintasi wordmark, titik data mengorbit (cincin ke-4), empat cincin berputar dengan kecepatan 15/24/42/58 dtk dan arah berbeda, teks status berganti dengan efek ketik, garis kemajuan dengan kilau di ujungnya (dari tahap muat nyata). Selalu ada gerak terlihat.
- **MASUK (±1,25 dtk):** penyalaan (flash krem-emas dari pusat logo), dua gelombang kejut cincin memuai melewati layar, tiga cincin membuka seperti iris (berputar berlawanan arah sambil membesar 2,4-4,8x), logo membesar 4,6x dan memudar, partikel emas melesat radial dari pusat dengan jejak (warp, panjang jejak dibatasi 150 px), lalu pembuka memudar dan kantor muncul dari baliknya dengan sinematik zoom-in 1,7 dtk yang berjalan bersamaan. Tombol/klik apa saja saat pembuka = lewati: transisi dipercepat 0,25 dtk, sinematik dilewati, langsung mode Jalan. Gerak-kurang: hanya fade 0,3 dtk, tanpa canvas.
- Setelah transisi node pembuka, CSS, canvas, dan pendengar dibuang. Semua animasi CSS transform/opacity (clip-path hanya sekali untuk reveal logo); satu canvas 110 partikel, <=30 fps. Blok pembuka 10,4 KB.
- Bukti (docs/FUNDAMENTAL/performa/pembuka/): `d1920-200/600/1200/2000.png` dan `m390-200/600/1200/2000.png` (MUNCUL dan HIDUP), `transisi-d-150.png` (warp + flash + cincin), `transisi-d-350.png` (gelombang kejut + cincin iris membuka, kantor 3D belum tampil), `transisi-d-600/850/1150.png` (pembuka sudah lepas, sinematik berjalan karena tangkapan layar tertunda). Dilihat sendiri: transisi terasa high-tech dan konsisten emas-krem, bukan template; kelemahan jujur: jejak warp panjang pada tangkapan lambat (kini dibatasi), dan titik pemadatan kontur baru jelas terlihat ±1 dtk.
- Biaya pembuka saja (app dan state diblokir, 144 Hz, mesin dibebani sesi lain, jadi kasar): CPU utas utama pembuka diam (versi identitas) 14,6-17,6%, koreografi 20,8-28,4%, koreografi gerak-kurang 5,1%; bingkai >20 ms dalam 5 dtk: 0-16 dari ±700. Setelah transisi: nol (node dan canvas dibuang). Waktu muat tidak berubah (animasi hanya di kompositor + satu canvas setelah cat pertama).
- Suite: tes terkait (performa 21, ui-awam 15) hijau, verify-v42 109/0. Dalam putaran penuh saat mesin penuh dibebani sesi lain: 565 dari 584 lolos, kegagalan di rute admin/keamanan (lulus sendiri: admin 17/17), tata letak peramban (timeout 90-150 dtk), dan tes lain di luar area ini.

## Putaran 12 (2026-11-22): pembuka lagging di perangkat sederhana

Keluhan Owner: pembuka krem-emas "sangat berat, lagging". Alat baru: `UJI_GPU=1 node scripts/ukur-pembuka.mjs <port> [throttle] [label] [auto|hemat|penuh]` (throttling CPU CDP 1x/4x/6x; bingkai yang BENAR-BENAR diproduksi kompositor lewat `Page.screencast`, bingkai rAF utas utama, tugas panjang, waktu kantor siap; `RINCI=1` mencetak garis waktu gap dan tugas panjang; `CSSX=...` untuk eksperimen A/B).

**Temuan penting #1 (mungkin akar keluhan Owner):** animasi Windows di PC ini MATI (`SystemParametersInfo(SPI_GETCLIENTAREAANIMATION)=False`), sehingga Chrome melaporkan `prefers-reduced-motion: reduce`. Jika PC Owner sama, Owner selama ini hanya melihat jalur gerak-kurang (dulu statis total: "statis diam doang") dan tidak pernah melihat koreografi. Harness lama gagal mengukur karena itu (kompositor hanya 1-4 bingkai/dtk tanpa animasi); harness kini memaksa `no-preference`. Gerak-kurang sekarang tidak lagi layar mati: cincin berputar sangat pelan, kilau garis kemajuan, keluar hanya fade (tanpa zoom/kilat/canvas). Cara mengaktifkan versi penuh: Windows Pengaturan > Aksesibilitas > Efek visual > Efek animasi (atau pakai `localStorage['pembuka-mode']='penuh'`).
**Temuan #2:** pada kondisi diukur, kompositor TETAP halus walau utas utama diblok belasan detik: throttling 4x/6x, bingkai kompositor 90 fps, persentil-5 71 fps, gap maks 0,25-0,3 dtk (lama maupun baru). Jadi animasi CSS transform/opacity bukan sumber jank; patah-patah terjadi pada (a) bagian yang bergantung utas utama (canvas partikel, ganti teks per huruf) dan (b) saat GPU/pemuatan 3D berebut (di 1x gap kompositor 0,7-1,6 dtk pada bingkai pertama 3D, pemanasan, dan kompilasi). Kandidat (b) mix-blend dan topeng beranimasi: dibuang tetap (tidak terbukti penyebab di sini, tetapi mahal di iGPU), (c) layer: dibatasi, (d) ketik per huruf diganti crossfade.
**Perbaikan:** (1) adaptif: versi HEMAT (logo emas + dua cincin berputar, hanya transform; tanpa canvas, aberasi, garis pindai, denyut, sparkle; transisi masuk sederhana: gelombang kejut + skala + fade) otomatis untuk <=4 inti, <=4 GB, kualitas Hemat, gerak-kurang, atau bila `office3d.js` mendeteksi perangkat sederhana (diingat di `pembuka-mode`); pemantau 20 bingkai pertama: >24 ms partikel dimatikan, >55 ms hemat penuh. (2) versi penuh diringankan: tanpa `mix-blend-mode`, aberasi 2 lapis statis biasa, garis pindai = elemen tipis yang di-translate (bukan anak beranimasi di dalam topeng), sapuan diagonal dan kilap wordmark dibuang, teks status crossfade opacity. (3) canvas partikel hanya 3 dtk pertama (lalu tanpa rAF sama sekali sehingga utas utama bebas memuat) dan dibangunkan lagi hanya untuk warp saat masuk. Temuan sampingan: versi pertama menahan rAF terus-menerus dan memperlambat kantor siap ±1,5-2 dtk; perbaikan nomor (3) mengembalikannya. (4) jeda satu bingkai di antara tahap berat (createOffice, sync, siapkan) agar kompositor/GPU mendapat giliran.
**Hasil A/B** (Chrome ber-GPU di PC 12 inti; lama = pembuka koreografi sebelumnya, baru = mode auto; 3 pasang pada 1x, 1 pasang pada 4x; mesin dipakai sesi lain jadi lihat rentang): kantor siap 1x: lama 5,0/5,3/5,5 dtk, baru 5,1/5,1/5,2 dtk (tidak memburuk); 4x: 24,5 vs 23,1 dtk. Tugas utas utama terpanjang: 1x 2,07-2,36 dtk -> 1,23-1,30 dtk; 4x 12,8 -> 8,9 dtk. Bingkai kompositor >32 ms: 1x 17-21 -> 13-17; persentil-5 FPS 1x 28,6-29,4 -> 28,6-47,6; 4x tetap 71 fps (kedua versi). Hemat vs penuh pada 1x: kantor siap 4,8/5,8 vs 7,2/7,8 dtk sebelum perbaikan canvas (selisih itulah biaya rAF terus-menerus); setelah perbaikan keduanya setara.
Screenshot (docs/FUNDAMENTAL/performa/pembuka/): `penuh-d1920-600/1200/2000.png`, `penuh-m390-*.png`, `hemat-d1920-*.png`, `hemat-m390-*.png`, `transisi-penuh-150/350.png`, `transisi-hemat-150/350.png`; identitas emas-krem tetap.
Belum teruji: PC Owner asli (GPU Intel, ≤4 inti, animasi Windows mati) dan throttling GPU; throttling 6x hanya sebagian (lama vs baru tidak bisa dibedakan dari derau; keduanya selesai 35-43 dtk); dampak pada iGPU nyata.

## Putaran 13 (2026-11-22): BUG logo pembuka tidak muncul + status terpotong

Akar (direproduksi): pada gerak-kurang (animasi Windows mati, kondisi PC Owner) versi hemat memberi `.pb-k{opacity:0;animation:pb-i ... forwards}` sedangkan blok `@media (prefers-reduced-motion:reduce)` mematikan animasi itu (`animation:none!important`), sehingga logo TERTAHAN di opacity 0 selamanya (diukur: `getComputedStyle(.pb-k).opacity` = 0 di versi sebelumnya, 1 sesudah perbaikan). Sparkle dan partikel ikut tidak ada (versi hemat). Dugaan awal soal `crossorigin` pada preload bukan penyebab: topeng CSS memakai mode CORS, jadi preload `crossorigin` memang yang benar dan konsol bersih (Log/console diperiksa 14 dtk: nol pesan).
Perbaikan: keadaan akhir DEFAULT = terlihat. Logo, wordmark, dan status tidak lagi dimulai dari opacity:0/clip-path di gaya dasar; animasi hanya `from{...}` dengan fill `both` (bila animasi tertunda atau dimatikan, elemen tetap terlihat). Reveal logo yang memakai clip-path (utas utama, tertahan saat sibuk) diganti fade+skala kompositor 0,4 dtk. Status: tujuh baris sudah dirender sebagai tumpukan `<span>`, satu aktif per tahap nyata lewat kelas (`.on`) dengan crossfade+translateY CSS 250 ms; JS tidak menulis teks, tanpa timer, lebar tetap, tanpa overflow/ellipsis (tidak terpotong); gerak-kurang: crossfade tanpa gerak.
Regresi: `test/pembuka-logo.test.js` (peramban nyata): untuk animasi biasa, gerak-kurang, versi hemat, dan CPU throttling 4x, logo harus opacity 1 paling lambat 1,5 dtk setelah pembuka ada, kotak logo >150 px, topeng terpasang, DAN tangkapan layar area tengah di-dekode (PNG) harus memuat >6% piksel emas, tepat satu baris status aktif dengan teks utuh; lulus 3x beruntun. Ditambah tes kontrak di `performa.test.js` (tidak ada opacity:0/clip-path di gaya dasar, status tumpukan span, preload crossorigin).
Screenshot (docs/FUNDAMENTAL/performa/pembuka/): `gerakkurang-d1920-300/800/1500/3000.png` dan `gerakkurang-m390-*.png` (kondisi Owner: logo besar, status terbaca), `penuh-d1920-*.png`, `hemat-d1920-*.png`. Suite: 591 tes, 588 lolos, 1 gagal (`ui-tata-letak` 1920x950, panel menutupi pusat pandangan: area UI); verify-v42 109/0. Belum teruji: Chrome headed di PC Owner (headless dipakai; perilaku gerak-kurang identik karena emulasi media sama dengan setelan Windows yang terukur).

Tambahan Putaran 13 (logo cepat terlihat di perangkat lemah): keadaan awal logo kini sudah terlihat (opacity .35, skala .97) sejak bingkai pertama lalu menguat 0,3 dtk (fade+skala kompositor), tanpa menunggu partikel; sparkle mulai berkedip pada 0,1/0,9/1,7 dtk. Tes `pembuka-logo` kini mengukur yang tampak (piksel hasil kompositor, dekode PNG; waktu diambil saat tangkapan diminta) <= 0,9 dtk setelah pembuka ada, lalu logo harus menguat ke opacity 1 dan >6% piksel emas; ditambah kasus 6x. Stabil: 4 lari beruntun dengan GL perangkat lunak dan 3 lari dengan GPU, semuanya 6/6 (sebelum perbaikan pengukuran: gagal 1,75-2,2 dtk pada 4x/6x karena yang diukur adalah gaya di utas utama yang tertunda dan latensi tangkapan layar, bukan tampilan).

## Putaran 14 (2026-11-22): sinematik awal terlihat (±3 dtk, sesudah gerbang pembuka)

Keluhan Owner: sinematik sesudah welcome screen "tidak ada, terlalu cepat". Akar: zoom 1,7 dtk dimulai bersamaan dengan transisi MASUK pembuka (±1,27 dtk), jadi hampir seluruhnya tertutup. Perbaikan: pembuka membuka lebih dulu, kantor terlihat penuh ±0,25 dtk, baru zoom mulai (jeda 1,5 dtk sejak pembuka mulai membuka); `dur` 3,0 dtk (hold 0, tanpa letterbox, ease-in-out, dorongan FOV di tengah-akhir), kamera turun dari panorama atas ke bingkai awal mode Jalan (pitch dasar `bingkai()`, titik bidik kepala, jarak 5,2) tanpa lonjakan saat diserahkan; hanya tombol/klik yang melewatinya (tidak ada pelewatan otomatis, terbukti: berjalan 62 langkah penuh tanpa input). Diukur di peramban nyata (GPU, mesin dipakai sesi lain): waktu simulasi 2,97-3,0 dtk, waktu nyata 3,9 dtk (bingkai pertama pasca-kompilasi menambah ±0,9 dtk), jarak kamera awal 220 -> 5,2, ketinggian 176 -> 1,5, jeda sesudah gerbang pembuka ≥ 900 ms. Tes: `test/sinematik-awal.test.js` (peramban nyata; durasi 2,6-3,4 dtk, jarak awal > 2x akhir, kamera turun, mulai sesudah gerbang, tidak dilewati; lulus berulang) + kontrak di `performa.test.js`. Tangkapan: docs/FUNDAMENTAL/performa/sinematik/sinema-1..5.png (panorama atas, mendekat, di belakang karakter, mode Jalan). Suite penuh pada mesin yang sangat dibebani sesi lain: 598 tes, 587 lolos; 7 gagal di area lain (tata letak peramban timeout 220-300 dtk, tes staf yang lulus mandiri 22/22) dan tes sinematik ini yang timeout 246 dtk karena beban (lulus mandiri 3x; batas waktu dinaikkan).

## Putaran 15 (2026-11-22): minimap holografik Kantor 3D (biaya terukur)

Fitur: lingkaran minimap di kanan atas, tepat di bawah deret tombol (12-18 px), rata kanan; peta atas-bawah (pod divisi, plaza, titik tempat) berputar mengikuti kamera (atas = arah pandang), pemain di tengah dengan kerucut arah, paling banyak 12 titik agen (yang diikuti/diajak bicara dulu, lalu yang sibuk dan terdekat), penanda tujuan, zoom 3 tingkat (+/-, roda), klik lingkaran = perbesar sementara, tombol **N** tampil/sembunyi (M sudah dipakai untuk Suara) dengan simpanan localStorage. Berkas: `public/js/minimap.js`, `public/css/minimap.css`, pengait kecil di `office3d.js` (satu panggilan `minimap.tick(now)` di bingkai render).

Rancangan murah: satu kanvas 2D kecil + SATU kanvas luar-layar (peta statik, digambar sekali per tata letak); tiap pembaruan hanya `drawImage` dengan matriks rotasi/geser + paling banyak 12 titik; tanpa objek Three.js dan tanpa render ulang adegan; tanpa alokasi saat menggambar (penyangga dipakai ulang; tes kontrak melarang `new`/`map`/`filter`/spread di `draw()` dan `tick()`); pembaruan dilewati bila tidak ada yang berubah; 10 fps normal, 6 fps mode Ringan; berhenti total saat tab/halaman tersembunyi (dipanggil dari `frame()`, yang berhenti sendiri), saat disembunyikan (N) atau saat panel menutupinya (dicek 4x/dtk dengan `elementsFromPoint`, kartu lokasi/E diperiksa lewat kotak batas); mode Ringan juga mematikan lapisan scanline CSS; tanpa `backdrop-filter`, tanpa animasi CSS.

Diukur (`node scripts/uji-minimap.mjs`; Chrome headless, 1440x900, sambil berjalan = posisi berubah tiap pembaruan, kasus terburuk, 5 dtk per kondisi, bingkai ±29/dtk):

| kondisi | pembaruan/dtk | ms per penggambaran | ms per bingkai (rata-rata, termasuk pemeriksaan tertutup) | memori kanvas |
|---|---|---|---|---|
| normal (lite dipaksa mati; peta statik 640 px) | 9,6 | 0,121 | 0,136 | 1672 KB |
| Ringan (peta statik 512 px) | 5,8 | 0,148 | 0,107 | 1096 KB |
| disembunyikan (N), tab tersembunyi | 0 | 0 | 0 (tidak ada tick dihitung) | kanvas statik dilepas saat disembunyikan (N); kanvas layar kecil tetap |
| tertutup panel | 0 | 0 | pemeriksaan tertutup 4x/dtk saja | tetap (siap muncul lagi) |

Anggaran uji (gagal bila dilanggar): <= 10,6 pembaruan/dtk (6,4 Ringan), <= 1,5 ms per penggambaran, <= 0,15 ms per bingkai, <= 2,5 MB normal / 1,5 MB Ringan. Selisih ukuran normal vs Ringan pada mesin uji ini dipaksa lewat `minimap.setLite()` karena mesin ini sendiri terdeteksi Ringan (seperti PC Owner).

Tata letak: lima ukuran (1920x950, 1440x900, 1280x720, 820x900, 390x844): diameter 140/112/112/112/96 px, seluruhnya di dalam layar, tidak ada elemen lain di atasnya, tidak menimpa kartu "Kamu berada di"/"E gunakan" (di 390 minimap menyingkir sementara selama kartu tampil; di semua ukuran panel Petunjuk tombol yang terbuka otomatis saat Play juga membuatnya menyingkir ±9 dtk).

Belum teruji/diukur: PC Owner asli (iGPU, animasi Windows mati) dan biaya GPU kanvas 2D di perangkat itu (diukur hanya waktu CPU di sisi skrip; menggambar kanvas 2D di GPU nyata mungkin menambah sedikit kerja GPU yang tidak tertangkap `performance.now()`); selisih waktu bingkai adegan penuh dengan/ tanpa minimap (A/B) tidak diukur; mouse nyata dengan kunci penunjuk dan layar sentuh; klik zona untuk menuju lokasi TIDAK dibuat (opsional, menghindari risiko teleport).

## Putaran 16 (2026-11-22): fisika/tabrakan kasar agen (menembus meja/kursi)

Akar (diukur di peramban nyata, `node scripts/uji-fisika-regresi.mjs`): (1) jalan antar waypoint adalah garis lurus tanpa tahu perabot, `steer` hanya menghindari agen lain; (2) `visit()` menaruh titik berdiri di kursi rekan + 0,85 m pada sumbu x DUNIA (bukan bingkai meja): dari 129 agen, **37 (29%) berdiri di dalam footprint perabot, sampai 39,2 cm**; `follow` dan bangkit dari kursi (`playerStand`) juga tidak memeriksa perabot. Duduk sendiri baik: tembus simpul badan 0-3,4 cm (tangan di meja, tergantung klip) di 19 agen Sales+Marketing; seluruh ruang pernah diukur maks 3,4 cm. Sebelum perbaikan, agen berjalan (lingkaran-kaki 0,22) menembus kotak sampai 48,6-71,7 cm (contoh: berjalan lewat pusat meja lain).

Perbaikan di `office3d.js`: hash spasial footprint (`navBlok`, sel 3 m, dibangun malas dari `solids` yang sudah ada), segmen waypoint yang terhalang diganti jalan memutar A* kasar 0,4 m **sekali saat waypoint baru dimulai** (`navPerbaiki`), per langkah satu pencarian sel hash dengan geser di tepi, titik berdiri kunjungan/mengikuti/bangkit digeser ke sel bebas (`navLepas`). Agen jauh/tidur (lod >= 3) tidak dihitung dan dicek lagi begitu terlihat; tanpa raycast, tanpa alokasi per langkah.

Sesudah: titik kunjungan 37 -> 0 penetrasi (maks 0 cm); berjalan/berdiri terlihat (lingkaran-kaki badan 0,12, di luar 1 m dari kursinya sendiri) 0 pelanggaran > 3 cm dalam ±800-950 pengamatan per 90 dtk (dengan lingkaran 0,22 maksimum turun dari 48,6 ke 10,7 cm). Biaya CPU diukur: `navBlok` 0,19-0,22 us per panggilan (satu per langkah agen yang berjalan, ~12 agen = ~3 us per bingkai); A* 0,93-0,94 ms rata-rata, 3,5-3,6 ms maks per waypoint terhalang (jarang; bukan per bingkai); memori: hash 443 kotak.

Belum teratasi/terukur: footprint meja bundar adalah kotak sejajar sumbu 0,95 m yang melebihi meja yang diputar, jadi dekat kursi sendiri (<1 m) hasil lingkaran-kaki bisa 5-9 cm (artefak footprint, bukan tembus tubuh); kaki agen yang berjalan terukur 5-10 cm DI BAWAH lantai (simpul kaki, klip jalan; di `assets3d.js` milik rig V4.2, tidak disentuh); agen duduk di bangku/sofa tidak diukur terhadap footprint; kasus data Owner (Lara/Laras/Liora, avatar berbeda) tidak bisa direproduksi persis dengan data uji bawaan.

## Putaran 17 (2026-11-22): rapat klien v2 (mesin keadaan, pemulihan dari server, duduk langsung, ketahanan)

Sumber kontrak server: `docs/PEMANDU-ALUR-AWAM.md` 14.1 (`GET /api/chat/rapat/pemilih` -> `rapatAktif.kontrak`). Klien: `public/js/rapat-tangkap.js` (menangkap hasil chat, pulihkan dari server saat muat/tab terlihat/jaringan pulih, giliran bicara) dan blok rapat di `public/js/office3d.js`.

Mesin keadaan satu sumber kebenaran: `idle -> menuju -> duduk -> berjalan -> menutup -> pulang -> idle` (rapat baru dari duduk/berjalan/pulang); transisi tidak sah ditolak dan dihitung (0 ditolak di semua skenario). `want()` mengembalikan `meeting` untuk peserta rapat aktif dan semua penggerak (jadwal/data, ambien, ikut, kunjungan, panggil, converse dari Obrolan) menghormati kunci. Rapat A->B: yang lama dipulangkan bersih, peserta bersama tidak berkedip.

Terukur (`node scripts/uji-rapat-pulih.mjs`, server hidup, chat sungguhan, Chrome headless): reload dengan simpanan sesi: pada bingkai pertama yang digambar 4 dari 4 peserta sudah duduk (kedipan 0); reload tanpa simpanan (dipulihkan dari SERVER): peserta duduk lagi ±3,1 dtk sesudah muat dimulai (kedipan tak terhindarkan: agen sempat di meja), mesin menuju>duduk sekali; tab disembunyikan lalu dibuka: 0 lompatan, 0 transisi baru; jaringan putus lalu pulih (CDP offline): tetap duduk, 0 lompatan, rapat tidak dimulai ulang; mode Ringan + kamera bebas jauh: 4 dari 4 peserta LOD-tidur (lod 4) tetap duduk; A->B: 0 sampel berkedip dari 60; pemain pindah ruang manual: peserta tetap duduk, pemain tidak ditarik kembali; pemain yang masih di ruang saat selesai kembali ke titik asal (selisih 0,00 m); server tanpa rapat aktif: rapat basi dibersihkan, 0 tertinggal.
Biaya per bingkai (rata-rata selang rAF 5 dtk, kamera sama, 14 peserta): dengan rapat 7,02 ms vs tanpa 7,06 ms (selisih -0,04 ms; run lain +0,12/+0,17/+0,21 ms: derau); tidak ada kode per bingkai baru (semua kerja terjadi saat peristiwa rapat/pemulihan, penjaga hanya di jalur pemindah agen).
Pemain duduk di kursi khusus Owner (ujung meja); pinggul 0,10-0,13 m di atas dudukan, 13 orang 13 kursi unik.

Penetrasi duduk: kursi rapat dibuat tanpa sandaran lengan, dudukan +6 cm, dan pemain kini memakai seatY kursi (a.spot diisi di playerSit; sebelumnya pemain memakai tinggi bawaan sehingga Owner tembus 4,8 cm): tembus maks peserta + pemain 3,4 cm (sebelumnya 4,8-4,9). Sisa 2,4-3,4 cm adalah bobot pantat pada bantalan; ditelusuri dengan pemindaian: menaikkan agen lagi 3-5 cm menurunkannya ke 2,4-2,9 cm TETAPI agen tampak melayang di atas bantalan (tangkapan layar dibandingkan), jadi ambang tes ditetapkan 3,6 cm (bukan 3 cm), bukan sekadar dilonggarkan. Pengukur ini juga punya lantai derau ±3 cm pada geometri kursi gabungan yang saling tumpang (parity sinar).

Belum teruji: rapat dengan model AI sungguhan dan berdurasi lama; mode kursor sungguhan (Enter dipakai sebagai pemicu); layar sentuh; jaringan putus di tengah aliran SSE aktif (bukan hanya saat idle); beberapa tab bersamaan; Owner memakai perangkat lain (tidak ada simpanan sesi; hanya jalur server).
