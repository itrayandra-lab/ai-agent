// Rapat ujung ke ujung di server hidup + peramban nyata: percakapan lewat HTTP/SSE asli (/api/chat/conversations/:id/stream) memakai fetch halaman yang sama dengan layar Obrolan
// (rapat-tangkap.js terpasang di app.js), lalu memeriksa posisi agen dan pemain di Kantor 3D: "ayo rapat" -> pilih nomor -> peserta teleport & duduk, pemain ikut -> menyela -> "akhiri rapat" -> pulang.
// Tanpa model (cadangan deterministik) supaya cepat dan gratis. Pakai: node scripts/uji-rapat-hidup.mjs [port]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
process.env.UJI_GPU ??= '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = process.argv[2] || '4713';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-rh-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; let gagal = 0;
const cek = (n, ok, i = '') => { console.log((ok ? 'OK    ' : 'GAGAL ') + n + (i ? '  ' + i : '')); if (!ok) gagal++; };
const J = async (js) => JSON.parse(await c.eval(`JSON.stringify((() => { ${js} })())`));
const JA = async (js) => JSON.parse(await c.eval(`(async () => JSON.stringify(await (async () => { ${js} })()))()`));
const tombol = (code, jenis) => c.eval(`document.dispatchEvent(new KeyboardEvent('${jenis}', { code: '${code}', key: '${code}', bubbles: true, cancelable: true }))`);
try {
  for (let i = 0; i < 160; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/api/state`)).ok) break; } catch { /* belum */ } await tidur(250); }
  c = await bukaChrome(); await c.ukuran(1280, 720, { tema: 'dark' });
  await c.buka(`http://127.0.0.1:${port}/?nointro#office`);
  for (let i = 0; i < 120; i++) { if (await c.eval("import('/js/views.js').then((m) => !!m.officeApi())").catch(() => false)) break; await tidur(1000); }
  await tidur(3000);
  await tombol('Space', 'keydown');
  for (let i = 0; i < 40; i++) { await tidur(1000); if (await c.eval(`import('/js/views.js').then((m) => { const o = m.officeApi(); return o.isPlayer() && !o.introActive(); })`)) break; }
  await tidur(2000);
  const ruang = await J("return window.__ray3d.fisika.ruang('conference');");
  const jarak = (a) => Math.hypot(a.x - ruang.cx, a.z - ruang.cz);
  const daftar = () => J('return window.__ray3d.fisika.daftar();');
  // satu giliran lewat HTTP asli (fetch halaman = fetch yang dibungkus penangkap rapat); mengembalikan peristiwa SSE
  const giliran = (id, body) => JA(`const r = await fetch('/api/chat/conversations/${id}/stream', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(${JSON.stringify(body)}) }); const t = await r.text(); return t.split('\\n\\n').filter((x) => x.startsWith('data:')).map((x) => JSON.parse(x.slice(5)));`);
  const sid = (await JA("const r = await fetch('/api/chat/conversations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); return (await r.json()).id;"));
  const tamat = (ev) => ev.find((e) => e.jenis === 'selesai')?.respons;

  let ev = await giliran(sid, { teks: 'ayo rapat' }); let r = tamat(ev);
  cek('"ayo rapat" -> pertanyaan pilihan divisi lengkap, belum ada rapat/teleport', /^Rapat mana\?/.test(r.say) && !r.rapat && r.options.length >= 23, `opsi=${r.options.length}`);
  const sebelum = await daftar(); const awalDiRuang = sebelum.filter((a) => jarak(a) < 8.8).length;
  const nomor = r.options.findIndex((x) => x.id === 'rapat:sales') + 1;
  ev = await giliran(sid, { teks: String(nomor) }); r = tamat(ev);
  cek('mengetik nomor memulai rapat Sales (SSE rapat sebelum balasan, kontrak di hasil akhir)', r.rapat?.divisi?.[0] === 'sales' && ev.findIndex((e) => e.jenis === 'rapat') >= 0 && ev.findIndex((e) => e.jenis === 'rapat') < ev.findIndex((e) => e.jenis === 'delta' || e.jenis === 'selesai'), JSON.stringify(ev.map((e) => e.jenis)));
  const k = r.rapat; await tidur(4000);
  const tertangkap = await J('return window.__rapatTerakhir || null;');
  cek('penangkap fetch klien menyiarkan kontrak yang sama ke halaman', tertangkap?.id === k.id, tertangkap?.id);
  let d = await daftar(); let by = Object.fromEntries(d.map((a) => [a.id, a]));
  const jauh = k.peserta.filter((id) => jarak(by[id]) > 8.8);
  cek(`semua ${k.peserta.length} peserta (${k.peserta.join(',')}) benar-benar pindah ke Conference Hall`, jauh.length === 0, jauh.join(','));
  const dudukBenar = k.duduk.filter((id, i) => by[id].pose === 'sit' && Math.hypot(by[id].x - ruang.sit[i][0], by[id].z - ruang.sit[i][1]) < 0.05);
  cek('peserta duduk di kursi sesuai urutan', dudukBenar.length === k.duduk.length, `${dudukBenar.length}/${k.duduk.length}`);
  await tidur(2500); const pemain = await J('return window.__ray3d.fisika.pemain();');
  cek('pemain (Owner) ikut teleport ke ruang rapat', !!pemain && jarak(pemain) < 8.8, pemain ? `jarak=${jarak(pemain).toFixed(1)}` : 'pemain tidak ditemukan');

  ev = await giliran(sid, { teks: 'bagaimana kondisinya sekarang?' }); r = tamat(ev);
  cek('Owner menyela: dijawab dalam rapat, rapat tetap berjalan, tidak ada teleport ulang', r.rapat?.id === k.id && r.rapat.selesai === false && !ev.some((e) => e.jenis === 'rapat') && r.thread[0].speaker.id === k.ketua.id);

  ev = await giliran(sid, { teks: 'akhiri rapat' }); r = tamat(ev); await tidur(3000);
  cek('"akhiri rapat": selesai:true, notulen tersimpan', r.rapat?.selesai === true && !!r.saved?.title, r.saved?.title);
  d = await daftar(); by = Object.fromEntries(d.map((a) => [a.id, a]));
  const masihDiRuang = k.peserta.filter((id) => jarak(by[id]) < 8.8 || by[id].mode === 'meeting');
  cek('peserta pulang ke meja masing-masing', masihDiRuang.length === 0, masihDiRuang.join(','));
  // ── pemilih (rapatPilihan) + Ganti rapat, semuanya lewat HTTP asli
  const pem = await JA("const r = await fetch('/api/chat/rapat/pemilih'); return await r.json();");
  cek('endpoint pemilih: semua divisi nyata + kapasitas', pem.divisi.length >= 22 && pem.divisi[0].id === 'exec' && pem.kapasitas === 14, `${pem.divisi.length} divisi`);
  const sid2 = (await JA("const r = await fetch('/api/chat/conversations', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); return (await r.json()).id;"));
  ev = await giliran(sid2, { teks: '', rapatPilihan: { divisi: ['mkt', 'sales'], permintaan: 'uji-1' } }); r = tamat(ev); const k2 = r.rapat; await tidur(5000);
  d = await daftar(); by = Object.fromEntries(d.map((a) => [a.id, a]));
  cek(`pemilih beberapa divisi: ${k2.peserta.length} peserta antar-divisi pindah ke ruang`, k2.bentuk === 'antar-divisi' && k2.peserta.every((id) => jarak(by[id]) < 8.8), k2.peserta.filter((id) => jarak(by[id]) >= 8.8).join(','));
  ev = await giliran(sid2, { teks: '', rapatPilihan: { divisi: ['mkt', 'sales'], permintaan: 'uji-1' } }); r = tamat(ev);
  cek('klik ganda (permintaan sama) tidak memulai rapat kedua', /sudah berjalan/.test(r.say) && !ev.some((e) => e.jenis === 'rapat'));
  ev = await giliran(sid2, { teks: 'rapat tim sales' }); r = tamat(ev);
  cek('rapat lain saat berjalan = tawaran Ganti/Akhiri dulu, rapat lama tetap', r.options.map((x) => x.id).join() === 'rapat:ganti,rapat:akhiri,rapat:lanjut' && r.rapat.id === k2.id);
  ev = await giliran(sid2, { teks: '', pilihan: 'rapat:ganti' }); r = tamat(ev); const k3 = r.rapat; await tidur(5000);
  d = await daftar(); by = Object.fromEntries(d.map((a) => [a.id, a]));
  const lamaSaja = k2.peserta.filter((id) => !k3.peserta.includes(id));
  cek('Ganti rapat: peserta baru di ruang, yang tidak ikut pulang ke meja', k3.peserta.every((id) => jarak(by[id]) < 8.8) && lamaSaja.every((id) => jarak(by[id]) >= 8.8), `baru=${k3.peserta.length} lamaSaja=${lamaSaja.length}`);
  ev = await giliran(sid2, { teks: 'akhiri rapat' }); r = tamat(ev); await tidur(3000);
  d = await daftar(); by = Object.fromEntries(d.map((a) => [a.id, a]));
  cek('akhiri: semua peserta pulang', r.rapat.selesai === true && k3.peserta.every((id) => jarak(by[id]) >= 8.8 || by[id].mode !== 'meeting'));
  cek('tidak ada galat skrip selama pengujian', c.galat.length === 0, c.galat.slice(0, 2).join(' | '));
  console.log(`INFO penghuni ruang sebelum rapat: ${awalDiRuang}`);
  console.log(gagal ? 'ADA GAGAL ' + gagal : 'semua lolos');
} catch (e) { console.log('GALAT', e.message); gagal++; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } process.exitCode = gagal ? 1 : 0; }
