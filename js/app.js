// UI: render string-template + event delegation. Tanpa framework dan tanpa build step.

import { PASSING, MAX, PHASE_B_NOTE, STUDY_DAYS_COUNT } from './config.js';
import { todayWIB, formatDay, formatRange, weekdayShort } from './dates.js';
import {
  buildSchedule, nextSession, isDone, progress, doneCount, setSessionDone, setItem, phaseLabel,
  currentGroupKey, scoreResult, latestTryout, countdown, milestoneStatus,
} from './schedule.js';
import { load, save, clear, defaultState, exportJSON, parseImport, validStudyDays, normalize } from './store.js';
import * as sync from './sync.js';
import { TIMELINE } from '../data/timeline.js';

const $ = (sel, root = document) => root.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

let { state, ok: storageOk } = load();
let today = todayWIB();
let sched = makeSchedule();
let focusId = null; // sesi yang sedang tampil di kartu (tetap sampai "Lanjut" atau muat ulang)
const ui = { open: new Map(), pendingDays: null, msg: '' };

function makeSchedule() {
  return buildSchedule({
    studyDays: state.settings.studyDays, skdDate: state.settings.skdDate, skbTopics: state.skbTopics,
  });
}

function persist() {
  storageOk = save(state);
  schedulePush();
}

// ---------- Sinkron (opsional) ----------
let syncCfg = sync.loadConfig();
let syncTimer = null;
let syncBusy = false;
ui.syncMsg = '';

function syncStatus(msg) {
  ui.syncMsg = msg;
  const el = $('[data-sync-status]');
  if (el) el.textContent = msg;
}

const clock = () => new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' }).replace('.', ':');
const hasProgress = (s) => Object.keys(s.checks).length > 0 || Object.keys(s.scores).length > 0 || s.skbTopics.length > 0;

function schedulePush() {
  if (!syncCfg) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncNow(), 1500);
}

function adopt(remote) {
  const next = normalize(remote.data);
  if (!next) throw new Error('data server tidak dikenali');
  next.updatedAt = remote.updatedAt;
  state = next;
  storageOk = save(state, undefined, false);
  ui.pendingDays = null;
  focusId = null;
  rebuild();
  render();
}

/** Dua arah: ambil dari server jika lebih baru, kirim jika lokal lebih baru. */
async function syncNow({ first = false } = {}) {
  if (!syncCfg || syncBusy) return;
  syncBusy = true;
  try {
    syncStatus('Menyinkronkan…');
    const remote = await sync.pull(syncCfg);
    let act = sync.decide(state.updatedAt, remote && remote.updatedAt);
    if (first && act === 'adopt' && hasProgress(state) &&
        !confirm('Server sudah berisi progres lain. OK = pakai data server (data di perangkat ini diganti). Batal = kirim data perangkat ini ke server.')) {
      state.updatedAt = new Date().toISOString();
      save(state, undefined, false);
      act = 'push';
    }
    if (act === 'adopt') adopt(remote);
    else if (act === 'push') await sync.push(syncCfg, state);
    syncStatus(`Tersinkron ${clock()}`);
  } catch (e) {
    syncStatus(navigator.onLine === false ? 'Offline. Akan disinkronkan saat online.' : `Gagal sinkron (${e.message}). Akan dicoba lagi.`);
  } finally {
    syncBusy = false;
  }
}

function syncFormValues() {
  return { url: $('#sync-url').value.trim(), key: $('#sync-key').value.trim(), code: $('#sync-code').value.trim() };
}

async function enableSync() {
  const cfg = syncFormValues();
  if (!sync.validConfig(cfg)) {
    syncStatus('Isi URL https, kunci anon/publishable, dan kode (24–64 karakter huruf/angka/-/_).');
    return;
  }
  syncCfg = { ...cfg, url: cfg.url.replace(/\/+$/, '') };
  sync.saveConfig(syncCfg);
  await syncNow({ first: true });
  render();
}

