import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, diffDays, weekday, todayWIB, formatRange, parseYMD } from '../js/dates.js';
import { buildSchedule, nextSession, setSessionDone, setItem, isDone, progress, currentGroupKey, distributeTopics, scoreResult, latestTryout, countdown, milestoneStatus, restoreSession } from '../js/schedule.js';
import { TIMELINE } from '../data/timeline.js';

const phase = (sch, p) => sch.all.filter((s) => s.phase === p);

test('tanggal: aritmetika dan hari dalam minggu', () => {
  assert.equal(weekday('2026-12-21'), 1); // Senin
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(diffDays('2026-12-21', '2027-01-30'), 40);
  assert.equal(parseYMD('2027-02-30'), null);
  assert.equal(formatRange('2026-12-21', '2026-12-27'), '21–27 Des');
  assert.equal(formatRange('2026-12-28', '2027-01-03'), '28 Des–3 Jan');
});

test('todayWIB memakai tanggal WIB, bukan UTC', () => {
  // 20 Des 2026 18:00 UTC = 21 Des 2026 01:00 WIB
  assert.equal(todayWIB(new Date('2026-12-20T18:00:00Z')), '2026-12-21');
  assert.equal(todayWIB(new Date('2026-12-20T16:59:00Z')), '2026-12-20');
});

test('Sen/Rab/Sab dari 21 Des 2026: 18 sesi sampai Sab 30 Jan 2027', () => {
  const sch = buildSchedule({ studyDays: [1, 3, 6] });
  const a = phase(sch, 'A');
  assert.equal(a.length, 18);
  assert.equal(a[0].date, '2026-12-21');
  assert.equal(weekday(a[0].date), 1);
  assert.equal(a[17].date, '2027-01-30');
  assert.equal(weekday(a[17].date), 6);
  assert.ok(a.every((s) => [1, 3, 6].includes(weekday(s.date))));
  // tanggal naik tegas
  for (let i = 1; i < a.length; i++) assert.ok(diffDays(a[i - 1].date, a[i].date) > 0);
  // id sesi unik, id item unik
  const ids = sch.all.flatMap((s) => s.items.map((it) => it.id));
  assert.equal(new Set(ids).size, ids.length);
});

for (const days of [[2, 4, 0], [1, 4, 0], [5, 6, 0], [0, 2, 4]]) {
  test(`hari belajar ${days} tetap 18 sesi dalam 21 Des-31 Jan`, () => {
    const sch = buildSchedule({ studyDays: days });
    const a = phase(sch, 'A');
    assert.equal(a.length, 18);
    assert.ok(a.every((s) => days.includes(weekday(s.date))));
    assert.ok(diffDays('2026-12-21', a[0].date) >= 0);
    assert.ok(diffDays(a[17].date, '2027-01-31') >= 0);
  });
}

test('mengubah startDate memperbarui semua tanggal', () => {
  const a = buildSchedule({ startDate: '2026-12-21' });
  const b = buildSchedule({ startDate: '2026-12-28' });
  assert.equal(phase(b, 'A')[0].date, '2026-12-28');
  assert.equal(phase(b, 'A').length, 18);
  assert.notEqual(phase(a, 'A')[5].date, phase(b, 'A')[5].date);
});

test('Fase A2: 9 sesi dalam 1-21 Feb; disembunyikan mulai Tanggal SKD-ku', () => {
  const sch = buildSchedule({ studyDays: [1, 3, 6] });
  const x = phase(sch, 'A2');
  assert.equal(x.length, 9);
  assert.equal(x[0].date, '2027-02-01');
  assert.equal(x[8].date, '2027-02-20');
  assert.equal(sch.sessions.length, sch.all.length);
  const hid = buildSchedule({ studyDays: [1, 3, 6], skdDate: '2027-02-10' });
  const visible = phase({ all: hid.sessions }, 'A2');
  assert.ok(visible.every((s) => diffDays(s.date, '2027-02-10') > 0));
  assert.equal(visible.length, 4); // 1, 3, 6, 8 Feb
  assert.equal(hid.all.filter((s) => s.hidden).length, 5);
  assert.ok(!hid.groups.find((g) => g.key === 'BUF').sessions.some((s) => s.hidden));
});

test('Fase B: 9 sesi 8-28 Mar + B10 pada 29 Mar 2027', () => {
  const sch = buildSchedule({ studyDays: [1, 3, 6] });
  const b = phase(sch, 'B');
  assert.equal(b.length, 10);
  assert.equal(b[0].date, '2027-03-08');
  assert.equal(b[8].date, '2027-03-27');
  assert.equal(b[9].id, 'B10');
  assert.equal(b[9].date, '2027-03-29');
  assert.equal(weekday('2027-03-29'), 1);
  // B10 tetap 29 Mar walau hari belajar lain
  assert.equal(phase(buildSchedule({ studyDays: [2, 4, 0] }), 'B')[9].date, '2027-03-29');
});

