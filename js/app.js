// UI: render string-template + event delegation. Tanpa framework dan tanpa build step.

import { CAT_HTML, hopCat } from './cat.js';
import { playCatSound } from './catsound.js';
import { PASSING, MAX, PHASE_B_NOTE, STUDY_DAYS_COUNT, SYNC } from './config.js';
import { loadConfig, saveConfig, clearConfig, newCode, pull, push, decide, inviteCode } from './sync.js';
import { todayWIB, formatDay, formatRange, weekdayShort, diffDays } from './dates.js';
import {
  buildSchedule, nextSession, isDone, progress, doneCount, setSessionDone, setItem, phaseLabel,
  currentGroupKey, restoreSession, scoreResult, scoreError, latestTryout, countdown, milestoneStatus,
} from './schedule.js';
import { load, save, clear, defaultState, exportJSON, parseImport, validStudyDays, normalize } from './store.js';
import { TIMELINE } from '../data/timeline.js';
import { needsNote } from '../data/curriculum.js';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Ikon fungsional (SVG inline, garis 2px). Hanya penanda bagian penting; bukan dekorasi.
const ICONS = {
  home: '<path d="M3 11 12 3l9 8v10H3z"/><path d="M9 21v-6h6v6"/>',
  note: '<path d="M14 3H5v18h14V8z"/><path d="M14 3v5h5M8 13h8M8 17h5"/>',
  clip: '<path d="m20 11-8.5 8.5a5 5 0 0 1-7-7L13 4a3.5 3.5 0 0 1 5 5l-8.5 8.5a2 2 0 0 1-3-3L14 7"/>',
  chevl: '<path d="m15 6-6 6 6 6"/>',
  chevr: '<path d="m9 6 6 6-6 6"/>',
  chevd: '<path d="m6 9 6 6 6-6"/>',
  tick: '<path d="m6 12 4 4 8-8"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  days: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h.01"/>',
  check: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>',
  trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
  book: '<path d="M2 4h7a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H2zM22 4h-7a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h8z"/>',
  chart: '<path d="M3 3v18h18"/><path d="M8 17v-5M13 17V8M18 17v-9"/>',
  flag: '<path d="M4 22V4M4 4h13l-2.5 4L17 12H4"/>',
  sliders: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
};
const svg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[name]}</svg>`;

let { state, ok: storageOk } = load();
let today = todayWIB();
let sched = makeSchedule();
let notes = null; // modul catatan, dimuat setelah tampilan pertama
let focusId = null; // sesi yang sedang tampil di kartu (tetap sampai "Lanjut" atau muat ulang)
// Halaman (tampilan) dipilih lewat hash URL: #beranda, #jadwal, #catatan, #timeline, #atur.
const VIEWS = [
  { id: 'beranda', label: 'Beranda', icon: 'home', title: 'Beranda' },
  { id: 'jadwal', label: 'Jadwal', icon: 'days', title: 'Jadwal belajar' },
  { id: 'catatan', label: 'Catatan', icon: 'note', title: 'Catatan' },
  { id: 'timeline', label: 'Timeline', icon: 'flag', title: 'Timeline seleksi' },
  { id: 'atur', label: 'Pengaturan', icon: 'sliders', title: 'Pengaturan' },
];
const viewFromHash = () => {
  const h = location.hash.replace(/^#\/?/, '');
  return VIEWS.some((v) => v.id === h) ? h : 'beranda';
};
// ui.sheet: pop-up yang sedang terbuka ({type:'session', id} atau {type:'sync'}); ui.group: grup jadwal yang dipilih.
const ui = { pendingDays: null, msg: '', view: viewFromHash(), group: null, sheet: null, friendLink: '' };

// ---------- Sinkron (opsional; aktif jika perangkat punya kode sinkron) ----------
const sy = { code: (loadConfig() || {}).code || null, status: 'idle', at: null, busy: false, again: false, timer: null };
const syncCfg = () => (sy.code ? { url: SYNC.url, key: SYNC.key, code: sy.code } : null);
const inviteLink = (code) => `${location.origin}${location.pathname}#sync=${code}`;

// Tautan undangan (#sync=KODE): simpan kode di perangkat ini lalu bersihkan alamat.
// Dipanggil saat mulai dan saat hash berubah (tautan dibuka di tab yang sudah memuat aplikasi).
function takeInvite() {
  const code = inviteCode(location.hash);
  if (!code) return;
  history.replaceState(null, '', `${location.pathname}${location.search}#beranda`);
  if (sy.code && sy.code !== code && !confirm('Perangkat ini sudah memakai kode sinkron lain. Ganti dengan kode dari tautan ini?')) return;
  sy.code = code;
  saveConfig({ url: SYNC.url, key: SYNC.key, code });
}
takeInvite();

function makeSchedule() {
  return buildSchedule({
    studyDays: state.settings.studyDays, skdDate: state.settings.skdDate, skbTopics: state.skbTopics,
  });
}

function persist() {
  storageOk = save(state);
  scheduleSync();
}

function adoptRemote(r) {
  const s = normalize(r.data);
  if (!s) return;
  state = s;
  save(state, undefined, false); // jangan ubah cap waktu
  rebuild();
  focusId = null;
  ui.pendingDays = null;
  render();
}

