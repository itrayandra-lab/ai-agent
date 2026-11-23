// Kontrak kamera third-person: preset "jalan menghadap depan" (mendatar sampai sedikit menengadah), bukan pandangan atas yang menunduk ke tanah.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const c = fs.readFileSync(new URL('../public/js/office3d.js', import.meta.url), 'utf8');
const blok = c.slice(c.indexOf('// third-person camera behind the player'), c.indexOf('// nearby agents notice you'));

test('pitch dasar jalan kecil (kamera sedikit di atas bahu), dipakai saat masuk mode karakter dan saat kembali ke close-up', () => {
  const m = /const SUMBU_PANDANG = (-?[0-9.]+),/.exec(c); assert.ok(m, 'sumbu pandang');
  const deg = (+m[1] * 180) / Math.PI; assert.ok(deg <= -4 && deg >= -8, 'sumbu pandang menunduk ringan -4..-8 derajat (ufuk ±35% dari atas), bukan menengadah dan bukan tampak atas: ' + deg.toFixed(1));
  const hf = Math.tan((38 * Math.PI) / 360), ufuk = 0.5 - Math.tan(-m[1]) / (2 * hf); assert.ok(ufuk > 0.3 && ufuk < 0.42, 'ufuk model ' + ufuk.toFixed(2) + ' dari atas');
  assert.ok(c.includes('yaw: a.g.rotation.y, pitch: bingkai().pitchDasar, tilt: 0,') && c.includes('a.g.visible = true; player.pitch = bingkai().pitchDasar; player.tilt = 0; }'), 'tidak ada lagi 0.42 yang dibawa ke mode jalan');
  assert.ok(!/pitch: 0\.42|player\.pitch = 0\.42/.test(c));
});

test('titik pandang di depan karakter, sedikit di atas kamera (menengadah), bukan di kaki/tanah; kembali ke karakter bila Owner mengangkat kamera', () => {
  assert.ok(blok.includes('Math.sin(ax) * 8') && blok.includes('ax = bk.sumbu - player.tilt') && blok.includes('aim = camera.position.clone()'), 'aim di depan menurut sumbu menunduk ringan, bergeser sesuai tilt Owner');
  assert.ok(blok.includes('aim.lerp(target, w)'), 'kamera dinaikkan mouse: bingkai karakter');
  assert.ok(blok.includes('HEAD_K * (1 - kP)'), 'target setinggi kepala');
});

test('tilt bertahan saat diam (tanpa auto-return); kembali ke dasar hanya saat berjalan atau tombol B; kamera menghadap arah jalan (otomatis) dengan redaman; tidak memotong lantai; tidak menembus benda', () => {
  assert.ok(!blok.includes('player.pitch += (bk.pitchDasar - player.pitch) *'), 'tidak ada tarikan otomatis ke dasar saat Owner diam');
  assert.ok(blok.includes('if (len > 0.15 || performance.now() < (player.balikT || 0)) player.tilt = (player.tilt || 0) *'), 'tilt kembali ke dasar hanya saat berjalan (WASD) atau tombol pusatkan');
  assert.ok(blok.includes('Math.atan2(dx, dz) - player.yaw') && blok.includes('len <= 0.15'), 'yaw mengikuti arah gerak bila bukan WASD');
  assert.ok(blok.includes('camera.position.y < gy') || blok.includes('camera.position.y = gy'), 'tidak menembus tanah');
  assert.ok(blok.includes('!collides(a.g.position.x - Math.sin(player.yaw) * ch * dEf'), 'tabrakan benda di belakang karakter memendekkan jarak');
  assert.ok(c.includes('player.lookT = performance.now(); player.yaw -= (e.clientX - look.x)'), 'seret layar sentuh juga dihitung sebagai mouse dipakai');
});

test('preset terpisah: orang pertama mendatar; close-up wajah (bicara) dibingkai converse/orang pertama, tidak lewat pitch jalan', () => {
  assert.ok(c.includes("player.fp = true; player.cam = 'fp'; a.fpHide = true; player.pitch = 0;"), 'orang pertama: pitch 0 (datar)');
  assert.ok(c.includes('fpIkuti(dt, p, eyeH)'));
});

