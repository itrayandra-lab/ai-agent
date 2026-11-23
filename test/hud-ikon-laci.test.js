// Kontrak ringan: ikon dan warna HUD, laci kanan mengambang tanpa scrim, panel Obrolan sama dengan Pesan, ikon nav buatan Owner.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const baca = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const css = baca('public/css/office-layout.css'); const views = baca('public/js/views.js'); const core = baca('public/js/core.js'); const icons = baca('public/js/icons.js');
const lum = (h) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const kontras = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test('HUD: satu palet krem + glif cokelat dengan kontras terbaca, status hijau/amber (tanpa merah), sentuh minimal 36px', () => {
  const glif = css.match(/--hud-glif: (#[0-9a-f]{6})/i)[1], ok = css.match(/--hud-ok: (#[0-9a-f]{6})/i)[1], amber = css.match(/--hud-amber: (#[0-9a-f]{6})/i)[1];
  assert.ok(kontras(glif, '#fbf3e3') >= 4.5, 'glif cokelat terbaca di atas krem');
  assert.ok(kontras(ok, '#fbf3e3') >= 3 && kontras(amber, '#fbf3e3') >= 2.5, 'ikon status terbaca (hijau, amber)');
  assert.ok(!/--hud-(ok|amber): #(c|d|e|f)[0-4]/i.test(css), 'tanpa merah');
  for (const m of css.match(/\.cam-btns \.btn\.glass \{ min-width: (\d+)px; min-height: (\d+)px/).slice(1)) assert.ok(+m >= 36);
  assert.ok(+css.match(/\.ib-btn \{ width: (\d+)px/)[1] >= 36, 'tombol HUD kanan bawah >= 36px');
  assert.match(views, /ib-ai-i \$\{wk \? 'kerja' : 'siaga'\}/, 'status AI siaga/bekerja berwarna');
});

test('HUD: memakai ikon yang sudah ada (emas untuk bantuan dan ruangan), tidak ada ketergantungan baru', () => {
  assert.match(views, /goldIcon\('hint', 24\)/); assert.match(views, /goldIcon\('office', 24\)/);
  for (const f of ['17-bantuan', '02-kantor-3d', '11-lainnya', '20-layar-penuh', '19-play']) assert.ok(fs.existsSync(new URL(`../public/assets/icons/raiverse-gold/regular/${f}.svg`, import.meta.url)), f);
});

test('ikon nav buatan Owner: Pesan = gelembung, Obrolan = bintang emas (webp ada, dipakai, bukan SVG lama)', () => {
  for (const f of ['icon-chat', 'icon-obrolan']) assert.ok(fs.statSync(new URL(`../public/assets/icons/owner/${f}.webp`, import.meta.url)).size > 2000, f);
  assert.match(icons, /pesan: '\/assets\/icons\/owner\/icon-chat\.webp/); assert.match(icons, /dashboard: '\/assets\/icons\/owner\/icon-obrolan\.webp/);
});

test('laci kanan: tanpa scrim gelap, klik luar menutup, mengambang (jarak >= 12px) dan tidak menutupi HUD', () => {
  assert.doesNotMatch(core, /createElement\('div'\);\s*scrim|scrim\.className/, 'tidak membuat elemen scrim');
  assert.match(baca('public/css/app.css'), /\.scrim \{ display: none; \}/); assert.match(core, /pointerdown', luarLaci, true/);
  assert.ok(+css.match(/--laci-jarak: (\d+)px/)[1] >= 12); assert.ok(+css.match(/--laci-atas: (\d+)px/)[1] >= 56, 'ruang untuk HUD kanan atas');
  assert.match(css, /#drawer\.drawer \{ top: var\(--laci-atas\); right: var\(--laci-jarak\); bottom: var\(--laci-bawah\)/);
});

test('panel Obrolan terbuka = panel halaman biasa (kelas dan CSS sama dengan Pesan); dock tertutup hanya kapsul di tengah bawah', () => {
  assert.match(views, /lp\.classList\.toggle\('lp-dock', dockMode && !buka\); lp\.classList\.toggle\('lp-buka', buka\); lp\.classList\.toggle\('lp-mini', dockMode && !buka\)/);
  assert.doesNotMatch(css, /lp-buka \{[^}]*background: var\(--dk-panel\)/, 'tanpa latar solid sendiri');
  assert.ok(css.includes('.lpage.lp-dock.lp-mini { position: fixed; margin: 0; bottom: 12px; width: min(var(--lw), 560px); left: calc(34px + 50% - min(var(--lw), 560px) / 2); }'), 'kapsul pemicu di tengah bawah');
});

test('nav: Hasil Saya, Tim Saya, Pengaturan di menu Lainnya; Lainnya paling bawah', () => {
  const app = baca('public/js/app.js');
  assert.ok(app.includes("const MORE = ['tasks', 'team', 'settings']")); assert.ok(app.includes("const CORE = ['office', 'dashboard', 'pesan', 'brain']"));
  assert.ok(app.indexOf("class=\"nav-group more") > app.indexOf('class="side-foot"'));
});