function disableSync() {
  clearTimeout(syncTimer);
  syncCfg = null;
  sync.clearConfig();
  ui.syncMsg = 'Sinkron dimatikan. Data di perangkat ini tetap ada.';
  render();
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

const passMark = (p) => (p === null ? '' : p
  ? ' · lulus'
  : ' · belum');

function checklistHTML(s) {
  return `<ul class="checks">${s.items.map((it) => `<li><label class="check">
    <input type="checkbox" data-item="${esc(it.id)}" data-fk="item:${esc(it.id)}"${state.checks[it.id] ? ' checked' : ''}>
    <span class="box" aria-hidden="true"></span><span class="txt">${esc(it.text)}</span></label></li>`).join('')}</ul>`;
}

function scoreLine(sc) {
  const r = scoreResult(sc);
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

function headHTML() {
  const cd = countdown(state.settings.skdDate, today);
  let cdVal = String(cd.days), cdLbl = cd.estimated ? 'hari menuju periode SKD' : 'hari menuju SKD';
  if (cd.days === 0) { cdVal = 'Hari ini'; cdLbl = cd.estimated ? 'awal periode SKD' : 'hari SKD'; }
  if (cd.days < 0) { cdVal = 'Lewat'; cdLbl = cd.estimated ? 'awal periode SKD' : 'tanggal SKD'; }
  const total = sched.sessions.length;
  const done = doneCount(sched.sessions, state.checks);
  const last = latestTryout(sched.all, state.scores);
  const to = last
    ? `<dt>skor try out terakhir</dt><dd>${last.total}<small class="${last.allPass ? 'ok' : 'bad'}">${last.allPass ? 'lulus' : 'belum lulus'}</small></dd>`
    : '<dt>skor try out terakhir</dt><dd>–</dd>';
  const stage = TIMELINE.find((m) => milestoneStatus(m, today) === 'current');
  const upcoming = TIMELINE.find((m) => milestoneStatus(m, today) === 'upcoming');
  const stageLbl = stage ? 'tahap sekarang' : upcoming ? 'tahap berikutnya' : 'timeline';
  const stageVal = stage ? stage.title : upcoming ? upcoming.title : 'Selesai';
  return `<dl class="stats" aria-label="Ringkasan">
    <div><dt>${cdLbl}</dt><dd>${esc(cdVal)}</dd></div>
    <div><dt>sesi selesai</dt><dd>${done}/${total}</dd></div>
    <div>${to}</div>
    <div><dt>${stageLbl}</dt><dd class="sm">${esc(stageVal)}</dd></div></dl>
    ${storageOk ? '' : '<p class="warn" role="status">Penyimpanan browser tidak tersedia. Progres hilang saat tab ditutup.</p>'}`;
}

/** Panel samping dasbor: progres per fase dan tahap seleksi terdekat. */
function sideHTML() {
  const total = sched.sessions.length;
  const done = doneCount(sched.sessions, state.checks);
  const row = (name, d, n) => {
    const pct = n ? Math.round((d / n) * 100) : 0;
    return `<li class="prog"><div class="prog-top"><span class="prog-name">${esc(name)}</span><span class="prog-n">${d}/${n}</span></div>
      <div class="bar" aria-hidden="true"><span style="width:${pct}%"></span></div></li>`;
  };
  const phases = [['A', 'Fase A: SKD'], ['A2', 'Buffer SKD'], ['B', 'Fase B: SKB']];
  const rows = phases.map(([ph, name]) => {
    const list = sched.sessions.filter((x) => x.phase === ph);
    return list.length ? row(name, doneCount(list, state.checks), list.length) : '';
  }).join('');
  const soon = TIMELINE.filter((m) => milestoneStatus(m, today) !== 'past').slice(0, 3).map((m) => {
    const cur = milestoneStatus(m, today) === 'current';
    return `<li class="up${cur ? ' now' : ''}"><span class="up-t">${esc(m.title)}${m.verify ? ' <span aria-hidden="true">*</span><span class="sr-only"> (perlu verifikasi)</span>' : ''}</span>
      <span class="up-d">${formatRange(m.start, m.end, { year: true })}${cur ? ' · <strong>Sekarang</strong>' : ''}</span></li>`;
  }).join('');
  return `<div class="panel"><h2 class="panel-h">Progres belajar</h2>
    <ul class="prog-list">${row('Semua sesi', done, total)}${rows}</ul></div>
    ${soon ? `<div class="panel"><h2 class="panel-h">Tahap seleksi terdekat</h2><ol class="up-list">${soon}</ol></div>` : ''}`;
}

function nextHTML(s) {
  if (!s) {
    return '<h2 id="next-h">Semua sesi selesai</h2><p class="meta">Tidak ada sesi tersisa.</p>';
  }
  const done = isDone(s, state.checks);
  const after = done ? nextSession(sched.sessions, state.checks, s.id) : null;
  return `<h2 id="next-h">${done ? 'Sesi selesai' : 'Sesi berikutnya'}</h2>
    <p class="meta">${formatDay(s.date)} · ${phaseLabel(s)}</p>
    <h3 class="s-title">${esc(s.title)}</h3>
    ${checklistHTML(s)}${scoreHTML(s)}
    ${after ? `<button type="button" class="btn-sec" data-act="next" data-fk="next">Lanjut: ${esc(after.title)}</button>` : ''}
    ${ctaButton(s, 'cta-card', ' card-cta')}`;
}

function ctaButton(s, fk, extra = '') {
  const done = isDone(s, state.checks);
  return `<button type="button" class="btn-main${extra}${done ? ' is-done' : ''}" data-act="toggle-current" data-fk="${fk}">${done ? 'Selesai. Ketuk untuk batal' : 'Tandai sesi selesai'}</button>`;
}

function ctaHTML(s) {
  return s ? ctaButton(s, 'cta') : '';
}

const isOpen = (key, def) => (ui.open.has(key) ? ui.open.get(key) : def);

function sessionHTML(s) {
  const p = progress(s, state.checks);
  const done = isDone(s, state.checks);
  const st = done
    ? '<span>Selesai</span>'
    : p.done ? `<span class="part">${p.done}/${p.total}</span>` : '';
  const key = `s:${s.id}`;
  return `<details class="ses${done ? ' done' : ''}" data-key="${key}"${isOpen(key, false) ? ' open' : ''}>
    <summary><span class="s-main"><span class="s-date">${formatDay(s.date)} · ${phaseLabel(s)}</span><span class="s-name">${esc(s.title)}</span></span><span class="s-state">${st}</span></summary>
    <div class="ses-body">${checklistHTML(s)}${scoreHTML(s)}</div></details>`;
}

function topicsHTML() {
  const rows = state.skbTopics.map((t) => `<li class="topic"><input type="text" maxlength="120" value="${esc(t.title)}" data-topic="${esc(t.id)}" data-fk="topic:${esc(t.id)}" aria-label="Topik SKB">
    <button type="button" class="btn-sec" data-act="topic-del" data-id="${esc(t.id)}" data-fk="topic-del:${esc(t.id)}" aria-label="Hapus topik ${esc(t.title)}">Hapus</button></li>`).join('');
  return `<div class="topics"><h3>Topik SKB</h3>
    ${rows ? `<ul class="topic-list">${rows}</ul>` : '<p class="meta">Belum ada topik. Tambahkan setelah kisi-kisi SKB diketahui.</p>'}
    <div class="topic add"><input type="text" id="topic-new" maxlength="120" placeholder="Nama topik" aria-label="Nama topik baru" data-fk="topic-add">
    <button type="button" class="btn-sec" data-act="topic-add" data-fk="topic-add-btn">Tambah</button></div></div>`;
}

function scheduleHTML() {
  const open = currentGroupKey(sched.groups, today);
  const groups = sched.groups.map((g) => {
    const key = `g:${g.key}`;
    const d = doneCount(g.sessions, state.checks);
    const sub = g.key === 'B' ? PHASE_B_NOTE : g.range;
    return `<details class="grp" data-key="${key}"${isOpen(key, g.key === open) ? ' open' : ''}>
      <summary><span class="g-main"><span class="g-title">${esc(g.title)}</span><span class="g-sub">${esc(sub)}</span></span><span class="g-count">${d}/${g.sessions.length}</span></summary>
      <div class="grp-body">${g.sessions.map(sessionHTML).join('')}${g.key === 'B' ? topicsHTML() : ''}</div></details>`;
  }).join('');
  return `<h2 id="schedule-h">Jadwal belajar</h2>${groups}`;
}

function timelineHTML() {
  const items = TIMELINE.map((m) => {
    const st = milestoneStatus(m, today);
    const note = st === 'current' ? '<span class="badge">Sekarang</span>' : st === 'past' ? '<span class="sr-only">Sudah lewat</span>' : '';
    return `<li class="tl ${st}"${st === 'current' ? ' aria-current="date"' : ''}><span class="tl-t">${esc(m.title)}${m.verify ? ' <span aria-hidden="true">*</span><span class="sr-only"> (perlu verifikasi)</span>' : ''}</span>
      <span class="tl-d">${formatRange(m.start, m.end, { year: true })}</span>${note}</li>`;
  }).join('');
  const hasVerify = TIMELINE.some((m) => m.verify);
  return `<details class="grp" data-key="timeline"${isOpen('timeline', false) ? ' open' : ''}>
    <summary><span class="g-main"><span class="g-title">Timeline CPNS</span><span class="g-sub">${TIMELINE.length} tahap</span></span></summary>
    <div class="grp-body"><ol class="tl-list">${items}</ol>${hasVerify ? '<p class="foot">* Perlu verifikasi ke pengumuman resmi.</p>' : ''}</div></details>`;
}

function settingsHTML() {
  const days = ui.pendingDays || state.settings.studyDays;
  const chips = [1, 2, 3, 4, 5, 6, 0].map((d) => `<label class="chip"><input type="checkbox" data-day="${d}" data-fk="day:${d}"${days.includes(d) ? ' checked' : ''}><span>${weekdayShort(d)}</span></label>`).join('');
  const need = days.length !== STUDY_DAYS_COUNT;
  return `<details class="grp" data-key="settings"${isOpen('settings', false) ? ' open' : ''}>
    <summary><span class="g-main"><span class="g-title">Pengaturan</span><span class="g-sub">Hari belajar, tanggal SKD, cadangan</span></span></summary>
    <div class="grp-body set">
      <fieldset class="field"><legend>Hari belajar</legend><div class="chips">${chips}</div>
        <p class="hint${need ? ' bad' : ''}" role="status">${need ? `Pilih tepat ${STUDY_DAYS_COUNT} hari (${days.length}/${STUDY_DAYS_COUNT}). Jadwal belum berubah.` : `${days.length}/${STUDY_DAYS_COUNT} hari dipilih.`}</p></fieldset>
      <div class="field"><label for="skd-date">Tanggal SKD-ku (opsional)</label>
        <div class="row"><input type="date" id="skd-date" data-skd data-fk="skd" value="${state.settings.skdDate || ''}" min="2027-01-01" max="2027-04-30">
        <button type="button" class="btn-sec" data-act="skd-clear" data-fk="skd-clear">Hapus</button></div></div>
      <div class="field"><span class="lbl">Cadangan progres</span>
        <div class="row"><button type="button" class="btn-sec" data-act="export" data-fk="export">Ekspor JSON</button>
        <button type="button" class="btn-sec" data-act="import" data-fk="import">Impor JSON</button></div>
        <input type="file" id="import-file" accept="application/json,.json" hidden>
        <p class="hint" role="status">${esc(ui.msg)}</p></div>
      <fieldset class="field"><legend>Sinkron antar perangkat (opsional)</legend>
        <div class="sub"><label for="sync-url">URL proyek Supabase</label><input type="url" id="sync-url" data-fk="sync-url" placeholder="https://xxxx.supabase.co" autocomplete="off" value="${esc(syncCfg ? syncCfg.url : '')}"></div>
        <div class="sub"><label for="sync-key">Kunci anon / publishable</label><input type="text" id="sync-key" data-fk="sync-key" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(syncCfg ? syncCfg.key : '')}"></div>
        <div class="sub"><label for="sync-code">Kode sinkron (rahasia, sama di semua perangkat)</label><input type="text" id="sync-code" data-fk="sync-code" autocomplete="off" autocapitalize="off" spellcheck="false" value="${esc(syncCfg ? syncCfg.code : '')}"></div>
        <div class="row sub"><button type="button" class="btn-sec" data-act="sync-on" data-fk="sync-on">${syncCfg ? 'Simpan dan sinkronkan' : 'Aktifkan'}</button>
        <button type="button" class="btn-sec" data-act="sync-code" data-fk="sync-code-btn">Kode baru</button>
        ${syncCfg ? '<button type="button" class="btn-sec" data-act="sync-off" data-fk="sync-off">Putuskan</button>' : ''}</div>
        <p class="hint" role="status" data-sync-status>${esc(ui.syncMsg)}</p></fieldset>
      <div class="field"><button type="button" class="btn-sec danger" data-act="reset" data-fk="reset">Reset semua progres</button></div>
    </div></details>`;
}

// ---------- Render ----------

function render() {
  const a = document.activeElement;
  const fk = a && a.dataset && a.dataset.fk;
  const region = fk && a.closest('[data-region]') ? a.closest('[data-region]').dataset.region : null;
  const selStart = a && 'selectionStart' in a && a.type === 'text' ? a.selectionStart : null;

  const cur = currentSession();
  $('#head-body').innerHTML = headHTML();
  $('#next').innerHTML = nextHTML(cur);
  $('#side').innerHTML = sideHTML();
  $('#cta').innerHTML = ctaHTML(cur);
  $('#schedule').innerHTML = scheduleHTML();
  $('#timeline').innerHTML = timelineHTML();
  $('#settings').innerHTML = settingsHTML();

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
      $(`[data-pass="${k}"]`, fs).innerHTML = `min ${PASSING[k]}${passMark(r.pass[k])}`;
      const inp = $(`[data-score="${k}"]`, fs);
      if (inp !== document.activeElement) inp.value = Number.isFinite(sc[k]) ? sc[k] : '';
    });
    const sum = $('[data-score-sum]', fs);
    sum.textContent = line.text;
    sum.dataset.state = line.state;
  });
  $('#head-body').innerHTML = headHTML();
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

