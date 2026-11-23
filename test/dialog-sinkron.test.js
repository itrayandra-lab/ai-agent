// Kontrak dialog sinkron: gelembung agen = kalimat yang SEDANG diucapkan, di agen yang benar, tidak ditimpa celoteh umum, bertahan saat agen berpindah.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const baca = (p) => fs.readFileSync(new URL('../public/js/' + p, import.meta.url), 'utf8');
const o = baca('office3d.js'), t = baca('tts.js');

test('tts.js mengabarkan kalimat yang sedang diucapkan (mulai), akhir balasan (selesai), dan balasan tanpa suara', async () => {
  const { kabarUcap } = await import('../public/js/tts.js');
  const got = []; globalThis.window = new EventTarget(); window.addEventListener('raiverse:ucap', (e) => got.push(e.detail));
  kabarUcap('hendra', 'mulai', 'Halo Owner.'); kabarUcap('hendra', 'selesai'); kabarUcap('', 'tanpa-suara', 'teks');
  assert.deepEqual(got.map((x) => [x.agentId, x.fase, x.text]), [['hendra', 'mulai', 'Halo Owner.'], ['hendra', 'selesai', ''], ['', 'tanpa-suara', 'teks']]);
  delete globalThis.window;
  assert.ok(t.includes("it.agent") && t.includes("kabarUcap(it.agent, 'mulai', sen)"), 'suara bawaan peramban: tiap kalimat dikabarkan saat onstart');
  assert.ok(t.includes("kabarUcap(it.agent, 'mulai', parts[kk])"), 'suara server: tiap kalimat dikabarkan tepat saat bunyinya dijadwalkan mulai');
  assert.ok(t.includes("if (!it.ambient) kabarUcap"), 'celoteh latar (ambient) tidak dikabarkan sebagai dialog');
  assert.ok(t.includes("kabarUcap(id, ok ? 'antri' : 'tanpa-suara', teks)") && t.includes("return kabarUcap(id, 'tanpa-suara', teks)"), 'suara mati/gagal: subtitel tetap tampil');
});

test('say(): celoteh umum tidak menimpa dialog dan tidak tampil pada agen yang sedang diajak bicara', () => {
  const say = o.slice(o.indexOf('function say('), o.indexOf('// ───── navigation'));
  assert.ok(say.includes('if (!dialog && (talkSet.has(a.id) || performance.now() < (a.dialogUntil || 0))) return;'), 'sesi bicara atau kalimat dialog aktif: celoteh ditolak di sumbernya');
  assert.ok(say.includes('if (dialog === true) a.dialogUntil'), 'kalimat dialog menandai jendela dialog');
  assert.ok(o.indexOf('let talkSet = new Set();') < o.indexOf('function say('), 'talkSet dideklarasikan sebelum say (tanpa TDZ)');
});

test('subtitel mengikuti kalimat yang diucapkan, di agen yang benar, tanpa hilang saat agen berpindah atau target pindah', () => {
  const l = o.slice(o.indexOf('// ───── dialog sinkron'), o.indexOf('function listen('));
  assert.ok(l.includes("addEventListener('raiverse:ucap'") && l.includes("d.fase === 'mulai'") && l.includes('dlgTampil(a, d.text, ms)'), 'kalimat yang SEDANG diucapkan menjadi gelembung (bukan teks lain)');
  assert.ok(l.includes("avatars.get(id) || (talkSet.size ? avatars.get([...talkSet][0]) : null)"), 'pembicara tanpa nama jatuh ke peserta sesi, bukan agen acak');
  assert.ok(l.includes('say(a, kalimat, ms, true, true)'), 'gelembung dialog memakai jalur dialog (tidak bisa ditimpa)');
  assert.ok(l.includes("d.fase === 'selesai'") && l.includes('Math.min(a.bubbleUntil'), 'akhir ucapan: gelembung ditahan sebentar lalu hilang');
  assert.ok(l.includes('dlgFallback(a, d.text)'), 'tanpa suara: subtitel berurutan menurut panjang kalimat');
  const c = o.slice(o.indexOf('function converse('), o.indexOf('function endConverse'));
  assert.ok(c.includes('a.dialogUntil = Math.max(a.dialogUntil, x)') && c.includes('a.bubbleUntil = Math.max(a.bubbleUntil || 0, x)'), 'agen berpindah (teleport) di tengah ucapan: gelembung dan jendela dialog diperpanjang');
  assert.ok(o.includes("(y[1].dialogUntil > now) - (x[1].dialogUntil > now)"), 'gelembung dialog diprioritaskan saat jumlah gelembung dibatasi');
  assert.ok(o.includes("say(a, dots[k++ % dots.length], 700, false, 'pikir')") && o.includes('a.sentUntil'), 'titik berpikir tidak menimpa kalimat yang sedang diucapkan');
});
