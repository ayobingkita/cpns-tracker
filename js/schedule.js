// Logika jadwal: fungsi murni, tanpa DOM dan tanpa localStorage. Semua tanggal dihitung dari
// startDate + studyDays (+ tanggal tetap Fase B), tidak pernah disimpan.

import {
  START_DATE, DEFAULT_STUDY_DAYS, PHASE_A_DAYS, PHASE_A2_DAYS, PHASE_B, PASSING, MAX, SKD_WINDOW,
} from './config.js';
import { addDays, diffDays, weekStart, weekday, formatRange } from './dates.js';
import {
  PHASE_A, PHASE_A2, B_FIRST, B_TOPIC_SLOTS, B_GENERIC_ITEMS, B_AFTER, B_LAST,
} from '../data/curriculum.js';

/** Hari dalam [start, end] (inklusif) yang weekday-nya termasuk studyDays, berurutan. */
export function studyDates(start, end, studyDays) {
  const set = new Set(studyDays);
  const out = [];
  for (let d = start; diffDays(d, end) >= 0; d = addDays(d, 1)) {
    if (set.has(weekday(d))) out.push(d);
  }
  return out;
}

function withItems(tpl) {
  return tpl.items.map((text, i) => ({ id: `${tpl.id}.${i + 1}`, text }));
}

/** Bagi topik secara rata dan berurutan ke `slots` slot. */
export function distributeTopics(topics, slots) {
  const out = Array.from({ length: slots }, () => []);
  const n = topics.length;
  for (let s = 0; s < slots; s++) {
    out[s] = topics.slice(Math.floor((s * n) / slots), Math.floor(((s + 1) * n) / slots));
  }
  return out;
}

function topicSlotItems(slotId, topics) {
  if (!topics.length) return B_GENERIC_ITEMS.map((text, i) => ({ id: `${slotId}.g${i + 1}`, text }));
  // Id item topik tidak memuat id slot, jadi progres tetap saat topik bergeser antar slot.
  return [
    ...topics.map((t) => ({ id: `T.${t.id}`, text: `Pelajari: ${t.title}` })),
    { id: `${slotId}.lat`, text: 'Kerjakan soal latihan dan catat poin penting' },
  ];
}

export function buildSchedule({
  studyDays = DEFAULT_STUDY_DAYS, skdDate = null, skbTopics = [], startDate = START_DATE,
} = {}) {
  const all = [];

  // Fase A
  const aEnd = addDays(startDate, PHASE_A_DAYS - 1);
  studyDates(startDate, aEnd, studyDays).slice(0, PHASE_A.length).forEach((date, i) => {
    const t = PHASE_A[i];
    all.push({ id: t.id, phase: 'A', seq: i + 1, title: t.title, kind: t.kind, date, items: withItems(t) });
  });

  // Fase A2 (buffer). Disembunyikan jika tanggalnya >= Tanggal SKD-ku.
  const a2Start = addDays(startDate, PHASE_A_DAYS);
  const a2End = addDays(a2Start, PHASE_A2_DAYS - 1);
  studyDates(a2Start, a2End, studyDays).slice(0, PHASE_A2.length).forEach((date, i) => {
    const t = PHASE_A2[i];
    all.push({
      id: t.id, phase: 'A2', seq: i + 1, title: t.title, kind: t.kind, date, items: withItems(t),
      hidden: !!skdDate && diffDays(skdDate, date) >= 0,
    });
  });

  // Fase B: B01, 6 slot materi teknis, B08, B09 pada hari belajar; B10 di tanggal tetap.
  const perSlot = distributeTopics(skbTopics, B_TOPIC_SLOTS.length);
  const bTemplates = [
    { ...B_FIRST, items: undefined, build: () => withItems(B_FIRST) },
    ...B_TOPIC_SLOTS.map((id, i) => ({
      id, kind: 'study', title: `Materi teknis jabatan (${i + 1}/${B_TOPIC_SLOTS.length})`,
      build: () => topicSlotItems(id, perSlot[i]),
    })),
    ...B_AFTER.map((t) => ({ ...t, items: undefined, build: () => withItems(t) })),
  ];
  studyDates(PHASE_B.start, PHASE_B.end, studyDays).slice(0, bTemplates.length).forEach((date, i) => {
    const t = bTemplates[i];
    all.push({ id: t.id, phase: 'B', seq: i + 1, title: t.title, kind: t.kind, date, items: t.build() });
  });
  all.push({
    id: B_LAST.id, phase: 'B', seq: bTemplates.length + 1, title: B_LAST.title, kind: B_LAST.kind,
    date: PHASE_B.finalDate, items: withItems(B_LAST),
  });

  const sessions = all.filter((s) => !s.hidden);
  return { all, sessions, groups: buildGroups(sessions, startDate) };
}

