// Rapat teleport sisi klien: penangkap kontrak (SSE dan JSON, tanpa mengganggu respons asli), kontrak kode di office3d.js (instan, murah, penjaga data 'meeting', pemain lewat teleport yang ada)
// dan pengukuran peramban nyata (scripts/uji-rapat-klien.mjs; dilewati bila Chrome tidak ada).
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cariChrome } from '../scripts/lib/chrome-cdp.mjs';
import { ambilRapat, pasangTangkapRapat, pulihkanRapat } from '../public/js/rapat-tangkap.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const o3d = fs.readFileSync(path.join(ROOT, 'public/js/office3d.js'), 'utf8');
const RAPAT = { id: 'rpt-1', peserta: ['maya', 'reno'], duduk: ['maya', 'reno'], berdiri: [], tidakMuat: [], ruang: { id: 'conference' }, pemain: true, selesai: false };

test('ambilRapat: dari pesan SSE rapat, dari hasil akhir, dari JSON /send; menolak yang bukan kontrak', () => {
  assert.equal(ambilRapat({ jenis: 'rapat', rapat: RAPAT }), RAPAT);
  assert.equal(ambilRapat({ jenis: 'selesai', respons: { rapat: { ...RAPAT, selesai: true } } }).selesai, true);
  assert.equal(ambilRapat({ rapat: RAPAT }), RAPAT);
  assert.equal(ambilRapat({ jenis: 'delta', speaker: {} }), null);
  assert.equal(ambilRapat({ rapat: { id: 'x' } }), null);   // tanpa peserta
  assert.equal(ambilRapat(null), null);
});

test('penangkap fetch: SSE (mulai lalu selesai) dan JSON disiarkan sebagai raiverse:rapat; respons asli tetap utuh; rute lain diabaikan', async () => {
  const sse = (...ev) => ev.map((e) => 'data: ' + JSON.stringify(e) + '\n\n').join('');
  const win = new EventTarget(); win.CustomEvent = CustomEvent;
  const jawaban = new Map([
    ['/api/chat/conversations/c1/stream', () => new Response(sse({ jenis: 'mulai', speaker: { id: 'maya' } }, { jenis: 'rapat', rapat: RAPAT }, { jenis: 'selesai', respons: { rapat: { ...RAPAT, selesai: true } } }), { headers: { 'content-type': 'text/event-stream' } })],
    ['/api/chat/conversations/c2/send', () => new Response(JSON.stringify({ rapat: { ...RAPAT, id: 'rpt-2', selesai: true } }), { headers: { 'content-type': 'application/json' } })],
    ['/api/state', () => new Response('{}', { headers: { 'content-type': 'application/json' } })],
  ]);
  win.fetch = async (url) => jawaban.get(url)();
  assert.equal(pasangTangkapRapat(win), true); assert.equal(pasangTangkapRapat(win), false, 'dipasang sekali');
  const got = []; win.addEventListener('raiverse:rapat', (e) => got.push(e.detail));
  const r1 = await win.fetch('/api/chat/conversations/c1/stream', { method: 'POST' });
  const teks = await r1.text(); assert.match(teks, /"jenis":"mulai"/, 'respons asli tetap terbaca utuh oleh layar obrolan');
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(got.map((g) => [g.id, g.selesai]), [['rpt-1', false], ['rpt-1', true]]);
  const r2 = await win.fetch('/api/chat/conversations/c2/send', { method: 'POST' }); assert.ok((await r2.json()).rapat); await new Promise((r) => setTimeout(r, 30));
  assert.equal(got.at(-1).id, 'rpt-2'); assert.equal(win.__rapatTerakhir.id, 'rpt-2');
  const n = got.length; await win.fetch('/api/state', { method: 'POST' }); await win.fetch('/api/chat/conversations/c2/send', { method: 'GET' }); await new Promise((r) => setTimeout(r, 30));
  assert.equal(got.length, n, 'rute lain / metode GET diabaikan');
});