async function syncNow() {
  const c = syncCfg();
  if (!c) return;
  if (sy.busy) { sy.again = true; return; }
  sy.busy = true;
  try {
    const r = await pull(c);
    const act = decide(state.updatedAt, r && r.updatedAt);
    if (act === 'adopt') adoptRemote(r);
    // Kode baru tanpa baris di server: buat dengan cap waktu lama agar catatan bisa dikirim.
    else if (act === 'none' && !r) await push(c, { ...state, updatedAt: '1970-01-01T00:00:01.000Z' });
    else if (act === 'push') {
      const w = await push(c, state);
      if (w && decide(state.updatedAt, w.updatedAt) === 'adopt') adoptRemote(w);
    }
    sy.status = 'ok';
    sy.at = new Date();
  } catch {
    sy.status = 'error';
  } finally {
    sy.busy = false;
    if (ui.view === 'atur') render();
    if (sy.status === 'ok' && notes) notes.sync();
    if (sy.again) { sy.again = false; syncNow(); }
  }
}

function scheduleSync() {
  if (!sy.code) return;
  clearTimeout(sy.timer);
  sy.timer = setTimeout(syncNow, 1200);
}

function rebuild() {
  sched = makeSchedule();
}

function currentSession() {
  const s = sched.sessions.find((x) => x.id === focusId) || nextSession(sched.sessions, state.checks);
  focusId = s ? s.id : null;
  return s;
}

function announce(msg) {
  const live = $('#live');
  live.textContent = '';
  requestAnimationFrame(() => { live.textContent = msg; });
}

// ---------- Bagian HTML ----------

const DONE_UNDO = 'Batalkan tanda selesai';
const passMark = (p) => (p === null ? '' : p
  ? ' · lulus'
  : ' · belum');

function noteButton(it) {
  if (!needsNote(it.text)) return '';
  const has = !!notes && notes.has(it.id);
  return `<button type="button" class="note-btn${has ? ' has' : ''}" data-act="note-open" data-id="${esc(it.id)}" data-fk="note:${esc(it.id)}" aria-label="${has ? 'Lihat' : 'Buat'} catatan: ${esc(it.text)}">${has ? 'Lihat' : 'Catat'}</button>`;
}

function checklistHTML(s) {
  return `<ul class="checks">${s.items.map((it) => `<li><label class="check">
    <input type="checkbox" data-item="${esc(it.id)}" data-fk="item:${esc(it.id)}"${state.checks[it.id] ? ' checked' : ''}>
    <span class="box" aria-hidden="true"></span><span class="txt">${esc(it.text)}</span></label>${noteButton(it)}</li>`).join('')}</ul>`;
}

function openNoteFromItem(itemId) {
  const s = sched.all.find((x) => x.items.some((it) => it.id === itemId));
  if (!s || !notes) return;
  openSheet({
    type: 'note', id: itemId, itemId, sessionId: s.id,
    context: `${phaseLabel(s)} · ${s.title}`, title: s.items.find((it) => it.id === itemId).text,
    back: ui.sheet && ui.sheet.type === 'session' ? ui.sheet : null,
  });
}

function scoreLine(sc) {
  const r = scoreResult(sc);
  if (!['twk', 'tiu', 'tkp'].some((k) => Number.isFinite(sc[k]))) return { text: 'Total muncul setelah skor diisi', state: '' };
  const total = `Total ${r.total}/${MAX.total}`;
  if (!r.complete) return { text: total, state: '' };
  return { text: `${total} · ${r.allPass ? 'Lulus passing grade' : 'Belum lulus passing grade'}`, state: r.allPass ? 'ok' : 'bad' };
}

function scoreHTML(s) {
  if (s.kind !== 'tryout') return '';
  const sc = state.scores[s.id] || {};
  const r = scoreResult(sc);
  const line = scoreLine(sc);
  const f = (k, label) => `<label class="num"><span>${label}</span>
    <input type="number" inputmode="numeric" min="0" max="${MAX[k]}" step="1" data-score="${k}" data-fk="score:${s.id}:${k}"
      value="${Number.isFinite(sc[k]) ? sc[k] : ''}" placeholder="0–${MAX[k]}">
    <small data-pass="${k}">min ${PASSING[k]}${passMark(r.pass[k])}</small></label>`;
  return `<fieldset class="score" data-session="${s.id}"><legend>Skor try out</legend>
    <div class="score-grid">${f('twk', 'TWK')}${f('tiu', 'TIU')}${f('tkp', 'TKP')}</div>
    <p class="score-sum" data-score-sum data-state="${line.state}">${line.text}</p></fieldset>`;
}

// ---- Navigasi: bilah bawah di ponsel, sidebar di layar lebar (CSS yang membedakan) ----
function navHTML() {
  const items = VIEWS.map((v) => `<li><a class="nav-a" href="#${v.id}" data-fk="nav:${v.id}"${ui.view === v.id ? ' aria-current="page"' : ''}>${svg(v.icon)}<span>${v.label}</span></a></li>`).join('');
  return `<p class="brand brand-d">CPNS Tracker<small>2026</small></p><ul>${items}</ul>`;
}

// ---- Beranda ----
function statsInner() {
  const cd = countdown(state.settings.skdDate, today);
  let cdVal = String(cd.days), cdLbl = cd.estimated ? 'hari ke periode SKD' : 'hari ke SKD';
  if (cd.days === 0) { cdVal = 'Hari ini'; cdLbl = cd.estimated ? 'awal periode SKD' : 'hari SKD'; }
  if (cd.days < 0) { cdVal = 'Lewat'; cdLbl = cd.estimated ? 'awal periode SKD' : 'tanggal SKD'; }
  const total = sched.sessions.length;
  const done = doneCount(sched.sessions, state.checks);
  const last = latestTryout(sched.all, state.scores);
  const toVal = last
    ? `${last.total}<small class="${last.allPass ? 'ok' : 'bad'}">${last.allPass ? 'lulus' : 'belum lulus'}</small>`
    : '<span class="none">Belum ada</span>';
  const stat = (label, value, cls = '') => `<div${cls}><dt>${label}</dt><dd>${value}</dd></div>`;
  return `${stat(cdLbl, esc(cdVal), ' class="exam"')}${stat('sesi selesai', `${done}/${total}`)}${stat('try out terakhir', toVal)}`;
}

