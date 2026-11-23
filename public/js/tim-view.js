// Tim Saya: tampilan orang, bukan struktur teknis. Asisten kamu, satu baris per divisi dengan penanggung jawabnya, lalu kartu staf.
// Memakai data yang sudah ada (employees, divisions, status, statusText). Medan baru P1 (role, staffId, workflowId) dipakai bila ada.
import { namaRuang } from './nama-ruang.js';
import { S, esc, navigate, avatar, div, ago } from './core.js';
import { icon } from './icons.js';
import { awam, statusOrang, peranOrang, kosong } from './awam.js';
import { scan } from './kamus-ui.js';

const D = () => S.data;
const ikonStatus = { bekerja: 'bolt', menunggu: 'clock', selesai: 'check', kendala: 'alert', tidak: 'pause' };

/** teks status apa adanya; dibuang bila memuat istilah teknis */
const kalimatStatus = (e, st) => {
  const t = String(e.statusText || '').replace(/\s+/g, ' ').trim();
  return t && t.length < 80 && scan(t).length === 0 && st.id === 'bekerja' ? t : '';
};

export function kartuOrang(e, tasks, { besar = false } = {}) {
  const st = statusOrang(e, tasks);
  const ket = kalimatStatus(e, st);
  const nama = esc(e.name);
  return `<article class="orang ${besar ? 'besar' : ''}" data-id="${esc(e.id)}" aria-label="${nama}, ${esc(st.kata)}">
    <div class="orang-h">${avatar(e, besar ? 'lg' : '')}<div class="orang-n"><b>${nama}</b><span>${esc(peranOrang(e))}</span></div></div>
    <p class="orang-s st-${st.id}">${icon(ikonStatus[st.id] || 'dot', 16)}<span>${esc(st.kata)}${ket ? ` <small>${esc(ket)}</small>` : ''}</span></p>
    <button type="button" class="btn orang-b" data-kasih="${esc(e.id)}" aria-label="Beri pekerjaan ke ${nama}">${icon('plus', 18)} Beri pekerjaan</button>
  </article>`;
}

const STATUS_SARING = [['semua', 'Semua'], ['bekerja', 'Sedang bekerja'], ['menunggu', 'Menunggu pekerjaan'], ['kendala', 'Ada kendala']];

/** kartu padat: satu AI, satu baris nama, satu baris status */
function kartuPadat(e, tasks, aktif) {
  const st = statusOrang(e, tasks); const ket = kalimatStatus(e, st);
  return `<button type="button" class="tkar${aktif ? ' aktif' : ''}" data-pilih="${esc(e.id)}" aria-pressed="${!!aktif}" aria-label="${esc(e.name)}, ${esc(st.kata)}">
    ${avatar(e)}<span class="tkar-n"><b>${esc(e.name)}</b><small>${esc(peranOrang(e))}</small></span><span class="tkar-s st-${st.id}" title="${esc(st.kata)}${ket ? ' · ' + esc(ket) : ''}">${icon(ikonStatus[st.id] || 'dot', 14)}<span>${esc(st.kata)}</span></span></button>`;
}