test('framing: kepala jadi acuan dan berada di tengah bagian layar yang terlihat; sumbu pandang tetap menengadah ±4°; dock bawah dihitung', async () => {
  assert.ok(c.includes('target.y += (a.topY || 1.3) * (HEAD_K * (1 - kP) + 0.5 * kP)'), 'target = pusat kepala (perkenalan: tengah badan), bukan pinggang/kaki');
  assert.ok(c.includes('function bingkai()') && c.includes('yT = 0.5 * vis - 0.03') && c.includes('vis = Math.max(0.5, 1 - insetB / H)'), 'kepala di tengah bagian yang terlihat di atas dock');
  assert.ok(c.includes('SUMBU_PANDANG = -0.105') && c.includes('pitchDasar: th - SUMBU_PANDANG'), 'sumbu pandang -6° (menunduk ringan)');
  const v = fs.readFileSync(new URL('../public/js/views.js', import.meta.url), 'utf8');
  assert.ok(v.includes("office.setInsetBawah?.(") && v.includes("['#odock', '#lpb .pm-compose']"), 'tinggi dock/komposer dikirim ke kamera');
  // model: kepala terproyeksi harus dekat 47% tinggi (tanpa dock) dan tidak di bawah 60% walau ada dock 150 px dari 900
  const proy = (insetB, H, fov) => { const vis = Math.max(0.5, 1 - insetB / H), yT = 0.5 * vis - 0.03; const th = Math.atan((yT - 0.5) * 2 * Math.tan((fov * Math.PI) / 360)); return 0.5 + Math.tan(th) / (2 * Math.tan((fov * Math.PI) / 360)); };
  for (const [H, ib] of [[1080, 0], [1080, 150], [900, 0], [900, 150]]) { const y = proy(ib, H, 38); assert.ok(y > 0.38 && y < 0.5, `kepala ${(y * 100).toFixed(0)}% (H=${H}, dock=${ib})`); assert.ok(y * H < H - ib - 60, 'kepala di atas dock'); }
});