test('kontrak kode office3d: instan, tanpa jalan; urutan tempat; penjaga data; pemain lewat teleport yang ada; dilepas saat dispose', () => {
  const a = o3d.indexOf('function rapatTaruh'), b = o3d.indexOf('function rapatPulang', a); assert.ok(a > 0 && b > a);   // penempatan (tanpa jalan); pemulangan sengaja lewat goDesk
  const k = o3d.slice(a, b);
  assert.doesNotMatch(k, /routeTo|goSpot|requestAnimationFrame|setInterval/, 'penempatan seketika, bukan berjalan');
  assert.match(k, /duduk\.forEach\(\(id, i\) => \{ if \(sits\[i\]\) taruh\(id, sits\[i\]\); \}\)/, 'duduk sesuai urutan');
  assert.match(k, /teleportTo\('room:' \+ room\.id\)/, 'pemain memakai mekanisme teleport yang ada');
  assert.match(k, /a\.lod < 3\) spawnTeleFx/, 'kilau hanya untuk agen yang terlihat');
  assert.match(k, /!pulih && n\+\+ < 8/, 'kilau dibatasi 8 dan tidak saat pemulihan');
  assert.match(k, /if \(rapatAktif\?\.id === r\.id\) return false;/, 'id sama diabaikan');
  assert.match(k, /navLepas\(v\)/, 'tidakMuat berdiri di sel bebas');
  assert.match(o3d, /if \(s === 'meeting'\) return a\.rapatBalik && performance\.now\(\) < a\.rapatBalik \? 'desk' : 'meeting';/, "data 'meeting' tertinggal tidak menarik kembali");
  assert.match(o3d, /window\.removeEventListener\('raiverse:rapat', onRapat\)/);
  assert.match(fs.readFileSync(path.join(ROOT, 'public/js/app.js'), 'utf8'), /pasangTangkapRapat\(\);/);
});

