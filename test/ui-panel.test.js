// Panel Catatan (dan nanti Pesan) di Chrome nyata dengan data uji nyata: tinggi 600/700/945 x lebar 900/1280/390 (scripts/uji-ui-panel.mjs). Dilewati bila Chrome tidak ada.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { cariChrome } from '../scripts/lib/chrome-cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = fs.readFileSync(path.join(ROOT, 'public/css/office-layout.css'), 'utf8');
const ob = fs.readFileSync(path.join(ROOT, 'public/js/obrolan-view.js'), 'utf8');

test('Catatan: kontrak CSS (tinggi dibatasi panel, kolom menggulir sendiri, judul berelipsis, ruang bawah)', () => {
  assert.match(css, /:root\[data-theme\] \.lp-b \.brain \{ height: 100%; min-height: 0; grid-template-rows: minmax\(0, 1fr\); \}/);
  assert.match(css, /\.lp-b \.brain \.editor-b \{ min-height: 0; overflow-y: auto; padding-bottom: 40px;/);
  assert.match(css, /\.lp-b \.brain > \.tree \{ min-height: 0; overflow-y: auto; padding-bottom: 32px; \}/);
  assert.match(css, /\.brain \.editor-h input\.title \{ min-width: 0; flex: 1 1 calc\(100% - 52px\); text-overflow: ellipsis;/);
  assert.ok(css.lastIndexOf('.lp-b .brain { height: 100%; min-height: 0;') > css.indexOf('.lp-b .brain { grid-template-columns: 1fr; height: auto;'), 'aturan baru dimuat sesudah aturan lama height:auto sehingga menggantikannya');
});

test('peramban nyata: Catatan di 9 ukuran (isi menggulir, elemen terakhir terlihat penuh, daftar menggulir, judul berelipsis + tooltip)', { skip: !cariChrome() && 'Chrome tidak ada', timeout: 600000 }, async () => {
  const keluar = await new Promise((res) => { const p = spawn(process.execPath, ['scripts/uji-ui-panel.mjs', '4751', 'catatan'], { cwd: ROOT, env: { ...process.env, UJI_GPU: process.env.UJI_GPU ?? '1' } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('close', (code) => res({ code, o })); });
  assert.equal(keluar.code, 0, keluar.o.split('\n').filter((l) => /GAGAL|GALAT/.test(l)).join('\n'));
  assert.match(keluar.o, /semua lolos/);
});

test('Obrolan/Pesan: kontrak kode (ruang bawah = tinggi dock, progres satu baris, label pertanyaan sistem, Pesan dipadatkan di layar pendek)', () => {
  assert.ok(ob.includes("pg.style.setProperty('--dock-h', Math.ceil(dk.getBoundingClientRect().height) + 'px')"), 'tinggi dock diukur (ResizeObserver) untuk CSS');
  assert.ok(css.includes(':root[data-theme] .page.ob:not(.compact):not(.kontak) { padding-bottom: calc(var(--dock-h, 150px) + 96px); }'));
  assert.ok(ob.includes('<div class="ob-progres"><div class="bar big"') && ob.includes('<span class="pm-sub">'), 'batang dan teks progres dalam satu baris');
  assert.ok(css.includes('.page.ob .ob-progres { display: flex; align-items: center;'));
  assert.ok(css.includes('.page.ob .pm-chips.ob-saran.ob-progres-aksi { flex-direction: row; flex-wrap: wrap;'));
  assert.ok(ob.includes('<span class="ob-label">Pertanyaan sistem</span> '), 'pertanyaan sistem diberi label');
  assert.ok(css.includes('.psn-judul small, :root[data-theme] .psn-st { display: none; }') && css.includes('@media (max-height: 800px)'));
});

test('peramban nyata: Obrolan (#dashboard) dan Pesan (#pesan) di 9 ukuran dengan hasil dokumen panjang + progres + pertanyaan sistem + chip', { skip: !cariChrome() && 'Chrome tidak ada', timeout: 900000 }, async () => {
  const keluar = await new Promise((res) => { const p = spawn(process.execPath, ['scripts/uji-ui-panel.mjs', '4751', 'pesan'], { cwd: ROOT, env: { ...process.env, UJI_GPU: process.env.UJI_GPU ?? '1' } }); let o = ''; p.stdout.on('data', (d) => { o += d; }); p.stderr.on('data', (d) => { o += d; }); p.on('close', (code) => res({ code, o })); });
  assert.equal(keluar.code, 0, keluar.o.split('\n').filter((l) => /GAGAL|GALAT/.test(l)).join('\n'));
  assert.match(keluar.o, /semua lolos/);
});
