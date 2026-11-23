// Minimap holografik Kantor 3D. Murah dengan sengaja:
//  - satu kanvas 2D kecil di layar + SATU kanvas luar-layar berisi peta statik (digambar sekali, digambar ulang hanya bila tata letak berubah);
//  - tiap pembaruan hanya drawImage statik (rotasi + geser lewat matriks) + paling banyak 12 titik agen + kerucut arah; tanpa objek Three.js, tanpa render ulang adegan;
//  - dipanggil dari bingkai render (jadi berhenti sendiri saat tab tersembunyi), 10 fps (6 fps mode Ringan), dilewati bila tidak ada yang berubah, berhenti total saat disembunyikan atau tertutup panel;
//  - tanpa alokasi per pembaruan: semua penyangga dipakai ulang.
// Konvensi: dunia (x, z); yaw = atan2(dx, dz) arah pandang; di peta, atas = arah pandang kamera.
import { icon } from './icons.js';

const LS = 'office-minimap';
const ZOOM_R = [32, 64, 120];   // jari-jari dunia (satuan) yang tampak di tiap tingkat zoom
const MAXDOT = 12;
const EMAS = '230,200,138', KREM = '244,233,208', COKELAT = '150,104,60';

export function createMinimap(host, api) {
  let on = true, zoom = 1, big = false, bigT = 0, last = 0, lastChk = 0, covered = false, key = '', disposed = false, lastLabel = '', lastLabelT = 0, hadDraw = false;
  try { if (localStorage.getItem(LS) === '0') on = false; const z = Number(localStorage.getItem(LS + '-zoom')); if (localStorage.getItem(LS + '-zoom') !== null && z >= 0 && z <= 2) zoom = z | 0; } catch { /* penyimpanan tak tersedia */ }

  // ── DOM
  const wrap = document.createElement('div'); wrap.className = 'mm'; wrap.setAttribute('role', 'group'); wrap.setAttribute('aria-label', 'Minimap kantor');
  wrap.innerHTML = '<div class="mm-disc"><canvas class="mm-cv" role="img" aria-label="Minimap kantor"></canvas></div>'
    + '<div class="mm-ctl"><button type="button" class="mm-b" data-mm="out" aria-label="Perkecil peta" title="Perkecil peta">−</button><button type="button" class="mm-b" data-mm="in" aria-label="Perbesar peta" title="Perbesar peta">+</button><button type="button" class="mm-b" data-mm="hide" aria-label="Sembunyikan minimap (tombol N)" title="Sembunyikan (N)">' + icon('close', 12) + '</button></div>';
  const show = document.createElement('button'); show.type = 'button'; show.className = 'mm-show'; show.setAttribute('aria-label', 'Tampilkan minimap (tombol N)'); show.title = 'Tampilkan minimap (N)'; show.innerHTML = icon('goal', 18);
  host.append(wrap, show);
  const cv = wrap.querySelector('.mm-cv'), disc = wrap.querySelector('.mm-disc'), ctx = cv.getContext('2d', { alpha: true });
  const st = document.createElement('canvas'), sctx = st.getContext('2d');   // peta statik luar-layar
  let sps = 1, SW = 0, paksaLite = null;   // paksaLite: hanya untuk pengukuran/uji
  const isLite = () => (paksaLite === null ? api.lite() : paksaLite);

  // ── penyangga dipakai ulang
  const S = { x: 0, z: 0, yaw: 0 }, D = []; for (let i = 0; i < MAXDOT; i++) D.push({ x: 0, z: 0, k: 0, d: 0 });
  const DEST = { x: 0, z: 0, on: false };
  const sigNow = new Float32Array(8 + MAXDOT * 3), sigOld = new Float32Array(8 + MAXDOT * 3).fill(NaN);
  let nDots = 0, L = null, fontKey = '';
  const ST = { on: false, ticks: 0, draws: 0, drawMs: 0, tickMs: 0, skipped: 0 };

  const applyOn = () => { wrap.hidden = !on; show.hidden = on; try { localStorage.setItem(LS, on ? '1' : '0'); } catch { /* ignore */ } };
  const setZoom = (z) => { zoom = Math.max(0, Math.min(2, z)); sigOld[0] = NaN; try { localStorage.setItem(LS + '-zoom', String(zoom)); } catch { /* ignore */ } };
  const setBig = (v) => { big = v; wrap.classList.toggle('mm-big', big); bigT = performance.now(); sigOld[0] = NaN; fit(); };
  const toggle = (v) => { on = v === undefined ? !on : !!v; applyOn(); sigOld[0] = NaN; if (on) place(); else { st.width = 0; st.height = 0; L = null; key = ''; } };   // disembunyikan: lepas kanvas statik (memori)
  applyOn();

  wrap.addEventListener('click', (e) => {
    const b = e.target.closest?.('[data-mm]');
    if (b) { e.stopPropagation(); const k = b.dataset.mm; if (k === 'in') setZoom(zoom - 1); else if (k === 'out') setZoom(zoom + 1); else toggle(false); return; }
    if (e.target.closest('.mm-disc')) setBig(!big);   // klik lingkaran: perbesar sementara
  });
  wrap.addEventListener('wheel', (e) => { e.preventDefault(); setZoom(zoom + (e.deltaY > 0 ? 1 : -1)); }, { passive: false });
  show.addEventListener('click', () => toggle(true));
  const ketik = (t) => t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
  const onKey = (e) => { if (e.code !== 'KeyN' || e.ctrlKey || e.altKey || e.metaKey || e.repeat || ketik(e.target)) return; if (!wrap.isConnected || !host.offsetParent) return; toggle(); };
  document.addEventListener('keydown', onKey);

  // ── ukuran kanvas (piksel perangkat) dan posisi
  let dpr = 1;
  function fit() {
    const w = Math.max(48, Math.round(disc.clientWidth || 140)); dpr = Math.min(window.devicePixelRatio || 1, isLite() ? 1 : 2);
    const px = Math.round(w * dpr); if (cv.width !== px) { cv.width = px; cv.height = px; }
    sigOld[0] = NaN;
  }
  function place() {
    if (!on) { const t = host.getBoundingClientRect(), tr = document.querySelector('.office-ov [data-wil="tr"]'), r = tr?.getBoundingClientRect(); const top = r && r.height && r.top - t.top < t.height * 0.4 ? r.bottom - t.top + 14 : 62; show.style.top = top + 'px'; return; }
    const t = host.getBoundingClientRect(), tr = document.querySelector('.office-ov [data-wil="tr"]'), r = tr?.getBoundingClientRect();
    const top = r && r.height && r.top - t.top < t.height * 0.4 ? r.bottom - t.top + 14 : 62;   // tepat di bawah deret tombol kanan atas
    wrap.style.top = top + 'px'; show.style.top = top + 'px'; fit();
  }
  const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(() => { place(); }) : null; ro?.observe(host);
  window.addEventListener('resize', place);

  // ── peta statik: digambar SEKALI per tata letak
  function buildStatic() {
    L = api.layout(); key = L.key;
    SW = isLite() ? 512 : 640; if (st.width !== SW) { st.width = SW; st.height = SW; }
    const half = L.RO + 14; sps = SW / (2 * half);
    sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.clearRect(0, 0, SW, SW);
    sctx.setTransform(sps, 0, 0, sps, SW / 2, SW / 2);
    const circ = (x, z, r) => { sctx.beginPath(); sctx.arc(x, z, r, 0, 6.2832); };
    sctx.lineWidth = 0.4;
    circ(0, 0, L.RO + 11); sctx.fillStyle = 'rgba(' + COKELAT + ',0.10)'; sctx.fill(); sctx.strokeStyle = 'rgba(' + EMAS + ',0.22)'; sctx.stroke();
    for (const r of [L.RI, L.RO]) { circ(0, 0, r); sctx.strokeStyle = 'rgba(' + EMAS + ',0.10)'; sctx.stroke(); }
    circ(0, 0, L.plazaR); sctx.fillStyle = 'rgba(' + EMAS + ',0.09)'; sctx.fill(); sctx.strokeStyle = 'rgba(' + EMAS + ',0.38)'; sctx.stroke();
    sctx.lineWidth = 0.5;
    for (const p of L.pods) { circ(p.x, p.z, p.r); sctx.fillStyle = 'rgba(' + COKELAT + ',0.30)'; sctx.fill(); sctx.strokeStyle = 'rgba(' + EMAS + ',0.78)'; sctx.stroke(); }
    sctx.fillStyle = 'rgba(' + KREM + ',0.62)';
    for (const p of L.pois) { circ(p.x, p.z, 1.0); sctx.fill(); }
    circ(0, 0, 3.4); sctx.fillStyle = 'rgba(' + EMAS + ',0.55)'; sctx.fill(); circ(0, 0, 1.6); sctx.fillStyle = 'rgba(' + KREM + ',0.9)'; sctx.fill();
    sigOld[0] = NaN;
  }

  // ── gambar dinamis
  const TAU = 6.2832;
  function draw() {
    const W = cv.width, c = W / 2, R = ZOOM_R[big ? Math.max(0, zoom - 1) : zoom], ppu = c / R;
    const fx = Math.sin(S.yaw), fz = Math.cos(S.yaw);
    const a = -fz * ppu, b = -fx * ppu, cc = fx * ppu, d = -fz * ppu, e = c - (a * S.x + cc * S.z), f = c - (b * S.x + d * S.z);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, W, W);
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'low';
    ctx.setTransform(a, b, cc, d, e, f);
    const o = SW / 2 / sps; ctx.drawImage(st, -o, -o, 2 * o, 2 * o);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const rx = -fz, rz = fx;   // kanan kamera di dunia (x, z)
    // label zona (hanya saat diperbesar cukup): teks tidak ikut berputar
    if (R <= 32) {
      const fk = (R <= 32 ? 10 : 9) * dpr; if (fontKey !== fk) { ctx.font = '600 ' + fk + 'px system-ui, sans-serif'; fontKey = fk; }
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(' + KREM + ',0.88)';
      for (let i = 0; i < L.pods.length; i++) { const p = L.pods[i], dx = p.x - S.x, dz = p.z - S.z, sx = c + (rx * dx + rz * dz) * ppu, sy = c - (fx * dx + fz * dz) * ppu; if (Math.hypot(sx - c, sy - c) < c * 0.7 && p.lab) ctx.fillText(p.lab, sx, sy); }
    }
    // titik agen (maks. 12): krem = sibuk; cincin emas = sedang dituju/diajak bicara
    for (let i = 0; i < nDots; i++) {
      const p = D[i], dx = p.x - S.x, dz = p.z - S.z, sx = c + (rx * dx + rz * dz) * ppu, sy = c - (fx * dx + fz * dz) * ppu;
      if ((sx - c) * (sx - c) + (sy - c) * (sy - c) > c * c * 0.9) continue;
      ctx.beginPath(); ctx.arc(sx, sy, (p.k === 2 ? 3.2 : 2.3) * dpr, 0, TAU); ctx.fillStyle = 'rgba(' + KREM + ',' + (p.k === 2 ? '1' : '0.82') + ')'; ctx.fill();
      if (p.k === 2) { ctx.beginPath(); ctx.arc(sx, sy, 5.4 * dpr, 0, TAU); ctx.lineWidth = 1.4 * dpr; ctx.strokeStyle = 'rgba(' + EMAS + ',0.95)'; ctx.stroke(); }
    }
    // penanda tujuan: berlian emas; di luar lingkaran menempel di tepi
    if (DEST.on) {
      const dx = DEST.x - S.x, dz = DEST.z - S.z; let sx = (rx * dx + rz * dz) * ppu, sy = -(fx * dx + fz * dz) * ppu; const h = Math.hypot(sx, sy), lim = c * 0.84; if (h > lim) { sx *= lim / h; sy *= lim / h; }
      const q = 5 * dpr; ctx.beginPath(); ctx.moveTo(c + sx, c + sy - q); ctx.lineTo(c + sx + q, c + sy); ctx.lineTo(c + sx, c + sy + q); ctx.lineTo(c + sx - q, c + sy); ctx.closePath(); ctx.fillStyle = 'rgba(' + EMAS + ',0.95)'; ctx.fill(); ctx.lineWidth = 1 * dpr; ctx.strokeStyle = 'rgba(' + KREM + ',0.9)'; ctx.stroke();
    }
    // arah utara (−z) di tepi
    { const nx = -fx, ny = fz; ctx.font = '700 ' + 9 * dpr + 'px system-ui, sans-serif'; fontKey = ''; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillStyle = 'rgba(' + EMAS + ',0.9)'; ctx.fillText('U', c + nx * c * 0.88, c + ny * c * 0.88); }
    // pemain di tengah + kerucut arah pandang (selalu ke atas)
    ctx.beginPath(); ctx.moveTo(c, c); ctx.arc(c, c, c * 0.5, -1.5708 - 0.62, -1.5708 + 0.62); ctx.closePath(); ctx.fillStyle = 'rgba(' + EMAS + ',0.26)'; ctx.fill();
    ctx.beginPath(); ctx.arc(c, c, 3.6 * dpr, 0, TAU); ctx.fillStyle = 'rgba(' + KREM + ',1)'; ctx.fill(); ctx.lineWidth = 1.6 * dpr; ctx.strokeStyle = 'rgba(' + EMAS + ',1)'; ctx.stroke();
  }

  // ── tertutup panel / kartu? (diperiksa ~4x per detik, hanya saat berjalan)
  const kartu = [];   // .lower3 / .phint / .tele3 yang sedang tampil
  function cekTertutup() {
    const r = wrap.getBoundingClientRect(); if (!r.width) return true;
    const ov = host.parentElement?.querySelector('.office-ov') || document.querySelector('.office-ov');
    if (ov) {
      const cs = ov.querySelectorAll('.lower3:not([hidden]), .phint:not([hidden]), .tele3:not([hidden])');
      for (let i = 0; i < cs.length; i++) { const q = cs[i].getBoundingClientRect(); if (q.width && getComputedStyle(cs[i]).opacity !== '0' && !(q.right <= r.left || r.right <= q.left || q.bottom <= r.top || r.bottom <= q.top)) return true; }
    }
    const pts = [[0.5, 0.5], [0.2, 0.2], [0.8, 0.2], [0.2, 0.8], [0.8, 0.8]];
    for (let i = 0; i < pts.length; i++) {
      const hit = document.elementsFromPoint(r.left + r.width * pts[i][0], r.top + r.height * pts[i][1]);
      for (let j = 0; j < hit.length; j++) { const el = hit[j]; if (wrap.contains(el)) break; if (host.contains(el) || el.contains(host)) continue; return true; }   // adegan dan leluhurnya bukan penutup   // lapisan pertama bukan kita dan bukan adegan: panel menutupi
    }
    return false;
  }

  function tick(now) {
    if (disposed || !on) return;
    const t0 = ST.on ? performance.now() : 0; ST.ticks++;
    const per = isLite() ? 166 : 100;
    if (now - last >= per && !document.hidden) {
      last = now;
      if (now - lastChk > 250) { lastChk = now; const c2 = cekTertutup(); if (c2 !== covered) { covered = c2; wrap.classList.toggle('mm-tutup', covered); sigOld[0] = NaN; } }
      if (big && now - bigT > 9000) setBig(false);
      if (!covered) {
        if (!L || api.layoutKey() !== key) buildStatic();
        api.self(S); nDots = api.dots(D, S); DEST.on = api.dest(DEST);
        let i = 0; sigNow[i++] = zoom + (big ? 10 : 0); sigNow[i++] = Math.round(S.x * 10) / 10; sigNow[i++] = Math.round(S.z * 10) / 10; sigNow[i++] = Math.round(S.yaw * 60) / 60; sigNow[i++] = DEST.on ? DEST.x : -9999; sigNow[i++] = DEST.on ? DEST.z : -9999; sigNow[i++] = nDots; sigNow[i++] = cv.width;
        for (let k = 0; k < MAXDOT; k++) { const p = D[k], u = k < nDots; sigNow[i++] = u ? Math.round(p.x * 4) / 4 : 0; sigNow[i++] = u ? Math.round(p.z * 4) / 4 : 0; sigNow[i++] = u ? p.k : 0; }
        let same = true; for (let k = 0; k < sigNow.length; k++) if (sigNow[k] !== sigOld[k]) { same = false; break; }
        if (same) ST.skipped++;
        else {
          sigOld.set(sigNow); const t1 = ST.on ? performance.now() : 0; draw(); hadDraw = true; ST.draws++; if (ST.on) ST.drawMs += performance.now() - t1;
          if (now - lastLabelT > 1500) { lastLabelT = now; const lb = 'Minimap kantor, peta atas. Kamu di tengah, atas = arah pandang. ' + nDots + ' orang sibuk atau dituju di sekitar.' + (DEST.on ? ' Ada penanda tujuan.' : ''); if (lb !== lastLabel) { lastLabel = lb; cv.setAttribute('aria-label', lb); } }
        }
      }
    }
    if (ST.on) ST.tickMs += performance.now() - t0;
  }

  place();
  return {
    tick, toggle, setLite: (v) => { paksaLite = v; L = null; key = ''; fit(); sigOld[0] = NaN; }, state: () => ({ x: S.x, z: S.z, yaw: S.yaw, n: nDots, zoom, big, dpr, lite: isLite() }), setZoom: (z) => setZoom(z), isOn: () => on, isCovered: () => covered, wrap, canvas: cv,
    stats: ST, resetStats: () => { ST.ticks = ST.draws = ST.skipped = 0; ST.drawMs = ST.tickMs = 0; },
    memBytes: () => cv.width * cv.height * 4 + (on ? st.width * st.height * 4 : 0),
    invalidate: () => { key = ''; L = null; sigOld[0] = NaN; },
    dispose: () => { disposed = true; ro?.disconnect(); window.removeEventListener('resize', place); document.removeEventListener('keydown', onKey); wrap.remove(); show.remove(); },
  };
}