/** Tiga ringkasan dalam satu panel, dipisah garis. */
const statsHTML = () => `<dl id="stats" class="panel stats" aria-label="Ringkasan">${statsInner()}</dl>`;

function nextHTML(s) {
  if (!s) {
    return '<div class="card-head"><h2 id="next-h" class="s-title">Semua sesi selesai</h2><p class="meta">Tidak ada sesi tersisa.</p></div>';
  }
  const done = isDone(s, state.checks);
  const after = done ? nextSession(sched.sessions, state.checks, s.id) : null;
  const gap = diffDays(today, s.date);
  const when = done ? 'Selesai' : gap < 0 ? 'Terlewat' : gap === 0 ? 'Hari ini' : 'Berikutnya';
  return `<div class="card-head"><p class="meta"><strong>${when}</strong> · ${formatDay(s.date)} · ${phaseLabel(s)}</p>
      <h2 id="next-h" class="s-title">${esc(s.title)}</h2></div>
    <div class="card-body">${checklistHTML(s)}${scoreHTML(s)}
    <button type="button" class="btn-main${done ? ' is-done' : ''}" data-act="toggle-current" data-fk="cta">${done ? DONE_UNDO : 'Tandai sesi selesai'}</button>
    ${after ? `<button type="button" class="btn-sec wide" data-act="next" data-fk="next">Lanjut: ${esc(after.title)}</button>` : ''}</div>`;
}

/** Progres: bar total + tiga fase, semuanya dalam satu panel. */
function progressHTML() {
  const total = sched.sessions.length;
  const done = doneCount(sched.sessions, state.checks);
  const pct = total ? Math.round((done / total) * 100) : 0;
  const phases = [['A', 'Fase A: SKD'], ['A2', 'Buffer SKD'], ['B', 'Fase B: SKB']];
  const rows = phases.map(([ph, name]) => {
    const list = sched.sessions.filter((x) => x.phase === ph);
    if (!list.length) return '';
    const d = doneCount(list, state.checks);
    const w = Math.round((d / list.length) * 100);
    return `<li class="prog"><span class="prog-name">${esc(name)}</span>
      <span class="bar" aria-hidden="true"><span style="width:${w}%"></span></span><span class="prog-n">${d}/${list.length}</span></li>`;
  }).join('');
  return `<section class="panel pad" aria-label="Progres belajar">
    <h2 class="panel-h"><span>Progres belajar</span><span class="h-r">${pct}%</span></h2>
    <div class="bar big" aria-hidden="true"><span style="width:${pct}%"></span></div>
    <ul class="prog-list">${rows}</ul></section>`;
}

function berandaHTML(cur) {
  const warn = storageOk ? '' : '<p class="warn" role="status">Penyimpanan browser tidak tersedia. Progres hilang saat tab ditutup.</p>';
  return `${warn}<div class="dash">${statsHTML()}
    <section class="panel card" aria-labelledby="next-h">${nextHTML(cur)}</section>
    <div class="dash-side">${progressHTML()}${CAT_HTML}</div></div>
    <figure class="quote"><blockquote><p>“Sayang, kamu pasti bisa. <span lang="ko" class="ko">파이팅!</span>”</p></blockquote><figcaption>— Bing</figcaption></figure>`;
}

// ---- Jadwal: pilih minggu lewat chip, ketuk baris untuk membuka pop-up ----
function topicsHTML() {
  const rows = state.skbTopics.map((t) => `<li class="topic"><input type="text" maxlength="120" value="${esc(t.title)}" data-topic="${esc(t.id)}" data-fk="topic:${esc(t.id)}" aria-label="Topik SKB">
    <button type="button" class="btn-sec" data-act="topic-del" data-id="${esc(t.id)}" data-fk="topic-del:${esc(t.id)}" aria-label="Hapus topik ${esc(t.title)}">Hapus</button></li>`).join('');
  return `<div class="topics"><h2>Topik SKB</h2>
    ${rows ? `<ul class="topic-list">${rows}</ul>` : '<p class="meta">Belum ada topik. Tambahkan setelah kisi-kisi SKB diketahui.</p>'}
    <div class="topic add"><input type="text" id="topic-new" maxlength="120" placeholder="Nama topik" aria-label="Nama topik baru" data-fk="topic-add">
    <button type="button" class="btn-sec" data-act="topic-add" data-fk="topic-add-btn">Tambah</button></div></div>`;
}

function sessionRow(s, cur) {
  const p = progress(s, state.checks);
  const done = isDone(s, state.checks);
  const isNext = !done && cur && s.id === cur.id;
  const st = done ? '<span class="s-state">Selesai</span>' : p.done ? `<span class="s-state part">${p.done}/${p.total}</span>` : '';
  const flag = !done && diffDays(today, s.date) < 0 ? ' · <b class="late">Terlewat</b>' : isNext ? ' · <b class="next">Berikutnya</b>' : '';
  const dot = done ? `<span class="sdot ok" aria-hidden="true">${svg('tick')}</span>` : `<span class="sdot${p.done ? ' part' : ''}" aria-hidden="true"></span>`;
  return `<li><button type="button" class="srow${done ? ' done' : ''}" data-act="open-session" data-id="${esc(s.id)}" data-fk="srow:${esc(s.id)}">
    ${dot}<span class="s-main"><span class="s-date">${formatDay(s.date)} · ${phaseLabel(s)}${flag}</span><span class="s-name">${esc(s.title)}</span></span>
    ${st}</button></li>`;
}

