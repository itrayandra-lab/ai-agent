// CHAT ENGINE: satu mesin obrolan untuk web, Kantor 3D, Telegram, dan Discord (semuanya lewat turn()).
// Obrolan mengalir seperti ChatGPT (streaming SSE), dengan saran lanjutan dan pilihan ganda di akhir balasan; riwayat bertahan;
// tujuan percakapan auto | agen | tim; routing otomatis ke orang yang tepat (pembicara = orang yang menjawab; asisten utama tidak tampil sebagai pendamping);
// gaya NotebookLM: sumber + kutipan terperiksa + dokumen jadi; pekerjaan hanya lewat kalimat konfirmasi (pagar di server/pemandu.js).
// Rancangan: docs/CHAT-ENGINE.md.
import * as store from './penyimpanan/store.js';
import * as brain from './pengetahuan/brain.js';
import * as engine from './engine.js';
import * as pemandu from './pemandu.js';
import * as chat from './pemandu-chat.js';
import * as router from './chat-router.js';
import { PERSONA_ARAY } from './otak/perilaku-obrolan.js';
import * as src from './chat-sources.js';
import * as stafMod from './chat-staf.js';
import { pilihRuang, tataTempat, RUANG_RAPAT } from './ruang-rapat.js';

const db = () => store.get();
const C = () => (db().chat ||= { convs: {} });
const clip = (s, n) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const emp = (id) => db().employees.find((e) => e.id === id);
const divName = (e) => db().divisions.find((d) => d.id === e?.divisionId)?.name || '';
/** pembicara; `utama` = asisten utama (UI menampilkannya tanpa nama, bukan sebagai pendamping) */
export const speakerOf = (e) => (e ? { id: e.id, nama: e.name, peran: e.title, divisi: divName(e), utama: !!(e.isPA || e.isMaster) } : null);
const pa = (userId) => pemandu.paOf(userId);
/** orang yang sedang difokus di Kantor 3D (dikirim klien sebagai args.fokus); hanya pembantu AI biasa, bukan asisten utama */
const fokusOf = (id) => { const e = id ? emp(String(id)) : null; return e && e.type === 'ai' && !e.isPA && !e.isMaster && e.status !== 'offline' ? e : null; };
const o = (id, label, recommended) => ({ id, label, ...(recommended ? { recommended: true } : {}) });
const world = () => ({ employees: db().employees, divisions: db().divisions });

// ───────────────────────── riwayat percakapan ─────────────────────────
const MAX_MSGS = 300;
function getConv(userId, id, source = 'web') {
  const ok = /^[\w-]{6,48}$/.test(id || '');
  const cid = ok ? id : store.uid('c');
  const all = C().convs;
  let c = all[cid];
  if (c && c.userId !== userId) throw Object.assign(new Error('Percakapan tidak ditemukan'), { code: 404 });
  if (!c) {
    c = all[cid] = { id: cid, userId, title: 'Percakapan baru', titleAuto: true, goal: 'auto', agents: [], source, status: 'aktif', createdAt: Date.now(), updatedAt: Date.now(), msgs: [], sugg: [], pending: null, sources: [], docs: [], docMode: null };
    const keys = Object.keys(all).filter((k) => all[k].userId === userId);
    if (keys.length > 200) for (const old of keys.sort((a, b) => all[a].updatedAt - all[b].updatedAt).slice(0, keys.length - 200)) delete all[old];
  }
  c.sources ||= []; c.docs ||= [];
  return c;
}
const find = (userId, id) => { const c = C().convs[id]; if (!c || c.userId !== userId) throw Object.assign(new Error('Percakapan tidak ditemukan'), { code: 404 }); c.sources ||= []; c.docs ||= []; return c; };
const POLITE = /^(?:tolong|coba|bisa|bisakah|mohon|dong|hai|halo|hi|hey|eh|oke|ok)\b[\s,.!]*/i;
export function titleFrom(text) {
  let t = String(text).trim(); for (let i = 0; i < 3; i++) t = t.replace(POLITE, '');
  t = t.split(/[.!?\n]/)[0].trim();
  return t.length >= 6 ? t.charAt(0).toUpperCase() + clip(t, 48).slice(1) : '';
}
function addMsg(conv, m) {
  const msg = { id: store.uid('m'), t: Date.now(), ...m };
  conv.msgs.push(msg); if (conv.msgs.length > MAX_MSGS) conv.msgs.splice(0, conv.msgs.length - MAX_MSGS);
  conv.updatedAt = msg.t;
  if (m.role === 'user' && conv.titleAuto && conv.title === 'Percakapan baru' && !chat.SAPAAN.test(m.text) && !chat.TERIMA.test(m.text)) { const t = titleFrom(m.text); if (t) conv.title = t; }
  return msg;
}
const view = (c) => ({
  id: c.id, judul: c.title, ...(c.kontak ? { kontak: c.kontak } : {}), tujuan: c.goal, status: c.status, sumber: c.source, waktu: c.updatedAt, dibuat: c.createdAt,
  peserta: c.agents.map((id) => speakerOf(emp(id))).filter(Boolean), terakhir: clip(c.msgs.at(-1)?.text, 90), jumlahSumber: (c.sources || []).length,
});
export function list(userId, { q = '', status = 'aktif' } = {}) {
  const needle = router.norm(q);
  return Object.values(C().convs).filter((c) => c.userId === userId && !c.kontak && (status === 'semua' || c.status === status)   // percakapan khusus kontak hidup di halaman Pesan
    && (!needle || router.norm(c.title).includes(needle) || c.msgs.some((m) => router.norm(m.text).includes(needle))))
    .sort((a, b) => b.updatedAt - a.updatedAt).map(view);
}