function toggleCurrent() {
  const s = currentSession();
  if (s) commitChecks(setSessionDone(state.checks, s, !isDone(s, state.checks)), s);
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
  $('#topic-new').focus({ preventScroll: true });
}

function removeTopic(id) {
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
  if (!confirm(syncCfg
    ? 'Hapus semua progres, skor, dan topik? Karena sinkron aktif, data di server dan perangkat lain ikut terhapus. Tidak bisa dibatalkan.'
    : 'Hapus semua progres, skor, dan topik di perangkat ini? Tindakan ini tidak bisa dibatalkan.')) return;
  state = defaultState();
  clear();
  storageOk = true;
  if (syncCfg) persist(); // simpan keadaan kosong dengan cap waktu baru agar tidak "dihidupkan" lagi dari server
  rebuild();
  focusId = null;
  ui.pendingDays = null;
  ui.msg = 'Progres direset.';
  render();
}

// ---------- Event ----------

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
    case 'sync-on': enableSync(); break;
    case 'sync-off': disableSync(); break;
    case 'sync-code': $('#sync-code').value = sync.newCode(); break;
    case 'topic-add': addTopic(); break;
    case 'topic-del': removeTopic(b.dataset.id); break;
    default: break;
  }
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.item) {
    const session = sched.all.find((s) => s.items.some((it) => it.id === t.dataset.item));
    commitChecks(setItem(state.checks, t.dataset.item, t.checked), session);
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

// <details> tidak mem-bubble event toggle, jadi pakai capture.
document.addEventListener('toggle', (e) => {
  const d = e.target;
  if (d.tagName === 'DETAILS' && d.dataset.key) ui.open.set(d.dataset.key, d.open);
}, true);

// Tab yang dibiarkan terbuka melewati tengah malam WIB.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  syncNow();
  const t = todayWIB();
  if (t !== today) { today = t; render(); }
});

render();
document.documentElement.classList.add('ready');
window.addEventListener('online', () => syncNow());
syncNow();

if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(() => {}));
}