/** Grup jadwal yang sedang dipilih (default: grup yang sedang berjalan hari ini). */
function selectedGroup() {
  const def = currentGroupKey(sched.groups, today);
  return sched.groups.find((x) => x.key === ui.group) || sched.groups.find((x) => x.key === def) || sched.groups[0];
}

/** Animasi singkat: tandai elemen dengan kelas lalu lepas setelah selesai. Tidak ada di bawah 'gerak dikurangi' (CSS-nya mati). */
function animate(el, cls, ms = 700) {
  if (!el) return;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), ms);
}

function moveGroup(delta) {
  const i = sched.groups.indexOf(selectedGroup()) + delta;
  if (i < 0 || i >= sched.groups.length) return;
  ui.group = sched.groups[i].key;
  render();
  animate($('.srows'), delta > 0 ? 'swap-next' : 'swap-prev', 400);
}

function jadwalHTML() {
  const cur = currentSession();
  const g = selectedGroup();
  if (!g) return '<section class="panel pad"><p class="meta">Belum ada jadwal.</p></section>';
  const def = currentGroupKey(sched.groups, today);
  const i = sched.groups.indexOf(g);
  const last = sched.groups.length - 1;
  const d = doneCount(g.sessions, state.checks);
  const pct = g.sessions.length ? Math.round((d / g.sessions.length) * 100) : 0;
  const isNow = g.key === def;
  return `<section class="panel flush" aria-label="Jadwal belajar" data-swipe>
    <h2 class="sr-only">${esc(g.title)}</h2>
    <div class="wk">
      <button type="button" class="wk-arrow" data-act="group-prev" data-fk="wk-prev" aria-label="Sebelumnya"${i === 0 ? ' disabled' : ''}>${svg('chevl')}</button>
      <button type="button" class="wk-title" data-act="open-weeks" data-fk="wk-title" aria-label="Pilih minggu, sekarang ${esc(g.title)}">
        <span class="wk-name">${esc(g.title)}${svg('chevd')}</span><span class="wk-range">${esc([g.range, isNow ? 'minggu ini' : ''].filter(Boolean).join(' · '))}</span></button>
      <button type="button" class="wk-arrow" data-act="group-next" data-fk="wk-next" aria-label="Berikutnya"${i === last ? ' disabled' : ''}>${svg('chevr')}</button>
    </div>
    <div class="wk-sum">
      <div class="wk-sum-top"><span class="bar" aria-hidden="true"><span style="width:${pct}%"></span></span><span class="wk-count">${d}/${g.sessions.length} selesai</span></div>
      ${isNow ? '' : '<button type="button" class="btn-sec wide" data-act="group-today" data-fk="wk-now">Ke minggu ini</button>'}
      ${g.key === 'B' ? `<p class="hint">${esc(PHASE_B_NOTE)}</p>` : ''}
    </div>
    <ul class="srows">${g.sessions.map((s) => sessionRow(s, cur)).join('')}</ul>
    ${g.key === 'B' ? `<div class="pad-x">${topicsHTML()}</div>` : ''}</section>`;
}

// ---- Timeline ----
function timelineViewHTML() {
  // Bila tidak ada tahap yang sedang berjalan, tandai tahap terdekat beserta sisa harinya.
  const soon = TIMELINE.some((m) => milestoneStatus(m, today) === 'current') ? null : TIMELINE.find((m) => milestoneStatus(m, today) === 'upcoming');
  const items = TIMELINE.map((m) => {
    const st = milestoneStatus(m, today);
    const note = st === 'current' ? '<span class="badge">Sekarang</span>' : m === soon ? `<span class="badge">${diffDays(today, m.start)} hari lagi</span>` : st === 'past' ? '<span class="sr-only">Sudah lewat</span>' : '';
    return `<li class="tl ${st}${m === soon ? ' soon' : ''}"${st === 'current' ? ' aria-current="date"' : ''}><span class="tl-t">${esc(m.title)}${m.verify ? ' <span aria-hidden="true">*</span><span class="sr-only"> (perlu verifikasi)</span>' : ''}</span>
      <span class="tl-d">${formatRange(m.start, m.end, { year: true })}</span>${note}</li>`;
  }).join('');
  const hasVerify = TIMELINE.some((m) => m.verify);
  return `<section class="panel pad" aria-label="Timeline CPNS"><ol class="tl-list">${items}</ol>${hasVerify ? '<p class="foot">* Perlu verifikasi ke pengumuman resmi.</p>' : ''}</section>`;
}