// ───────────────────────── membicarakan sebagai orang tertentu ─────────────────────────
const personaOf = (e) => e.isMaster ? PERSONA_ARAY(e.name) : `Kamu ${e.name},${e.title} di divisi ${divName(e)}. ${clip(e.persona || e.about || '', 260)} Keahlianmu: ${(e.skills || []).slice(0, 5).join(', ') || 'umum'}. Jawab sebagai ${e.name} dari sudut pandang perananmu; jangan mengaku sebagai orang lain. Bila ditanya soal dirimu (bisa apa, ahli apa, siapa), jawab dari peran dan keahlian di atas saja, natural dan singkat. Kamu tidak bisa membuat pekerjaan sendiri: bila pengguna butuh hasil jadi, katakan bahwa asisten utama bisa menjadikannya pekerjaan setelah pengguna setuju (isi kerja: true).`;
const paPersona = (e) => `${PERSONA_ARAY(e.name)} Kamu juga moderator saat beberapa orang berdiskusi.`;
const transcript = (conv, text, instruct = '', e = null) => {
  const pelabel = (m) => (m.role === 'user' ? 'Pengguna' : e && m.speaker?.id === e.id ? `Kamu (${e.name})` : m.speaker?.utama || !m.speaker?.nama ? 'Asisten' : `Rekan ${m.speaker.nama}`);
  const lines = conv.msgs.slice(-10).map((m) => `${pelabel(m)}: ${clip(m.text, 400)}`);
  return `${lines.length ? `Percakapan sejauh ini:\n${lines.join('\n')}\n\n` : ''}Pesan terbaru dari pengguna: ${text}${instruct ? `\n\n${instruct}` : ''}`;
};
const DOC_WORDS = [[/\bnotulen(si)?\b/i, 'notulensi'], [/\b(ringkasan|rangkuman)\b/i, 'ringkasan'], [/panduan belajar|study guide/i, 'panduan'], [/\bfaq\b|tanya jawab/i, 'faq'], [/\bbriefing\b/i, 'briefing'], [/\brencana\b/i, 'rencana'], [/\bemail\b|\bsurel\b/i, 'email'], [/\btabel\b/i, 'tabel']];
const docTypeFrom = (t) => DOC_WORDS.find(([re]) => re.test(t))?.[1] || null;
const srcBlock = (conv, text) => src.block(conv.sources, text);
/** kompaksi otomatis: percakapan panjang diringkas (bagian lama saja) supaya konteks tetap muat dan murah; 10 pesan terakhir tetap utuh */
const AMBANG_RINGKAS = 24, SISA_UTUH = 10;
async function compact(conv) {
  const batas = conv.msgs.length - SISA_UTUH;
  if (conv.msgs.length < AMBANG_RINGKAS || batas - (conv.ringkasUntil || 0) < 8) return;
  const baris = conv.msgs.slice(conv.ringkasUntil || 0, batas).map((m) => `${m.role === 'user' ? 'Pengguna' : m.speaker?.nama || 'Asisten'}: ${clip(m.text, 500)}`);
  try { conv.ringkasan = await chat.ringkasPercakapan({ lama: conv.ringkasan || '', baris }); conv.ringkasUntil = batas; pemandu.setRingkasan(conv.userId, conv.id, conv.ringkasan); store.save(); }
  catch (err) { console.warn('[obrolan] kompaksi gagal:', err.message); }
}
const esc = (x) => String(x).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** satu balasan = satu jawaban dari satu orang: buang awalan nama pembicara, potong giliran orang lain yang ditulis model sendiri, hapus paragraf dan kalimat yang diulang */
export function bersihkanBalasan(teks, e, semuaNama = []) {
  let t = String(teks ?? '').trim(); if (!t) return t;
  const depan = String(e?.name || '').split(' ')[0];
  const sendiri = [e?.name, depan].filter(Boolean).map(esc);
  if (sendiri.length) t = t.replace(new RegExp(`^(?:${sendiri.join('|')})(?:\\s*\\([^)]*\\))?\\s*:\\s*`, 'i'), '');
  const lain = [...new Set(semuaNama.map((n) => String(n || '').split(' ')[0]).filter((n) => n.length > 2 && n.toLowerCase() !== depan.toLowerCase()))].map(esc);
  if (lain.length) { const m = new RegExp(`\\n+\\s*(?:${lain.join('|')})(?:\\s*\\([^)]*\\))?\\s*:`, 'i').exec(t); if (m) t = t.slice(0, m.index).trim(); }
  const kunci = (x) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const parSeen = new Set(), kalSeen = new Set(), hasil = [];
  for (const p of t.split(/\n{2,}/)) {
    const kp = kunci(p); if (!kp || parSeen.has(kp)) continue; parSeen.add(kp);
    const kal = p.split(/(?<=[.!?])\s+/).filter((k) => { const kk = kunci(k); if (kk.length > 25 && kalSeen.has(kk)) return false; kalSeen.add(kk); return true; });
    if (kal.length) hasil.push(kal.join(' '));
  }
  return hasil.join('\n\n').trim();
}
/** pertanyaan tentang diri orang yang diajak bicara ("kamu ahli apa", "kmu bisa apa", "siapa kamu", termasuk salah ketik) */
export const TANYA_DIRI = /\b(siapa (kamu|kmu|anda)|(kamu|kmu|km|anda)\s+(?!lagi\b|sedang\b)\w{2,9}\s+apa|bisa apa|ahli apa|spesialis|keahlian|bidangmu|tugasmu|pengalaman(mu)?|perkenal|jam (berapa )?(kerja|mulai)|mulai kerja|umurmu|usiamu|sudah berapa lama|berapa (klien|proyek)|lama (kerja|bekerja))/i;
const profilDiriOf = (e) => (e && !e.isMaster ? `${e.title}${(e.skills || []).length ? `; keahlian: ${e.skills.slice(0, 5).join(', ')}` : ''}` : '');
async function speak(conv, e, text, userId, instruct = '', { persona, hooks = {} } = {}) {
  await compact(conv);
  const diri = TANYA_DIRI.test(text);
  if (diri) instruct = `${instruct ? instruct + ' ' : ''}Pengguna bertanya tentang dirimu (kata yang tampak salah ketik tafsirkan paling masuk akal, misalnya "algi" = "ahli"). Jawab langsung dalam 2 sampai 3 kalimat natural: perkenalkan perananmu dan keahlian dari profilmu saja (${profilDiriOf(e) || 'peranmu'}). Jangan bertanya balik tentang kata yang tidak jelas, jangan memberi menu, dan jangan menyebut pengalaman, lama bekerja, jam kerja, atau angka yang tidak ada di profil. Bila yang ditanyakan (jam kerja, pengalaman, umur, jumlah klien) tidak ada di profilmu, katakan terus terang profilmu belum memuatnya lalu sebut apa yang bisa kamu bantu.`;
  if (e && !e.isMaster && !e.isPA) instruct = `${instruct ? instruct + ' ' : ''}Identitasmu hanya ${e.name} (${e.title}). Jangan memakai nama atau peran orang lain, jangan menulis jawaban atas nama rekan, dan jawab SATU kali tanpa mengulang kalimat.`;
  const out = await chat.reply({ history: [{ role: 'user', content: transcript(conv, text, instruct, e) }], profile: pemandu.profileText(userId), profilDiri: diri ? profilDiriOf(e) : '', text, persona: persona || personaOf(e), sources: srcBlock(conv, text), summary: conv.ringkasan || '', onDelta: hooks.onDelta, onTool: hooks.onTool });
  if (out && typeof out.balasan === 'string') { out.balasan = bersihkanBalasan(out.balasan, e, db().employees.filter((x) => x.type === 'ai').map((x) => x.name)) || out.balasan; out.balasan = chat.keOrangPertama(out.balasan, text); }
  return out;
}
function saveSugg(conv, labels) { conv.sugg = labels.slice(0, 4); return conv.sugg.map((l, i) => o(`ces:${i}`, l)); }
const item = (e, say, extra = {}) => ({ speaker: speakerOf(e), say, ...extra });
const aksiFor = (conv, thread) => (conv.sources.length || thread.some((m) => m.say.length > 350) ? src.GEN_ACTIONS : []);
const verified = (conv, cites) => src.verify(conv.sources, cites || []);
function respond(conv, thread, extra = {}) {
  const last = thread.at(-1);
  const named = (m) => m.speaker && !m.speaker.utama;
  const multi = thread.length > 1 || named(last);
  const say = thread.length > 1 ? thread.map((m) => (named(m) ? `${m.speaker.nama} (${m.speaker.peran}): ${m.say}` : m.say)).join('\n\n') : last.say;
  const kutipan = verified(conv, thread.flatMap((m) => m.kutipan || []));
  return {
    sessionId: conv.id, convId: conv.id, judul: conv.title, kind: 'chat', say, speaker: last.speaker, thread: thread.map((m) => ({ speaker: m.speaker, say: m.say, ...(m.tools?.length ? { tools: m.tools } : {}) })),
    options: last.options || [], delegate: false, freeText: true, undo: false, step: { now: 1, of: 4 }, quota: pemandu.quota(),
    dilibatkan: [...new Set(thread.map((m) => m.speaker?.id).filter((id) => id && !emp(id)?.isPA && !emp(id)?.isMaster))],
    disarankan: recommended(conv.userId, conv.id).map((p) => p.id), aksi: aksiFor(conv, thread), jumlahSumber: conv.sources.length,
    ...(kutipan.length ? { kutipan } : {}), ...(last.pilihanGanda ? { pilihanGanda: true } : {}),
    ...(thread.some((m) => m.tools?.length) ? { tools: thread.flatMap((m) => m.tools || []) } : {}), ...extra, multi,
  };
}
function log(conv, thread) { for (const m of thread) { addMsg(conv, { role: 'agent', speaker: m.speaker, text: m.say, kind: 'chat' }); pemandu.remember(conv.userId, conv.id, 'assistant', `${m.speaker && !m.speaker.utama ? m.speaker.nama + ': ' : ''}${m.say}`); } store.save(); }
const names = (ids) => ids.map((id) => emp(id)).filter(Boolean).map((e) => `${e.name} (${divName(e) || e.title})`);
const join = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} dan ${a.at(-1)}`);

// ───────────────────────── satu giliran ─────────────────────────
const offlineSay = (who) => `Otak AI-ku sedang belum tersambung, jadi aku belum bisa menghadirkan ${who} berbicara sekarang. Kalau mau, aku bisa menjadikannya pekerjaan setelah kamu setuju.`;

/** konteks aliran: emit(peristiwa) bila klien meminta streaming */
const mkHooks = (ctx, e) => {
  let started = false;
  const mulai = () => { if (!started && ctx.emit) { started = true; ctx.emit({ jenis: 'mulai', speaker: speakerOf(e) }); } };
  return { onDelta: ctx.emit ? (d) => { mulai(); ctx.emit({ jenis: 'delta', speaker: speakerOf(e), teks: d }); } : null, onTool: ctx.emit ? (t) => ctx.emit({ jenis: 'alat', alat: t }) : null, mulai };
};

/** pesan asisten utama sendiri (tanpa model tambahan): konfirmasi, penjelasan, pertanyaan pilihan */
function soraSays(conv, text, options = [], extra = {}) {
  const thread = [item(pa(conv.userId), text, { options })];
  log(conv, thread);
  return respond(conv, thread, extra);
}

async function involve(conv, args, ctx, text, plan) {
  const { userId } = args; const p = pa(userId);
  pemandu.remember(userId, conv.id, 'user', text);
  // penugasan balik otomatis: yang sedang tidak aktif diganti rekan sedivisi
  const ids = []; const notes = [...(plan.notes || [])];
  for (const id of plan.agents) {
    const e = emp(id); if (!e) continue;
    if (e.status === 'offline') {
      const alt = db().employees.find((x) => x.type === 'ai' && x.divisionId === e.divisionId && x.id !== e.id && x.status !== 'offline' && !x.isPA && !x.isMaster && !plan.agents.includes(x.id));
      if (alt) { ids.push(alt.id); notes.push(`${e.name} sedang tidak aktif, jadi aku minta ${alt.name}.`); }
      continue;
    }
    ids.push(id);
  }
  if (!ids.length) return finishInner(conv, args, ctx, text);
  conv.agents = [...new Set([...conv.agents, ...ids])].slice(-4);
  if (!chat.live()) return soraSays(conv, `${notes.join(' ')} ${offlineSay(join(names(ids)))}`.trim());
  const thread = [];
  if (plan.delegasi) {   // aray memilihkan orang berdasarkan topik: satu kalimat singkat, lalu orangnya menjawab dengan nama dan perannya sendiri
    const br = item(p, `Saya minta ${join(ids.map((x) => String(emp(x)?.name || x).split(' ')[0]))}.`); thread.push(br);
    if (ctx.emit) { const h0 = mkHooks(ctx, p); h0.mulai(); ctx.emit({ jenis: 'delta', speaker: speakerOf(p), teks: br.say }); }
  }
  const prior = [];
  const rapat = plan.meeting && ids.length >= 2;
  for (const id of ids) {
    const e = emp(id); const hooks = mkHooks(ctx, e);
    try {
      const out = await speak(conv, e, text, userId, rapat ? `Ini rapat singkat. Beri pendapat singkat (2 sampai 3 kalimat) dari sudut pandang perananmu.${prior.length ? ` Pendapat sebelumnya:\n${prior.join('\n')}` : ''}` : prior.length ? `Rekan yang sudah menjawab:\n${prior.join('\n')}\nTambahkan hanya bila ada hal baru dari perananmu.` : '', { hooks });
      hooks.mulai();
      thread.push(item(e, out.balasan, { tools: out.tools, kerja: out.kerja, saran: out.saran, kutipan: out.kutipan, pilihanGanda: out.pilihan }));
      prior.push(`${e.name}: ${clip(out.balasan, 300)}`);
    } catch (err) {
      console.warn('[chat] orang itu gagal menjawab, dialihkan ke asisten utama:', err.message);
      const h2 = mkHooks(ctx, p);
      try { const o2 = await speak(conv, p, text, userId, `${e.name} sedang tidak bisa menjawab; jawab sebisamu dan katakan itu singkat di awal.`, { persona: paPersona(p), hooks: h2 }); h2.mulai(); thread.push(item(p, o2.balasan, { tools: o2.tools, saran: o2.saran, kutipan: o2.kutipan, pilihanGanda: o2.pilihan })); } catch { thread.push(item(p, `${e.name} sedang tidak bisa menjawab. Coba lagi sebentar ya.`)); }
    }
  }
  if (rapat && prior.length >= 2) {   // moderator merangkum keputusan dan tindak lanjut
    const h3 = mkHooks(ctx, p);
    try {
      const sum = await speak(conv, p, text, userId, `Sebagai moderator, rangkum rapat singkat ini dalam 3 sampai 5 kalimat: keputusan yang tampak dan tindak lanjutnya. Pendapat:\n${prior.join('\n')}`, { persona: paPersona(p), hooks: { ...h3, onDelta: null } });
      const say = `**Ringkasan rapat**\n${sum.balasan}`;
      if (ctx.emit) { h3.mulai(); ctx.emit({ jenis: 'delta', speaker: speakerOf(p), teks: say }); }
      thread.push(item(p, say, { options: saveSugg(conv, ['Buat notulensi', 'Buatkan rencana tindak lanjut']) }));
    } catch { /* tanpa ringkasan bila model gagal */ }
  } else { const last = thread.at(-1); last.options = saveSugg(conv, last.saran || []); }
  // pagar: orang lain tidak membuat pekerjaan; bila ada yang menandai butuh hasil jadi, asisten utama mengusulkan lewat kalimat konfirmasi
  const needsWork = thread.some((m) => m.kerja) && !chat.isQuestion(text) && chat.niat(text) === 'kerja';   // model hanya boleh menandai; wizard terbuka hanya bila pemilik memerintahkan kerja
  log(conv, thread);
  const r = respond(conv, thread, notes.length ? { notes } : {});
  if (needsWork) {
    const confirm = await pemandu.proposeFor(userId, conv.id, text);
    if (confirm) { addMsg(conv, { role: 'agent', speaker: speakerOf(p), text: confirm.say, kind: 'confirm' }); return { ...confirm, speaker: speakerOf(p), convId: conv.id, thread: r.thread, preface: r.say }; }
  }
  return r;
}

/** jawaban asisten utama lewat mesin kerja (obrolan, usulan kerja, konfirmasi) */
async function finishInner(conv, args, ctx, text) {
  const hooks = mkHooks(ctx, pa(args.userId));
  const resp = await pemandu.innerTurn({ ...args, sessionId: conv.id, ...(text ? { input: text } : {}), onDelta: hooks.onDelta, onTool: hooks.onTool, sources: text ? srcBlock(conv, text) : '' });
  if (resp.kind !== 'chat' && resp.say) hooks.mulai();   // jenis lain (konfirmasi, kemajuan) tidak mengalir; isinya tiba lewat peristiwa "selesai"
  return decorate(conv, args, resp);
}
function decorate(conv, args, resp) {
  const p = pa(args.userId);
  const out = { ...resp, sessionId: conv.id, convId: conv.id, judul: conv.title, speaker: speakerOf(p) };
  if (resp.kutipanMentah) { const k = verified(conv, resp.kutipanMentah); delete out.kutipanMentah; if (k.length) out.kutipan = k; }
  if (out.kind === 'chat') { out.aksi = aksiFor(conv, [{ say: out.say || '' }]); out.jumlahSumber = conv.sources.length; }
  const polling = args.choiceId === 'poll' && resp.kind === 'progress';
  if (!polling && resp.say) { addMsg(conv, { role: 'agent', speaker: out.speaker, text: resp.say, kind: resp.kind }); store.save(); }
  return out;
}

/** kendali percakapan dengan bahasa biasa: "cukup Sora saja", "ajak yang paham pajak" */
async function control(conv, args, text) {
  const t = router.norm(text);
  if (/\b(cukup (?:sora|aray|aku|kita) saja|(?:sora|aray) saja|tanpa (?:tim|agen|yang lain)|lepas semua|berdua saja)\b/.test(t) || /^cukup (?:sora|aray|kamu)\b/.test(t)) {
    conv.agents = []; conv.goal = 'auto';
    return soraSays(conv, 'Baik, kita ngobrol berdua saja.');
  }
  if (/\b(ajak|libatkan|tambahkan|undang|panggil)\b/.test(t) && !router.MEETING_RE.test(t) && !chat.wantsWork(text)) {
    const plan = router.route(text, world());
    if (plan.kind === 'agents' && plan.agents.length) {
      conv.agents = [...new Set([...conv.agents, ...plan.agents])].slice(-4);
      return soraSays(conv, `Siap, aku ajak ${join(names(plan.agents))} ke percakapan ini. Silakan lanjut bertanya.`);
    }
    if (plan.kind === 'ambiguous') return ask(conv, text, plan);
  }
  return null;
}
function ask(conv, text, plan) {
  conv.pending = { text, agents: plan.agents, meeting: plan.meeting };
  const opts = [...plan.options.slice(0, 3).map((x) => o(`pilih:${x.id}`, x.label)), o('pilih:aray', 'aray saja')].slice(0, 4);
  return soraSays(conv, 'Maksudmu yang mana?', opts, { pilihanGanda: true });
}
async function resolvePending(conv, args, ctx, pick) {
  const pend = conv.pending; conv.pending = null;
  if (!pend || pick === 'sora' || pick === 'aray') { conv.agents = pick === 'sora' || pick === 'aray' ? [] : conv.agents; return pend ? finishInner(conv, args, ctx, pend.text) : soraSays(conv, 'Baik.'); }
  if (!emp(pick)) return soraSays(conv, 'Orang itu tidak ditemukan. Coba sebut lagi dengan kata lain.');
  return involve(conv, args, ctx, pend.text, { kind: 'agents', agents: [...new Set([...(pend.agents || []), pick])], meeting: pend.meeting });
}

// ───────────────────────── dokumen jadi ─────────────────────────
function material(conv) {
  const s = src.block(conv.sources, conv.msgs.filter((m) => m.role === 'user').slice(-3).map((m) => m.text).join(' '), 20000);
  const talk = conv.msgs.slice(-12).map((m) => `${m.role === 'user' ? 'Pengguna' : m.speaker?.nama || 'Asisten'}: ${clip(m.text, 600)}`).join('\n');
  return `${s ? `SUMBER:\n${s}\n\n` : ''}PERCAKAPAN:\n${talk}`;
}
/** disimpan ke Hasil Saya sebagai pekerjaan selesai (tombol aksi yang ditekan pengguna sendiri adalah konfirmasinya) */
function saveResult(userId, doc) {
  const p = pa(userId);
  const t = engine.createTask({ title: doc.judul, description: 'Dibuat dari obrolan.', assigneeId: p.id, createdBy: userId, kind: 'task', priority: 'low' });
  Object.assign(t, { status: 'done', output: doc.isi, summary: clip(doc.isi, 300), completedAt: Date.now(), updatedAt: Date.now(), generated: true });
  store.upsert('tasks', t);
  return t.id;
}
const docView = (d) => ({ id: d.id, judul: d.judul, jenis: d.jenis, isi: d.isi, versi: d.versi, tersimpanDiCatatan: !!d.noteId });
async function generate(conv, args, ctx, type, instruksi = '') {
  const meta = src.DOC_TYPES[type]; const p = pa(args.userId);
  if (!meta) return soraSays(conv, 'Jenis dokumen itu belum ada.');
  if (!chat.live()) return soraSays(conv, `Otak AI-ku sedang belum tersambung, jadi aku belum bisa membuat ${meta.label.toLowerCase()} sekarang.`);
  if (conv.msgs.length < 2 && !conv.sources.length) return soraSays(conv, 'Ceritakan dulu bahannya atau tambahkan sumber, lalu aku buatkan.');
  const hooks = mkHooks(ctx, p);
  const isi = await chat.writeDoc({ system: src.docSystem(p.name), prompt: src.docPrompt(type, material(conv), instruksi), onDelta: hooks.onDelta });
  hooks.mulai?.();
  const doc = { id: store.uid('d'), judul: `${meta.label}: ${conv.title === 'Percakapan baru' ? 'dari obrolan' : conv.title}`, jenis: type, isi, versi: 1, noteId: null, t: Date.now() };
  doc.taskId = saveResult(args.userId, doc);
  conv.docs.push(doc); if (conv.docs.length > src.LIMIT.doc) conv.docs.shift();
  conv.docMode = doc.id;
  return docResponse(conv, doc, `Ini ${meta.label.toLowerCase()}-nya. Sudah masuk Hasil Saya. Mau diubah atau disimpan ke Catatan?`);
}
function docResponse(conv, doc, say) {
  const p = pa(conv.userId);
  const options = [o(`doc:simpan:${doc.id}`, 'Simpan ke Catatan', true), ...(doc.jenis === 'notulensi' ? [o(`doc:tugas:${doc.id}`, 'Jadikan tugas')] : []), ...saveSugg(conv, ['Buat lebih singkat', 'Tambah contoh', 'Ubah jadi tabel']).slice(0, 3)];
  const thread = [item(p, say, { options })];
  addMsg(conv, { role: 'agent', speaker: speakerOf(p), text: say, kind: 'dokumen', dokumenId: doc.id });
  store.save();
  return respond(conv, thread, { dokumen: docView(doc), aksi: [] });
}
async function reviseDoc(conv, args, ctx, doc, instruksi) {
  const p = pa(args.userId); const hooks = mkHooks(ctx, p);
  doc.isi = await chat.writeDoc({ system: src.docSystem(p.name), prompt: src.revisePrompt(doc.isi, instruksi), onDelta: hooks.onDelta });
  hooks.mulai?.();
  doc.versi += 1; doc.t = Date.now();
  const t = db().tasks.find((x) => x.id === doc.taskId); if (t) { Object.assign(t, { output: doc.isi, summary: clip(doc.isi, 300), updatedAt: Date.now() }); store.upsert('tasks', t); }
  return docResponse(conv, doc, `Sudah kuubah (versi ${doc.versi}). Mau diubah lagi atau disimpan?`);
}
/**
 * LAPORAN agen -> aray -> pemilik. Tidak ada data ganda: kartu laporan diturunkan dari pekerjaan yang selesai di ruang kerja (db().tasks);
 * hanya tanda "sudah dibaca" yang disimpan (db().chat.laporanDibaca[userId]). Pekerjaan hasil pecahan aray (punya sub-tugas) dilaporkan aray dengan daftar
 * agen sumber yang bisa ditelusuri; pekerjaan satu orang dilaporkan orang itu lewat aray. Saat pemilik bicara langsung dengan agen, agen menjawab langsung (bukan lewat laporan).
 */
export function laporan(userId, { batas = 20 } = {}) {
  const aray = pa(userId); const dibaca = new Set((C().laporanDibaca ||= {})[userId] || []);
  const selesai = db().tasks.filter((t) => t.status === 'done' && !t.parentId && t.kind !== 'chat' && !t.generated && (t.summary || t.output))
    .sort((a, b) => (b.completedAt || b.updatedAt || 0) - (a.completedAt || a.updatedAt || 0)).slice(0, batas);
  const kartu = selesai.map((t) => {
    const anak = db().tasks.filter((x) => (x.rootId === t.id || x.parentId === t.id) && x.id !== t.id && x.status === 'done');
    const sumber = [...new Map(anak.map((x) => emp(x.assigneeId)).filter((e) => e && e.type === 'ai' && !e.isPA && !e.isMaster).map((e) => [e.id, speakerOf(e)])).values()];
    const pemilik = emp(t.assigneeId); const langsung = pemilik && !pemilik.isPA && !pemilik.isMaster;
    return { id: t.id, judul: clip(t.title, 90), ringkas: clip(t.summary || t.output, 220), dari: speakerOf(langsung ? pemilik : aray), lewat: speakerOf(aray), sumberAgen: langsung ? [speakerOf(pemilik)] : sumber, waktu: t.completedAt || t.updatedAt || t.createdAt || 0, tugasId: t.id, dibaca: dibaca.has(t.id) };
  });
  return { lewat: speakerOf(aray), laporan: kartu, belumDibaca: kartu.filter((k) => !k.dibaca).length };
}
export function laporanBaca(userId, id) {
  const l = ((C().laporanDibaca ||= {})[userId] ||= []);
  if (id === 'semua') for (const k of laporan(userId).laporan) { if (!l.includes(k.id)) l.push(k.id); } else if (db().tasks.some((t) => t.id === id) && !l.includes(id)) l.push(id);
  if (l.length > 300) l.splice(0, l.length - 300);
  store.save(); return { ok: true, belumDibaca: laporan(userId).belumDibaca };
}
/** fakta nyata untuk ringkasan aray: dihitung dari data ruang kerja, bukan dikarang model */
export function faktaAray() {
  const d = db(); const tujuh = Date.now() - 7 * 86400000;
  const akar = d.tasks.filter((t) => t.kind === 'goal' || (!t.parentId && t.kind !== 'chat'));
  const selesai = akar.filter((t) => t.status === 'done' && (t.completedAt || t.updatedAt || 0) >= tujuh);
  const jalan = akar.filter((t) => ['in_progress', 'running', 'working', 'todo', 'pending', 'queued'].includes(t.status));
  const tertahan = d.tasks.filter((t) => t.status === 'blocked');
  const menunggu = d.approvals.filter((a) => a.status === 'pending');
  const kerja = d.employees.filter((e) => e.type === 'ai' && (e.status === 'working' || e.status === 'meeting')).length;
  const u = d.usage || {};
  return {
    selesaiMingguIni: selesai.length, berjalan: jalan.length, tertahan: tertahan.length, menungguKeputusan: menunggu.length, orangBekerja: kerja,
    contohSelesai: selesai.slice(0, 5).map((t) => clip(t.title, 70)), contohBerjalan: jalan.slice(0, 5).map((t) => clip(t.title, 70)), contohTertahan: tertahan.slice(0, 3).map((t) => clip(t.title, 70)),
    biayaHariIniUSD: Math.round((u.costToday || 0) * 10000) / 10000, anggaranHarianUSD: d.settings?.dailyBudgetUSD ?? null,
  };
}
// persona aray: satu sumber di otak/perilaku-obrolan.js (PERSONA_ARAY)
const RINGKAS_ARAY = /(ringkasan|rekap|laporan|kabar|perkembangan|progres|kemajuan|status)/i;
const SEBUT_ARAY = /@?\baray\b/gi;
const SEBUT_ARAY_UJI = /(^|\s)@?aray\b/i;   // "aray" selalu dikenali sebagai sebutan koordinator, apa pun nama tampilan di data ruang kerja
/** @aray: (1) minta ringkasan -> ringkasan dari data nyata; (2) selain itu -> usulan koordinasi lintas divisi yang berhenti di kartu konfirmasi */
const KOORDINASI = /\b(koordinasi\w*|delegasi\w*|luncur\w*|jadwalkan|tugaskan|jalankan|eksekusi\w*)\b/i;   // hanya kata perintah; "aray" sendirian atau obrolan santai BUKAN niat kerja
async function koordinasiAray(conv, args, ctx, text, aray) {
  const { userId } = args; const sisa = clip(text.replace(SEBUT_ARAY, ' ').replace(/\s+/g, ' ').trim(), 600);
  conv.agents = [...new Set([...conv.agents, aray.id])].slice(-4);
  if (!sisa || chat.niat(sisa) === 'tunda' || (!RINGKAS_ARAY.test(sisa) && !KOORDINASI.test(sisa) && !chat.wantsWork(sisa))) return await involve(conv, args, ctx, text, { kind: 'agents', agents: [aray.id], meeting: false });   // sapaan atau pertanyaan biasa ke aray: ia menjawab sendiri
  if (RINGKAS_ARAY.test(sisa) && !chat.wantsWork(sisa)) {
    if (!chat.live()) return soraSays(conv, 'Otak AI-ku sedang belum tersambung, jadi ringkasannya belum bisa kususun. Datanya sendiri bisa kamu lihat di Hasil Saya.');
    const hooks = mkHooks(ctx, aray); const fakta = faktaAray();
    const bahan = `${sisa}\n\nFAKTA RUANG KERJA (satu-satunya bahan, jangan menambah angka):\n${JSON.stringify(fakta)}\n\nTulis ringkasan singkat untuk pemilik: yang selesai, yang berjalan, yang tertahan atau menunggu keputusannya, dan satu hal yang perlu diperhatikan. Bila datanya kosong, katakan apa adanya.`;
    const out = await chat.reply({ history: [{ role: 'user', content: bahan }], profile: pemandu.profileText(userId), text, persona: PERSONA_ARAY(aray.name), sources: '', onDelta: hooks.onDelta, onTool: hooks.onTool });
    hooks.mulai?.();
    const thread = [item(aray, out.balasan, { tools: out.tools, saran: out.saran })];
    log(conv, thread);
    return respond(conv, thread, { options: saveSugg(conv, ['Buat notulensi', 'Minta aray mengoordinasi tindak lanjut']), dilibatkan: conv.agents });
  }
  // koordinasi: usulan kerja lewat kartu konfirmasi (pekerjaan baru tercipta hanya setelah "Ya, kerjakan"); goal dipecah aray sebagai koordinator
  const resp = await pemandu.usulKerja(userId, conv.id, `Koordinasikan lintas divisi: ${sisa}`);
  const out = decorate(conv, args, resp);
  out.notes = [...(out.notes || []), 'Aray, koordinator lintas divisi, akan memecah ini menjadi tugas dan menunjuk penanggung jawab setelah kamu setuju.'];
  return out;
}
/** "Jadikan tugas" dari notulensi: hanya usulan; pekerjaan tercipta setelah konfirmasi */
async function notulensiJadiTugas(conv, args, docId) {
  const doc = conv.docs.find((d) => d.id === docId); if (!doc) return soraSays(conv, 'Notulensi itu tidak ditemukan.');
  const bagian = /tugas lanjutan[:*\s]*([\s\S]*)$/i.exec(doc.isi)?.[1] || doc.isi;
  const resp = await pemandu.usulKerja(args.userId, conv.id, `Kerjakan tugas lanjutan dari notulensi: ${clip(bagian, 500)}`);
  return decorate(conv, args, resp);
}
function saveDocNote(conv, args, docId) {
  const doc = conv.docs.find((d) => d.id === docId);
  if (!doc) return soraSays(conv, 'Dokumen itu tidak ditemukan.');
  const n = brain.writeNote({ title: `${doc.judul}${doc.versi > 1 ? ` (v${doc.versi})` : ''}`, content: doc.isi, folder: 'Hasil', tags: ['hasil', 'obrolan'], authorId: args.userId });
  doc.noteId = n.id;
  return soraSays(conv, `Tersimpan di Catatan: ${n.title}.`, [], { dokumen: docView(doc), saved: { title: n.title } });
}

// ───────────────────────── kemampuan staf dijalankan dari obrolan ─────────────────────────
// Pagar izin: bila spesifikasi rakitan berdampak keluar, WAJIB berhenti di kartu konfirmasi; runner menolak menjalankannya tanpa confirmed=true.
const saveStaf = (conv, m, isian, tanya, periksa) => { conv.staf = { capKey: m.cap.key, personKey: m.person.key, isian, tanya, periksa: !!periksa }; };
/** periksa = isian hasil tebakan aturan murah (tanpa model): pengguna wajib memeriksa dulu walau kemampuannya tidak berdampak keluar */
async function stafLanjut(conv, args, m, isian, periksa = false) {
  const kurang = stafMod.kurang(m.cap, isian);
  if (kurang.length) {
    const q = stafMod.pertanyaan(m.cap, kurang[0]); saveStaf(conv, m, isian, kurang[0].key, periksa);
    return soraSays(conv, q.say, q.options, q.options.length ? { pilihanGanda: true } : {});
  }
  const berdampak = stafMod.berdampak(m);
  if (berdampak || periksa) {
    saveStaf(conv, m, isian, null, periksa);
    const say = berdampak ? `Aku siap menjalankan ${m.cap.name.toLowerCase()}. Ini berdampak ke luar, jadi aku tanya dulu. Lanjutkan?` : `Aku akan menjalankan ${m.cap.name.toLowerCase()} dengan isian di bawah. Sudah benar?`;
    const thread = [item(pa(args.userId), say, { options: [o('staf:ya', 'Ya, jalankan', true), o('staf:batal', 'Batal')] })];
    log(conv, thread);
    return { ...respond(conv, thread), kind: 'confirm', preview: stafMod.pratinjau(m.cap, isian) };
  }
  return stafJalan(conv, args, m, isian, false);
}
async function stafJalan(conv, args, m, isian, confirmed) {
  conv.staf = null;
  if (confirmed && args.canAutomate === false) return soraSays(conv, 'Menjalankan pekerjaan ini perlu izin pemilik atau pengelola ruang kerja.');   // T-07: sama dengan penjaga /api/staff/*
  let r; try { r = await stafMod.jalankan(m, isian, { confirmed, employeeId: db().employees.find((e) => e.isMaster)?.id }); } catch (err) { r = { status: 'gagal', galat: clip(err.message, 160) }; }
  const h = stafMod.ringkasHasil(m, r, isian);
  const who = emp(m.person.employeeId) || pa(args.userId);
  const thread = [item(who, h.say, { options: saveSugg(conv, h.ok ? ['Hitung dengan angka lain', 'Jelaskan hasilnya'] : ['Coba lagi']) })];
  log(conv, thread);
  return respond(conv, thread, { hasil: { id: r.id || null, status: r.status }, kemampuan: m.cap.name });
}
async function stafPilihan(conv, args, choiceId) {
  const st = conv.staf; if (!st) return soraSays(conv, 'Permintaan itu sudah lewat. Tulis lagi apa yang mau dikerjakan.');
  const m = await stafMod.muat({ capKey: st.capKey, personKey: st.personKey, userId: args.userId });
  if (!m) { conv.staf = null; return soraSays(conv, 'Kemampuan itu belum bisa dipakai sekarang.'); }
  if (choiceId === 'staf:batal') { conv.staf = null; return soraSays(conv, 'Baik, tidak dijalankan.'); }
  if (choiceId === 'staf:ya') return stafJalan(conv, args, m, st.isian, true);   // satu-satunya jalan ke confirmed=true: tombol "Ya, jalankan" milik pengguna
  const [, , key, i] = choiceId.split(':'); const f = (m.cap.inputs || []).find((x) => x.key === key); const c = f?.choices?.[Number(i)];
  if (!c) return stafLanjut(conv, args, m, st.isian, st.periksa);
  return stafLanjut(conv, args, m, { ...st.isian, [key]: c.v }, st.periksa);
}
async function stafKetik(conv, args, text) {
  const st = conv.staf; const m = await stafMod.muat({ capKey: st.capKey, personKey: st.personKey, userId: args.userId });
  if (!m) { conv.staf = null; return null; }
  const f = (m.cap.inputs || []).find((x) => x.key === st.tanya); if (!f) { conv.staf = null; return null; }
  const nilai = f.type === 'number' ? String(stafMod.angkaDari(text)[0] ?? text) : text;
  return stafLanjut(conv, args, m, { ...st.isian, [f.key]: nilai }, st.periksa);
}

/** pintu depan: menyertakan id pesan jawaban terakhir (untuk umpan balik, salin, dan ulangi di antarmuka) */
const antreTurn = new Map();
/** giliran satu percakapan diserialkan (klik ganda / pesan ganda tidak berbalapan); hanya "akhiri rapat" yang boleh menyela putaran rapat yang sibuk */
export async function turn(args) {
  const potong = args?.userId && args?.sessionId ? potongRapat(args) : null; if (potong) return potong;
  if (!args?.userId || !args?.sessionId) return await turnDenganKontrak(args);
  const key = `${args.userId}:${args.sessionId}`; const sebelum = antreTurn.get(key) || Promise.resolve();
  let lepas; const giliran = new Promise((r) => { lepas = r; }); const rantai = sebelum.then(() => giliran); antreTurn.set(key, rantai);
  await sebelum;
  try { return await turnDenganKontrak(args); } finally { lepas(); if (antreTurn.get(key) === rantai) antreTurn.delete(key); }
}
async function turnDenganKontrak(args) {
  sapuRapat();
  const r = await turnInti(args);
  try { const c = find(args.userId, r?.convId || args.sessionId); const m = [...c.msgs].reverse().find((x) => x.role === 'agent'); if (m && r && typeof r === 'object') r.pesanId = m.id; if (r && typeof r === 'object') Object.assign(r, rapatDetail(c)); } catch { /* percakapan tidak ada: biarkan */ }
  return r;
}
const KONTEN_MINTA = /^\s*(?:tolong\s+|coba\s+)?(?:tulis(?:kan)?|buat(?:kan)?|susun(?:kan)?|rangkum|ringkas(?:kan)?|jelaskan|sebutkan|berikan|daftar(?:kan)?|beri)\b/i;
const KERJA_BERAT = /\b(jadwal\w*|kirim\w*|posting|publikasi\w*|otomatis\w*|eksekusi\w*|jalankan|luncur\w*|tugaskan|proyek|project|kampanye|laporan lengkap|setiap|rutin)\b/i;
/** permintaan tulisan/penjelasan singkat (maks 14 kata, tanpa kata kerja berdampak): cukup dijawab di obrolan */
const kontenSingkat = (text) => String(text).trim().split(/\s+/).length <= 14 && KONTEN_MINTA.test(text) && !KERJA_BERAT.test(text);
// ───────────────────────── RAPAT (mesin keadaan per percakapan) ─────────────────────────
// idle -> memilih (conv.rapatTunggu) -> berjalan (conv.rapatAktif; sibuk=true selama putaran pembuka) -> menutup (rapatAktif.menutup) -> selesai (conv.rapatTutup; rapatAktif=null).
// Satu rapat aktif per pengguna. Giliran satu percakapan diserialkan di turn() (klik ganda/pesan ganda tidak memulai dua rapat); hanya "akhiri" yang boleh menyela putaran yang sibuk (ra.batal).
const BOOT = Date.now();
const RAPAT_IDLE_MS = 10 * 60000, RAPAT_MAKS_MS = 60 * 60000, GILIRAN_MS = Number(process.env.RAPAT_GILIRAN_MS) || 25000, ANGGARAN_MS = Number(process.env.RAPAT_ANGGARAN_MS) || 120000;
const RAPAT_BUANG = /\b(ayo|yuk|mari|executive|eksekutif|exec|siapkan|siapin|adakan|gelar|mulai|buat|buatkan|ajak|undang|suruh|disuruh|minta|jalankan|kumpulkan|kumpul|rapat|meeting|briefing|standup|stand up|sekarang|dong|ya|tolong|dengan|tim|divisi|bagian|sih|gimana|mana|malah|ngejawab|sendiri|teman|temanmu|teman temanmu|kamu|aray)\b/gi;
/** topik rapat dari ucapan: kata perintah dan NAMA DIVISI dibuang ("rapat Marketing" tidak menjadi "Rapat Marketing: Marketing") */
const topikRapat = (text) => {
  const namaDiv = new Set(db().divisions.flatMap((d) => router.norm(`${d.name} ${d.id}`).split(/\s+/)).filter((w) => w.length >= 3));
  const bersih = String(text).replace(RAPAT_BUANG, ' ').replace(/[^\p{L}\p{N}\s,&-]/gu, ' ').split(/\s+/).filter((w) => w && /[\p{L}\p{N}]/u.test(w) && !namaDiv.has(router.norm(w))).join(' ');
  return clip(bersih, 80);
};
const ucap = (ctx, e, say) => { if (ctx.emit) { const h = mkHooks(ctx, e); h.mulai(); ctx.emit({ jenis: 'delta', speaker: speakerOf(e), teks: say }); } return say; };
const aiAktif = (e) => e.type === 'ai' && !e.isPA && !e.isMaster && e.status !== 'offline';
const denganBatas = (p, ms) => new Promise((ok, gagal) => { const t = setTimeout(() => gagal(new Error('waktu habis')), ms); t.unref?.(); p.then((v) => { clearTimeout(t); ok(v); }, (e) => { clearTimeout(t); gagal(e); }); });
const kata3 = (s) => new Set(router.norm(s).split(/\s+/).filter((w) => w.length >= 3));
const jaccard = (a, b) => { const x = kata3(a), y = kata3(b); if (!x.size || !y.size) return 0; let n = 0; for (const w of x) if (y.has(w)) n++; return n / (x.size + y.size - n); };
const faseRapat = (conv) => (conv.rapatAktif ? (conv.rapatAktif.menutup ? 'menutup' : 'berjalan') : conv.rapatTunggu ? 'memilih' : 'idle');
const rapatAktifPengguna = (userId) => Object.values(C().convs).find((c) => c.userId === userId && c.rapatAktif) || null;
/** ringkasan rapat aktif untuk banner klien: ada di setiap hasil giliran (rapatAktif) dan di detail percakapan */
const ringkasRapat = (conv) => {
  const ra = conv.rapatAktif; if (!ra) return null; const k = ra.kontrak;
  return { versi: 2, id: k.id, judul: ra.judul, nama: k.divisiNama, fase: ra.menutup ? 'menutup' : 'berjalan', sibuk: !!ra.sibuk, ruang: k.ruang, peserta: ra.pesertaIds, pesertaDetail: k.pesertaDetail, ketua: k.ketua, sejak: k.mulaiAt, ke: `Rapat ${k.divisiNama}`, aksi: [{ id: 'rapat:akhiri', label: 'Akhiri rapat' }, { id: 'rapat:gantipilih', label: 'Ganti rapat' }], kontrak: k };
};
const rapatDetail = (conv) => ({ rapatFase: faseRapat(conv), rapatAktif: ringkasRapat(conv), rapatTutup: conv.rapatTutup || null });

/** divisi yang disebut/dimaksud (skor nama/sinonim >= 3; Executive Office hanya bila disebut), paling banyak 4; dua atau lebih = rapat antar divisi */
function divisiRapat(text) {
  const n = router.norm(text); const exec = /\b(executive|eksekutif|exec|direksi|pimpinan)\b/.test(n);
  const hasil = router.scoreDivisions(text, world()).filter((x) => x.score >= 3 && (x.division.id !== 'exec' || exec)).slice(0, 4).map((x) => x.division);
  if (exec && !hasil.some((d) => d.id === 'exec')) { const d = db().divisions.find((x) => x.id === 'exec'); if (d) hasil.unshift(d); }
  return hasil.slice(0, 4);
}
const orangRapat = (text) => {
  const hits = router.nameHits(text, db().employees.filter(aiAktif)).filter((h) => h.e);
  const persis = hits.filter((h) => h.score >= 10);   // nama yang ditulis persis menang atas tebakan salah-eja ("Maya" vs "Jaya")
  return (persis.length ? persis : hits).map((h) => h.e).slice(0, 6);
};
const keahlian = (e) => (e.skills || []).slice(0, 3).join(', ');
/** peserta nyata satu divisi: ketua + 2 sampai 3 anggota yang paling dekat dengan topik (tidak ada anggota fiktif). Executive Office: aray memimpin. */
function pesertaDivisi(div, topik) {
  const anggota = db().employees.filter((e) => e.divisionId === div.id && aiAktif(e));
  const master = db().employees.find((e) => e.isMaster);
  if (div.id === 'exec' && master) return anggota.length ? { ketua: master, anggota: anggota.slice(0, 3), nama: div.name, bentuk: 'divisi', divisiIds: [div.id] } : null;
  const ketua = anggota.find((e) => e.isLead || e.id === div.leadId) || anggota[0];
  if (!ketua) return null;
  const kata = new Set(router.norm(topik).split(/\s+/).filter((x) => x.length >= 4));
  const skor = (e) => [...(e.skills || []), e.title].flatMap((s) => router.norm(s).split(/\s+/)).filter((x) => kata.has(x)).length;
  const lain = anggota.filter((e) => e.id !== ketua.id).map((e, i) => ({ e, i, s: skor(e) })).sort((a, b) => b.s - a.s || a.i - b.i).slice(0, 3).map((x) => x.e);
  const hilang = db().employees.filter((e) => e.divisionId === div.id && e.type === 'ai' && !e.isPA && !e.isMaster && e.status === 'offline' && (e.isLead || e.id === div.leadId)).map((e) => ({ id: e.id, nama: e.name, alasan: 'sedang offline' }));   // ketua yang offline dilaporkan, bukan diam-diam hilang
  return { ketua, anggota: lain, nama: div.name, bentuk: 'divisi', divisiIds: [div.id], hilang };
}
/** antar divisi: aray memimpin; tiap divisi diwakili ketuanya + (bila muat) satu-dua anggota. Tanpa duplikat (Executive: aray sudah ketua). */
function pesertaAntar(divs, topik, userId, { hanyaKetua = false, orangTambahan = [] } = {}) {
  const per = hanyaKetua ? 0 : Math.max(0, Math.min(2, Math.floor(8 / Math.max(1, divs.length)) - 1));
  const ketua = pa(userId);
  const ps = divs.map((d) => pesertaDivisi(d, topik)); const hilang = ps.flatMap((p) => p?.hilang || []);
  const bagian = ps.map((p) => (p ? [p.ketua, ...p.anggota.slice(0, per)] : []));
  const anggota = [...new Map([...bagian.flat(), ...orangTambahan].filter((e) => e && e.id !== ketua?.id).map((e) => [e.id, e])).values()];
  return anggota.length ? { ketua, anggota, nama: join(divs.map((d) => d.name)), bentuk: hanyaKetua ? 'semua' : 'antar-divisi', divisiIds: divs.map((d) => d.id), hilang } : null;
}
/** perorangan: satu orang = rapat berdua dengannya; beberapa orang = aray memimpin */
function pesertaOrang(orang, userId) {
  if (!orang.length) return null;
  const divIds = [...new Set(orang.map((e) => e.divisionId))];
  return orang.length === 1 ? { ketua: orang[0], anggota: [], nama: orang[0].name, bentuk: 'perorangan', divisiIds: divIds } : { ketua: pa(userId), anggota: orang, nama: join(orang.map((e) => e.name.split(' ')[0])), bentuk: 'perorangan', divisiIds: divIds };
}
/** semua divisi: aray + ketua tiap divisi (paling banyak 8 divisi; yang paling dekat dengan topik didahulukan). Sisa dilaporkan lewat dibatasi. */
function pesertaSemua(topik, userId) {
  const skor = router.scoreDivisions(topik, world()).filter((x) => x.division.id !== 'exec').map((x) => x.division);
  const urut = [...new Map([...skor, ...db().divisions.filter((d) => d.id !== 'exec')].map((d) => [d.id, d])).values()];
  const p = pesertaAntar(urut.slice(0, 8), topik, userId, { hanyaKetua: true });
  if (p) p.divisiTersisih = urut.slice(8).map((d) => d.name);
  return p;
}
const KAPASITAS = () => Math.max(...RUANG_RAPAT.map((r) => r.kursi + r.berdiri));
/** saring peserta: dedupe, lewati yang tidak ada/offline/sedang di rapat mesin lain (dengan keterangan, bukan galat), batasi sesuai kapasitas ruang nyata (ketua + yang paling berperan didahulukan) */
function siapkanPeserta(p) {
  if (!p) return { p: null, dilewati: [], dibatasi: null };
  const sibuk = new Set(db().meetings.filter((m) => m.status === 'running' || m.status === 'waiting_owner').flatMap((m) => m.participants || []));
  const uniq = new Map(); for (const e of [p.ketua, ...p.anggota]) if (e && !uniq.has(e.id)) uniq.set(e.id, e);
  const dilewati = []; const baik = [];
  for (const e of uniq.values()) {
    const a = e.type !== 'ai' ? 'bukan agen AI' : e.status === 'offline' ? 'sedang offline' : sibuk.has(e.id) ? 'sedang di rapat lain' : null;
    if (a) dilewati.push({ id: e.id, nama: e.name, alasan: a }); else baik.push(e);
  }
  for (const x of p.hilang || []) dilewati.push(x);
  if (!baik.length) return { p: null, dilewati, dibatasi: null };
  const ketua = baik.find((e) => e.id === p.ketua?.id) || baik.find((e) => e.isLead) || baik[0];
  let anggota = baik.filter((e) => e.id !== ketua.id); let dibatasi = null; const kap = KAPASITAS();
  if (anggota.length + 1 > kap) {
    const urut = [...anggota.filter((e) => e.isLead), ...anggota.filter((e) => !e.isLead)];
    dibatasi = { dari: anggota.length + 1, jadi: kap, tersisih: urut.slice(kap - 1).map((e) => e.name) }; anggota = urut.slice(0, kap - 1);
  }
  if (p.divisiTersisih?.length) dibatasi = { ...(dibatasi || { dari: anggota.length + 1, jadi: anggota.length + 1, tersisih: [] }), divisiTersisih: p.divisiTersisih };
  return { p: { ...p, ketua, anggota }, dilewati, dibatasi };
}
const keteranganPeserta = (s) => [
  s.dilewati.length ? `Tidak ikut: ${s.dilewati.map((x) => `${x.nama} (${x.alasan})`).join(', ')}.` : '',
  s.dibatasi?.tersisih?.length ? `Peserta dibatasi ${s.dibatasi.jadi} dari ${s.dibatasi.dari} sesuai kapasitas ruang; tidak ikut: ${join(s.dibatasi.tersisih)}.` : '',
  s.dibatasi?.divisiTersisih?.length ? `Rapat semua divisi dibatasi 8 divisi; belum ikut: ${join(s.dibatasi.divisiTersisih)}. Pilih divisi tertentu bila perlu.` : '',
].filter(Boolean).join(' ');

/** rapat belum jelas: pertanyaan pendek + pemilih (tombol = semua divisi nyata, Executive di depan, lalu "Semua divisi"); teks tidak mengulang daftar tombol */
function rapatTanya(conv, text, { ganti = false } = {}) {
  conv.rapatTopik = topikRapat(text || '');
  const pilih = [...db().divisions.filter((d) => d.id === 'exec'), ...db().divisions.filter((d) => d.id !== 'exec')];
  const opts = [...pilih.map((d, i) => o(`rapat:${d.id}`, d.name, i === 0)), o('rapat:semua', 'Semua divisi')];
  conv.rapatTunggu = { ids: [...pilih.map((d) => d.id), 'semua'] }; conv.rapatMauGanti = ganti;
  return soraSays(conv, 'Rapat mana? Pilih dari daftar, atau ketik nomor atau nama divisinya.', opts, { pilihanGanda: true, pemilihRapat: true });
}
/** data pemilih rapat untuk klien: semua divisi nyata + anggota AI aktif, kapasitas ruang, rapat aktif milik pengguna, dan cara memulai */
export function pemilihRapat(userId) {
  const urut = [...db().divisions.filter((d) => d.id === 'exec'), ...db().divisions.filter((d) => d.id !== 'exec')];
  const aktif = rapatAktifPengguna(userId);
  return {
    versi: 2, kapasitas: KAPASITAS(), ruang: RUANG_RAPAT.map((r) => ({ id: r.id, nama: r.nama, kursi: r.kursi, berdiri: r.berdiri })),
    divisi: urut.map((d) => { const ang = db().employees.filter((e) => e.divisionId === d.id && aiAktif(e)); return { id: d.id, nama: d.name, aktif: ang.length, ketua: speakerOf(db().employees.find((e) => e.id === d.leadId) || ang.find((e) => e.isLead) || null), anggota: ang.map((e) => ({ id: e.id, nama: e.name, peran: e.title })) }; }),
    rapatAktif: aktif ? ringkasRapat(aktif) : null,
    mulai: { metode: 'POST', rute: '/api/chat/conversations/:id/stream', badan: { rapatPilihan: { divisi: ['<id divisi>'], orang: ['<id agen>'], semua: false, permintaan: '<id unik klik>' } } },
  };
}

const samaPeserta = (ra, p) => { const a = [...ra.pesertaIds].sort().join(','); const b = [p.ketua, ...p.anggota].map((e) => e.id).sort().join(','); return a === b; };
/** gerbang SATU-SATUNYA untuk memulai rapat: peserta disaring dulu; rapat yang sama sudah berjalan = tidak dimulai lagi (idempoten); rapat lain berjalan = tawarkan Akhiri dulu / Ganti rapat (tidak menutup apa pun sebelum jelas) */
async function mulaiRapat(conv, args, ctx, p, text, { paksa = false, permintaan = '' } = {}) {
  const siap = siapkanPeserta(p);
  if (!siap.p) return soraSays(conv, `Belum ada peserta yang bisa dihadirkan sekarang.${siap.dilewati.length ? ` ${keteranganPeserta(siap)}` : ''} Mau rapat dengan yang lain?`, [o('rapat:mulai', 'Pilih rapat lain', true)]);
  const lama = rapatAktifPengguna(args.userId);
  let hasilLama = null;
  if (lama) {
    const ra = lama.rapatAktif;
    if ((lama.id === conv.id && samaPeserta(ra, siap.p)) || (permintaan && conv.rapatReq === permintaan)) return soraSays(conv, `Rapat "${ra.judul}" sudah berjalan, jadi tidak kumulai lagi.`, [o('rapat:akhiri', 'Akhiri rapat')], { rapat: ra.kontrak });
    if (!paksa && !conv.rapatMauGanti) {
      conv.rapatGanti = { ketuaId: siap.p.ketua.id, anggotaIds: siap.p.anggota.map((e) => e.id), nama: siap.p.nama, bentuk: siap.p.bentuk, divisiIds: siap.p.divisiIds, text, topik: conv.rapatTopik ?? null };
      return soraSays(conv, `Rapat "${ra.judul}" masih berjalan. Mau kuakhiri dulu, atau diganti dengan rapat ${siap.p.nama}?`, [o('rapat:ganti', 'Ganti rapat', true), o('rapat:akhiri', 'Akhiri dulu'), o('rapat:lanjut', 'Lanjutkan rapat lama')], { rapat: ra.kontrak });
    }
    const baru = new Set([siap.p.ketua, ...siap.p.anggota].map((e) => e.id));
    hasilLama = tutupRapat(lama, { userId: args.userId }, ctx, { pertahankan: baru, alasan: 'diganti rapat lain' });
  }
  conv.rapatReq = permintaan || null;
  return await rapatJalan(conv, args, ctx, siap, text, hasilLama);
}
/** memulai rapat dari id pilihan (tombol rapat:<divisi> atau nomor/nama yang diketik); 'semua' = semua divisi. Peserta dihitung DULU; rapat berjalan tidak ditutup di sini. */
async function rapatDariId(conv, args, ctx, id) {
  const semua = id === 'semua'; const div = db().divisions.find((d) => d.id === id);
  if (!semua && !div) { conv.rapatTunggu = null; return soraSays(conv, 'Pilihan rapat itu tidak dikenali. Coba pilih lagi dari daftar.', [o('rapat:mulai', 'Pilih rapat', true)]); }
  const topik = conv.rapatTopik || '';
  const p = semua ? pesertaSemua(topik, args.userId) : pesertaDivisi(div, topik);
  const paksa = !!conv.rapatMauGanti; conv.rapatTunggu = null;
  if (!p) return soraSays(conv, `Belum ada anggota ${semua ? 'divisi' : div.name} yang aktif untuk dihadirkan sekarang.`, [o('rapat:mulai', 'Pilih rapat lain', true)]);
  return await mulaiRapat(conv, args, ctx, p, semua ? 'rapat semua divisi' : `rapat ${div.name}`, { paksa });
}
/** rapat dari pemilih klien: { divisi:[id], orang:[id], semua, permintaan } */
async function rapatDariPilihan(conv, args, ctx, pil) {
  addMsg(conv, { role: 'user', text: 'Mulai rapat' }); conv.rapatTunggu = null;
  const hilang = []; const divs = (Array.isArray(pil.divisi) ? pil.divisi : []).slice(0, 12).map((id) => { const d = db().divisions.find((x) => x.id === id); if (!d) hilang.push({ id: String(id), nama: String(id), alasan: 'divisi tidak ditemukan' }); return d; }).filter(Boolean);
  const orang = (Array.isArray(pil.orang) ? pil.orang : []).slice(0, 20).map((id) => { const e = emp(String(id)); if (!e || e.type !== 'ai') hilang.push({ id: String(id), nama: String(id), alasan: 'agen tidak ditemukan' }); return e && e.type === 'ai' && !e.isPA ? e : null; }).filter(Boolean);
  let p = null;
  if (pil.semua === true) p = pesertaSemua('', args.userId);
  else if (!divs.length && orang.length) p = pesertaOrang(orang, args.userId);
  else if (divs.length === 1 && !orang.length) p = pesertaDivisi(divs[0], '');
  else if (divs.length) p = pesertaAntar(divs.slice(0, 8), '', args.userId, { hanyaKetua: divs.length > 4, orangTambahan: orang });
  if (p) p.hilang = hilang;
  if (!p) return soraSays(conv, `Belum ada peserta yang valid untuk dihadirkan.${hilang.length ? ` ${hilang.map((x) => `${x.nama} (${x.alasan})`).join(', ')}.` : ''} Pilih lagi, ya.`, [o('rapat:mulai', 'Pilih rapat', true)]);
  return await mulaiRapat(conv, args, ctx, p, 'rapat', { permintaan: String(pil.permintaan || '').slice(0, 60), paksa: !!conv.rapatMauGanti });
}
/** jawaban ketikan untuk pertanyaan "Rapat mana?": nomor, nama divisi, "semua", atau batal. null = bukan jawaban (alur biasa; pertanyaan ditutup) */
async function rapatPilih(conv, args, ctx, text) {
  const tunggu = conv.rapatTunggu; if (!tunggu) return null;
  const t = router.norm(text).trim();
  if (chat.TUNDA.test(text) || /^(batal|cancel|tidak jadi|ga jadi|gak jadi|nggak jadi|nanti saja)\b/.test(t)) { conv.rapatTunggu = null; conv.rapatMauGanti = false; addMsg(conv, { role: 'user', text }); return soraSays(conv, 'Siap, rapatnya tidak jadi dulu. Bilang saja kalau mau mulai lagi.'); }
  const nomor = /^(?:nomor|no|yang|pilih|nomer)?\s*(\d{1,2})\s*[.!]?$/.exec(t);
  let id = nomor ? tunggu.ids[Number(nomor[1]) - 1] : null;
  if (nomor && !id) { addMsg(conv, { role: 'user', text }); return soraSays(conv, `Nomor itu tidak ada. Pilih 1 sampai ${tunggu.ids.length}, atau ketik nama divisinya.`, [], {}); }
  if (!id && /\b(semua|seluruh)\b/.test(t) && /\b(divisi|tim|bagian)\b|^semua$/.test(t)) id = 'semua';
  if (!id) { const d = divisiRapat(text); if (d.length === 1 && !router.niatRapat(text)) id = d[0].id; else if (d.length === 1 && t.split(/\s+/).length <= 3) id = d[0].id; }
  if (!id) { conv.rapatTunggu = null; return null; }
  addMsg(conv, { role: 'user', text });
  return await rapatDariId(conv, args, ctx, id);
}
const AKHIRI_RAPAT = /^\s*(?:ok(?:e)?[, ]+)?(?:akhiri|tutup|bubarkan|selesaikan|sudahi|cukup|selesai)(?:\s+(?:dulu|saja|aja|ya|deh))*(?:\s+(?:rapat|meeting)(?:nya)?)?(?:\s+(?:dulu|saja|aja|ya|deh))*\s*[.!]*\s*$|\b(?:akhiri|tutup|bubarkan|selesaikan|sudahi)\s+(?:rapat|meeting)/i;
const AKHIRI_RAPAT_EKSPLISIT = /\b(?:akhiri|tutup|bubarkan|selesaikan|sudahi)\s+(?:rapat|meeting)/i;
const ketuaDari = (ra) => emp(ra.ketuaId) || ra.pesertaIds.map(emp).find(Boolean) || db().employees.find((e) => e.isMaster);
/** cadangan sela/anggota yang spesifik peran (bukan templat yang sama untuk semua) */
function cadanganPeran(e, tema, tg, i, { sela = '' } = {}) {
  const sk = (e.skills || []).length ? e.skills : [e.title]; const s1 = sk[i % sk.length], s2 = sk[(i + 1) % sk.length];
  if (sela) return [`Soal itu menyentuh ${s1}. ${tg.length ? `Yang sedang kupegang: ${tg[0]}.` : 'Aku belum punya data tambahan di sini'}; kubawa ke tindak lanjut rapat.`, `Dari ${e.title}, aku melihatnya lewat ${s1}${s2 !== s1 ? ` dan ${s2}` : ''}. Datanya belum ada padaku, jadi ini kucatat sebagai tindak lanjut.`][i % 2];
  return [`Dari sisi ${e.title}, ${tg.length ? `yang sedang kupegang: ${tg.join('; ')}.` : 'aku belum punya pekerjaan terbuka yang tercatat.'} Untuk "${tema}", aku bisa menyumbang di ${s1}.`, `Sebagai ${e.title}, aku melihat "${tema}" dari sisi ${s1}${s2 !== s1 ? ` dan ${s2}` : ''}. ${tg.length ? `Pekerjaanku saat ini: ${tg[0]}.` : 'Datanya belum ada padaku, jadi ini baru sudut pandang awal.'}`, `Dari ${e.title}: soal "${tema}", titik kerjaku di ${s1}. ${tg.length ? `Aku bawa ${tg[0]} sebagai bahan.` : 'Aku perlu data dari rekan sebelum menyimpulkan.'}`][i % 3];
}
const adaDiRapat = 'Kamu sedang hadir di rapat ini bersama rekan yang disebut; bicara orang pertama ("Menurutku...", "Aku bisa..."), jangan memberi perintah ke pihak lain, dan jangan mengaku mengirim undangan atau menjalankan sesuatu di luar rapat. Jangan mengarang data, angka, nama kampanye, penyebab, atau fakta yang tidak ada di percakapan ini; bila datanya belum ada, katakan terus terang. Jangan mengulang kalimat rekan lain.';
const OPEN_T = new Set(['todo', 'in_progress', 'waiting', 'review', 'blocked']);
const tugasDari = (e) => db().tasks.filter((t) => t.assigneeId === e.id && OPEN_T.has(t.status) && t.kind !== 'goal').slice(0, 2).map((t) => clip(t.title, 70));
/** satu giliran bicara aman: tanpa aliran mentah (gelembung = teks tersimpan), batas waktu per giliran dan anggaran total, deteksi duplikasi (satu kali minta ulang), lalu cadangan */
function pembicara(conv, args, ctx, ra, t0) {
  const says = [];
  const aktifModel = () => chat.live() && Date.now() - t0 < ANGGARAN_MS && !ra.batal;
  const coba = async (e, teksGiliran, ins, persona) => {
    try { const out = await denganBatas(speak(conv, e, teksGiliran, args.userId, ins, { persona, hooks: {} }), GILIRAN_MS); return chat.keOrangPertama(chat.keOrangPertama(out.balasan, teksGiliran), teksGiliran, { semua: true }); }
    catch (err) { console.warn('[rapat] giliran model gagal, cadangan:', err.message); return ''; }
  };
  const bicara = async (e, teksGiliran, instruct, cadangan, { persona, unik = false } = {}) => {
    let say = '';
    if (aktifModel()) {
      say = await coba(e, teksGiliran, instruct, persona);
      if (say && unik && says.some((x) => jaccard(x, say) >= 0.6)) { const ulang = await coba(e, teksGiliran, `${instruct} Jawabanmu tadi terlalu mirip dengan rekan lain. Beri sudut pandang yang berbeda dari keahlianmu sendiri (${keahlian(e) || e.title}).`, persona); say = ulang && !says.some((x) => jaccard(x, ulang) >= 0.6) ? ulang : ''; }
    }
    say = clip(say || cadangan, 900); says.push(say); return ucap(ctx, e, say);
  };
  return { bicara, says };
}
/** pemilik menyela rapat yang berjalan: ketua (atau yang disebut) menjawab, lalu sampai dua rekan yang keahliannya cocok bergiliran; rapat tetap aktif */
async function rapatSela(conv, args, ctx, text) {
  const { userId } = args; const ra = conv.rapatAktif;
  addMsg(conv, { role: 'user', text }); pemandu.remember(userId, conv.id, 'user', text);
  const ketua = ketuaDari(ra); const peserta = ra.pesertaIds.map(emp).filter(Boolean);
  const disebut = router.nameHits(text, peserta).filter((h) => h.e).map((h) => h.e);
  const kata = new Set(router.norm(text).split(/\s+/).filter((x) => x.length >= 4));
  const skor = (e) => [...(e.skills || []), e.title].flatMap((s) => router.norm(s).split(/\s+/)).filter((x) => kata.has(x)).length;
  const lain = peserta.filter((e) => e.id !== ketua.id && !e.isMaster && !disebut.some((d) => d.id === e.id)).map((e, i) => ({ e, s: skor(e), i })).sort((a, b) => b.s - a.s || a.i - b.i);
  const giliran = [...(disebut.length ? [disebut[0]] : [ketua])];
  for (const x of lain) { if (giliran.length >= 3) break; if (x.s > 0) giliran.push(x.e); }
  if (giliran.length < 2 && lain.length && !disebut.length) giliran.push(lain[(ra.jumlahSela || 0) % lain.length].e);   // bergiliran: rekan berikutnya ikut menanggapi
  ra.jumlahSela = (ra.jumlahSela || 0) + 1; ra.catatan.push(`Pemilik: ${clip(text, 300)}`); ra.terakhir = Date.now();
  const thread = []; const { bicara } = pembicara(conv, args, ctx, ra, Date.now());
  const akhirRingkas = clip((ra.ringkasan || '').replace(/\s+/g, ' '), 160);
  for (const [i, e] of giliran.entries()) {
    const tg = tugasDari(e);
    const say = await bicara(e, `Rapat "${ra.judul}": pemilik menyela dengan: ${text}`, `Kamu sedang dalam rapat "${ra.judul}" bersama ${join(peserta.map((x) => x.name.split(' ')[0]))}. Pemilik menyela dengan pertanyaan atau arahan; tanggapi langsung dari perananmu sebagai ${e.title} dalam 2 sampai 3 kalimat, orang pertama. ${tg.length ? `Pekerjaanmu yang terbuka: ${tg.join('; ')}.` : ''} ${adaDiRapat} Bila perlu tindakan, katakan akan masuk tindak lanjut rapat. ${thread.length ? `Yang sudah menanggapi:\n${thread.map((m) => `${m.speaker.nama}: ${clip(m.say, 250)}`).join('\n')}` : (akhirRingkas ? `Ringkasan sejauh ini: ${akhirRingkas}` : '')}`,
      e.id === ketua.id && i === 0 ? `Aku catat pertanyaanmu. Dari yang sudah dibahas: ${akhirRingkas || 'keputusan belum ada'}. Datanya belum ada padaku di sini, jadi kujadikan tindak lanjut rapat dan kuminta masukan rekan yang paling terkait.` : cadanganPeran(e, ra.judul, tg, i, { sela: text }), { persona: e.isMaster ? paPersona(e) : undefined, unik: true });
    thread.push(item(e, say)); ra.catatan.push(`${e.name} (menanggapi Pemilik): ${clip(say, 400)}`);
  }
  for (const e of peserta) e.meetingUntil = Date.now() + RAPAT_IDLE_MS;
  thread.at(-1).options = [o('rapat:akhiri', 'Akhiri rapat', false), ...saveSugg(conv, ['Lanjut bahas', 'Apa tindak lanjutnya?'])];
  log(conv, thread); store.save();
  return respond(conv, thread, { rapat: { ...ra.kontrak } });
}
/** tutup rapat: notulen tersimpan, status peserta dipulangkan (kecuali yang dipertahankan untuk rapat pengganti), kontrak selesai disimpan di conv.rapatTutup dan dipancarkan sekali */
function tutupRapat(conv, args, ctx, { pertahankan = null, alasan = '' } = {}) {
  const ra = conv.rapatAktif; if (!ra) return null;
  ra.menutup = true;
  const ketua = ketuaDari(ra); const peserta = ra.pesertaIds.map(emp).filter(Boolean);
  const tgl = new Date().toLocaleDateString('id-ID'); const jam = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }).replace(':', '.'); let judul = `Notulen ${clip(ra.judul, 80)} ${tgl} ${jam}`;   // rapat dengan judul sama di hari sama tidak saling menimpa
  for (let i = 2; brain.findNote?.(judul); i++) judul = `Notulen ${clip(ra.judul, 80)} ${tgl} ${jam} (${i})`;
  const isi = `# ${ra.judul}\n> Dipimpin ${ketua?.name || 'aray'} · hadir: ${peserta.map((e) => `${e.name} (${e.title})`).join(', ')}${alasan ? `\n> Berakhir: ${alasan}` : ''}\n\n## Pembicaraan\n${ra.catatan.map((c) => `- ${c}`).join('\n')}\n\n## Keputusan dan tindak lanjut\n${ra.ringkasan || 'Belum ada keputusan yang dicatat.'}\n`;
  let note = null; try { note = brain.writeNote({ title: judul, content: isi, folder: 'Meetings', tags: ['rapat', 'notulen'], authorId: args.userId }); } catch (err) { console.warn('[rapat] notulen gagal disimpan:', err.message); }
  const pulang = peserta.filter((e) => !pertahankan?.has(e.id));
  const selesai = { ...ra.kontrak, aktif: false, selesai: true, selesaiAt: Date.now(), peserta: pertahankan ? ra.kontrak.peserta.filter((id) => !pertahankan.has(id)) : ra.kontrak.peserta, ...(note ? { notulen: note.title } : {}) };
  conv.rapatAktif = null; conv.rapatTutup = selesai; selesaiRapat(pulang);
  if (ctx?.emit) ctx.emit({ jenis: 'rapat', rapat: selesai });
  return { note, selesai, ketua };
}
/** inti "akhiri rapat": ketua merangkum (model bila ada, cadangan bila gagal/lambat), notulen tersimpan, kontrak selesai di hasil giliran. `depan` = balon yang belum tercatat dan tampil sebelum penutup. */
async function akhiriInti(conv, args, ctx, { depan = [] } = {}) {
  const ra = conv.rapatAktif; const thread = [...depan];
  if (!ra) { if (depan.length) log(conv, depan); return thread.length ? respond(conv, thread, {}) : soraSays(conv, 'Tidak ada rapat yang sedang berjalan sekarang. Mau mulai rapat?', [o('rapat:mulai', 'Mulai rapat', true)]); }
  ra.menutup = true; const ketua = ketuaDari(ra); let ringkas = '';
  if (chat.live() && !ra.batal) {
    try { const out = await denganBatas(speak(conv, ketua, `Rapat "${ra.judul}": tutup rapat`, args.userId, `Kamu ketua rapat "${ra.judul}". Pemilik mengakhiri rapat. Ringkas keputusan yang benar-benar muncul (bila belum ada, katakan belum ada) dan satu atau dua tindak lanjut dari pembicaraan ini, maksimal 5 kalimat, orang pertama. ${adaDiRapat} Pembicaraan:\n${ra.catatan.slice(-14).join('\n')}`, { persona: ketua.isMaster ? paPersona(ketua) : undefined, hooks: {} }), GILIRAN_MS); ringkas = chat.keOrangPertama(chat.keOrangPertama(out.balasan, 'tutup rapat'), 'tutup rapat', { semua: true }); } catch (err) { console.warn('[rapat] ringkasan penutup gagal, cadangan:', err.message); }
  }
  ringkas = clip(ringkas || ra.ringkasan || `Aku ringkas: ${ra.catatan.length} catatan pembicaraan tersimpan. Keputusan belum ada, tindak lanjut dan penanggung jawab perlu ditentukan.`, 900);
  ra.ringkasan = ringkas;
  const h = tutupRapat(conv, args, ctx);
  const say = `**Ringkasan rapat**\n${ringkas}\n\nRapat selesai. ${h.note ? `Notulen tersimpan di Catatan: ${h.note.title}.` : 'Notulen belum bisa disimpan; ringkasannya ada di percakapan ini.'} Semua peserta kembali ke meja.`;
  thread.push(item(h.ketua || pa(args.userId), say, { options: [o('rapat:mulai', 'Mulai rapat lain'), ...saveSugg(conv, ['Buat rencana tindak lanjut'])] })); log(conv, thread);
  return respond(conv, thread, { rapat: h.selesai, ...(h.note ? { saved: { title: h.note.title } } : {}) });
}
/** "Akhiri rapat" (tombol rapat:akhiri atau ketikan) */
async function rapatAkhiri(conv, args, ctx, text) {
  if (text) addMsg(conv, { role: 'user', text });
  conv.rapatGanti = null;
  const lain = !conv.rapatAktif ? rapatAktifPengguna(args.userId) : null;   // rapat milik pengguna di percakapan lain: "Akhiri dulu" dari sini menutupnya
  if (lain) {
    const h = tutupRapat(lain, args, ctx); const say = `Rapat "${h.selesai.judul}" di percakapan lain kuakhiri. ${h.note ? `Notulen tersimpan di Catatan: ${h.note.title}.` : ''} Semua peserta kembali ke meja.`;
    const thread = [item(h.ketua || pa(args.userId), say, { options: [o('rapat:mulai', 'Mulai rapat', true)] })]; log(conv, thread); return respond(conv, thread, { rapat: h.selesai });
  }
  return await akhiriInti(conv, args, ctx, {});
}
/** rapat selesai: peserta tetap di ruang sebentar lalu mesin (engine tick) memulangkan mereka ke meja */
function selesaiRapat(peserta) { for (const e of peserta) e.meetingUntil = Date.now() + 25000; store.save(); }
/** sapuan berkala + pemulihan: rapat yang menggantung (10 menit tanpa kegiatan), terlalu lama (60 menit), atau tertinggal dari server sebelum restart ditutup bersih dengan notulen */
function sapuRapat() {
  try {
    for (const c of Object.values(C().convs)) {
      const ra = c.rapatAktif; if (!ra) continue;
      const basi = ra.boot !== BOOT; const diam = Date.now() - (ra.terakhir || 0) > RAPAT_IDLE_MS; const lama = Date.now() - ra.kontrak.mulaiAt > RAPAT_MAKS_MS;
      if (!(basi || diam || lama) || (ra.sibuk && !basi && !lama)) continue;
      ra.catatan.push(basi ? '(Rapat ditutup: server dimulai ulang.)' : lama ? '(Rapat ditutup otomatis: melewati batas waktu.)' : '(Rapat ditutup otomatis: tidak ada kegiatan.)');
      ra.ringkasan = ra.ringkasan || 'Rapat ditutup otomatis; keputusan belum dicatat.';
      tutupRapat(c, { userId: c.userId }, { emit: null }, { alasan: basi ? 'server dimulai ulang' : 'ditutup otomatis' });
    }
  } catch (err) { console.warn('[rapat] sapuan gagal:', err.message); }
}
{ const t = setInterval(sapuRapat, 30000); t.unref?.(); }
/** menyela putaran yang masih sibuk hanya boleh untuk "akhiri": rapat berhenti setelah giliran yang sedang bicara selesai */
function potongRapat(args) {
  let c; try { c = find(args.userId, args.sessionId); } catch { return null; }
  const ra = c.rapatAktif; if (!ra?.sibuk || ra.boot !== BOOT) return null;
  if (args.choiceId !== 'rapat:akhiri' && !AKHIRI_RAPAT.test(String(args.input || ''))) return null;
  ra.batal = true;
  return soraSays(c, 'Baik. Rapat kututup begitu giliran yang sedang bicara selesai; notulennya akan tersimpan.', [], { rapat: ra.kontrak });
}
/** rapat sungguhan: ketua membuka dengan agenda dari data nyata, tiap anggota satu giliran berurutan, ketua meringkas; rapat TETAP aktif (disela, diakhiri) */
async function rapatJalan(conv, args, ctx, siap, text, lama = null) {
  const { userId } = args; const { ketua, anggota, nama, bentuk = 'divisi', divisiIds = [] } = siap.p;
  const topik = conv.rapatTopik ?? topikRapat(text); conv.rapatTopik = null; conv.rapatTunggu = null; conv.rapatGanti = null; conv.rapatMauGanti = false;
  pemandu.remember(userId, conv.id, 'user', text);
  conv.agents = [...new Set([ketua.id, ...anggota.map((e) => e.id)])].filter((id) => !emp(id)?.isMaster).slice(-4);
  const tema = topik || 'kabar dan prioritas terdekat';
  const semuaPeserta = [ketua, ...anggota]; const ruang = pilihRuang(semuaPeserta.length, ketua, { divisions: db().divisions }); const tempat = tataTempat(semuaPeserta.map((e) => e.id), ruang);
  const judul = clip(`Rapat ${nama}${topik ? `: ${topik}` : ''}`, 90); const mulaiAt = Date.now();
  const rid = `rpt-${mulaiAt.toString(36)}-${Math.random().toString(36).slice(2, 6)}`; conv.rapatId = rid; conv.rapatTutup = null;   // id baru tiap rapat
  const kontrak = (selesai) => ({ versi: 2, id: rid, judul, bentuk, ketua: speakerOf(ketua), peserta: semuaPeserta.map((e) => e.id), pesertaDetail: semuaPeserta.map((e) => speakerOf(e)), ...tempat, divisi: divisiIds, divisiNama: nama, pemain: true, ruang, aktif: !selesai, selesai, mulaiAt, dilewati: siap.dilewati, dibatasi: siap.dibatasi, ...(selesai ? { selesaiAt: Date.now() } : {}) });
  // status rapat tercatat SEBELUM giliran pertama: pesan/klik kedua tidak bisa memulai rapat kedua, dan "akhiri" selalu menemukan rapatnya
  const ra = conv.rapatAktif = { kontrak: kontrak(false), judul, ketuaId: ketua.id, pesertaIds: semuaPeserta.map((e) => e.id), catatan: [], ringkasan: '', terakhir: Date.now(), boot: BOOT, sibuk: true, menutup: false, batal: false, jumlahSela: 0 };
  const catatan = ra.catatan; const thread = []; const prior = [];
  // `kickoff` = tanda "rapat tanpa catatan rapat mesin": tanpanya collab.sweepOrphanMeetings (tiap tick) langsung memulangkan peserta
  for (const e of semuaPeserta) { e.meetingUntil = mulaiAt + RAPAT_IDLE_MS; e.kickoff = true; engine.setStatus(e, 'meeting', `Rapat: ${clip(judul, 40)}`, e.currentTaskId); }
  store.save();
  if (ctx.emit) ctx.emit({ jenis: 'rapat', rapat: kontrak(false) });
  const keterangan = keteranganPeserta(siap); const t0 = Date.now();
  const { bicara } = pembicara(conv, args, ctx, ra, t0);
  const opsiRapat = (labels) => [o('rapat:akhiri', 'Akhiri rapat'), ...saveSugg(conv, labels)];
  const extra = () => ({ rapat: kontrak(false), ...(lama ? { rapatSebelumnya: lama.selesai } : {}) });
  try {
    if (!anggota.length && !ketua.isMaster) {   // rapat berdua dengan satu orang: dia sendiri yang bicara, tanpa ringkasan moderator
      const k = keahlian(ketua);
      const say = await bicara(ketua, `Rapat berdua dengan pemilik tentang "${tema}"`, `Pemilik mengajakmu rapat berdua tentang "${tema}". Sambut singkat sebagai ${ketua.title} dan tanyakan atau sebut apa yang akan dibahas (maksimal 3 kalimat). ${adaDiRapat}`, `Aku ${ketua.name.split(' ')[0]}, ${ketua.title}${k ? ` (${k})` : ''}. Aku siap rapat denganmu soal "${tema}". Mau mulai dari mana?`);
      catatan.push(`${ketua.name}: ${clip(say, 400)}`); thread.push(item(ketua, say, { options: opsiRapat(['Lanjut bahas']) })); log(conv, thread);
      ra.sibuk = false; ra.terakhir = Date.now(); store.save();
      return respond(conv, thread, extra());
    }
    const daftar = join(anggota.map((e) => e.name.split(' ')[0]));
    const antrian = db().tasks.filter((t) => divisiIds.includes(t.divisionId) && OPEN_T.has(t.status)).slice(0, 4).map((t) => clip(t.title, 70));
    const selesaiN = db().tasks.filter((t) => divisiIds.includes(t.divisionId) && t.status === 'done').length;
    const dataAgenda = antrian.length ? `Pekerjaan yang benar-benar terbuka: ${antrian.join('; ')}.${selesaiN ? ` Sudah selesai: ${selesaiN} tugas.` : ''}` : 'Belum ada pekerjaan terbuka yang tercatat untuk divisi ini; jangan mengarang pekerjaan atau angka.';
    const agendaCad = antrian.length ? `(1) ${antrian.slice(0, 2).join('; ')}, (2) pandangan tiap anggota dari perannya, (3) keputusan dan tindak lanjut` : `(1) ${tema}, (2) pandangan tiap anggota dari perannya, (3) keputusan dan tindak lanjut`;
    const buka = await bicara(ketua, `Rapat ${nama}: pembukaan agenda "${tema}"`, `Kamu ketua rapat ${nama}. Buka rapat: sebut 2 sampai 3 butir agenda singkat tentang "${tema}" lalu persilakan ${daftar} bicara. ${dataAgenda} Maksimal 4 kalimat. ${adaDiRapat}`,
      `Aku buka rapat ${nama}. Agenda singkat: ${agendaCad}. Aku persilakan ${daftar} bicara.`, { persona: ketua.isMaster ? paPersona(ketua) : undefined });
    thread.push(item(ketua, keterangan ? `${buka}\n\n_${keterangan}_` : buka)); prior.push(`${ketua.name}: ${clip(buka, 300)}`); catatan.push(`${ketua.name} (membuka): ${clip(buka, 400)}`);
    if (keterangan) catatan.push(`Catatan peserta: ${keterangan}`);
    for (const [i, e] of anggota.entries()) {
      if (ra.batal) break;
      const tg = tugasDari(e);
      const say = await bicara(e, `Rapat ${nama}: giliran ${e.name} (${e.title}) untuk topik "${tema}"`, `Ini rapat ${nama} dengan topik "${tema}". Beri update atau pendapat singkat (2 sampai 3 kalimat) yang spesifik dari perananmu sebagai ${e.title}, jangan mengulang agenda ketua. ${tg.length ? `Pekerjaanmu yang terbuka: ${tg.join('; ')}.` : 'Kamu belum punya pekerjaan terbuka yang tercatat; jangan mengarang progres atau angka, cukup beri sudut pandang dari keahlianmu.'} ${adaDiRapat} Yang sudah bicara:\n${prior.join('\n')}`,
        cadanganPeran(e, tema, tg, i), { unik: true });
      thread.push(item(e, say)); prior.push(`${e.name}: ${clip(say, 300)}`); catatan.push(`${e.name} (${e.title}): ${clip(say, 400)}`);
    }
    if (ra.batal) { ra.ringkasan = 'Rapat diakhiri pemilik sebelum putaran pertama selesai.'; return await akhiriInti(conv, args, ctx, { depan: thread }); }
    const tutup = await bicara(ketua, `Rapat ${nama}: ringkasan putaran pertama`, `Sebagai ketua, tutup putaran pertama: ringkas apa yang disampaikan tiap orang, sebut keputusan yang benar-benar muncul (bila belum ada, katakan belum ada) dan satu atau dua tindak lanjut. Maksimal 5 kalimat, orang pertama ("Kita sepakati...", "Aku ringkas..."). Tawarkan pemilik menyela atau mengakhiri rapat. ${adaDiRapat} Pendapat:\n${prior.join('\n')}`,
      `Aku ringkas: ${anggota.length + 1} orang hadir (${join([ketua, ...anggota].map((e) => e.name.split(' ')[0]))}) dan tiap orang sudah menyampaikan bagiannya. Keputusan belum ada, tindak lanjut dan penanggung jawab perlu kamu tentukan. Kamu boleh menyela atau bertanya kapan saja; tekan "Akhiri rapat" bila sudah cukup.`, { persona: ketua.isMaster ? paPersona(ketua) : undefined });
    thread.push(item(ketua, `**Ringkasan rapat**\n${tutup}`, { options: opsiRapat(['Lanjut bahas', 'Apa tindak lanjutnya?']) }));
    ra.ringkasan = tutup; log(conv, thread);
    if (ra.batal) return await akhiriInti(conv, args, ctx, { depan: [] });
    ra.sibuk = false; ra.terakhir = Date.now(); store.save();   // rapat TETAP berjalan: pemilik boleh menyela; berakhir lewat "Akhiri rapat" (notulen tersimpan, peserta pulang) atau otomatis 10 menit tanpa kegiatan
    return respond(conv, thread, extra());
  } catch (err) {
    console.warn('[rapat] galat di tengah rapat, ditutup bersih:', err.message);
    catatan.push('(Rapat dihentikan karena kendala teknis.)'); ra.batal = true; ra.ringkasan = ra.ringkasan || 'Rapat dihentikan karena kendala teknis; pembicaraan sebelumnya tercatat.';
    return await akhiriInti(conv, args, ctx, { depan: thread });
  } finally { if (conv.rapatAktif === ra) { ra.sibuk = false; ra.terakhir = Date.now(); } store.save(); }
}
/** pintu niat rapat: divisi/orang jelas -> rapat sungguhan lewat gerbang; belum jelas -> satu pertanyaan + pemilih */
async function rapatMasuk(conv, args, ctx, text) {
  addMsg(conv, { role: 'user', text }); conv.rapatTunggu = null;
  const topik = topikRapat(text); const semua = /\b(semua|seluruh)\s+(divisi|tim|bagian)\b/.test(router.norm(text));
  const orang = orangRapat(text); const divs = divisiRapat(text);
  let p = null;
  if (semua) p = pesertaSemua(topik, args.userId);
  else if (orang.length) p = pesertaOrang(orang, args.userId);
  else if (divs.length >= 2) p = pesertaAntar(divs, topik, args.userId);
  else if (divs.length === 1) { p = pesertaDivisi(divs[0], topik); if (!p) return soraSays(conv, `Belum ada anggota ${divs[0].name} yang aktif untuk dihadirkan sekarang. Mau rapat dengan divisi lain?`, [o('rapat:mulai', 'Pilih rapat lain', true)]); }
  else if ((conv.goal !== 'auto' || conv.eksplisit === true) && conv.agents.length >= 1) p = pesertaOrang(conv.agents.map(emp).filter(Boolean), args.userId);   // penerima yang dipilih pengguna sendiri
  if (!p) return rapatTanya(conv, text);
  conv.rapatTopik = topik;
  return await mulaiRapat(conv, args, ctx, p, text);
}
async function turnInti(args) {
  const { userId, sessionId } = args; let choiceId = args.choiceId || '';
  if (!userId) throw new Error('userId wajib');
  const ctx = { emit: typeof args.emit === 'function' ? args.emit : null };
  const conv = getConv(userId, sessionId, args.source || 'web');
  await compact(conv);
  conv.source = conv.source || args.source || 'web';
  let text = clip(args.input, 2000);
  try {
    if (choiceId === 'poll' && conv.galatTeks) { text = conv.galatTeks; conv.galatTeks = null; choiceId = ''; const l = conv.msgs.at(-1); if (l?.role === 'user' && l.text === text) conv.msgs.pop(); }   // "Coba lagi" setelah galat mengulang pesan yang gagal
    if (args.rapatPilihan && typeof args.rapatPilihan === 'object') return await rapatDariPilihan(conv, args, ctx, args.rapatPilihan);
    if (choiceId.startsWith('ces:')) text = conv.sugg?.[Number(choiceId.slice(4))] || '';
    else if (choiceId.startsWith('pilih:')) { addMsg(conv, { role: 'user', text: ['sora', 'aray'].includes(choiceId.slice(6)) ? 'aray saja' : emp(choiceId.slice(6))?.name || 'Pilihanku' }); return await resolvePending(conv, args, ctx, choiceId.slice(6)); }
    else if (choiceId.startsWith('gen:')) { addMsg(conv, { role: 'user', text: `Buatkan ${src.DOC_TYPES[choiceId.slice(4)]?.label?.toLowerCase() || 'dokumen'}` }); return await generate(conv, args, ctx, choiceId.slice(4)); }
    else if (choiceId.startsWith('doc:simpan:')) return saveDocNote(conv, args, choiceId.slice(11));
    else if (choiceId.startsWith('doc:tugas:')) return await notulensiJadiTugas(conv, args, choiceId.slice(10));
    else if (choiceId.startsWith('rapat:')) {
      const id = choiceId.slice(6);
      if (id === 'akhiri') return await rapatAkhiri(conv, args, ctx, 'Akhiri rapat');
      if (id === 'lanjut') { addMsg(conv, { role: 'user', text: 'Lanjutkan rapat' }); conv.rapatGanti = null; const lm = rapatAktifPengguna(userId)?.rapatAktif; return soraSays(conv, lm ? 'Baik, rapat yang berjalan dilanjutkan. Kamu boleh menyela kapan saja.' : 'Tidak ada rapat yang sedang berjalan sekarang.', lm ? [o('rapat:akhiri', 'Akhiri rapat')] : [o('rapat:mulai', 'Mulai rapat', true)], lm ? { rapat: lm.kontrak } : {}); }
      if (id === 'ganti') {
        const g = conv.rapatGanti; addMsg(conv, { role: 'user', text: 'Ganti rapat' });
        if (!g) return soraSays(conv, 'Tidak ada rapat pengganti yang menunggu. Mau pilih rapat baru?', [o('rapat:mulai', 'Pilih rapat', true)]);
        const ketua = emp(g.ketuaId); const anggota = g.anggotaIds.map(emp).filter(Boolean); conv.rapatTopik = g.topik;
        if (!ketua) { conv.rapatGanti = null; return soraSays(conv, 'Peserta rapat pengganti sudah tidak ada. Pilih rapat lagi, ya.', [o('rapat:mulai', 'Pilih rapat', true)]); }
        return await mulaiRapat(conv, args, ctx, { ketua, anggota, nama: g.nama, bentuk: g.bentuk, divisiIds: g.divisiIds }, g.text, { paksa: true });
      }
      if (id === 'mulai' || id === 'gantipilih') { addMsg(conv, { role: 'user', text: id === 'mulai' ? 'Mulai rapat' : 'Ganti rapat' }); return rapatTanya(conv, 'mulai rapat', { ganti: id === 'gantipilih' }); }
      const div = db().divisions.find((d) => d.id === id);
      addMsg(conv, { role: 'user', text: id === 'semua' ? 'Rapat semua divisi' : `Rapat ${div?.name || 'divisi'}` });
      return await rapatDariId(conv, args, ctx, id);
    }
    else if (choiceId.startsWith('staf:')) { addMsg(conv, { role: 'user', text: choiceId === 'staf:ya' ? 'Ya, jalankan' : choiceId === 'staf:batal' ? 'Batal' : 'Pilihanku' }); return await stafPilihan(conv, args, choiceId); }
    else if (choiceId) return decorate(conv, args, await pemandu.innerTurn({ ...args, sessionId: conv.id }));   // tombol alur kerja (konfirmasi, hasil, otomasi)
    if (!text) return decorate(conv, args, await pemandu.innerTurn({ ...args, sessionId: conv.id }));
    // perintah lanjutan untuk dokumen yang baru dibuat ("buat lebih singkat", "tambah contoh")
    const doc = conv.docMode && conv.docs.find((d) => d.id === conv.docMode);
    if (doc && src.REVISE_RE.test(text) && !chat.isQuestion(text)) { addMsg(conv, { role: 'user', text }); return await reviseDoc(conv, args, ctx, doc, text); }
    conv.docMode = null;
    // sedang mengisi formulir kemampuan staf: ketikan menjawab pertanyaan terakhir, kecuali pengguna bertanya lain atau membatalkan
    if (conv.staf) {
      if (conv.staf.tanya && !chat.isQuestion(text) && !/^\s*(batal|tidak usah|nggak usah|jangan)\b/i.test(text)) { addMsg(conv, { role: 'user', text }); const r = await stafKetik(conv, args, text); if (r) return r; }
      else conv.staf = null;
    }
    // niat rapat = niat tersendiri (bukan obrolan, bukan mode kerja): tidak dijawab satu agen sendirian. Kecuali pengguna menyebut orang tertentu / memilih penerima sendiri.
    // pertanyaan "Rapat mana?" menunggu jawaban ketikan (nomor, nama divisi, semua, batal); rapat berjalan: akhiri / sela / minta ganti
    if (!choiceId || choiceId.startsWith('ces:')) {
      if (!conv.rapatAktif && AKHIRI_RAPAT_EKSPLISIT.test(text)) return await rapatAkhiri(conv, args, ctx, text);   // "akhiri rapat" tanpa rapat berjalan: jawab jujur, jangan membuka rapat baru
      if (conv.rapatTunggu) { const r = await rapatPilih(conv, args, ctx, text); if (r) return r; }
      const ra = conv.rapatAktif;
      if (ra) {
        if (AKHIRI_RAPAT.test(text)) return await rapatAkhiri(conv, args, ctx, text);
        const mulaiBaru = router.niatRapat(text) && !chat.TUNDA.test(text);
        const adaTarget = mulaiBaru && (divisiRapat(text).length || orangRapat(text).length || /\b(semua|seluruh)\s+(divisi|tim|bagian)\b/.test(router.norm(text)));
        if (mulaiBaru && !adaTarget) { addMsg(conv, { role: 'user', text }); return soraSays(conv, `Rapat "${ra.judul}" masih berjalan. Mau kuakhiri dulu, atau diganti dengan rapat lain?`, [o('rapat:akhiri', 'Akhiri dulu'), o('rapat:gantipilih', 'Ganti rapat', true), o('rapat:lanjut', 'Lanjutkan rapat ini')], { rapat: ra.kontrak }); }
        if (!adaTarget) return await rapatSela(conv, args, ctx, text);
        // rapat lain disebut jelas: lanjut ke gerbang mulaiRapat (menawarkan Ganti rapat / Akhiri dulu, tanpa menutup apa pun lebih dulu)
      }
    }
    if ((!choiceId || choiceId.startsWith('ces:')) && router.niatRapat(text) && !chat.TUNDA.test(text)) {
      if (pemandu.stageOf(userId, conv.id) !== 'start') pemandu.abandon(userId, conv.id);

      return await rapatMasuk(conv, args, ctx, text);   // perorangan, satu divisi, antar divisi, semua divisi, atau penerima pilihan pengguna
    }
    const stage = pemandu.stageOf(userId, conv.id);
    const plan0 = router.route(text, world());
    // di tengah usulan atau hasil: ketikan diurus alur itu, kecuali jelas menyebut orang lain
    if (stage !== 'start') {
      const byName = router.nameHits(text, db().employees.filter((e) => e.type === 'ai' && !e.isPA && !e.isMaster)).length > 0;
      if (!(byName && plan0.kind === 'agents' && ['topic', 'ask', 'confirm'].includes(stage))) { addMsg(conv, { role: 'user', text }); return decorate(conv, args, await pemandu.innerTurn({ ...args, sessionId: conv.id })); }
      pemandu.abandon(userId, conv.id);
    }
    addMsg(conv, { role: 'user', text });
    const ctl = await control(conv, args, text); if (ctl) return ctl;
    if (stage === 'start') {   // permintaan berhitung/menyusun berangka: jalankan kemampuan staf yang cocok (konfirmasi dipaksa bila berdampak)
      const m = await stafMod.cocok(text, { userId });
      if (m) { const x = await stafMod.isi(m.cap, text); return await stafLanjut(conv, args, m, x.isian, !x.dariModel); }
    }
    const dt = (conv.sources.length || /notulen/i.test(text)) ? docTypeFrom(text) : null;   // perintah ketikan untuk dokumen dari sumber ("buatkan ringkasan") sama dengan menekan tombol aksinya
    if (dt && chat.wantsWork(text)) return await generate(conv, args, ctx, dt);
    const aray = db().employees.find((e) => e.isMaster);
    if (aray && !((conv.goal !== 'auto' || conv.eksplisit === true) && conv.agents.length > 0) && (SEBUT_ARAY_UJI.test(text) || router.nameHits(text, [aray]).length)) return await koordinasiAray(conv, args, ctx, text, aray);   // @aray: koordinator lintas divisi (hanya bila disebut)
    const sudahPilih = (conv.goal !== 'auto' || conv.eksplisit === true) && conv.agents.length > 0;   // pengguna memilih orangnya sendiri
    if (chat.wantsWork(text) && !(sudahPilih && kontenSingkat(text))) return await finishInner(conv, args, ctx, text);   // kerja eksplisit: asisten utama, lewat kalimat konfirmasi (permintaan tulisan singkat kepada orang yang dipilih dijawab orang itu langsung, bukan dialihkan ke asisten utama)
    // PRIORITAS PENERIMA: (1) tujuan eksplisit (chip peserta, kontak di Pesan) > (2) orang yang disapa/disebut namanya > (3) orang yang sedang difokus/diikuti di Kantor 3D > (4) topik/peran > (5) peserta yang sudah diajak > (6) asisten utama.
    // Sora (asisten utama) bukan tokoh default: ia menjawab hanya bila tidak ada yang cocok, atau pesannya soal mengatur/koordinasi.
    const fokus = fokusOf(args.fokus);
    const eksplisit = (conv.goal !== 'auto' || conv.eksplisit === true) && conv.agents.length > 0;
    const disebut = router.nameHits(text, db().employees.filter((e) => e.type === 'ai' && !e.isPA && !e.isMaster)).length > 0;
    if (!eksplisit && !disebut && !fokus && !conv.agents.length && (chat.SAPAAN.test(text) || chat.TERIMA.test(text) || chat.TENTANG.test(text))) return await finishInner(conv, args, ctx, text);
    let plan;
    if (eksplisit) plan = { kind: 'agents', agents: conv.agents.slice(0, conv.goal === 'agen' ? 1 : 3), meeting: router.MEETING_RE.test(router.norm(text)), sticky: true };
    else if (disebut) plan = plan0;
    else if (fokus) plan = { kind: 'agents', agents: [fokus.id], meeting: false, fokus: true };
    else plan = plan0;
    if (plan.kind === 'agents' && !eksplisit && !disebut && !fokus && !plan.sticky) plan = { ...plan, delegasi: true };   // pilihan berdasar topik = delegasi oleh aray
    if (plan.kind === 'none' && conv.agents.length && conv.goal === 'auto') plan = { kind: 'agents', agents: conv.agents.slice(-1), meeting: false, sticky: true };   // yang terakhir diajak melanjutkan sampai pengguna berkata cukup; satu balasan = satu jawaban (bukan 2-3 orang sekaligus)
    if (plan.kind === 'ambiguous') return ask(conv, text, plan);
    if (plan.kind === 'siapa') {
      if (!plan.candidates?.length) return await finishInner(conv, args, ctx, text);
      conv.pending = { text, agents: [], meeting: false };
      return soraSays(conv, `Yang paling cocok untuk itu: ${join(plan.why)}. Mau kutanyakan ke salah satunya?`, [...plan.candidates.slice(0, 3).map((e, i) => o(`pilih:${e.id}`, `Tanya ${e.name}`, i === 0)), o('pilih:aray', 'aray saja')], { pilihanGanda: true });
    }
    if (plan.kind === 'agents') return await involve(conv, args, ctx, text, plan);
    return await finishInner(conv, args, ctx, text);
  } catch (err) {
    if (err.code === 404) throw err;
    console.warn('[chat] giliran gagal:', err.message); try { conv.galatTeks = text || null; } catch { /* abaikan */ }
    return { sessionId: conv.id, convId: conv.id, kind: 'error', say: 'Ada yang belum berhasil. Kamu bisa coba lagi, atau mulai percakapan baru.', options: [o('poll', 'Coba lagi', true), o('new', 'Mulai dari awal')], delegate: false, freeText: true, undo: false, step: { now: 1, of: 4 }, quota: pemandu.quota() };
  }
}