/** panel detail di samping: siapa, sedang apa, riwayat singkat, dan dua tindakan */
function detailOrang(e, tasks) {
  if (!e) return '<p class="muted tdet-kosong">Pilih satu AI untuk melihat tugas dan riwayatnya.</p>';
  const st = statusOrang(e, tasks); const dv = div(e.divisionId);
  const buka = tasks.filter((t) => t.assigneeId === e.id && !t.parentId && !['done', 'cancelled'].includes(t.status)).slice(0, 5);
  const selesai = tasks.filter((t) => t.assigneeId === e.id && !t.parentId && t.status === 'done').sort((a, b) => (b.completedAt || 0) - (a.completedAt || 0)).slice(0, 5);
  const ket = kalimatStatus(e, st);
  const baris = (t, waktu) => `<li><span>${esc(awam(t.title).slice(0, 70))}</span>${waktu ? `<small>${esc(ago(t.completedAt || t.updatedAt || 0))}</small>` : ''}</li>`;
  return `<div class="tdet-h">${avatar(e, 'lg')}<div><b>${esc(e.name)}</b><span>${esc(peranOrang(e))}${dv ? ' · ' + esc(namaRuang(dv.id, awam(dv.name))) : ''}</span></div><button type="button" class="btn icon ghost" data-tutup aria-label="Tutup rincian" title="Tutup">${icon('close', 16)}</button></div>
    <p class="orang-s st-${st.id}">${icon(ikonStatus[st.id] || 'dot', 16)}<span>${esc(st.kata)}${ket ? ` <small>${esc(ket)}</small>` : ''}</span></p>
    <div class="tdet-a"><button type="button" class="btn primary" data-kasih="${esc(e.id)}" aria-label="Beri pekerjaan ke ${esc(e.name)}">${icon('plus', 16)} Beri pekerjaan</button><button type="button" class="btn" data-ngobrol="${esc(e.id)}" aria-label="Ngobrol dengan ${esc(e.name)}">${icon('chat', 16)} Ngobrol</button></div>
    <h4>Sedang dikerjakan</h4>${buka.length ? `<ul class="tdet-l">${buka.map((t) => baris(t, false)).join('')}</ul>` : '<p class="muted">Belum ada pekerjaan terbuka.</p>'}
    <h4>Riwayat terbaru</h4>${selesai.length ? `<ul class="tdet-l">${selesai.map((t) => baris(t, true)).join('')}</ul>` : '<p class="muted">Belum ada pekerjaan yang selesai.</p>'}`;
}

