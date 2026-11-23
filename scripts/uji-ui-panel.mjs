// Panel Catatan (#brain) dan Obrolan/Pesan (#pesan) di Chrome nyata dengan DATA UJI NYATA (catatan panjang, judul panjang, banyak catatan; hasil dokumen panjang di Pesan):
// tinggi dibatasi panel, kolom menggulir sendiri, elemen terakhir bisa digulir PENUH ke pandangan, composer di luar area gulir dan tidak beririsan dengan kartu hasil, judul berelipsis + tooltip.
// Ukuran: tinggi 600/700/945 x lebar 900/1280/390. Pakai: node scripts/uji-ui-panel.mjs [port] [bagian: catatan|pesan|semua]
import { spawn } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { bukaChrome, tidur } from './lib/chrome-cdp.mjs';
process.env.UJI_GPU ??= '1';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = process.argv[2] || '4751', BAGIAN = process.argv[3] || 'semua';
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-up-'));
const srv = spawn(process.execPath, ['server/index.js'], { cwd: ROOT, stdio: 'ignore', env: { ...process.env, DATA_DIR: dataDir, PORT: port, HOST: '127.0.0.1', GROQ_API_KEY: '', ANTHROPIC_API_KEY: '' } });
let c; let gagal = 0;
const cek = (n, ok, i = '') => { console.log((ok ? 'OK    ' : 'GAGAL ') + n + (i ? '  ' + i : '')); if (!ok) gagal++; };
const J = async (js) => JSON.parse(await c.eval(`(async () => JSON.stringify(await (async () => { ${js} })()))()`));
const API = (p, o) => fetch(`http://127.0.0.1:${port}${p}`, o);
const UKURAN = []; for (const h of [600, 700, 945]) for (const w of [900, 1280, 390]) UKURAN.push([w, h]);
if (process.env.UI_UKURAN) { const pilih = process.env.UI_UKURAN.split(','); for (let i = UKURAN.length - 1; i >= 0; i--) if (!pilih.includes(UKURAN[i].join('x'))) UKURAN.splice(i, 1); }   // UI_UKURAN=390x700,900x600 untuk menjalankan sebagian
const R = `const R = (e) => { if (!e) return null; const b = e.getBoundingClientRect(); return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, h: b.height, w: b.width }; };`;
try {
  for (let i = 0; i < 160; i++) { try { if ((await API('/api/state')).ok) break; } catch { /* belum */ } await tidur(250); }
  // ── data uji nyata
  const isi = Array.from({ length: 70 }, (_, i) => `## Bagian ${i + 1}\nParagraf panjang nomor ${i + 1} yang menjelaskan prosedur langkah demi langkah dengan banyak kata supaya baris membungkus di panel sempit.\n\n- poin a\n- poin b\n`).join('\n') + '\n\n_Dirangkum oleh Hadi pada 2026-11-22._';
  const buat = async (title, folder, content) => (await (await API('/api/notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ title, folder, content }) })).json());
  await buat('Tulis dokumen kerja (oleh Alat umum) — 2026-11-22 dengan judul yang sangat panjang sekali sampai harus dipotong', 'Sistem', '# Tulis dokumen kerja\n\n' + isi);
  await buat('SOP - Poin Penting', 'SOP', '# SOP - Poin Penting\n\n' + isi);
  for (let i = 0; i < 28; i++) await buat('Catatan uji nomor ' + i + ' dengan judul yang cukup panjang untuk dipotong di tengah baris', 'Sistem', '# x\nisi');
  const idPanjang = (await (await API('/api/state')).json()).notes.find((n) => n.title.startsWith('Tulis dokumen kerja (oleh Alat umum)'))?.id;
  c = await bukaChrome(); await c.ukuran(1280, 700, { tema: 'dark' });
  await c.buka(`http://127.0.0.1:${port}/?nointro#brain`); await tidur(4500);

  if (BAGIAN === 'catatan' || BAGIAN === 'semua') for (const [w, h] of UKURAN) {
    await c.ukuran(w, h, { tema: 'dark' }); await tidur(900);
    await c.eval(`import('/js/core.js').then((m) => m.navigate('brain', { note: ${JSON.stringify(idPanjang)} }))`); for (let k = 0; k < 120; k++) { await tidur(500); if (await J("return (document.querySelector('#nt')?.value || '').startsWith('Tulis dokumen kerja');")) break; if (k % 4 === 3) await c.eval(`(() => { document.querySelectorAll('.tree details').forEach((d) => { d.open = true; }); const it = document.querySelector('[data-open=${JSON.stringify(idPanjang)}]'); if (it) it.click(); })()`); } await tidur(800);   // muat lambat saat mesin sibuk: ulangi navigasi bila catatan panjang belum terpilih
    const nm = `Catatan ${w}x${h}`;
    const a = await J(`${R} document.querySelectorAll('.tree details').forEach((d) => { d.open = true; }); const q = (s) => document.querySelector(s); const brain = q('.brain'), lpb = q('#lpb') || q('#view'), tree = q('.tree'), eb = q('#beb'), eh = q('#beh');
      return { ada: !!brain, brain: R(brain), kontainer: R(lpb), vh: innerHeight, tree: tree ? { sh: tree.scrollHeight, ch: tree.clientHeight, oy: getComputedStyle(tree).overflowY, vis: getComputedStyle(tree).display !== 'none' } : null, eb: { sh: eb.scrollHeight, ch: eb.clientHeight, oy: getComputedStyle(eb).overflowY }, eh: R(eh), judul: (() => { const t = q('#nt'); return t ? { sw: t.scrollWidth, cw: t.clientWidth, to: getComputedStyle(t).textOverflow, title: t.title, val: t.value } : null; })() };`);
    cek(`${nm}: tinggi grid dibatasi panel (grid ${Math.round(a.brain.h)} px <= kontainer ${Math.round(a.kontainer.h)} px, bawah grid ${Math.round(a.brain.bottom)} <= layar ${a.vh})`, a.ada && a.brain.h <= a.kontainer.h + 1 && a.brain.bottom <= a.vh + 1);
    cek(`${nm}: isi catatan menggulir sendiri (scrollHeight ${a.eb.sh} > clientHeight ${a.eb.ch}, overflow-y ${a.eb.oy})`, a.eb.sh > a.eb.ch && /auto|scroll/.test(a.eb.oy));
    // gulir ke dasar: elemen terakhir ("Dirangkum oleh Hadi") terlihat PENUH di dalam area isi dengan ruang bawah
    const b = await J(`${R} const eb = document.querySelector('#beb'); eb.scrollTop = eb.scrollHeight; await new Promise((r) => setTimeout(r, 200)); const md = eb.querySelector('.md'); const last = [...md.querySelectorAll('p, li, h2')].pop(); return { eb: R(eb), last: R(last), txt: last.textContent.slice(0, 40), sisa: Math.round(eb.scrollHeight - eb.scrollTop - eb.clientHeight) };`);
    cek(`${nm}: elemen terakhir ("${b.txt}") terlihat penuh setelah digulir ke dasar (bawah elemen ${Math.round(b.last.bottom)} <= bawah area ${Math.round(b.eb.bottom)}, ruang ${Math.round(b.eb.bottom - b.last.bottom)} px)`, b.last.bottom <= b.eb.bottom + 0.5 && b.last.top >= b.eb.top - 0.5 && b.eb.bottom - b.last.bottom >= 16);
    cek(`${nm}: judul header berelipsis (text-overflow ${a.judul?.to}) dan punya tooltip`, !!a.judul && a.judul.to === 'ellipsis' && a.judul.title === a.judul.val && a.judul.title.length > 40);
    // daftar kiri: terlihat (kecuali layar sempit: dibuka lewat tombol), item terakhir bisa digulir penuh
    if (w > 820) {
      const t = await J(`${R} const tree = document.querySelector('.tree'); tree.scrollTop = tree.scrollHeight; await new Promise((r) => setTimeout(r, 200)); const ter = (e) => !e.closest('details:not([open])') && e.offsetParent; const items = [...tree.querySelectorAll('.note-item')].filter(ter); const last = items.at(-1); const lg = items.find((e) => e.textContent.includes('judul yang cukup panjang')); return { tree: R(tree), last: R(last), sh: tree.scrollHeight, ch: tree.clientHeight, ell: lg ? [getComputedStyle(lg).textOverflow, lg.title.length > 40, lg.scrollWidth > lg.clientWidth] : null };`);
      cek(`${nm}: daftar kiri menggulir (${t.sh} > ${t.ch}) dan item terakhir terlihat penuh (bawah ${Math.round(t.last.bottom)} <= ${Math.round(t.tree.bottom)})`, t.sh > t.ch && t.last.bottom <= t.tree.bottom + 0.5);
      cek(`${nm}: judul panjang di daftar berelipsis + tooltip penuh`, !!t.ell && t.ell[0] === 'ellipsis' && t.ell[1] && t.ell[2]);
    } else {
      await c.eval("document.querySelector('#btree-t')?.click()"); await tidur(500);
      const t = await J(`${R} const tree = document.querySelector('.tree'); const vis = getComputedStyle(tree).display !== 'none'; tree.scrollTop = tree.scrollHeight; await new Promise((r) => setTimeout(r, 200)); tree.querySelectorAll('details').forEach((d) => { d.open = true; }); await new Promise((r) => setTimeout(r, 150)); tree.scrollTop = tree.scrollHeight; await new Promise((r) => setTimeout(r, 150)); const items = [...tree.querySelectorAll('.note-item')].filter((e) => !e.closest('details:not([open])') && e.offsetParent); const last = items.at(-1); return { vis, sh: tree.scrollHeight, ch: tree.clientHeight, tree: R(tree), last: last ? R(last) : null };`);
      cek(`${nm}: daftar (dibuka lewat tombol ☰) menggulir (${t.sh} > ${t.ch}) dan item terakhir terlihat penuh`, t.vis && t.sh > t.ch && t.last && t.last.bottom <= t.tree.bottom + 0.5);
      await c.eval("document.querySelector('#btree-t')?.click()"); await tidur(300);
    }
    if (process.env.UI_FOTO) await c.foto(path.join(process.env.UI_FOTO, `catatan-${w}x${h}.png`));
  }
  // ── Obrolan (#dashboard) dan Pesan (#pesan): hasil dokumen panjang + progres + pertanyaan sistem + chip, composer di luar area gulir
  if (BAGIAN === 'pesan' || BAGIAN === 'semua') {
    const doc = Array.from({ length: 40 }, (_, i) => `## Poin ${i + 1}\nPenjelasan panjang untuk poin ${i + 1} dari SOP ini dengan beberapa kalimat supaya cukup tinggi.\n\n| Kolom | Isi |\n|---|---|\n| a | b |\n`).join('\n');
    await c.eval('window.__doc = ' + JSON.stringify(doc));
    // balasan stream palsu yang membawa: pertanyaan sistem, progres 0 dari 1 bagian, hasil dokumen panjang, dan pilihan Jeda/Adi (bentuk sama dengan respons server)
    const pasangFake = async () => { await c.eval('window.__doc = ' + JSON.stringify(doc)); await c.eval(String.raw`(() => { if (window.__fakeStream) return; window.__fakeStream = true; const asli = window.fetch.bind(window); window.fetch = async (u, o) => { if (/\/stream$/.test(String(u)) && o && o.method === 'POST') { const sp = { id: 'adi', nama: 'Adi', peran: 'Operasional' }; const say = 'Poin penting biasanya apa saja pada SOP seperti ini?'; const ev = [{ jenis: 'mulai', speaker: sp }, { jenis: 'delta', speaker: sp, teks: say }, { jenis: 'selesai', respons: { kind: 'progress', say, pertanyaanSistem: true, speaker: sp, thread: [{ speaker: sp, say }], result: { title: 'SOP - Poin Penting', text: window.__doc, revision: 0 }, progress: { pct: 0, text: '0 dari 1 bagian selesai' }, options: [{ id: 'jeda', label: 'Jeda' }, { id: 'adi', label: 'Adi' }], pesanId: 'm1' } }]; return new Response(ev.map((e) => 'data: ' + JSON.stringify(e) + String.fromCharCode(10, 10)).join(''), { headers: { 'content-type': 'text/event-stream' } }); } return asli(u, o); }; })()`); };
    await pasangFake();
    for (const hash of ['dashboard', 'pesan']) for (const [w, h] of UKURAN) {
      const nm = `${hash === 'pesan' ? 'Pesan' : 'Obrolan'} ${w}x${h}`;
      await c.ukuran(w, h, { tema: 'dark' }); await tidur(700);
      if (hash === 'pesan' && w <= 820) { try { await c.tutup(); } catch { /* ok */ } c = await bukaChrome(); await c.ukuran(w, h, { tema: 'dark' }); await c.buka(`http://127.0.0.1:${port}/?nointro#pesan`); await tidur(3000); await pasangFake(); }   // layar sempit: peramban bersih (utas Pesan satu kolom dipilih saat dipasang)
      else if (hash === 'pesan') { await c.kirim('Page.reload', {}); await tidur(800); for (let k = 0; k < 40; k++) { if (await c.eval('document.readyState').catch(() => '') === 'complete') break; await tidur(500); } await pasangFake(); }   // Pesan: muat bersih tiap ukuran (tata letak dua panel/satu panel dipilih saat dipasang)
      if ((await c.eval('location.hash')) !== '#' + hash) await c.eval(`import('/js/core.js').then((m) => m.navigate(${JSON.stringify(hash)}))`);   // sudah di rute itu (muat bersih): jangan pasang ulang tampilan (dua pemasangan membuat klik kontak tak berefek)
      for (let k = 0; k < 60; k++) { await tidur(500); if (await J(hash === 'pesan' ? "return document.querySelectorAll('.psn-baris').length > 0;" : "return !!document.querySelector('#pmForm');")) break; }
      if (hash === 'pesan') { for (let k = 0; k < 40; k++) { if (await J("const t = document.querySelector('#pmThread'), f = document.querySelector('#pmForm'); return !!(t && t.offsetParent && f && f.offsetParent);")) break; await c.eval("(() => { const b = document.querySelectorAll('.psn-baris')[0]; b && b.click(); })()"); await tidur(900); if (process.env.UI_DEBUG) console.log('  DBG klik', JSON.stringify(await J("const p = document.querySelector('.page.psn'); return [document.querySelectorAll('.psn-baris').length, p && p.dataset.tampil, !!document.querySelector('#pmThread')?.offsetParent, !!document.querySelector('#pmForm'), !!document.querySelector('#pmForm')?.offsetParent];"))); } }
      await tidur(600);
      const tl = async (n) => { if (process.env.UI_DEBUG) console.log('  DBG', nm, n, JSON.stringify(await J("const p = document.querySelector('.page.psn'); return [p && p.dataset.tampil, p && p.className, !!document.querySelector('#pmThread')?.offsetParent, location.hash];"))); };
      await tl('siap');
      await c.eval(`(() => { const t = document.querySelector('#pmIn'); t.value = 'Ya, kerjakan'; t.dispatchEvent(new Event('input', { bubbles: true })); document.querySelector('#pmForm').requestSubmit(); })()`);
      for (let k = 0; k < 30; k++) { await tidur(400); if (await J("return !!document.querySelector('#pmThread .pm-result');")) break; }
      await tl('hasil'); await tidur(900); await tl('+0.9s');
      const m = await J(`${R} const q = (s) => document.querySelector(s); const th = q('#pmThread'), ob = th.closest('.page.ob'), dock = ob.querySelector('.pm-dock'), form = ob.querySelector('#pmForm'), res = q('.pm-result');   // dock milik komponen ini (bukan dock kantor yang tersembunyi)
        const dalam = (a, b) => a && b && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5 && a.left < b.right - 0.5 && b.left < a.right - 0.5;
        const leaf = [...th.querySelectorAll('.pm-speak, .bar.big, .pm-sub, .pm-result, .pm-chips')].filter((e) => e.offsetParent);
        const rl = leaf.map((e) => [e.className.toString().slice(0, 22), R(e)]); const tabrak = []; for (let i = 0; i < rl.length; i++) for (let j = i + 1; j < rl.length; j++) if (dalam(rl[i][1], rl[j][1])) tabrak.push([rl[i][0], rl[j][0]]);
        const T = R(th), D = R(dock), F = R(form); const kontrol = [q('#obKontrol'), q('#obPeserta'), q('#pmFoot'), form].filter(Boolean).map(R);
        const scroller = (() => { let e = th; while (e && e !== document.body) { if (e.scrollHeight > e.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(e).overflowY)) return e.className || e.id; e = e.parentElement; } return null; })();
        return { vh: innerHeight, T, D, F, dockPos: getComputedStyle(dock).position, tabrak: tabrak.slice(0, 4), dockVsThread: dalam(T, D), kontrolVsThread: kontrol.some((k) => dalam(T, k)), kontrolVsCard: res ? kontrol.some((k) => { const b = res.getBoundingClientRect(); const rr = { top: Math.max(b.top, T.top), bottom: Math.min(b.bottom, T.bottom), left: b.left, right: b.right }; return rr.bottom > rr.top && dalam(rr, k); }) : null, dockBawah: D.bottom <= innerHeight + 1, ada: !!res, scroller, diag: [(document.querySelector('.page.psn') || {}).className || '', (document.querySelector('.page.psn') || {}).dataset?.tampil || '', !!th.offsetParent, !!dock.offsetParent, getComputedStyle(dock).display] };`);
      cek(`${nm}: composer terlihat (tinggi dock ${Math.round(m.D?.bottom - m.D?.top)} px) dan utas punya ruang (tinggi ${Math.round(m.T?.bottom - m.T?.top)} px >= 120 px)`, m.ada && m.D.bottom - m.D.top > 60 && m.T.bottom - m.T.top >= 120);
      cek(`${nm}: composer di luar area gulir: dock tidak beririsan dengan utas (dock ${Math.round(m.D?.top)}-${Math.round(m.D?.bottom)}, utas ${Math.round(m.T?.top)}-${Math.round(m.T?.bottom)}), kontrol tidak menimpa bagian kartu yang terlihat, dock di dalam layar`, m.ada && !m.dockVsThread && !m.kontrolVsThread && m.kontrolVsCard === false && m.dockBawah, JSON.stringify({ pos: m.dockPos, sc: m.scroller, diag: m.diag }));
      cek(`${nm}: progres, pertanyaan, hasil, dan chip tidak saling tumpang tindih`, m.tabrak.length === 0, JSON.stringify(m.tabrak));
      const e = await J(`${R} const th = document.querySelector('#pmThread'); let s = th; while (s && s !== document.body && !(s.scrollHeight > s.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(s).overflowY))) s = s.parentElement; if (s) s.scrollTop = s.scrollHeight; th.scrollTop = th.scrollHeight; await new Promise((r) => setTimeout(r, 250)); const chips = [...th.querySelectorAll('.pm-chips')].filter((x) => x.offsetParent).at(-1); const dock = R(th.closest('.page.ob').querySelector('.pm-dock')); const cr = chips && R(chips); const T = R(th); return { chips: cr, T, dock, ok: !!cr && cr.bottom <= Math.min(T.bottom, dock.top) + 1 && cr.top >= T.top - 1 };`);
      cek(`${nm}: elemen terakhir (chip saran) bisa digulir penuh ke pandangan di atas composer (bawah chip ${Math.round(e.chips?.bottom)} <= ${Math.round(Math.min(e.T.bottom, e.dock.top))})`, e.ok);
      if (process.env.UI_FOTO) await c.foto(path.join(process.env.UI_FOTO, `${hash}-${w}x${h}.png`));
    }
  }
  const galat = c.galat.filter((e) => !/pointer lock/i.test(e));
  cek('tidak ada galat skrip selama pengujian (di luar pointer lock headless)', galat.length === 0, galat.slice(0, 2).join(' | '));
  console.log(gagal ? 'ADA GAGAL ' + gagal : 'semua lolos');
} catch (e) { console.log('GALAT', e.message); gagal++; } finally { try { await c?.tutup(); } catch { /* ok */ } srv.kill(); try { fs.rmSync(dataDir, { recursive: true, force: true }); } catch { /* terkunci */ } process.exitCode = gagal ? 1 : 0; }