test('J/L/I/K: lihat-sekitar di peta tombol, tanpa bentrok, tidak aktif saat mengetik, pitch di-clamp, kembali ke dasar', async () => {
  const TP = await import('../public/js/tombol-peta.js');
  const play = [...c.matchAll(/\['play', '(\w+)', '(\w+)', '([^']+)'\]/g)].map((m) => ({ id: m[1], def: m[2], label: m[3] }));
  const kunci = play.map((a) => a.def); assert.equal(new Set(kunci).size, kunci.length, 'tidak ada dua aksi play dengan tombol bawaan sama: ' + kunci.join(','));
  for (const k of ['KeyJ', 'KeyL', 'KeyI', 'KeyK']) assert.ok(play.some((a) => a.id === k && a.def === k), k + ' terdaftar sebagai aksi play (bisa diatur ulang)');
  assert.equal(play.find((a) => a.id === 'Space').def, 'KeyX', 'Lompat dipindah dari J');
  for (const k of ['KeyJ', 'KeyL', 'KeyI', 'KeyK']) assert.equal(TP.dipakaiEkstra(k, {}), null, k + ' tidak bentrok dengan aksi ekstra (Spasi/Enter/F)');
  assert.ok(!['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyE', 'KeyF', 'KeyV', 'KeyM', 'KeyG', 'KeyH', 'KeyP', 'KeyQ', 'KeyR'].some((k) => ['KeyJ', 'KeyL', 'KeyI', 'KeyK'].includes(k)));
  assert.ok(c.includes("'KeyQ', 'KeyR', 'KeyJ', 'KeyL', 'KeyI', 'KeyK'].includes(e.code)"), 'tombol ditahan = gerak kontinu');
  assert.ok(c.indexOf('if (typingInField(e) || !onOfficePage()) return;') > 0 && c.indexOf('if (typingInField(e) || !onOfficePage()) return;') < c.indexOf("'KeyQ', 'KeyR', 'KeyJ'"), 'tidak aktif saat mengetik di kolom teks');
  { const t = /TILT_BAWAH = ([0-9.]+), TILT_ATAS = (-[0-9.]+), TILT_FP = ([0-9.]+)/.exec(c); assert.ok(t, 'konstanta rentang tilt'); const sumbu = -0.105, aBawah = ((sumbu - +t[1]) * 180) / Math.PI, aAtas = ((sumbu - +t[2]) * 180) / Math.PI;
    assert.ok(aBawah <= -83 && aBawah > -90, 'menunduk sampai ≈ -85 derajat (belum tegak lurus penuh: tanpa gimbal flip): ' + aBawah.toFixed(1)); assert.ok(aAtas >= 78 && aAtas <= 85, 'menengadah sampai ≈ +80 derajat: ' + aAtas.toFixed(1)); assert.ok(+t[3] > 1.4 && +t[3] < Math.PI / 2, 'orang pertama: hampir tegak lurus ke bawah'); }
  assert.ok(blok.includes('player.tilt = Math.max(TILT_ATAS, Math.min(TILT_BAWAH, player.tilt || 0));') && blok.includes('player.pitch = Math.max(PITCH_ATAS, Math.min(bk.pitchDasar + TILT_BAWAH, bk.pitchDasar + player.tilt));'), 'tilt di-clamp; posisi kamera tetap di atas tanah, sisa tilt hanya memiringkan sumbu');
  assert.ok(c.includes('else tiltTP((e.clientY - look.y) * 0.004)') && c.includes('else tiltTP(e.movementY * 0.0030)') && c.includes('else tiltTP(player.kvp * dt)'), 'mouse, seret, dan I/K memakai satu jalur tilt');
  assert.ok(c.includes('Math.max(0.22, Math.min(1, sisa / 0.4))') && c.includes('player.kTahan'), 'percepatan saat ditahan, melambat mendekati batas');
  assert.ok(c.includes('player.kvx + (tvx') || c.includes('(player.kvx || 0) + (tvx - (player.kvx || 0))'), 'percepatan/damping halus');
  assert.ok(!c.includes('player.kPitch') && c.includes('performance.now() < (player.balikT || 0)) && !talkSet.size') && c.includes('player.pitch += (0 - player.pitch) * Math.min(1, dt * 3.5)'), 'orang pertama: pitch bertahan saat diam; datar lagi hanya saat berjalan atau B');
  assert.ok(play.some((a) => a.id === 'KeyB' && a.def === 'KeyB' && a.label === 'Pusatkan kamera') && c.includes("if (e.code === 'KeyB') { player.balikT = performance.now() + 1500;"), 'tombol B = pusatkan kamera (aksi play, bisa diatur ulang; bebas bentrok)');
  assert.equal(TP.dipakaiEkstra('KeyB', {}), null, 'B tidak bentrok dengan aksi ekstra');
  const v = fs.readFileSync(new URL('../public/js/views.js', import.meta.url), 'utf8'); const kartu = v.slice(v.indexOf('id="phud"'), v.indexOf('</div></div>', v.indexOf('id="phud"')));
  assert.ok(kartu.includes('<kbd data-kx="lihat">J L I K</kbd>Lihat kiri / kanan / atas / bawah') && kartu.includes('<kbd data-kx="lompat">X</kbd>Lompat') && kartu.includes('<kbd data-kx="pusat">B</kbd>Pusatkan kamera'), 'kartu Petunjuk: baris lihat-sekitar, Lompat = X, B = pusatkan kamera');
  assert.ok(v.includes("lihat: ['KeyJ', 'KeyL', 'KeyI', 'KeyK']") && v.includes("['Lihat kiri / kanan'"), 'kartu mengikuti pemetaan; bantuan H memuat barisnya');
});

test('mode awal: tanpa panel terbuka otomatis; karakter menghadap kamera dengan seluruh badan terlihat; berakhir saat Owner bergerak', () => {
  const v = fs.readFileSync(new URL('../public/js/views.js', import.meta.url), 'utf8'), a = fs.readFileSync(new URL('../public/js/app.js', import.meta.url), 'utf8'), k = fs.readFileSync(new URL('../public/js/core.js', import.meta.url), 'utf8');
  assert.ok(k.includes("matchMedia('(max-width: 820px)').matches ? 'dashboard' : 'office'"), 'layar lebar mulai di Kantor 3D');
  assert.ok(a.includes("if (S.view === 'dashboard' && !query && desktop()) { S.view = 'office';"), "hash lama '#dashboard' tanpa tujuan = bawaan; dengan tujuan (?untuk=..) tetap membuka Obrolan");
  assert.ok(v.includes('this.obrolanBuka = !bawaan && id === \'dashboard\''), 'bawaan (kunjungan awal) = dock kapsul, bukan panel');
  assert.ok(!/office\.cinematicIntro\([^)]*bukaDock\(true\)/.test(v), 'sinematik tidak membuka panel');
  assert.ok(v.includes('this.playerUI(true); office.perkenalan?.();'), 'masuk mode karakter memicu perkenalan');
  assert.ok(c.includes('a.faceTo = player.yaw + Math.PI') && c.includes('player.perk = true'), 'karakter berbalik menghadap kamera');
  assert.ok(c.includes('dP = player.dist - 0.5 * kP') && c.includes('HEAD_K * (1 - kP) + 0.5 * kP'), 'bingkai perkenalan: lebih jauh, titik bidik ke tengah badan');
  assert.ok(c.includes('if (player.perk && (len > 0.15 || performance.now() - (player.lookT || 0) < 400 || talkSet.size)) player.perk = false;'), 'berakhir saat berjalan, geser mouse, atau bicara');
});

test('akar masalah panel/komposer saat awal: dock kapsul tidak merebut fokus; masuk mode karakter melepas fokus komposer; berkas statis divalidasi ulang', () => {
  const o = fs.readFileSync(new URL('../public/js/obrolan-view.js', import.meta.url), 'utf8'), v = fs.readFileSync(new URL('../public/js/views.js', import.meta.url), 'utf8'), s = fs.readFileSync(new URL('../server/index.js', import.meta.url), 'utf8');
  assert.ok(o.includes("if (root.closest('#lpage.lp-mini')) return; root.querySelector('#pmIn')?.focus("), 'fokus otomatis #pmIn dilewati bila panel masih berupa dock kapsul (lp-mini)');
  assert.ok(v.includes("ae.closest('.office-ov')) ae.blur();") && v.includes('office.perkenalan?.(); try { const ae = document.activeElement;'), 'masuk mode karakter: komposer dilepas dari fokus');
  assert.ok(!/localStorage\.(get|set)Item\('ui-(dock|obrolan)-?buka/.test(v), 'keadaan panel terbuka tidak disimpan/dipulihkan dari penyimpanan');
  assert.ok(s.includes("['.html', '.js', '.mjs', '.css', '.json', '.webmanifest'].includes(ext) ? 'no-cache'"), 'JS/CSS/HTML selalu divalidasi ulang (ETag): tidak perlu Ctrl+F5');
});