// ───────────────────────── operasi daftar percakapan ─────────────────────────
export function create(userId, { tujuan = 'auto', agen = [], judul = '', source = 'web' } = {}) {
  const c = getConv(userId, null, source);
  if (['auto', 'agen', 'tim'].includes(tujuan)) c.goal = tujuan;
  c.agents = agen.filter((id) => emp(id)?.type === 'ai').slice(0, 4);
  if (c.goal === 'agen') c.agents = c.agents.slice(0, 1);
  if (judul) { c.title = clip(judul, 80); c.titleAuto = false; }
  store.save();
  return view(c);
}
export function update(userId, id, { judul, status, tujuan, agen, eksplisit } = {}) {
  const c = find(userId, id);
  if (typeof judul === 'string' && judul.trim()) { c.title = clip(judul, 80); c.titleAuto = false; }
  if (['aktif', 'arsip'].includes(status)) c.status = status;
  if (['auto', 'agen', 'tim'].includes(tujuan)) c.goal = tujuan;   // riwayat tidak hilang; agen baru ikut membaca konteks lewat transkrip
  if (Array.isArray(agen)) c.agents = agen.filter((x) => emp(x)?.type === 'ai').slice(0, c.goal === 'agen' ? 1 : 4);
  if (typeof eksplisit === 'boolean') c.eksplisit = eksplisit && c.agents.length > 0;   // penerima yang dipilih pengguna (chip/@): mengalahkan nama, fokus, dan topik
  if (!c.agents.length) c.eksplisit = false;
  c.updatedAt = Date.now(); store.save();
  return view(c);
}
export function remove(userId, id) { const c = find(userId, id); if (c.rapatAktif) tutupRapat(c, { userId }, { emit: null }, { alasan: 'percakapan dihapus' }); delete C().convs[c.id]; pemandu.dropSession(userId, id); store.save(); return { ok: true }; }
export function detail(userId, id) {
  sapuRapat();
  const c = find(userId, id);
  return { ...view(c), ...rapatDetail(c), sumber: c.sources.map(src.viewSource), dokumen: c.docs.map(docView), pesan: c.msgs.slice(-100).map((m) => ({ id: m.id, waktu: m.t, peran: m.role, pembicara: m.speaker, teks: m.text, jenis: m.kind, ...(m.umpan ? { umpan: m.umpan } : {}), ...(m.dokumenId ? { dokumenId: m.dokumenId } : {}) })) };
}
/** ulangi jawaban terakhir atau ubah pesan pengguna terakhir: riwayat dimundurkan ke sebelum pesan itu, lalu dikirim lagi lewat mesin yang sama (aliran SSE) */
export function rewind(userId, id, { teks = '' } = {}) {
  const c = find(userId, id);
  let i = c.msgs.length - 1; while (i >= 0 && c.msgs[i].role !== 'user') i--;
  if (i < 0) throw Object.assign(new Error('Belum ada pesan yang bisa diulang.'), { code: 400 });
  if (c.msgs.slice(i + 1).some((m) => m.kind && m.kind !== 'chat') || c.pending || c.docMode) throw Object.assign(new Error('Pesan ini sudah memicu pekerjaan atau dokumen, jadi tidak bisa diulang. Tulis pesan baru saja.'), { code: 409 });
  const r = pemandu.rewindChat(userId, id); if (!r.ok) throw Object.assign(new Error('Sedang ada pekerjaan atau konfirmasi, jadi pesan ini tidak bisa diulang.'), { code: 409 });
  const asli = c.msgs[i].text; c.msgs.splice(i); c.updatedAt = Date.now(); store.save();
  return { teks: String(teks || '').trim() || asli };
}
/** umpan balik pada satu jawaban: 'suka' | 'kurang' | '' (hapus); disimpan di pesan itu */
export function umpan(userId, id, { pesanId, nilai = '' } = {}) {
  const c = find(userId, id); const m = c.msgs.find((x) => x.id === pesanId && x.role !== 'user');
  if (!m) throw Object.assign(new Error('Jawaban tidak ditemukan.'), { code: 404 });
  if (nilai) m.umpan = nilai === 'suka' ? 'suka' : 'kurang'; else delete m.umpan;
  store.save(); return { ok: true, umpan: m.umpan || '' };
}
export function participants(userId, id, { tambah = [], hapus = [], eksplisit } = {}) {
  const c = find(userId, id);
  c.agents = [...new Set([...c.agents.filter((x) => !hapus.includes(x)), ...tambah.filter((x) => emp(x)?.type === 'ai')])].slice(0, c.goal === 'agen' ? 1 : 4);
  if (typeof eksplisit === 'boolean') c.eksplisit = eksplisit && c.agents.length > 0;
  if (!c.agents.length) c.eksplisit = false;
  c.updatedAt = Date.now(); store.save();
  return view(c);
}
/** saran kontekstual "Disarankan": orang yang cocok dengan topik terakhir yang belum ikut */
export function recommended(userId, id) {
  const c = find(userId, id);
  const text = c.msgs.filter((m) => m.role === 'user').slice(-3).map((m) => m.text).join(' ');
  const sc = router.scoreDivisions(text, world()).slice(0, 3);
  return sc.map((x) => db().employees.find((e) => e.id === x.division.leadId)).filter((e) => e && !c.agents.includes(e.id)).map((e) => speakerOf(e));
}
export const suggest = (q) => router.suggest(q, world());
/** "kabar": notifikasi aktivitas, daftar terpisah dari percakapan */
export function news(limit = 30) {
  return (db().events || []).filter((e) => e.type !== 'message').slice(-limit * 2).reverse().slice(0, limit).map((e) => ({ id: e.id, waktu: e.t, jenis: e.type, teks: chat.rapikan(e.text) }));
}
/** tambah arahan pada pekerjaan yang sedang berjalan di percakapan ini, atau hentikan */
export async function taskControl(userId, id, { aksi, teks = '' }) {
  const c = find(userId, id);
  if (aksi === 'hentikan') { const r = await pemandu.innerTurn({ userId, sessionId: c.id, choiceId: 'cancel' }); return { ok: true, say: r.say }; }
  if (aksi === 'arahan') {
    const g = pemandu.goalOf(userId, id); if (!g || g.status === 'done') return { ok: false, pesan: 'Belum ada pekerjaan yang sedang berjalan di percakapan ini.' };
    const note = clip(teks, 500); if (!note) return { ok: false, pesan: 'Tulis arahannya dulu.' };
    g.log = g.log || []; g.log.push({ t: Date.now(), actorId: userId, type: 'comment', text: note });
    if (g.status !== 'done') g.description += `\n\n[Arahan tambahan]: ${note}`;
    store.upsert('tasks', g);
    return { ok: true, pesan: 'Arahan ditambahkan.' };
  }
  if (aksi === 'jeda' || aksi === 'lanjut') return pemandu.setPaused(userId, id, aksi === 'jeda') ? { ok: true, pesan: aksi === 'jeda' ? 'Pekerjaan dijeda: bagian yang sudah berjalan tetap selesai, sisanya menunggu.' : 'Pekerjaan dilanjutkan.' } : { ok: false, pesan: 'Belum ada pekerjaan yang sedang berjalan di percakapan ini.' };
  return { ok: false, pesan: 'Aksi tidak dikenal. Pilih: jeda, lanjut, arahan, atau hentikan.' };
}