test('topik SKB dibagi rata, urut; progres topik tidak ikut slot', () => {
  const t = (i) => ({ id: 't' + i, title: 'Topik ' + i });
  assert.deepEqual(distributeTopics([], 6).map((x) => x.length), [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(distributeTopics([1, 2, 3, 4, 5, 6, 7, 8].map(t), 6).map((x) => x.length), [1, 1, 2, 1, 1, 2]);
  assert.equal(distributeTopics([1, 2, 3].map(t), 6).flat().length, 3);
  const sch = buildSchedule({ skbTopics: [1, 2, 3, 4, 5, 6].map(t) });
  const slot = sch.all.find((s) => s.id === 'B04');
  assert.deepEqual(slot.items.map((i) => i.id), ['T.t3', 'B04.lat']);
  const generic = buildSchedule().all.find((s) => s.id === 'B04');
  assert.equal(generic.items.length, 4);
});

test('nextSession: terlewat tidak menggeser; selesai/batal lewat tombol utama', () => {
  const sch = buildSchedule();
  let checks = {};
  assert.equal(nextSession(sch.sessions, checks).id, 'A01');
  // selesaikan A02 saja (A01 terlewat): A01 tetap yang berikutnya
  checks = setSessionDone(checks, sch.sessions[1], true);
  assert.equal(isDone(sch.sessions[1], checks), true);
  assert.equal(nextSession(sch.sessions, checks).id, 'A01');
  // tandai A01, lalu berikutnya A03
  checks = setSessionDone(checks, sch.sessions[0], true);
  assert.equal(nextSession(sch.sessions, checks).id, 'A03');
  // batal
  checks = setSessionDone(checks, sch.sessions[0], false);
  assert.equal(nextSession(sch.sessions, checks).id, 'A01');
  assert.deepEqual(progress(sch.sessions[0], checks), { done: 0, total: 4 });
});

test('mencentang semua item satu per satu menyelesaikan sesi', () => {
  const s = buildSchedule().sessions[2];
  let checks = {};
  s.items.forEach((it, i) => {
    checks = setItem(checks, it.id, true);
    assert.equal(isDone(s, checks), i === s.items.length - 1);
  });
  checks = setItem(checks, s.items[0].id, false);
  assert.equal(isDone(s, checks), false);
});

test('grup berjalan: sebelum mulai = minggu 1; setelah minggu 6 = buffer; celah = grup berikutnya', () => {
  const g = buildSchedule().groups;
  assert.deepEqual(g.map((x) => x.key), ['W1', 'W2', 'W3', 'W4', 'W5', 'W6', 'BUF', 'B']);
  assert.equal(g[0].range, '21–27 Des');
  assert.equal(currentGroupKey(g, '2026-12-20'), 'W1');
  assert.equal(currentGroupKey(g, '2026-12-30'), 'W2');
  assert.equal(currentGroupKey(g, '2027-02-10'), 'BUF');
  assert.equal(currentGroupKey(g, '2027-02-25'), 'B'); // celah sebelum Fase B
  assert.equal(currentGroupKey(g, '2027-06-01'), 'B');
});

test('skor try out dan passing grade 65/80/166', () => {
  const ok = scoreResult({ twk: 65, tiu: 80, tkp: 166 });
  assert.equal(ok.total, 311);
  assert.equal(ok.allPass, true);
  const no = scoreResult({ twk: 60, tiu: 90, tkp: 200 });
  assert.equal(no.pass.twk, false);
  assert.equal(no.allPass, false);
  assert.equal(scoreResult({ twk: 70 }).complete, false);
  const sch = buildSchedule();
  assert.equal(latestTryout(sch.all, {}), null);
  const l = latestTryout(sch.all, { A01: { twk: 70, tiu: 85, tkp: 170 }, A12: { twk: 100, tiu: 100, tkp: 200 } });
  assert.equal(l.session.id, 'A12');
  assert.equal(l.total, 400);
});

test('hitung mundur dan status milestone', () => {
  assert.deepEqual(countdown(null, '2026-12-20'), { days: 44, estimated: true, target: '2027-02-02' });
  assert.equal(countdown('2027-02-10', '2027-02-10').days, 0);
  assert.equal(TIMELINE.length, 15);
  const m = (id) => TIMELINE.find((x) => x.id === id);
  assert.equal(milestoneStatus(m(2), '2026-12-20'), 'current');
  assert.equal(milestoneStatus(m(1), '2026-12-20'), 'past');
  assert.equal(milestoneStatus(m(7), '2026-12-20'), 'upcoming');
  assert.equal(milestoneStatus(m(2), '2026-12-21'), 'current'); // hari terakhir inklusif
  assert.equal(milestoneStatus(m(2), '2026-12-22'), 'past');
});

test('batal selesai mengembalikan centang yang sudah ada sebelumnya', () => {
  const session = { items: [{ id: 'a' }, { id: 'b' }, { id: 'c' }] };
  const done = setSessionDone({ x: true, a: true }, session, true);
  assert.deepEqual(restoreSession(done, session, ['a']), { x: true, a: true });
});