function buildGroups(sessions, startDate) {
  const groups = [];
  const weeks = new Map();
  for (const s of sessions.filter((x) => x.phase === 'A')) {
    const ws = weekStart(s.date);
    if (!weeks.has(ws)) weeks.set(ws, []);
    weeks.get(ws).push(s);
  }
  [...weeks.keys()].sort().forEach((ws, i) => {
    groups.push({
      key: `W${i + 1}`, phase: 'A', title: `Minggu ${i + 1}`,
      start: ws, end: addDays(ws, 6), sessions: weeks.get(ws),
    });
  });
  const a2 = sessions.filter((s) => s.phase === 'A2');
  if (a2.length) {
    const start = addDays(startDate, PHASE_A_DAYS);
    groups.push({
      key: 'BUF', phase: 'A2', title: 'Buffer SKD',
      start, end: addDays(start, PHASE_A2_DAYS - 1), sessions: a2,
    });
  }
  groups.push({
    key: 'B', phase: 'B', title: 'Fase B: SKB',
    start: PHASE_B.start, end: PHASE_B.finalDate, sessions: sessions.filter((s) => s.phase === 'B'),
  });
  for (const g of groups) g.range = formatRange(g.start, g.end);
  return groups;
}

export const phaseLabel = (s) => (s.phase === 'A' ? 'Sesi' : s.phase === 'A2' ? 'Buffer' : 'SKB') + ' ' + s.seq;

// ---- Progres ----
export const progress = (session, checks) => {
  const done = session.items.filter((it) => checks[it.id]).length;
  return { done, total: session.items.length };
};
export const isDone = (session, checks) => {
  const p = progress(session, checks);
  return p.total > 0 && p.done === p.total;
};
export const doneCount = (sessions, checks) => sessions.filter((s) => isDone(s, checks)).length;

/** Sesi tampak paling awal yang belum selesai. Tidak ada geser otomatis untuk sesi terlewat. */
export function nextSession(sessions, checks, excludeId = null) {
  return sessions.find((s) => s.id !== excludeId && !isDone(s, checks)) || null;
}

/** Batalkan "sesi selesai" tanpa membuang centang yang sudah ada sebelumnya (kept = id item). */
export function restoreSession(checks, session, kept) {
  const next = setSessionDone(checks, session, false);
  for (const id of kept) next[id] = true;
  return next;
}

/** Centang/batalkan semua item sesi. Mengembalikan objek checks baru. */
export function setSessionDone(checks, session, done) {
  const next = { ...checks };
  for (const it of session.items) {
    if (done) next[it.id] = true;
    else delete next[it.id];
  }
  return next;
}

export function setItem(checks, itemId, on) {
  const next = { ...checks };
  if (on) next[itemId] = true;
  else delete next[itemId];
  return next;
}

/** Grup yang dibuka: grup pertama yang berakhir >= hari ini; jika sudah lewat semua, yang terakhir. */
export function currentGroupKey(groups, today) {
  const g = groups.find((x) => diffDays(today, x.end) >= 0) || groups[groups.length - 1];
  return g ? g.key : null;
}

// ---- Skor try out ----
/** Pesan singkat jika isian skor di luar batas subtes; '' jika kosong atau sah. */
export function scoreError(key, raw) {
  if (raw === '') return '';
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= MAX[key] ? '' : `Isi 0–${MAX[key]}`;
}

export function scoreResult(score) {
  const s = score || {};
  const val = (k) => (Number.isFinite(s[k]) ? s[k] : null);
  const twk = val('twk'), tiu = val('tiu'), tkp = val('tkp');
  const complete = twk !== null && tiu !== null && tkp !== null;
  const pass = {
    twk: twk === null ? null : twk >= PASSING.twk,
    tiu: tiu === null ? null : tiu >= PASSING.tiu,
    tkp: tkp === null ? null : tkp >= PASSING.tkp,
  };
  return {
    twk, tiu, tkp, complete, pass,
    total: (twk || 0) + (tiu || 0) + (tkp || 0),
    allPass: complete && pass.twk && pass.tiu && pass.tkp,
    max: MAX,
  };
}

/** Skor try out terakhir (menurut urutan jadwal) yang ketiga subtesnya sudah terisi. */
export function latestTryout(all, scores) {
  let found = null;
  for (const s of all) {
    if (s.kind !== 'tryout') continue;
    const r = scoreResult(scores[s.id]);
    if (r.complete) found = { session: s, ...r };
  }
  return found;
}

// ---- Hitung mundur dan timeline ----
/** days >= 0: hari menuju; estimated = true bila memakai awal periode SKD, bukan Tanggal SKD-ku. */
export function countdown(skdDate, today) {
  const target = skdDate || SKD_WINDOW.start;
  return { days: diffDays(today, target), estimated: !skdDate, target };
}

export function milestoneStatus(m, today) {
  if (diffDays(today, m.end) < 0) return 'past';
  if (diffDays(today, m.start) <= 0) return 'current';
  return 'upcoming';
}