test('kunci rapat: semua penggerak (jadwal/data, ambien, ikut, kunjungan, panggil, converse dari Obrolan) menghormati peserta yang dikunci; pulang halus sekali', () => {
  assert.match(o3d, /const rapatKunci = \(a\) => !kunciMati && !!a\.rapatKunci && rapatAktif\?\.id === a\.rapatKunci && performance\.now\(\) < rapatAktif\.sampai;/);
  for (const re of [/jejak\(a, 'goDesk'\); if \(rapatKunci\(a\)\) return;/, /jejak\(a, 'goSpot:' \+ mode\); if \(rapatKunci\(a\)\) return;/, /if \(rapatKunci\(a\)\) return; jejak\(a, 'visit'\)/, /if \(a\.player \|\| followers\.has\(a\.id\) \|\| rapatKunci\(a\)\) return;/, /!avatars\.get\(target\) \|\| rapatKunci\(a\)\) return;/, /if \(rapatKunci\(a\)\) \{ a\.lookAt = me\.g\.position; emote\(a, '👋', 1800\)/]) assert.match(o3d, re, String(re));
  assert.match(o3d, /const kunciList = list\.filter\(rapatKunci\);/, 'converse tidak memindahkan peserta yang dikunci');
  assert.match(o3d, /perlu = \(fpMode \? list\.filter\(\(a\) => !dekatFp\.includes\(a\)\) : list\)\.filter\(\(a\) => !kunciList\.includes\(a\)\);/);
  const a = o3d.indexOf('function rapatPulang'), b = o3d.indexOf('let rapatPantau', a), k = o3d.slice(a, b);
  assert.match(k, /a\.rapatKunci = null;/); assert.match(k, /if \(a\.lod < 3\) \{ a\.urgent = true; try \{ goDesk\(a\); \}/, 'yang terlihat pulang lewat goDesk (larut-muncul/lari), sekali');
  assert.ok(o3d.includes('rapatPulang(r.peserta, null, aktif?.ownerAvatar);'), 'selesai memulangkan lewat rapatPulang');
  assert.match(fs.readFileSync(path.join(ROOT, 'public/css/office-layout.css'), 'utf8'), /\.office-ov:has\(#lpage\.lp-buka\) \.lower3 \{ visibility: hidden; \}/, 'kartu lokasi diredam saat panel Obrolan terbuka');
});

test('ambilRapat juga membaca banner rapatAktif.kontrak; pulihkanRapat: server punya rapat -> raiverse:rapat; tidak punya -> raiverse:rapat-bersih + simpanan sesi dibuang; jaringan gagal -> tidak berbuat apa-apa', async () => {
  assert.equal(ambilRapat({ rapatAktif: { kontrak: RAPAT } }), RAPAT);
  assert.equal(ambilRapat({ respons: { rapatAktif: { kontrak: RAPAT } } }), RAPAT);
  const simpan = new Map([['rapat-aktif', 'basi']]);
  const win = new EventTarget(); win.CustomEvent = CustomEvent; win.sessionStorage = { removeItem: (k) => simpan.delete(k), getItem: (k) => simpan.get(k) ?? null };
  const got = []; for (const n of ['raiverse:rapat', 'raiverse:rapat-bersih']) win.addEventListener(n, (e) => got.push([n, e.detail?.id || e.detail?.sebab]));
  const balas = (obj, ok = true) => async () => ({ ok, json: async () => obj });
  assert.equal((await pulihkanRapat(win, balas({ rapatAktif: { kontrak: RAPAT } })))?.id, 'rpt-1'); assert.deepEqual(got.at(-1), ['raiverse:rapat', 'rpt-1']); assert.equal(simpan.get('rapat-aktif'), 'basi', 'rapat ada: simpanan tidak disentuh');
  assert.equal(await pulihkanRapat(win, balas({ rapatAktif: null })), null); assert.deepEqual(got.at(-1), ['raiverse:rapat-bersih', 'server']); assert.equal(simpan.has('rapat-aktif'), false, 'simpanan basi dibuang'); assert.equal(win.__rapatTerakhir, null);
  const n = got.length; assert.equal(await pulihkanRapat(win, balas({}, false)), undefined); assert.equal(await pulihkanRapat(win, async () => { throw new Error('offline'); }), undefined); assert.equal(got.length, n, 'jaringan gagal: tidak ada peristiwa');
});

test('penangkap: giliran bicara SSE (mulai/delta) disiarkan sebagai raiverse:rapat-bicara dengan kalimat penuh saat giliran berganti', async () => {
  const sse = (...ev) => ev.map((e) => 'data: ' + JSON.stringify(e) + '\n\n').join('');
  const win = new EventTarget(); win.CustomEvent = CustomEvent;
  win.fetch = async () => new Response(sse({ jenis: 'mulai', speaker: { id: 'maya' } }, { jenis: 'delta', speaker: { id: 'maya' }, teks: 'Halo ' }, { jenis: 'delta', speaker: { id: 'maya' }, teks: 'semua.' }, { jenis: 'mulai', speaker: { id: 'raka' } }, { jenis: 'delta', speaker: { id: 'raka' }, teks: 'Siap.' }), { headers: { 'content-type': 'text/event-stream' } });
  pasangTangkapRapat(win); const got = []; win.addEventListener('raiverse:rapat-bicara', (e) => got.push(e.detail));
  await (await win.fetch('/api/chat/conversations/c9/stream', { method: 'POST' })).text(); await new Promise((r) => setTimeout(r, 40));
  assert.deepEqual(got.map((g) => [g.id, !!g.mulai, g.teks || '']), [['maya', true, ''], ['maya', false, 'Halo semua.'], ['raka', true, ''], ['raka', false, 'Siap.']]);
});

test('mesin keadaan rapat klien: transisi sah saja, want() mengembalikan meeting untuk peserta aktif, pemain kembali ke titik asal, rapat dipulihkan sebelum bingkai pertama', () => {
  assert.ok(o3d.includes("const RAPAT_ATURAN = { idle: ['menuju'], menuju: ['duduk', 'menutup'], duduk: ['berjalan', 'menutup', 'menuju'], berjalan: ['menutup', 'menuju'], menutup: ['pulang'], pulang: ['idle', 'menuju'] };"));
  assert.ok(o3d.includes("if (!RAPAT_ATURAN[rapatMesin.fase].includes(f)) { rapatMesin.tolak++;"), 'transisi tidak sah ditolak dan dihitung');
  assert.ok(o3d.includes("if (rapatAktif && rapatAktif.peserta.has(a.id) && (rapatMesin.fase === 'menuju' || rapatMesin.fase === 'duduk' || rapatMesin.fase === 'berjalan')) return 'meeting';"), 'want(): meeting untuk peserta rapat aktif');
  assert.ok(o3d.includes('if (!rapatKe(\'menuju\')) return false;') && o3d.includes("if (aktif && !rapatKe('menutup')) return false;"));
  assert.ok(o3d.includes('rapatAktif.asal = { x: a.g.position.x, y: a.g.position.y, z: a.g.position.z, yaw: player.yaw }') && o3d.includes('if (dekat && o) a.tele = {'), 'pemain kembali ke titik asal bila masih di sekitar ruang rapat');
  assert.ok(o3d.includes('if (rapatTunda && avatars.size) { const t = rapatTunda; rapatTunda = null; rapatTerima(t, 0, true); }'), 'rapat tertunda diterapkan di sinkron data pertama (sebelum bingkai pertama)');
  assert.ok(o3d.includes("window.addEventListener('raiverse:rapat-bersih', onBersih)") && o3d.includes("window.addEventListener('raiverse:rapat-bicara', onBicara)"));
  assert.ok(o3d.includes('if (!pulih) teleportTo(\'room:\' + room.id);'), 'pemulihan tidak membajak kamera');
  const a = o3d.indexOf('function rapatBicara'), b = o3d.indexOf('const onRapat', a), k = o3d.slice(a, b);
  assert.doesNotMatch(k, /startChase|startFollow|onFollow/, 'sinkron pembicara tidak memulai Mengikuti (chip hanya saat benar-benar mengikuti)');
});

test('peramban nyata, server hidup + chat sungguhan: reload (sesi dan SERVER), tab, jaringan, Ringan, LOD-tidur, A->B, pindah ruang manual, pembicara, titik asal, biaya per bingkai', { skip: !cariChrome() && 'Chrome tidak ada', timeout: 900000 }, async () => {
  const keluar = await new Promise((res) => { const p = spawn(process.execPath, ['scripts/uji-rapat-pulih.mjs', '4730'], { cwd: ROOT, env: { ...process.env, UJI_GPU: process.env.UJI_GPU ?? '1' } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('close', (code) => res({ code, o })); });
  assert.equal(keluar.code, 0, keluar.o.split('\n').filter((l) => /GAGAL|GALAT/.test(l)).join('\n'));
  assert.match(keluar.o, /semua lolos/);
});

test('peramban nyata, jalur chat sungguhan: peserta terkunci selama rapat (kamera dekat/jauh, mode karakter/kursor, Obrolan memfokuskan peserta), 0 keluar-masuk, 0 penetrasi, akhiri rapat memulangkan sekali, kartu lokasi tidak menimpa Obrolan', { skip: !cariChrome() && 'Chrome tidak ada', timeout: 900000 }, async () => {
  const keluar = await new Promise((res) => { const p = spawn(process.execPath, ['scripts/uji-rapat-kunci.mjs', '4715', '20'], { cwd: ROOT, env: { ...process.env, UJI_GPU: process.env.UJI_GPU ?? '1' } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('close', (code) => res({ code, o })); });
  assert.equal(keluar.code, 0, keluar.o.split('\n').filter((l) => /GAGAL|GALAT/.test(l)).join('\n'));
  assert.match(keluar.o, /semua lolos/);
});

test('duduk langsung: kursi khusus Owner di ujung meja, pemain mendarat duduk (teleStep), rapat kedua memulangkan yang lama, selesai membersihkan, rapat dipulihkan setelah muat ulang', () => {
  assert.ok(o3d.includes("spot(cx + 3.65 * FS, cz, -Math.PI / 2, 'sit', 'meeting-owner', 0.49 * FS + 0.06);"));
  assert.ok(o3d.includes('if (T.sit && a.player && player) playerSit(T.sit);'), 'pemain mendarat langsung duduk');
  assert.match(o3d, /a\.tele = \{ t0: performance\.now\(\), phase: 'out', land: new THREE\.Vector3\(ks\.p\.x[^}]*sit: ks \};/);
  assert.ok(o3d.includes('rapatPulang(lama.peserta, tetap, lama.ownerAvatar);'), 'rapat lama dipulangkan sebelum yang baru');
  assert.ok(o3d.includes("if (player.sitting?.tag === 'meeting-owner') playerStand();"), 'selesai: pemain berdiri dari kursi rapat');
  assert.ok(o3d.includes("sessionStorage.setItem('rapat-aktif'") && o3d.includes("sessionStorage.getItem('rapat-aktif'"));
});

test('peramban nyata: langsung duduk (peserta + pemain), kursi unik, pinggul-dudukan terukur, 0 penetrasi, kapasitas, rapat kedua, muat ulang, selesai', { skip: !cariChrome() && 'Chrome tidak ada', timeout: 900000 }, async () => {
  const keluar = await new Promise((res) => { const p = spawn(process.execPath, ['scripts/uji-rapat-duduk.mjs', '4722'], { cwd: ROOT, env: { ...process.env, UJI_GPU: process.env.UJI_GPU ?? '1' } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('close', (code) => res({ code, o })); });
  assert.equal(keluar.code, 0, keluar.o.split('\n').filter((l) => /GAGAL|GALAT/.test(l)).join('\n'));
  assert.match(keluar.o, /semua lolos/);
});

test('peramban nyata: rapat Marketing (14), antar divisi, perorangan, melebihi kapasitas, pemain ikut, selesai memulangkan, 0 penetrasi', { skip: !cariChrome() && 'Chrome tidak ada', timeout: 600000 }, async () => {
  const keluar = await new Promise((res) => { const p = spawn(process.execPath, ['scripts/uji-rapat-klien.mjs', '4712'], { cwd: ROOT, env: { ...process.env, UJI_GPU: process.env.UJI_GPU ?? '1' } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('close', (code) => res({ code, o })); });
  assert.equal(keluar.code, 0, keluar.o.split('\n').filter((l) => /GAGAL|GALAT/.test(l)).join('\n'));
  assert.match(keluar.o, /semua lolos/);
});