// ---- Pengaturan: satu panel, bagian dipisah garis ----
function syncHTML() {
  const time = (d) => d.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
  const field = (id, val) => `<div class="linkrow"><span class="linkchip" id="${id}"><b>${esc(location.host + location.pathname.replace(/\/$/, ''))}</b><span aria-hidden="true">#sync=\u2022\u2022\u2022\u2022\u2022\u2022</span><span class="sr-only">Tautan rahasia disembunyikan</span></span><button type="button" class="btn-sec" data-act="sync-copy" data-link="${esc(val)}" data-fk="copy-${id}">Salin</button>${navigator.share ? `<button type="button" class="btn-sec" data-act="sync-share" data-link="${esc(val)}" data-fk="share-${id}">Bagikan</button>` : ''}</div>`;
  const friend = ui.friendLink ? `${field('friend-link', ui.friendLink)}<p class="hint">Kirim tautan ini ke satu orang saja. Siapa pun yang membukanya bisa melihat dan mengubah progres itu.</p>` : '';
  const friendBtn = `<button type="button" class="btn-sec" data-act="sync-friend" data-fk="sync-friend">Buat tautan untuk orang lain</button>`;
  if (!sy.code) {
    return `<section class="sec"><h2 class="lbl">Sinkron antar perangkat</h2>
      <p class="hint">Aktifkan agar progres sama di HP dan laptop. Perangkat lain cukup membuka tautan khusus sekali saja.</p>
      <button type="button" class="btn-sec" data-act="sync-on" data-fk="sync-on">Aktifkan sinkron</button></section>
      <section class="sec"><h2 class="lbl">Untuk orang lain</h2><p class="hint">Buat tautan pribadi untuk teman, supaya progresnya tersimpan terpisah dan sinkron di perangkatnya.</p>${friend}${friendBtn}</section>`;
  }
  const private_ = '<p class="hint">Catatan dan file ikut sinkron. Pemegang tautan bisa membacanya, dan pemilik server juga karena tidak dienkripsi.</p>';
  const st = sy.status === 'error' ? 'Belum tersambung. Progres aman di perangkat ini dan akan dicoba lagi.'
    : sy.at ? `Tersinkron pukul ${time(sy.at)}.` : 'Menyinkronkan…';
  return `<section class="sec"><h2 class="lbl">Sinkron antar perangkat: aktif</h2>
      <p class="hint${sy.status === 'error' ? ' bad' : ''}" role="status">${st}</p>
      <p class="hint">Buka tautan ini di perangkat lain milikmu (rahasia, jangan dibagikan):</p>${field('own-link', inviteLink(sy.code))}${private_}
      <button type="button" class="btn-sec" data-act="sync-now" data-fk="sync-now">Sinkronkan sekarang</button>
      <button type="button" class="btn-sec" data-act="sync-off" data-fk="sync-off">Matikan sinkron di perangkat ini</button></section>
    <section class="sec"><h2 class="lbl">Untuk orang lain</h2><p class="hint">Buat tautan pribadi untuk teman, supaya progresnya tersimpan terpisah.</p>${friend}${friendBtn}</section>`;
}

