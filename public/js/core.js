// Shared client state, API, realtime sync and UI primitives.
import { esc } from './md.js';
import { ramah } from './awam.js';
import { icon } from './icons.js';
export { esc };

// Layar pertama: Kantor 3D di desktop; di layar sempit (HP) Beranda obrolan supaya ringan.
const FIRST_VIEW = (() => { try { return matchMedia('(max-width: 820px)').matches ? 'dashboard' : 'office'; } catch { return 'dashboard'; } })();
export const S = { data: null, view: FIRST_VIEW, params: {}, me: 'owner' };
const subs = new Set();
export const onChange = (fn) => { subs.add(fn); return () => subs.delete(fn); };
let pending = new Set();
let flushQueued = false;
function notify(coll) {
  pending.add(coll);
  if (flushQueued) return;
  flushQueued = true;
  requestAnimationFrame(() => { flushQueued = false; const p = pending; pending = new Set(); for (const fn of subs) fn(p); });
}
const eventSubs = new Set();
export const onEvent = (fn) => { eventSubs.add(fn); return () => eventSubs.delete(fn); };

/** satu pintu ke server. Galat mentah (kode, jaringan, pesan teknis) selalu diubah menjadi kalimat sehari-hari sebelum tampil. */
export async function api(method, url, body) {
  let res;
  try { res = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined }); }
  catch (err) { const m = ramah(err?.message, 0); toast(m, 'bad'); throw new Error(m); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && data.login) loginGate(data);   // sesi berakhir: kembali ke layar masuk
  if (!res.ok) { const m = ramah(data.error, res.status); toast(m, 'bad'); throw Object.assign(new Error(m), { status: res.status, raw: data.error }); }
  return data;
}

/** full-screen sign-in card (Google). Also used for "waiting for the Owner's approval". */
export function loginGate(info = {}) {
  if (document.getElementById('gate')) return;
  if (info.forbidden) {   // sudah masuk tetapi belum anggota ruang kerja ini: jangan menyuruh masuk lagi
    const k = document.createElement('div'); k.id = 'gate';
    k.innerHTML = `<div class="gate-card glass"><div class="gate-logo"><img src="/assets/brand/logo-mark-white.webp" alt="RAIVERSE" width="54" height="54"></div>
      <h2>Kamu belum menjadi anggota ruang kerja ini</h2>
      <p>Akunmu sudah masuk, hanya saja belum diundang ke ruang kerja ini. Minta pemiliknya mengirim tautan undangan, lalu buka tautan itu.</p>
      <a class="btn primary gate-btn" href="/" aria-label="Kembali ke ruang kerjaku">Kembali ke ruang kerjaku</a></div>`;
    document.body.appendChild(k); return;
  }
  const err = new URLSearchParams(location.search).get('login');
  const el = document.createElement('div');
  el.id = 'gate';
  el.innerHTML = `<div class="gate-card glass">
    <div class="gate-logo"><img src="/assets/brand/logo-mark-white.webp" alt="RAIVERSE" width="54" height="54"></div>
    <h2>Masuk ke RAIVERSE</h2>
    <p>Masuk dengan akun Google. Kamu langsung mendapat <b>ruang kerja sendiri</b> berisi tim yang siap membantu, dan bisa diundang ke ruang kerja orang lain lewat tautan.</p>
    ${err ? `<p class="gate-err">${esc(err)}</p>` : ''}
    <a class="btn primary gate-btn" href="/auth/google" aria-label="Masuk dengan Google"><svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true"><path fill="#fff" d="M24 9.5c3.5 0 6.6 1.2 9 3.6l6.7-6.7C35.6 2.5 30.2 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.8 6C12.4 13.6 17.7 9.5 24 9.5z"/><path fill="#fff" opacity=".85" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/><path fill="#fff" opacity=".7" d="M10.5 28.7A14.5 14.5 0 0 1 9.5 24c0-1.6.3-3.2.8-4.7l-7.8-6A24 24 0 0 0 0 24c0 3.9.9 7.5 2.6 10.7l7.9-6z"/><path fill="#fff" opacity=".55" d="M24 48c6.5 0 11.9-2.1 15.8-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.2-13.5-9.9l-7.9 6C6.6 42.6 14.6 48 24 48z"/></svg> Masuk dengan Google</a>
    <p class="gate-note">Aplikasi hanya meminta nama, email, dan akses ke berkas Google Drive <b>yang dibuat atau kamu pilih</b> di aplikasi ini.</p>
  </div>`;
  document.body.appendChild(el);
}

/** Any colour → the pastel of the same hue (greys stay grey). Running it twice gives the same result. */
export function soften(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '')); if (!m) return hex;
  const n = parseInt(m[1], 16), r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; let h = 0;
  if (d) h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  const sat = d < 0.08 ? 0.06 : 0.5, l = 0.72, c = (1 - Math.abs(2 * l - 1)) * sat, x = c * (1 - Math.abs((h % 2) - 1)), q = l - c / 2;
  const [R, G, B] = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h) % 6];
  return '#' + [R, G, B].map((v) => Math.round((v + q) * 255).toString(16).padStart(2, '0')).join('');
}
const softDiv = (d) => { if (d && d.color) d.color = soften(d.color); return d; };