export const TimView = {
  mount(root) {
    this.q = this.q || ''; this.dv = this.dv || 'semua'; this.st = this.st || 'semua'; this.sel = this.sel || null;
    root.innerHTML = `<div class="page tim">
      <header class="page-head"><h2>Tim saya</h2><p class="muted">AI yang membantumu. Pilih satu untuk melihat tugasnya, memberi pekerjaan, atau ngobrol. Aray menjadi koordinator.</p></header>
      <div class="tim-cari"><label class="sr-only" for="timQ">Cari AI atau divisi</label><input id="timQ" class="input" type="search" placeholder="Cari nama atau bagian…" value="${esc(this.q)}" autocomplete="off"><label class="sr-only" for="timDv">Divisi</label><select id="timDv" class="input"></select></div>
      <details class="tim-saring"><summary>Saring menurut keadaan</summary><div class="tim-fil" id="timFil" role="group" aria-label="Saring menurut keadaan"></div></details>
      <div class="tim-isi"><div id="timBody"></div><aside id="timDet" class="tim-det" aria-label="Rincian AI yang dipilih" hidden></aside></div></div>`;
    root.querySelector('#timQ').oninput = (e) => { this.q = e.target.value; this.draw(); };
    root.querySelector('#timDv').onchange = (e) => { this.dv = e.target.value; this.draw(); };
    root.querySelector('#timFil').onclick = (e) => { const b = e.target.closest('[data-st]'); if (b) { this.st = b.dataset.st; this.draw(); } };
    root.addEventListener('click', (ev) => {
      const k = ev.target.closest('[data-kasih]'); if (k) return navigate('dashboard', { untuk: k.dataset.kasih });
      const n = ev.target.closest('[data-ngobrol]'); if (n) { try { window.dispatchEvent(new CustomEvent('raiverse:fokus-kontak', { detail: { id: n.dataset.ngobrol, sisi: 'kanan' } })); } catch { /* tanpa kantor 3D */ } return navigate('dashboard', { untuk: n.dataset.ngobrol }); }
      if (ev.target.closest('[data-tutup]')) { this.sel = null; return this.draw(); }
      const p = ev.target.closest('[data-pilih]'); if (p) { this.sel = this.sel === p.dataset.pilih ? null : p.dataset.pilih; this.draw(); }
    });
    this.root = root; this.draw();
  },
  update(colls) { if (!colls || colls.has('*') || colls.has('employees') || colls.has('tasks') || colls.has('divisions') || colls.has('tick')) this.draw(); },
  draw() {
    const box = this.root?.querySelector('#timBody'); if (!box) return;
    const d = D(); const q = this.q.toLowerCase().trim();
    const ok = (e) => !q || `${e.name} ${e.title || ''} ${div(e.divisionId)?.name || ''}`.toLowerCase().includes(q);
    const ai = d.employees.filter((e) => e.type === 'ai' && e.status !== undefined);
    const stOk = (e) => this.st === 'semua' || statusOrang(e, d.tasks).id === this.st;
    // aray (koordinator) selalu paling atas, lalu asisten pribadi
    const asisten = ai.filter((e) => (e.isPA && (e.ownerId === S.me || !d.employees.some((x) => x.isPA && x.ownerId === S.me))) || e.isMaster || e.role === 'pa' || e.role === 'master').sort((a, b) => (b.isMaster ? 1 : 0) - (a.isMaster ? 1 : 0));
    const idAsisten = new Set(asisten.map((e) => e.id));
    const pilihDv = this.root.querySelector('#timDv');
    if (pilihDv) { pilihDv.innerHTML = `<option value="semua">Semua divisi</option>${d.divisions.filter((dv) => ai.some((e) => e.divisionId === dv.id && !idAsisten.has(e.id))).map((dv) => `<option value="${esc(dv.id)}">${esc(namaRuang(dv.id, awam(dv.name)))}</option>`).join('')}`; pilihDv.value = this.dv; }
    const hit = (st) => ai.filter((e) => ok(e) && (this.dv === 'semua' || e.divisionId === this.dv) && (st === 'semua' || statusOrang(e, d.tasks).id === st)).length;
    const fil = this.root.querySelector('#timFil');
    if (fil) fil.innerHTML = STATUS_SARING.map(([id, l]) => `<button type="button" class="hfil-c${this.st === id ? ' on' : ''}" data-st="${id}" aria-pressed="${this.st === id}">${l} <b>${hit(id)}</b></button>`).join('');
    let html = '', n = 0;
    const asistenTampil = asisten.filter((e) => ok(e) && stOk(e));
    if (asistenTampil.length && this.dv === 'semua') html += `<section class="tim-asisten" aria-labelledby="timA"><h3 id="timA">Asisten kamu</h3><div class="tgrid">${asistenTampil.map((e) => kartuPadat(e, d.tasks, this.sel === e.id)).join('')}</div></section>`;
    for (const dv of d.divisions) {
      if (this.dv !== 'semua' && this.dv !== dv.id) continue;
      const semua = ai.filter((e) => e.divisionId === dv.id && !idAsisten.has(e.id)); if (!semua.length) continue;
      const mgr = semua.find((e) => e.isLead || e.role === 'manager');
      const tampil = semua.filter((e) => stOk(e) && (ok(e) || dv.name.toLowerCase().includes(q)));
      if (!tampil.length) continue;
      n++; const aktif = semua.filter((e) => statusOrang(e, d.tasks).id === 'bekerja').length;
      html += `<section class="tdiv" data-div="${esc(dv.id)}"><h3><i class="titik" style="background:${esc(dv.color || '#7fb3ff')}" aria-hidden="true"></i><b>${esc(namaRuang(dv.id, awam(dv.name)))}</b><small>${mgr ? `Penanggung jawab: ${esc(mgr.name)} · ` : ''}${aktif ? `${aktif} sedang bekerja · ` : ''}${semua.length} AI</small></h3><div class="tgrid">${tampil.map((e) => kartuPadat(e, d.tasks, this.sel === e.id)).join('')}</div></section>`;
    }
    if (!n && !asistenTampil.length) html = kosong('Belum ada yang cocok', 'Coba kata lain, ganti divisi, atau hapus saringan untuk melihat semua AI.');
    box.innerHTML = html;
    const det = this.root.querySelector('#timDet'); const e = this.sel ? ai.find((x) => x.id === this.sel) : null;
    if (det) { det.hidden = !e; det.innerHTML = e ? detailOrang(e, d.tasks) : ''; this.root.querySelector('.tim-isi')?.classList.toggle('ada-det', !!e); }
  },
};