function aturHTML() {
  const days = ui.pendingDays || state.settings.studyDays;
  const chips = [1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="chip"><input type="checkbox" data-day="${d}" data-fk="day:${d}"${days.includes(d) ? ' checked' : ''}><span>${weekdayShort(d)}</span></label>`).join('');
  const need = days.length !== STUDY_DAYS_COUNT;
  return `<div class="panel sections">
    <section class="sec"><fieldset class="field"><legend>Hari belajar</legend><div class="chips">${chips}</div>
      <p class="hint${need ? ' bad' : ''}" role="status">${need ? `Pilih tepat ${STUDY_DAYS_COUNT} hari (${days.length}/${STUDY_DAYS_COUNT}). Jadwal belum berubah.` : `${days.length}/${STUDY_DAYS_COUNT} hari dipilih.`}</p></fieldset></section>
    ${syncHTML()}
    <section class="sec"><p class="hint">Progres tersimpan otomatis di browser ini. Tanpa sinkron, jangan hapus data situs atau memakai mode penyamaran.</p>
      <button type="button" class="btn-sec danger" data-act="reset" data-fk="reset">Reset semua progres</button></section></div>`;
}

// ---- Pop-up (satu elemen <dialog>: bottom sheet di ponsel, kotak di tengah di layar lebar) ----
const closeBtn = `<button type="button" class="x" data-act="close-sheet" data-fk="sheet-x" aria-label="Tutup">${svg('x')}</button>`;

function sheetHTML() {
  if (!ui.sheet) return '';
  if (ui.sheet.type === 'note') return notes.sheetHTML(ui.sheet);
  if (ui.sheet.type === 'weeks') {
    const sel = selectedGroup();
    const def = currentGroupKey(sched.groups, today);
    const rows = sched.groups.map((x) => {
      const d = doneCount(x.sessions, state.checks);
      return `<li><button type="button" class="wrow${x.key === sel.key ? ' on' : ''}" data-act="pick-group" data-key="${esc(x.key)}" data-fk="pick:${esc(x.key)}"${x.key === sel.key ? ' aria-current="true"' : ''}>
        <span class="s-main"><span class="wname">${esc(x.title)}${x.key === def ? ' <span class="badge">Sekarang</span>' : ''}</span><span class="s-date">${esc(x.range || (x.key === 'B' ? 'Setelah hasil SKD' : ''))}</span></span>
        <span class="wcount${d === x.sessions.length ? ' full' : ''}">${d}/${x.sessions.length}</span></button></li>`;
    }).join('');
    return `<div class="sheet-in"><div class="sheet-head"><h2 id="sheet-h">Pilih minggu</h2>${closeBtn}</div><ul class="wlist">${rows}</ul></div>`;
  }
  const s = sched.all.find((x) => x.id === ui.sheet.id);
  if (!s) return '';
  const done = isDone(s, state.checks);
  return `<div class="sheet-in"><div class="sheet-head"><div class="s-main"><h2 id="sheet-h">${esc(s.title)}</h2><p class="meta">${formatDay(s.date)} · ${phaseLabel(s)}</p></div>${closeBtn}</div>
    ${checklistHTML(s)}${scoreHTML(s)}
    <button type="button" class="btn-main${done ? ' is-done' : ''}" data-act="toggle-session" data-id="${esc(s.id)}" data-fk="sheet-toggle">${done ? DONE_UNDO : 'Tandai sesi selesai'}</button></div>`;
}

let openerFk = null; // elemen pembuka pop-up; bisa sudah dirender ulang saat pop-up ditutup

function openSheet(spec) {
  const d = $('#sheet');
  if (!d.open) openerFk = (document.activeElement && document.activeElement.dataset.fk) || null;
  ui.sheet = spec;
  d.classList.toggle('sheet-note', spec.type === 'note');
  d.innerHTML = sheetHTML();
  if (!d.open) d.showModal();
  if (spec.type === 'note') notes.mounted();
}

/** Tutup pop-up; editor catatan yang dibuka dari sesi kembali ke sesi itu. */
function leaveSheet() {
  const spec = ui.sheet;
  if (!spec || spec.type !== 'note' || !spec.back) { closeSheet(); return; }
  notes.close();
  openSheet(spec.back);
  const btn = $(`#sheet [data-fk="${CSS.escape(`note:${spec.id}`)}"]`);
  if (btn) btn.focus();
}

function closeSheet() {
  const d = $('#sheet');
  if (d.open) d.close();
}

// ---------- Render ----------

function render() {
  const a = document.activeElement;
  const fk = a && a.dataset && a.dataset.fk;
  const region = fk && a.closest('[data-region]') ? a.closest('[data-region]').dataset.region : null;
  const selStart = a && 'selectionStart' in a && (a.type === 'text' || a.type === 'search') ? a.selectionStart : null;

  const cur = currentSession();
  const view = VIEWS.find((v) => v.id === ui.view) || VIEWS[0];
  $('#nav').innerHTML = navHTML();
  $('#page-title').textContent = view.id === 'beranda' ? formatDay(today) : view.title;
  document.title = `${view.title} · CPNS Tracker 2026`;
  $('#view').innerHTML = view.id === 'jadwal' ? jadwalHTML()
    : view.id === 'timeline' ? timelineViewHTML()
    : view.id === 'atur' ? aturHTML()
    : view.id === 'catatan' ? (notes ? notes.pageHTML() : '<section class="panel pad"><p class="meta">Memuat catatan…</p></section>')
    : berandaHTML(cur);
  const sheet = $('#sheet');
  // Editor catatan tidak dirender ulang: ketikan dan kursor tidak boleh hilang.
  if (ui.sheet && ui.sheet.type !== 'note' && sheet.open) sheet.innerHTML = sheetHTML();

  if (fk && region) {
    const el = $(`[data-region="${region}"] [data-fk="${CSS.escape(fk)}"]`);
    if (el) {
      el.focus({ preventScroll: true });
      if (selStart !== null && el.setSelectionRange) try { el.setSelectionRange(selStart, selStart); } catch { /* abaikan */ }
    }
  }
}

/** Perbarui ringkasan skor dan statistik tanpa merender ulang (agar input tidak kehilangan fokus). */
function syncScores(sessionId) {
  const sc = state.scores[sessionId] || {};
  const r = scoreResult(sc);
  const line = scoreLine(sc);
  document.querySelectorAll(`fieldset[data-session="${sessionId}"]`).forEach((fs) => {
    ['twk', 'tiu', 'tkp'].forEach((k) => {
      const inp = $(`[data-score="${k}"]`, fs);
      const err = scoreError(k, inp.value);
      if (inp !== document.activeElement && !err) inp.value = Number.isFinite(sc[k]) ? sc[k] : '';
      const note = $(`[data-pass="${k}"]`, fs);
      note.textContent = err || `min ${PASSING[k]}${passMark(r.pass[k])}`;
      note.classList.toggle('bad', !!err);
      inp.setAttribute('aria-invalid', String(!!err));
    });
    const sum = $('[data-score-sum]', fs);
    sum.textContent = line.text;
    sum.dataset.state = line.state;
  });
  const st = $('#stats');
  if (st) st.innerHTML = statsInner();
}

// ---------- Aksi ----------

function commitChecks(next, session) {
  const before = session ? isDone(session, state.checks) : null;
  state.checks = next;
  persist();
  render();
  if (session && isDone(session, state.checks) !== before) {
    const n = doneCount(sched.sessions, state.checks);
    announce(isDone(session, state.checks)
      ? `${phaseLabel(session)} selesai. ${n} dari ${sched.sessions.length}.`
      : `${phaseLabel(session)} dibatalkan. ${n} dari ${sched.sessions.length}.`);
  }
}

// Centang yang sudah ada sebelum "Tandai sesi selesai", agar pembatalan mengembalikannya.
const keptChecks = new Map();

function toggleSession(s) {
  if (!isDone(s, state.checks)) {
    keptChecks.set(s.id, s.items.filter((it) => state.checks[it.id]).map((it) => it.id));
    commitChecks(setSessionDone(state.checks, s, true), s);
    return;
  }
  const kept = keptChecks.get(s.id);
  // Tanpa catatan sebelumnya (dicentang satu per satu atau setelah muat ulang), tanya dulu.
  if (!kept && !confirm(`Hapus semua centang di "${s.title}"?`)) return;
  keptChecks.delete(s.id);
  commitChecks(restoreSession(state.checks, s, kept || []), s);
}

function toggleCurrent() {
  const s = currentSession();
  if (s) toggleSession(s);
}

function setScore(sessionId, key, raw) {
  const cur = { ...(state.scores[sessionId] || {}) };
  const n = raw === '' ? null : Math.round(Number(raw));
  cur[key] = Number.isFinite(n) && n >= 0 && n <= MAX[key] ? n : null;
  if (cur.twk == null && cur.tiu == null && cur.tkp == null) delete state.scores[sessionId];
  else state.scores[sessionId] = cur;
  persist();
  syncScores(sessionId);
}

function setStudyDay(day) {
  let p = ui.pendingDays ? [...ui.pendingDays] : [...state.settings.studyDays];
  if (p.includes(day)) p = p.filter((x) => x !== day);
  else { p.push(day); if (p.length > STUDY_DAYS_COUNT) p.shift(); }
  if (validStudyDays(p)) {
    state.settings.studyDays = [...p].sort((a, b) => a - b);
    ui.pendingDays = null;
    persist();
    rebuild();
  } else {
    ui.pendingDays = p;
  }
  render();
}

function addTopic() {
  const input = $('#topic-new');
  const title = input.value.trim().slice(0, 120);
  if (!title) { input.focus(); return; }
  const id = 't' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);
  state.skbTopics.push({ id, title });
  persist();
  rebuild();
  render();
  announce(`Topik "${title}" ditambahkan.`);
  $('#topic-new').focus({ preventScroll: true });
}