export async function loadState() {
  const pra = window.__state0; window.__state0 = null;   // perf: unduhan pertama sudah dimulai di index.html, sejajar dengan pemuatan modul
  const r = await (pra ? pra.catch(() => fetch('/api/state')) : fetch('/api/state'));
  if (r.status === 401 || r.status === 403) { loginGate({ ...(await r.json().catch(() => ({}))), forbidden: r.status === 403 }); throw Object.assign(new Error('Perlu masuk'), { gate: true }); }
  if (!r.ok) throw new Error('Server belum bisa dihubungi (' + r.status + ')');   // T-06: jangan jadikan galat 500 sebagai data
  S.data = await r.json();
  (S.data.divisions || []).forEach(softDiv);
  (S.data.employees || []).forEach(rapikanNama);
  S.me = S.data.me || S.data.settings.currentUserId || 'owner';   // the signed-in person (from the server session)
  notify('*');
}

/** nama koordinator di data lama masih 'Aria'; di layar selalu 'Aray' (data server tidak diubah dari sini) */
export const namaTampil = (e) => (e && e.isMaster && /^aria$/i.test(e.name || '') ? { ...e, name: 'Aray' } : e);
const rapikanNama = (e) => { if (e && e.isMaster && /^aria$/i.test(e.name || '')) e.name = 'Aray'; return e; };

export function connect(setConn) {
  const es = new EventSource('/api/stream');
  es.onopen = () => setConn(true);
  es.onerror = () => setConn(false);
  es.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    const d = S.data;
    if (!d) return;
    if (msg.kind === 'reload') return location.reload();
    if (msg.kind === 'upsert') {
      const arr = d[msg.coll];
      if (msg.coll === 'divisions') softDiv(msg.item);
      if (msg.coll === 'employees') rapikanNama(msg.item);
      const i = arr.findIndex((x) => x.id === msg.item.id);
      if (i >= 0) arr[i] = msg.item; else arr.push(msg.item);
      if (msg.coll === 'events') { if (arr.length > 600) arr.splice(0, arr.length - 600); for (const fn of eventSubs) fn(msg.item); }
      if (msg.coll === 'messages' && arr.length > 3000) arr.splice(0, arr.length - 3000);
      notify(msg.coll);
    } else if (msg.kind === 'remove') {
      d[msg.coll] = d[msg.coll].filter((x) => x.id !== msg.id);
      notify(msg.coll);
    } else if (msg.kind === 'root') {
      d[msg.key] = msg.value;
      if (msg.key === 'divisions') msg.value.forEach(softDiv);
      if (msg.key === 'settings') S.me = S.data.me || msg.value.currentUserId || S.me;
      notify(msg.key);
    }
  };
  return es;
}

// ───── lookups & formatting
export const emp = (id) => S.data.employees.find((e) => e.id === id);
export const div = (id) => S.data.divisions.find((d) => d.id === id);
export const task = (id) => S.data.tasks.find((t) => t.id === id);
export const note = (id) => S.data.notes.find((n) => n.id === id);
export const noteByTitle = (t) => S.data.notes.find((n) => n.title.toLowerCase() === String(t).toLowerCase());
export const ago = (t) => {
  if (!t) return '';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 45) return 'baru saja';
  if (s < 3600) return `${Math.round(s / 60)} mnt`;
  if (s < 86400) return `${Math.round(s / 3600)} jam`;
  return new Date(t).toLocaleDateString('id-ID', { day: 'numeric', month: 'short' });
};
export const clock = (t) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
export const usd = (n) => '$' + (n || 0).toFixed(n < 1 ? 4 : 2);
export const num = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(1) + 'k' : String(n || 0));
export const STATUS_LABEL = { working: 'Sedang bekerja', meeting: 'Sedang rapat', chatting: 'Sedang ngobrol', idle: 'Menunggu pekerjaan', offline: 'Sedang tidak ada' };
export const TASK_COLS = [
  { id: 'todo', label: 'Antre', icon: '' },
  { id: 'in_progress', label: 'Dikerjakan', icon: '' },
  { id: 'waiting', label: 'Menunggu', icon: '', also: ['blocked'] },
  { id: 'review', label: 'Menunggu pendapatmu', icon: '' },
  { id: 'done', label: 'Selesai', icon: '' },
];
export const PRIO = { high: '▲ Tinggi', medium: '■ Sedang', low: '▼ Rendah' };

