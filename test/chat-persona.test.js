// Persona sesuai agen yang dituju, dan satu balasan = satu jawaban (tanpa versi ganda/bertumpuk, tanpa nama rekan).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ray-chat-persona-'));
process.env.GROQ_API_KEY = ''; process.env.ANTHROPIC_API_KEY = '';
const store = await import('../server/penyimpanan/store.js');
const ce = await import('../server/chat-engine.js');
store.load();

const HENDRA = { id: 'hendra', name: 'Hendra', title: 'CFO' };
const SEMUA = ['Hendra', 'Fina', 'Dewi', 'Aldi'];
const baca = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('balasan ganda: paragraf dan kalimat yang diulang dibuang, tinggal satu jawaban', () => {
  const asli = 'Kepala manager belum saya ketahui secara pasti dari data yang ada.\n\nKepala manager belum saya ketahui secara pasti dari data yang ada.\n\nSaya bisa bantu cek struktur divisinya kalau kamu mau.\n\nKepala manager belum saya ketahui secara pasti dari data yang ada.';
  const hasil = ce.bersihkanBalasan(asli, HENDRA, SEMUA);
  assert.equal((hasil.match(/Kepala manager belum saya ketahui/g) || []).length, 1, 'kalimat yang sama tidak muncul dua kali');
  assert.match(hasil, /struktur divisinya/);
  assert.equal(ce.bersihkanBalasan('Halo. Halo yang sama sekali tidak sama ya. Halo yang sama sekali tidak sama ya.', HENDRA, SEMUA).split('Halo yang sama').length - 1, 1);
});

test('persona: awalan nama sendiri dibuang; giliran orang lain yang ditulis model dipotong; nama sendiri tidak ikut terpotong', () => {
  assert.equal(ce.bersihkanBalasan('Hendra (CFO): Cashflow bulan ini sehat.', HENDRA, SEMUA), 'Cashflow bulan ini sehat.');
  const campur = 'Cashflow bulan ini sehat.\n\nFina (Analis Keuangan): Saya Fina, analis keuangan. Biar saya jelaskan.';
  assert.equal(ce.bersihkanBalasan(campur, HENDRA, SEMUA), 'Cashflow bulan ini sehat.', 'jawaban atas nama Fina tidak ikut ke balasan Hendra');
  assert.equal(ce.bersihkanBalasan('Jawabanku singkat saja.', HENDRA, SEMUA), 'Jawabanku singkat saja.');
  assert.equal(ce.bersihkanBalasan('', HENDRA, SEMUA), '');
});

test('akar di mesin: identitas tegas per agen, transkrip dari sudut pandang pembicara, hasil dibersihkan, hanya satu peserta lama yang melanjutkan', () => {
  const c = baca('server/chat-engine.js');
  assert.match(c, /Identitasmu hanya \$\{e\.name\} \(\$\{e\.title\}\)/, 'instruksi identitas tegas');
  assert.match(c, /`Kamu \(\$\{e\.name\}\)`/); assert.match(c, /`Rekan \$\{m\.speaker\.nama\}`/, 'ucapan rekan diberi label "Rekan" agar tidak ditiru');
  assert.match(c, /out\.balasan = bersihkanBalasan\(out\.balasan, e,/, 'semua balasan agen lewat pembersih');
  assert.match(c, /agents: conv\.agents\.slice\(-1\), meeting: false, sticky: true/, 'tanpa target baru, hanya yang terakhir diajak yang melanjutkan');
});

test('T-18: koordinator bernama Aray di seed dan di data lama ("Aria" dirapikan saat muat); id lama tetap', async () => {
  const { ROSTER } = await import('../server/organisasi/roster.js');
  const { normalizeOrg } = await import('../server/organisasi/org-rules.js');
  const seed = ROSTER.find((r) => r.id === 'aria'); assert.equal(seed.name, 'Aray', 'seed memakai Aray, id aria tetap');
  const db = { employees: [{ id: 'aria', name: 'Aria', isMaster: true, type: 'ai' }, { id: 'x', name: 'Aria', type: 'ai' }], divisions: [] };
  try { normalizeOrg(db); } catch { /* aturan struktur lain boleh menolak data tiruan; yang diuji hanya nama */ }
  assert.equal(db.employees[0].name, 'Aray', 'master "Aria" menjadi Aray'); assert.equal(db.employees[1].name, 'Aria', 'bukan master: tidak disentuh');
  const live = store.get().employees.find((e) => e.isMaster); assert.equal(live.name, 'Aray', 'ruang kerja baru memakai Aray');
});
