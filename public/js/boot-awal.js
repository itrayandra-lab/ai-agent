// Skrip kecil yang jalan paling awal (klasik, bukan modul): mulai mengunduh data dan, di layar lebar yang membuka Kantor 3D, modul 3D, sejajar dengan pemuatan UI.
try { window.__state0 = fetch('/api/state'); } catch (e) { /* loadState mengunduh sendiri */ }
// Muat progresif: adegan pembuka (#pembuka di index.html) menutupi layar sampai kantor siap; ini kendalinya. tahap(0..1) = garis tipis di bawah (dari tahap muat NYATA); selesai() = transisi MASUK ke kantor.
(function () {
  var kurang = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var P = window.__pembuka = {
    p: 0.12, ok: false, stop: null, masuk: null, lewati: false, tk: 0, hemat: false, paksa: false,
    // Adaptif: versi HEMAT (logo emas + dua cincin berputar, hanya transform; tanpa canvas dan efek tambahan) untuk perangkat sederhana (<=4 inti/<=4 GB), mode Hemat, gerak-kurang,
    // atau bila 20 bingkai pertama terukur lambat; tersimpan di 'pembuka-mode' (office3d.js juga menyimpannya saat mendeteksi perangkat sederhana). 'penuh' memaksa versi lengkap.
    pasang: function (e) {
      var m = null, kq = null; try { m = localStorage.getItem('pembuka-mode'); kq = localStorage.getItem('kualitas'); } catch (x) { /* penyimpanan terblokir */ }
      var lemah = (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4) || (navigator.deviceMemory && navigator.deviceMemory <= 4);
      P.paksa = m === 'penuh'; P.hemat = m === 'hemat' || (m !== 'penuh' && !!(lemah || kq === 'hemat' || kurang)); if (P.hemat && e) e.classList.add('hemat');
    },
    turun: function () {
      if (P.hemat) return; P.hemat = true; var e = document.getElementById('pembuka'); if (e) { e.classList.add('hemat'); e.classList.add('t'); } if (P.stop) P.stop();
      try { localStorage.setItem('pembuka-mode', 'hemat'); } catch (x) { /* ignore */ }
    },
    tahap: function (v, teks) {
      var e = document.getElementById('pembuka'); if (!e) return;
      if (v > P.p) { P.p = v; e.style.setProperty('--p', v); }
      if (teks) {   // tahap nyata berganti: aktifkan satu <span> yang sudah dirender (crossfade CSS); tidak menulis teks lewat JS
        var sp = e.querySelectorAll('.pb-s2 span'), tuju = null; for (var i = 0; i < sp.length; i++) if (sp[i].textContent === teks) tuju = sp[i];
        if (tuju && !tuju.classList.contains('on')) { for (var j = 0; j < sp.length; j++) sp[j].classList.remove('on'); tuju.classList.add('on'); }
      }
    },
    selesai: function () {
      if (P.ok) return; P.ok = true; var e = document.getElementById('pembuka'); if (!e) return;
      P.tahap(1, 'Selamat datang'); if (P.lewati) e.classList.add('cepat'); e.classList.add('pergi');
      if (P.masuk) P.masuk();   // partikel emas melesat ke arah kamera (warp)
      var lepas = function () { if (P.stop) P.stop(); if (e.parentNode) e.parentNode.removeChild(e); var c = document.getElementById('pb-css'); if (c && c.parentNode) c.parentNode.removeChild(c); window.removeEventListener('pointermove', gerak); window.removeEventListener('keydown', lewat); window.removeEventListener('pointerdown', lewat); };
      e.addEventListener('transitionend', function (ev) { if (ev.target === e && ev.propertyName === 'opacity') lepas(); });
      setTimeout(lepas, 2600);
    }
  };
  setTimeout(P.selesai, 40000);   // jaring pengaman: adegan pembuka tidak pernah menutupi aplikasi selamanya
  // tombol atau klik apa saja = lewati (transisi dipercepat; sinematik zoom dilewati dan langsung ke mode Jalan)
  var lewat = function () { P.lewati = true; };
  window.addEventListener('keydown', lewat); window.addEventListener('pointerdown', lewat);
  // paralaks halus mengikuti mouse (±8 px logo, ±4 px cincin), satu pembaruan per bingkai
  var rAF0 = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); }, px = 0, py = 0, jadwal = 0;
  var gerak = function (ev) { px = (ev.clientX / innerWidth - 0.5) * 16; py = (ev.clientY / innerHeight - 0.5) * 16; if (!jadwal) jadwal = rAF0(function () { jadwal = 0; var e = document.getElementById('pembuka'); if (e) { e.style.setProperty('--mx', px.toFixed(1)); e.style.setProperty('--my', py.toFixed(1)); } }); };
  if (!kurang) window.addEventListener('pointermove', gerak, { passive: true });
  // partikel emas: satu canvas kecil (<=110 titik, <=30 fps, berhenti saat tab tersembunyi). MUNCUL: mengalir dari tepi dan menyatu membentuk kontur logo;
  // HIDUP: melebur menjadi debu emas yang naik pelan; MASUK: melesat keluar dari pusat (warp). Dimulai SETELAH cat pertama; dihentikan dan dibuang saat pembuka dilepas.
  rAF0(function () { rAF0(function () { setTimeout(function () {
    var e = document.getElementById('pembuka'), cv = e && e.querySelector('canvas'); if (!cv || kurang || P.hemat) return;
    // pemantau: bila rata-rata bingkai utas utama di 20 bingkai pertama (maks 1,8 dtk) > 24 ms, partikel dimatikan; > 55 ms turun ke versi hemat penuh otomatis
    (function () { var n = 0, tot = 0, last = 0, t00 = performance.now(); (function f(t) { if (!document.getElementById('pembuka') || P.hemat) return; if (last) { tot += t - last; n++; } last = t; if (n >= 20 || t - t00 > 1800) { if (n >= 3 && !P.paksa) { var rata = tot / n; if (rata > 55) P.turun(); else if (rata > 24) { if (P.stop) P.stop(); e.classList.add('nocv'); } } return; /* >24 ms: hanya partikel (satu-satunya yang bergantung utas utama) dimatikan; >55 ms: versi hemat penuh */ } rAF0(f); })(t00); })();
    var g = cv.getContext('2d'), W = 0, H = 0, N = 110, ditunda = false, galpha = 1, ps = [], t0 = 0, tm = 0, vivo = true, fr = 0, fase = 0, tK = 0, kx = 0, ky = 0, pts = null;
    var ease = function (u) { return 1 - Math.pow(1 - u, 3); };
    var pasang = function () {   // sasaran partikel = titik kontur logo, dipetakan ke kotak logo di layar
      var k = e.querySelector('.pb-k'); if (!k || !pts) return; var r = k.getBoundingClientRect(), sx = W / innerWidth, sy = H / innerHeight;
      kx = (r.left + r.width / 2) * sx; ky = (r.top + r.height / 2) * sy;
      for (var i = 0; i < N; i++) { var q = pts[(i * 7919) % pts.length]; ps[i].tx = (r.left + q[0] * r.width) * sx; ps[i].ty = (r.top + q[1] * r.height) * sy; }
    };
    var ukur = function () { W = cv.width = Math.min(innerWidth, 1280); H = cv.height = Math.min(innerHeight, 720); cv.style.width = '100%'; cv.style.height = '100%'; pasang(); };
    var tepi = function () { var s = Math.random() * 4 | 0, u = Math.random(); return s === 0 ? [u * W, -10] : s === 1 ? [W + 10, u * H] : s === 2 ? [u * W, H + 10] : [-10, u * H]; };
    ukur();
    for (var i = 0; i < N; i++) { var st = tepi(); ps.push({ sx: st[0], sy: st[1], x: st[0], y: st[1], tx: W / 2, ty: H / 2, d: i / N * 0.55, r: 0.9 + Math.random() * 1.5, a: 0.5 + Math.random() * 0.5, c: Math.random() < 0.65 ? '220,192,141' : Math.random() < 0.5 ? '251,230,175' : '236,236,236', v: 0.012 + Math.random() * 0.03, f: Math.random() * 6, dust: false }); }
    var im = new Image(); im.onload = function () {
      try { var c = document.createElement('canvas'); c.width = c.height = 96; var x = c.getContext('2d'); x.drawImage(im, 0, 0, 96, 96); var d = x.getImageData(0, 0, 96, 96).data, o = [], A = function (xx, yy) { return d[(yy * 96 + xx) * 4 + 3]; };
        for (var y = 1; y < 95; y++) for (var xx = 1; xx < 95; xx++) if (A(xx, y) > 128 && (A(xx, y - 1) < 128 || A(xx, y + 1) < 128 || A(xx - 1, y) < 128 || A(xx + 1, y) < 128)) o.push([xx / 96, y / 96]);
        if (o.length > 20) { pts = o; pasang(); } } catch (err) { /* tanpa kontur: hanya debu */ }
    }; im.src = '/assets/brand/logo-mark-white.webp';
    P.masuk = function () { fase = 1; tK = performance.now(); galpha = 1; for (var i = 0; i < N; i++) { ps[i].dust = true; } if (ditunda) { ditunda = false; t0 = 0; fr = rAF0(loop); } };   // canvas dibangunkan lagi hanya untuk warp ±1 dtk
    P.stop = function () { vivo = false; try { cancelAnimationFrame(fr); } catch (x) { /* ignore */ } };
    window.addEventListener('resize', ukur);
    var loop = function (t) {
      if (!vivo) return; fr = rAF0(loop); if (document.hidden || t - t0 < 33) return; var dt = Math.min(0.1, (t - t0) / 1000); t0 = t; tm += dt; g.clearRect(0, 0, W, H);
      if (fase === 0) { if (tm > 2.3) galpha = Math.max(0, 1 - (tm - 2.3) / 0.7); if (tm > 3) { ditunda = true; cancelAnimationFrame(fr); return; } g.globalAlpha = galpha; } else g.globalAlpha = 1;   // partikel hanya ±3 dtk pertama (lalu tanpa rAF: utas utama bebas untuk memuat)
      for (var k = 0; k < N; k++) {
        var p = ps[k], al = p.a;
        if (fase === 1) {   // warp: melesat radial dari pusat logo, makin cepat, dengan jejak
          var u = Math.min(1, (t - tK) / 950), dx = p.x - kx, dy = p.y - ky, L = Math.sqrt(dx * dx + dy * dy) || 1, sp = (260 + 2600 * u * u) * dt, ox = p.x, oy = p.y;
          p.x += dx / L * sp; p.y += dy / L * sp; al = p.a * (1 - u * 0.4);
          g.strokeStyle = 'rgba(' + p.c + ',' + al.toFixed(2) + ')'; g.lineWidth = p.r; g.beginPath(); g.moveTo(ox - dx / L * Math.min(sp * 2.2, 150), oy - dy / L * Math.min(sp * 2.2, 150)); g.lineTo(p.x, p.y); g.stroke(); continue;
        }
        if (!p.dust && pts) {
          var uu = Math.max(0, Math.min(1, (tm - p.d) / 0.95)), e3 = ease(uu);
          p.x = p.sx + (p.tx - p.sx) * e3; p.y = p.sy + (p.ty - p.sy) * e3;
          al = p.a * (0.45 + 0.55 * uu) * (uu >= 1 ? 0.75 + 0.25 * Math.sin(t / 160 + p.f) : 1);
          if (tm > 2.2 + p.d) p.dust = true;   // sesudah membentuk logo: melebur menjadi debu emas
        } else if (!p.dust) { if (tm > 0.4 + p.d) p.dust = true; }
        if (p.dust) { p.y -= p.v * H * dt * 1.1; p.x += Math.sin(t / 2600 + p.f) * 0.004 * W * dt; if (p.y < -4) { p.y = H + 4; p.x = Math.random() * W; } al = p.a * 0.55 * (0.55 + 0.45 * Math.sin(t / 700 + p.f)); }
        g.fillStyle = 'rgba(' + p.c + ',' + al.toFixed(2) + ')'; g.beginPath(); g.arc(p.x, p.y, p.r, 0, 6.2832); g.fill();
      }
    };
    fr = rAF0(loop);
  }, 0); }); });
})();
(function () {
  var h = location.hash.slice(1).split('?')[0];
  if (matchMedia('(max-width: 820px)').matches || (h && h !== 'office')) return;
  ['/vendor/three/build/three.module.js', '/vendor/three/build/three.core.js', '/vendor/three/examples/jsm/loaders/GLTFLoader.js', '/js/office3d.js', '/js/assets3d.js', '/js/environment.js', '/js/furniture.js', '/js/props.js', '/js/people.js', '/js/life.js', '/js/chatter.js']
    .forEach(function (u) { var l = document.createElement('link'); l.rel = 'modulepreload'; l.href = u; document.head.appendChild(l); });
  // muat progresif: aset karakter mulai diunduh SEKARANG (sejajar dengan /api/state), tidak menunggu UI dan data selesai (loadAssets memakai janji yang sama saat kantor dibuat)
  // Dimulai SETELAH bingkai pertama dicat: mengevaluasi three.js lebih awal menunda tampilan pertama (terukur), sedangkan unduhan GLB tetap sejajar dengan /api/state.
  var mulaiAset = function () { try { import('/js/assets3d.js').then(function (m) { return m.loadAssets(); }).catch(function () { /* views.js memuat ulang dengan penanganan galat sendiri */ }); } catch (e) { /* peramban tanpa import dinamis */ } };
  var rAF = window.requestAnimationFrame || function (f) { return setTimeout(f, 16); };
  rAF(function () { rAF(function () { setTimeout(mulaiAset, 0); }); });
})();