/** layar awal obrolan: sapaan singkat dan beberapa chip saran dinamis (bukan menu kartu): lanjutan percakapan, hasil yang menunggu, ide dari profil, dan sesuai jam */
export function awal(userId) {
  const h = pemandu.home(userId); const chips = [];
  const last = Object.values(C().convs).filter((c) => c.userId === userId && c.status === 'aktif' && c.msgs.length >= 2).sort((a, b) => b.updatedAt - a.updatedAt)[0];
  if (last) chips.push({ label: `Lanjutkan: ${clip(last.title, 36)}`, aksi: 'buka', ref: last.id });
  const menunggu = db().approvals.filter((a) => a.status === 'pending' && a.kind === 'review' && a.approverId === userId).length;
  if (menunggu) chips.push({ label: `${menunggu} hasil menunggu kamu`, aksi: 'ke', ref: 'tasks' });
  const nama = h.profile?.items?.find((i) => i.key === 'nama')?.value;
  chips.push({ label: 'Mulai rapat', aksi: 'kirim' });
  chips.push({ label: nama ? `Ide konten untuk ${clip(nama, 30)}` : 'Jelaskan sesuatu yang baru untukku', aksi: 'kirim' });
  const jam = new Date().getHours();
  chips.push({ label: jam < 11 ? 'Bantu aku merencanakan hari ini' : jam < 17 ? 'Apa yang sudah beres hari ini?' : 'Apa yang perlu disiapkan untuk besok?', aksi: 'kirim' });
  chips.push({ label: 'Bantu aku menulis pesan', aksi: 'kirim' });
  return { say: h.say, chips: chips.slice(0, 4), quota: h.quota };
}

