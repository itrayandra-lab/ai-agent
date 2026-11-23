# Docker: satu container untuk lokal dan VPS

Berkas: `Dockerfile`, `docker-compose.yml`, `docker-compose.dev.yml`, `.dockerignore` (semua di akar proyek).
Satu image (`node:24-slim`, ±650 MB) menjalankan `node server/index.js`. Tanpa `npm run dev`, tanpa Node di mesin tuan rumah.

## Pakai harian (lokal)

```bash
cp .env.example .env        # sekali saja; isi GROQ_API_KEY (Windows: copy .env.example .env)
docker compose up -d --build
```
Buka http://localhost:4400/ . Lihat log: `docker compose logs -f`. Berhenti: `docker compose down` (data tetap).

## Data aman di mana
Semua data (db, catatan, percakapan, hasil staf) ada di volume Docker `ray-data` yang dipasang di `/app/data`. Mengganti, membangun ulang, atau menghapus container TIDAK menghapus data. Yang menghapus data hanya `docker compose down -v`. Kunci API ada di `.env` (tidak masuk image dan tidak masuk git).

Cadangan volume:
```bash
docker run --rm -v rayagent_ray-data:/d -v "$PWD":/b alpine tar czf /b/data-cadangan.tgz -C /d .
```

## Kalau kode berubah
Image adalah salinan kode saat dibangun, jadi:

| Situasi | Perintah |
|---|---|
| Rilis / VPS | `git pull` lalu `docker compose up -d --build` (detik, data tetap) |
| Mengembangkan di lokal, kode dipasang langsung | `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build` lalu `docker compose restart ray-agent` setelah mengubah `server/`; `public/` cukup Ctrl+F5 |

## Pindah ke VPS
1. Pasang Docker + Compose di VPS. `git clone` repo ini.
2. Buat `.env` (kunci API). Atur `RAY_BIND=0.0.0.0` bila tanpa reverse proxy, atau biarkan `127.0.0.1` dan taruh Caddy/Nginx di depan (HTTPS).
3. `docker compose up -d --build`.
4. WAJIB sebelum dibuka ke publik: aktifkan login (Google, lihat docs/GOOGLE-DRIVE-DAN-LOGIN.md dan docs/KEAMANAN-P3.md). Tanpa login terkonfigurasi, siapa pun yang membuka alamatnya masuk sebagai pemilik.
5. Pindahkan data lama (opsional): salin isi folder `data/` ke volume dengan perintah cadangan terbalik.

## Port dan variabel
`RAY_PORT` (bawaan 4400), `RAY_BIND` (bawaan 127.0.0.1), `RAY_MEM` (bawaan 2g) dibaca dari lingkungan atau `.env`. Variabel aplikasi lain: lihat `server/config.js`.

## Yang TIDAK ada di container
n8n, WAHA, dan Postiz berjalan sebagai container terpisah (alamatnya diisi di Pengaturan atau `.env`). Chrome untuk MCP browser dan tes browser tidak dipasang di image. Folder `3D karakter`, `docs`, `test`, `_rahasia-lokal`, dan arsip sengaja tidak masuk image (lihat `.dockerignore`).

## Bila bermasalah
- `docker compose ps` harus menampilkan `healthy`. Pemeriksaan ini hanya memastikan server menjawab HTTP.
- Port 4400 dipakai? Hentikan `node server/index.js` lokal atau jalankan dengan `RAY_PORT=4401`.
- Dari Git Bash di Windows, jalur seperti `/app/...` pada `docker exec` bisa diubah; bungkus dengan `sh -c '...'`.