function removeTopic(id) {
  const t = state.skbTopics.find((x) => x.id === id);
  if (!t || !confirm(`Hapus topik "${t.title}" dan centangnya?`)) return;
  state.skbTopics = state.skbTopics.filter((t) => t.id !== id);
  delete state.checks[`T.${id}`];
  persist();
  rebuild();
  render();
}

function renameTopic(id, value) {
  const t = state.skbTopics.find((x) => x.id === id);
  const title = value.trim().slice(0, 120);
  if (!t) return;
  if (title) t.title = title;
  persist();
  rebuild();
  render();
}

function downloadBackup() {
  const blob = new Blob([exportJSON(state)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `cpns-tracker-${today}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  ui.msg = 'Cadangan diunduh.';
  render();
}

async function importBackup(file) {
  if (!file) return;
  const r = parseImport(await file.text());
  if (!r.ok) { ui.msg = r.error; render(); return; }
  if (!confirm('Timpa progres di perangkat ini dengan isi file?')) { ui.msg = 'Impor dibatalkan.'; render(); return; }
  state = r.state;
  persist();
  rebuild();
  focusId = null;
  ui.pendingDays = null;
  ui.msg = 'Progres diimpor.';
  render();
}

function resetAll() {
  const where = sy.code ? 'di SEMUA perangkat yang tersinkron' : 'di browser ini';
  if (!confirm(`Hapus semua progres, skor, dan topik ${where}? Catatan tidak ikut terhapus. Tindakan ini tidak bisa dibatalkan.`)) return;
  state = defaultState();
  if (sy.code) persist(); // beri cap waktu baru agar reset ikut tersinkron
  else { clear(); storageOk = true; }
  rebuild();
  focusId = null;
  ui.pendingDays = null;
  ui.msg = 'Progres direset.';
  render();
}

async function copyLink(b) {
  let ok = true;
  try { await navigator.clipboard.writeText(b.dataset.link); } catch { ok = false; }
  b.textContent = ok ? 'Tersalin' : 'Gagal, coba lagi';
  announce(ok ? 'Tautan disalin.' : 'Tautan gagal disalin. Coba lagi.');
  setTimeout(() => { b.textContent = 'Salin'; }, 1800);
}

// ---------- Event ----------

// Tautan "Lewati ke isi": pindahkan fokus tanpa mengubah hash (hash dipakai untuk halaman).
$('.skip').addEventListener('click', (e) => { e.preventDefault(); $('#page-title').focus(); });

document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (!b) return;
  switch (b.dataset.act) {
    case 'toggle-current': toggleCurrent(); break;
    case 'next': {
      const cur = currentSession();
      const n = cur && nextSession(sched.sessions, state.checks, cur.id);
      if (n) { focusId = n.id; render(); window.scrollTo({ top: 0 }); }
      break;
    }
    case 'skd-clear': state.settings.skdDate = null; persist(); rebuild(); render(); break;
    case 'export': downloadBackup(); break;
    case 'import': $('#import-file').click(); break;
    case 'reset': resetAll(); break;
    case 'sync-on': sy.code = newCode(); saveConfig({ url: SYNC.url, key: SYNC.key, code: sy.code }); sy.status = 'idle'; state.updatedAt = state.updatedAt || new Date().toISOString(); render(); syncNow(); break;
    case 'sync-off': if (confirm('Matikan sinkron di perangkat ini? Progres di sini tetap ada, tapi tidak lagi ikut sinkron.')) { sy.code = null; sy.at = null; clearConfig(); if (notes) notes.setSpace(); render(); } break;
    case 'sync-now': sy.status = 'idle'; sy.at = null; render(); syncNow(); break;
    case 'sync-friend': ui.friendLink = inviteLink(newCode()); render(); break;
    case 'sync-copy':
      copyLink(b);
      break;
    case 'sync-share': navigator.share({ title: 'CPNS Tracker', text: 'Buka tautan ini untuk memakai CPNS Tracker:', url: b.dataset.link }).catch(() => {}); break;
    case 'topic-add': addTopic(); break;
    case 'topic-del': removeTopic(b.dataset.id); break;
    case 'open-session': openSheet({ type: 'session', id: b.dataset.id }); break;
    case 'open-weeks': openSheet({ type: 'weeks' }); break;
    case 'group-prev': moveGroup(-1); break;
    case 'group-next': moveGroup(1); break;
    case 'group-today': ui.group = null; render(); break;
    case 'pick-group': ui.group = b.dataset.key; closeSheet(); break;
    case 'close-sheet': leaveSheet(); break;
    case 'note-open': openNoteFromItem(b.dataset.id); break;
    case 'toggle-session': {
      const ses = sched.all.find((x) => x.id === b.dataset.id);
      if (ses) toggleSession(ses);
      break;
    }
    default:
      if (b.dataset.act.startsWith('note-') && notes) notes.click(b);
      break;
  }
});

// Klik kucing di Beranda: melompat.
document.addEventListener('click', (e) => {
  const cat = e.target.closest && e.target.closest('svg.cat');
  if (cat) { hopCat(cat); playCatSound(); }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.item) {
    const session = sched.all.find((s) => s.items.some((it) => it.id === t.dataset.item));
    commitChecks(setItem(state.checks, t.dataset.item, t.checked), session);
    if (t.checked) animate(document.querySelector(`[data-item="${t.dataset.item}"] + .box`), 'pop', 500);
  } else if (t.dataset.day) {
    setStudyDay(Number(t.dataset.day));
  } else if ('skd' in t.dataset) {
    state.settings.skdDate = t.value || null;
    persist();
    rebuild();
    render();
  } else if (t.dataset.topic) {
    renameTopic(t.dataset.topic, t.value);
  } else if (t.id === 'import-file') {
    importBackup(t.files[0]).finally(() => { t.value = ''; });
  }
});

document.addEventListener('input', (e) => {
  const t = e.target;
  if (!t.dataset.score) return;
  const fs = t.closest('fieldset[data-session]');
  setScore(fs.dataset.session, t.dataset.score, t.value);
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target.id === 'topic-new') { e.preventDefault(); addTopic(); }
});

// Pindah halaman lewat hash (menu bawah / sidebar, tombol back browser).
window.addEventListener('hashchange', () => {
  if (inviteCode(location.hash)) { takeInvite(); syncNow(); }
  ui.view = viewFromHash();
  if (ui.view === 'jadwal') ui.group = null;
  closeSheet();
  render();
  animate($('#view'), 'enter');
  window.scrollTo(0, 0);
  $('#page-title').focus({ preventScroll: true }); // pembaca layar mengumumkan halaman baru
});

// Geser kiri/kanan pada jadwal = minggu berikutnya/sebelumnya; panah kiri/kanan pada tombol minggu juga.
let swipe = null;
document.addEventListener('touchstart', (e) => {
  const t = e.touches.length === 1 && e.target.closest('[data-swipe]');
  swipe = t ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
}, { passive: true });
document.addEventListener('touchend', (e) => {
  if (!swipe) return;
  const c = e.changedTouches[0];
  const dx = c.clientX - swipe.x, dy = c.clientY - swipe.y;
  swipe = null;
  if (Math.abs(dx) > 70 && Math.abs(dy) < 45) moveGroup(dx < 0 ? 1 : -1);
}, { passive: true });
document.addEventListener('keydown', (e) => {
  if (ui.view !== 'jadwal' || ui.sheet || !e.target.closest || !e.target.closest('.wk')) return;
  if (e.key === 'ArrowLeft') { e.preventDefault(); moveGroup(-1); }
  if (e.key === 'ArrowRight') { e.preventDefault(); moveGroup(1); }
});

// Pop-up: klik latar gelap atau tombol Esc menutup; setelah tertutup, tampilan dirender ulang.
// Klik latar hanya menutup bila penekanan juga dimulai di latar (menyeleksi teks tidak menutup).
let pressedBackdrop = false;
$('#sheet').addEventListener('pointerdown', (e) => { pressedBackdrop = e.target === e.currentTarget; });
$('#sheet').addEventListener('click', (e) => { if (e.target === e.currentTarget && pressedBackdrop) leaveSheet(); });
$('#sheet').addEventListener('cancel', (e) => { e.preventDefault(); leaveSheet(); });
$('#sheet').addEventListener('close', () => {
  if ($('#sheet').open) return;
  if (notes) notes.close();
  ui.sheet = null;
  $('#sheet').innerHTML = '';
  render();
  const opener = openerFk && $(`#view [data-fk="${CSS.escape(openerFk)}"]`);
  openerFk = null;
  if (opener) opener.focus({ preventScroll: true });
});

// Tab yang dibiarkan terbuka melewati tengah malam WIB.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const t = todayWIB();
  if (t !== today) { today = t; render(); }
  syncNow();
});
window.addEventListener('online', syncNow);

render();
animate($('#view'), 'enter');
document.documentElement.classList.add('ready');
syncNow();
import('./noteui.js')
  .then((m) => m.createNotes({
    $, esc, svg, announce, openSheet, leaveSheet, closeBtn, cfg: syncCfg, rerender: () => render(),
  }))
  .then((n) => { notes = n; render(); notes.sync(); })
  .catch(() => announce('Catatan gagal dimuat.'));
// Minta browser menjaga data agar tidak dibersihkan otomatis saat ruang penyimpanan menipis.
try { navigator.storage && navigator.storage.persist && navigator.storage.persist(); } catch (e) { /* tidak apa-apa */ }

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