// ───────────────────────── sumber ─────────────────────────
export function sources(userId, id) { const c = find(userId, id); return { sumber: c.sources.map(src.viewSource) }; }
export function addSources(userId, id, b = {}) {
  const c = find(userId, id); let s;
  if (b.catatanId) {
    const n = db().notes.find((x) => x.id === b.catatanId);
    if (!n || !brain.canRead(n, { employeeId: userId })) throw Object.assign(new Error('Catatan tidak ditemukan'), { code: 404 });
    s = src.addSource(c, { judul: n.title, teks: n.content, jenis: 'catatan', ref: n.id });
  } else if (b.tugasId) {
    const t = db().tasks.find((x) => x.id === b.tugasId);
    if (!t || !(t.output || t.summary)) throw Object.assign(new Error('Hasil itu tidak ditemukan'), { code: 404 });
    s = src.addSource(c, { judul: t.title, teks: t.output || t.summary, jenis: 'hasil', ref: t.id });
  } else s = src.addSource(c, { judul: b.judul, teks: b.teks, jenis: b.jenis === 'berkas' ? 'berkas' : 'teks' });
  c.updatedAt = Date.now(); store.save();
  return { sumber: c.sources.map(src.viewSource), ditambah: src.viewSource(s, c.sources.length - 1) };
}
export function dropSource(userId, id, sid) { const c = find(userId, id); if (!src.removeSource(c, sid)) throw Object.assign(new Error('Sumber tidak ditemukan'), { code: 404 }); store.save(); return { sumber: c.sources.map(src.viewSource) }; }
export function docFile(userId, id, docId) {
  const c = find(userId, id); const d = c.docs.find((x) => x.id === docId); if (!d) throw Object.assign(new Error('Dokumen tidak ditemukan'), { code: 404 });
  return { nama: `${router.norm(d.judul).replace(/ /g, '-').slice(0, 60) || 'dokumen'}.md`, judul: d.judul, isi: d.isi };
}