export function avatar(e, cls = '') {
  if (!e) return `<div class="ava ${cls}" style="background:#6b7280" aria-hidden="true">?</div>`;
  const d = div(e.divisionId);
  const awal = esc(String(e.name || '?').replace(/^Anda\s*\(?/, '').trim().slice(0, 1).toUpperCase() || 'A');   // huruf awal, tanpa emoji
  return `<div class="ava ${e.type === 'human' ? 'human' : ''} ${cls}" style="background:${d?.color || '#7fb3ff'}" role="img" aria-label="${esc(e.name)}">${awal}<i class="status-dot st-${e.status}" aria-hidden="true"></i></div>`;
}

// ───── toasts
export function toast(text, kind = '', onClick) {
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.setAttribute('role', kind === 'bad' || kind === 'warn' ? 'alert' : 'status');
  el.innerHTML = `<div>${text}</div>`;
  el.onclick = () => { onClick?.(); el.remove(); };
  document.getElementById('toasts').appendChild(el);
  setTimeout(() => el.remove(), kind === 'bad' ? 7000 : 4500);
  const all = document.querySelectorAll('.toast');
  if (all.length > 4) all[0].remove();
}

// ───── modal & drawer
export function modal(title, bodyHTML, { onMount, actions = [], wide } = {}) {
  const m = document.getElementById('modal');
  m.hidden = false;
  m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', String(title).replace(/<[^>]*>/g, '').slice(0, 80));
  m.innerHTML = `<div class="modal-card" style="${wide ? 'width:min(760px,100%)' : ''}"><div class="card-h">${title}<span style="flex:1"></span><button type="button" class="btn ghost icon" data-x aria-label="Tutup" title="Tutup">${icon('close', 20)}</button></div><div class="card-b">${bodyHTML}</div>${actions.length ? `<div class="modal-f">${actions.map((a, i) => `<button class="btn ${a.kind || ''}" data-a="${i}">${a.label}</button>`).join('')}</div>` : ''}</div>`;
  const close = () => { m.hidden = true; m.innerHTML = ''; };
  m.onclick = (e) => { if (e.target === m || e.target.closest('[data-x]')) close(); };
  m.querySelectorAll('[data-a]').forEach((b) => (b.onclick = async () => {
    const a = actions[b.dataset.a];
    if (!a.run) return close();
    b.disabled = true;
    try { const r = await a.run(m.querySelector('.card-b')); if (r !== false) close(); } catch { /* toast already shown */ } finally { b.disabled = false; }
  }));
  onMount?.(m.querySelector('.card-b'), close);
  setTimeout(() => m.querySelector('input,textarea,select')?.focus(), 30);
  return close;
}
export const closeModal = () => { const m = document.getElementById('modal'); m.hidden = true; m.innerHTML = ''; };

let drawerState = null;
function luarLaci(e) { const d = document.getElementById('drawer'); if (!d || d.hidden || d.contains(e.target) || e.target.closest?.('.modal, .toast, #palette')) return; closeDrawer(); }
export function drawer(render, key) {
  const d = document.getElementById('drawer');
  drawerState = { render, key };
  d.hidden = false;
  // tanpa scrim gelap: scene tetap terang dan bisa dipakai; klik di luar laci menutupnya
  document.removeEventListener('pointerdown', luarLaci, true); document.addEventListener('pointerdown', luarLaci, true);
  refreshDrawer(true);
}
export function refreshDrawer(first) {
  if (!drawerState) return;
  const d = document.getElementById('drawer');
  const body = d.querySelector('.drawer-b');
  const scroll = body?.scrollTop || 0;
  const active = document.activeElement;
  if (!first && active && d.contains(active) && /INPUT|TEXTAREA|SELECT/.test(active.tagName)) return; // don't clobber typing
  const out = drawerState.render();
  if (out === null) return closeDrawer();
  d.innerHTML = `<div class="drawer-h">${out.head}<span style="flex:1"></span><button type="button" class="btn ghost icon" data-close aria-label="Tutup" title="Tutup">${icon('close', 20)}</button></div><div class="drawer-b">${out.body}</div>`;
  d.querySelector('[data-close]').onclick = closeDrawer;
  out.mount?.(d);
  if (!first) d.querySelector('.drawer-b').scrollTop = scroll;
}
export function closeDrawer() {
  drawerState = null;
  const d = document.getElementById('drawer');
  d.hidden = true; d.innerHTML = '';
  document.removeEventListener('pointerdown', luarLaci, true);
}
export const drawerKey = () => drawerState?.key;

export function navigate(view, params = {}) {
  if (S.embedHook && S.embedUntil && performance.now() < S.embedUntil && S.embedHook(view, params)) return;
  S.view = view; S.params = params;
  const q = new URLSearchParams(params).toString();
  history.replaceState(null, '', `#${view}${q ? '?' + q : ''}`);
  notify('__route');
}

export const formData = (root) => Object.fromEntries([...root.querySelectorAll('[name]')].map((el) => [el.name, el.type === 'checkbox' ? el.checked : el.value]));
export const opt = (value, label, sel) => `<option value="${esc(value)}" ${String(sel) === String(value) ? 'selected' : ''}>${esc(label)}</option>`;
export const empOptions = (sel, { aiOnly } = {}) => S.data.divisions.map((d) => `<optgroup label="${esc(d.name)}">${S.data.employees.filter((e) => e.divisionId === d.id && (!aiOnly || e.type === 'ai')).map((e) => opt(e.id, `${e.name} — ${e.title}${e.type === 'human' ? ' (manusia)' : ''}`, sel)).join('')}</optgroup>`).join('');