pemandu.setFront(turn);   // web, Telegram, Discord, dan Kantor 3D memanggil pemandu.turn: sekarang menuju mesin ini

// ───────────────────────── rute (kompatibel mundur dengan /api/pemandu/* dan /api/orchestrate) ─────────────────────────
const who = (b) => b.userId || db().settings.currentUserId;
const sendArgs = (b, p, extra = {}) => ({ userId: who(b), sessionId: p.id, input: b.teks, choiceId: b.pilihan, rapatPilihan: b.rapatPilihan, canAutomate: b.canAutomate !== false, source: b.sumber || 'web', fokus: b.fokus || undefined, ...extra });
export const routes = [
  ['GET', '/api/chat/conversations', (b, p, url) => ({ percakapan: list(who(b), { q: url.searchParams.get('q') || '', status: url.searchParams.get('status') || 'aktif' }) })],
  ['POST', '/api/chat/conversations', (b) => create(who(b), { tujuan: b.tujuan, agen: b.agen || [], judul: b.judul })],
  ['GET', '/api/chat/conversations/:id', (b, p) => detail(who(b), p.id)],
  ['PATCH', '/api/chat/conversations/:id', (b, p) => update(who(b), p.id, b)],
  ['DELETE', '/api/chat/conversations/:id', (b, p) => remove(who(b), p.id)],
  ['POST', '/api/chat/conversations/:id/send', (b, p) => turn(sendArgs(b, p))],
  // streaming: peristiwa SSE mulai{speaker} -> delta{teks} -> alat{alat} -> selesai{respons} (atau galat). Pemasang rute (index.js) menjalankan fungsi __sse di ruang kerja yang benar.
  ['POST', '/api/chat/conversations/:id/stream', (b, p) => ({ __sse: async (emit) => { try { const r = await turn(sendArgs(b, p, { emit })); emit({ jenis: 'selesai', respons: r }); } catch (err) { emit({ jenis: 'galat', pesan: err.code === 404 ? 'Percakapan tidak ditemukan.' : 'Ada yang belum berhasil. Coba lagi.' }); } } })],
  ['POST', '/api/chat/conversations/:id/ulang', (b, p) => { const { teks } = rewind(who(b), p.id, {}); return { __sse: async (emit) => { try { const r = await turn(sendArgs({ ...b, teks }, p, { emit })); emit({ jenis: 'selesai', respons: r }); } catch (err) { emit({ jenis: 'galat', pesan: 'Ada yang belum berhasil. Coba lagi.' }); } } }; }],
  ['POST', '/api/chat/conversations/:id/ubah', (b, p) => { const { teks } = rewind(who(b), p.id, { teks: b.teks }); return { __sse: async (emit) => { try { const r = await turn(sendArgs({ ...b, teks }, p, { emit })); emit({ jenis: 'selesai', respons: r }); } catch (err) { emit({ jenis: 'galat', pesan: 'Ada yang belum berhasil. Coba lagi.' }); } } }; }],
  ['GET', '/api/chat/laporan', (b) => laporan(who(b))],
  ['POST', '/api/chat/laporan/:id/baca', (b, p) => laporanBaca(who(b), p.id)],
  ['POST', '/api/chat/conversations/:id/umpan', (b, p) => umpan(who(b), p.id, b)],
  ['POST', '/api/chat/conversations/:id/peserta', (b, p) => participants(who(b), p.id, b)],
  ['GET', '/api/chat/conversations/:id/disarankan', (b, p) => ({ disarankan: recommended(who(b), p.id) })],
  ['POST', '/api/chat/conversations/:id/tugas', (b, p) => taskControl(who(b), p.id, b)],
  ['GET', '/api/chat/conversations/:id/sumber', (b, p) => sources(who(b), p.id)],
  ['POST', '/api/chat/conversations/:id/sumber', (b, p) => addSources(who(b), p.id, b)],
  ['DELETE', '/api/chat/conversations/:id/sumber/:sid', (b, p) => dropSource(who(b), p.id, p.sid)],
  ['GET', '/api/chat/conversations/:id/dokumen/:docId', (b, p) => docFile(who(b), p.id, p.docId)],
  ['GET', '/api/percakapan', (b) => list(who(b), { status: 'aktif' }).map((c) => ({ id: c.id, judul: c.judul, tujuan: c.tujuan, waktu: c.waktu, peserta: c.peserta.map((p) => p.id) }))],
  ['GET', '/api/chat/awal', (b) => awal(who(b))],
  ['GET', '/api/chat/rapat/pemilih', (b) => pemilihRapat(who(b))],
  ['GET', '/api/chat/saran', (b, p, url) => ({ saran: suggest(url.searchParams.get('q') || '') })],
  ['GET', '/api/chat/kabar', () => ({ kabar: news() })],
];
