import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  latestScheduledOnOrBefore, occurrencesToCreate, overdueDays, missedCount,
  textScale, heatLevel, relationTo, boardOrder, taskTag, taskTagParts, taskMainShifts, priorityHelp, weeklyCount, myTodo, repeatSentence,
} from '../../js/core/tasks.js';

const ctx = { userId: 'u2', usersById: { u1: { displayName: 'AN' }, u2: { displayName: 'BINH' } }, today: '2026-11-20' };
const weeklyFri = { id: 't1', repeat: 'weekly', repeatDay: 5, startDate: '2026-11-01', priority: 2, assignType: 'person', assigneeUser: 'u1' };

const mk = (id, extra, createdAt) => ({
  id, repeat: 'none', startDate: '2026-11-10', priority: 2, assignType: 'person', assigneeUser: 'u1', createdAt, ...extra,
});
const occOf = (task, dueDate) => ({ id: `o-${task.id}`, taskId: task.id, dueDate, status: 'open' });
const late3 = mk('late3', { priority: 3 }, '2026-11-05');
const late1 = mk('late1', { priority: 1, startDate: '2026-11-19' }, '2026-11-04');
const mine = mk('mine', { assigneeUser: 'u2', startDate: '2026-11-20' }, '2026-11-06');
const shiftA3 = mk('shiftA3', { assignType: 'shifts', shiftCodes: ['A3'], startDate: '2026-11-20' }, '2026-11-03');
const other = mk('other', { startDate: '2026-11-20' }, '2026-11-02');
const sample = [other, shiftA3, mine, late1, late3].map(t => ({ task: t, occ: occOf(t, t.startDate) }));

test('textScale grows with priority and days, capped at 2.5', () => {
  assert.equal(textScale(2, 1), 1.5);
  assert.equal(textScale(1, 2), 1.5);
  assert.equal(textScale(3, 1), 1.75);
  assert.equal(textScale(2, 3), 2.5);
  assert.equal(textScale(3, 4), 2.5);
  assert.equal(textScale(2, 0), 1);
});

test('heatLevel thresholds', () => {
  assert.deepEqual([1, 1.5, 1.75, 2.49, 2.5].map(heatLevel), [0, 1, 2, 2, 3]);
});

test('priorityHelp wording', () => {
  assert.equal(priorityHelp(2), 'If missed, text grows 0.5× bigger each day, up to 2.5×.');
  assert.equal(priorityHelp(1), 'If missed, text grows 0.25× bigger each day, up to 2.5×.');
  assert.equal(priorityHelp(3), 'If missed, text grows 0.75× bigger each day, up to 2.5×.');
});

test('overdueDays is never negative', () => {
  assert.equal(overdueDays('2026-11-13', '2026-11-20'), 7);
  assert.equal(overdueDays('2026-11-20', '2026-11-13'), 0);
});

test('latestScheduledOnOrBefore per repeat kind', () => {
  const daily = { repeat: 'daily', startDate: '2026-11-05' };
  assert.equal(latestScheduledOnOrBefore(daily, '2026-11-09'), '2026-11-09');
  assert.equal(latestScheduledOnOrBefore(daily, '2026-11-04'), null);
  assert.equal(latestScheduledOnOrBefore(weeklyFri, '2026-11-19'), '2026-11-13');
  assert.equal(latestScheduledOnOrBefore(weeklyFri, '2026-11-04'), null);
  const monthly31 = { id: 't2', repeat: 'monthly', repeatDay: 31, startDate: '2026-11-01', priority: 2 };
  assert.equal(latestScheduledOnOrBefore(monthly31, '2026-11-30'), '2026-11-30');
  assert.equal(latestScheduledOnOrBefore(monthly31, '2026-12-15'), '2026-11-30');
  assert.equal(latestScheduledOnOrBefore({ repeat: 'monthly', repeatDay: 31, startDate: '2026-01-01' }, '2027-02-28'), '2027-02-28');
  assert.equal(latestScheduledOnOrBefore({ repeat: 'none', startDate: '2026-11-10' }, '2026-11-09'), null);
  assert.equal(latestScheduledOnOrBefore({ repeat: 'none', startDate: '2026-11-10' }, '2026-12-09'), '2026-11-10');
});

test('occurrencesToCreate keeps at most one open occurrence per task', () => {
  assert.deepEqual(occurrencesToCreate([weeklyFri], [], '2026-11-20'), [{ taskId: 't1', dueDate: '2026-11-20' }]);
  const open = [{ id: 'o1', taskId: 't1', dueDate: '2026-11-13', status: 'open' }];
  assert.deepEqual(occurrencesToCreate([weeklyFri], open, '2026-11-27'), []);
  const done = [{ ...open[0], status: 'done' }];
  assert.deepEqual(occurrencesToCreate([weeklyFri], done, '2026-11-27'), [{ taskId: 't1', dueDate: '2026-11-27' }]);
  assert.deepEqual(occurrencesToCreate([weeklyFri], done, '2026-11-14'), []);
  assert.deepEqual(occurrencesToCreate([weeklyFri], [], '2026-11-04'), []);
});

// Spec: "Tick xong thì tới kỳ kế tiếp mới sinh bản mới". A late tick covers every missed period up to the
// duty day it was ticked on; the next copy is the first scheduled day after that.
// 2026-11-24T02:00:00Z is 09:00 on Tue 24 Nov at the club.
test('a weekly task ticked late waits for its next scheduled day', () => {
  const done = [{ id: 'o1', taskId: 't1', dueDate: '2026-11-13', status: 'done', doneAt: '2026-11-24T02:00:00Z' }];
  assert.deepEqual(occurrencesToCreate([weeklyFri], done, '2026-11-24'), []);
  assert.deepEqual(occurrencesToCreate([weeklyFri], done, '2026-11-26'), []);
  assert.deepEqual(occurrencesToCreate([weeklyFri], done, '2026-11-27'), [{ taskId: 't1', dueDate: '2026-11-27' }]);
});

test('a daily task ticked late comes back tomorrow, not today', () => {
  const daily = { id: 'd1', repeat: 'daily', startDate: '2026-11-01' };
  const done = [{ id: 'o1', taskId: 'd1', dueDate: '2026-11-20', status: 'done', doneAt: '2026-11-24T02:00:00Z' }];
  assert.deepEqual(occurrencesToCreate([daily], done, '2026-11-24'), []);
  assert.deepEqual(occurrencesToCreate([daily], done, '2026-11-25'), [{ taskId: 'd1', dueDate: '2026-11-25' }]);
});

test('a monthly task ticked late waits for next month\'s day', () => {
  const monthly = { id: 'm1', repeat: 'monthly', repeatDay: 10, startDate: '2026-10-01' };
  const done = [{ id: 'o1', taskId: 'm1', dueDate: '2026-10-10', status: 'done', doneAt: '2026-11-24T02:00:00Z' }];
  assert.deepEqual(occurrencesToCreate([monthly], done, '2026-11-24'), []);
  assert.deepEqual(occurrencesToCreate([monthly], done, '2026-12-10'), [{ taskId: 'm1', dueDate: '2026-12-10' }]);
});

test('a tick on the night shift counts for the duty day it belongs to', () => {
  const daily = { id: 'd1', repeat: 'daily', startDate: '2026-11-01' };
  // 04:00 on Wed 25 Nov at the club is still the duty day of Tue 24.
  const done = [{ id: 'o1', taskId: 'd1', dueDate: '2026-11-24', status: 'done', doneAt: '2026-11-24T21:00:00Z' }];
  assert.deepEqual(occurrencesToCreate([daily], done, '2026-11-25'), [{ taskId: 'd1', dueDate: '2026-11-25' }]);
});

test('a none task yields exactly one occurrence ever', () => {
  const t = { id: 'n1', repeat: 'none', startDate: '2026-11-10' };
  assert.deepEqual(occurrencesToCreate([t], [], '2026-11-09'), []);
  assert.deepEqual(occurrencesToCreate([t], [], '2026-11-12'), [{ taskId: 'n1', dueDate: '2026-11-10' }]);
  const done = [{ id: 'o', taskId: 'n1', dueDate: '2026-11-10', status: 'done' }];
  assert.deepEqual(occurrencesToCreate([t], done, '2026-11-30'), []);
});

test('missedCount counts scheduled dates in (dueDate, today]', () => {
  assert.equal(missedCount(weeklyFri, '2026-11-13', '2026-11-27'), 2);
  assert.equal(missedCount(weeklyFri, '2026-11-13', '2026-11-19'), 0);
  assert.equal(missedCount({ repeat: 'daily', startDate: '2026-11-01' }, '2026-11-13', '2026-11-16'), 3);
  assert.equal(missedCount({ repeat: 'none', startDate: '2026-11-01' }, '2026-11-13', '2026-11-16'), 0);
});

test('taskMainShifts maps split shifts to their main shift', () => {
  const forShifts = codes => ({ assignType: 'shifts', shiftCodes: codes });
  assert.deepEqual(taskMainShifts(forShifts(['A4', 'C', 'A3'])), ['A', 'C']);
  assert.deepEqual(taskMainShifts(forShifts(['C2', 'B'])), ['B', 'C']);
  assert.deepEqual(taskMainShifts(forShifts(['OFF', 'XYZ'])), []);
  assert.deepEqual(taskMainShifts(mine), []);
});

test('a ticket is for whoever is on a shift today, tagged Ticket', () => {
  const ticket = { assignType: 'ticket', repeat: 'none', startDate: '2026-11-20' };
  assert.equal(relationTo(ticket, 'u1', 'A3'), 'myShift');
  assert.equal(relationTo(ticket, 'u1', 'C'), 'myShift');
  assert.equal(relationTo(ticket, 'u1', null), 'other');
  assert.equal(relationTo(ticket, 'u1', 'OFF'), 'other');
  assert.deepEqual(taskTagParts(ticket, { ...ctx, occ: { dueDate: '2026-11-20', status: 'open' } }), { codes: [], text: 'From Floor' });
});

test('a split shift sees the tasks of its main shift', () => {
  const forShifts = codes => ({ assignType: 'shifts', shiftCodes: codes });
  assert.equal(relationTo(forShifts(['A']), 'u9', 'A3'), 'myShift');
  assert.equal(relationTo(forShifts(['C']), 'u9', 'C1'), 'myShift');
  assert.equal(relationTo(forShifts(['B']), 'u9', 'A3'), 'other');
  assert.equal(relationTo(forShifts(['A3']), 'u9', 'A1'), 'myShift'); // old data with a split code
  assert.equal(relationTo(forShifts(['A']), 'u9', 'OFF'), 'other');
  assert.equal(relationTo(forShifts(['A']), 'u9', null), 'other');
});

test('relationTo', () => {
  assert.equal(relationTo(mine, 'u2', 'A3'), 'mine');
  assert.equal(relationTo(shiftA3, 'u2', 'A3'), 'myShift');
  assert.equal(relationTo(shiftA3, 'u2', 'B'), 'other');
  assert.equal(relationTo(other, 'u2', 'A3'), 'other');
});

test('boardOrder: biggest overdue first, then mine, my shift, other', () => {
  const order = boardOrder(sample, { userId: 'u2', myCode: 'A3', today: '2026-11-20' }).map(x => x.task.id);
  assert.deepEqual(order, ['late3', 'late1', 'mine', 'shiftA3', 'other']);
});

test('taskTag', () => {
  const open = { id: 'o1', taskId: 't1', dueDate: '2026-11-13', status: 'open' };
  assert.equal(taskTag(weeklyFri, { ...ctx, occ: open, today: '2026-11-27' }), 'Missed 2×, due 13/11');
  const oneOff = { ...other, id: 'x' };
  assert.equal(taskTag(oneOff, { ...ctx, occ: { dueDate: '2026-11-17', status: 'open' }, today: '2026-11-20' }), 'Missed 3 days, due 17/11');
  assert.equal(taskTag(oneOff, { ...ctx, occ: { dueDate: '2026-11-19', status: 'open' }, today: '2026-11-20' }), 'Missed 1 day, due 19/11');
  const todayOcc = { dueDate: '2026-11-20', status: 'open' };
  assert.equal(taskTag(mine, { ...ctx, occ: todayOcc }), 'Assigned to you');
  assert.equal(taskTag(other, { ...ctx, occ: todayOcc }), 'Assigned to AN');
  assert.equal(taskTag({ ...shiftA3, repeat: 'weekly' }, { ...ctx, occ: todayOcc }), 'Shift A, weekly');
  assert.equal(taskTag({ ...shiftA3, shiftCodes: ['A', 'A3'] }, { ...ctx, occ: todayOcc }), 'Shift A');
  assert.equal(taskTag({ ...shiftA3, shiftCodes: ['A4', 'C'] }, { ...ctx, occ: todayOcc }), 'Shifts A, C');
  assert.equal(taskTag({ ...mine, repeat: 'daily' }, { ...ctx, occ: todayOcc }), 'Assigned to you, daily');
  const doneOcc = { dueDate: '2026-11-10', status: 'done' };
  assert.equal(taskTag(mine, { ...ctx, occ: doneOcc }), 'Assigned to you');
});

test('taskTagParts splits shift codes from the rest', () => {
  const todayOcc = { dueDate: '2026-11-20', status: 'open' };
  const daily = { ...shiftA3, shiftCodes: ['A', 'A3'], repeat: 'daily' };
  assert.deepEqual(taskTagParts(daily, { ...ctx, occ: todayOcc }), { codes: ['A'], text: 'daily' });
  assert.deepEqual(taskTagParts(shiftA3, { ...ctx, occ: todayOcc }), { codes: ['A'], text: '' });
  assert.deepEqual(taskTagParts(mine, { ...ctx, occ: todayOcc }), { codes: [], text: 'Assigned to you' });
  const late = taskTagParts(shiftA3, { ...ctx, occ: { dueDate: '2026-11-17', status: 'open' } });
  assert.deepEqual(late.codes, []);
  assert.ok(late.text.startsWith('Missed '), late.text);
  // taskTag still reads as before for shift tasks.
  assert.equal(taskTag(daily, { ...ctx, occ: todayOcc }), 'Shift A, daily');
});

test('myTodo keeps only my tasks and my main shift\'s', () => {
  const forShift = codes => mk(`s-${codes}`, { assignType: 'shifts', shiftCodes: codes, startDate: '2026-11-20' }, '2026-11-01');
  const items = [forShift(['A']), forShift(['B']), mine, other].map(t => ({ task: t, occ: occOf(t, t.startDate) }));
  const ids = myTodo(items, { userId: 'u2', myCode: 'A3', today: '2026-11-20' }).map(x => x.task.id);
  assert.deepEqual(ids, ['mine', 's-A']);
  assert.deepEqual(myTodo(items, { userId: 'u9', myCode: null, today: '2026-11-20' }), []);
});

test('weekly on several days repeats on each of them', () => {
  const t = { repeat: 'weekly', repeatDays: [1, 4], startDate: '2026-11-16' };
  assert.equal(latestScheduledOnOrBefore(t, '2026-11-18'), '2026-11-16');
  assert.equal(latestScheduledOnOrBefore(t, '2026-11-19'), '2026-11-19');
  assert.equal(latestScheduledOnOrBefore(t, '2026-11-15'), null);
});

test('weekly with an end date stops after it', () => {
  const t = { id: 'w', repeat: 'weekly', repeatDays: [1], startDate: '2026-11-01', endDate: '2026-11-20' };
  assert.equal(latestScheduledOnOrBefore(t, '2026-11-30'), '2026-11-16');
  assert.deepEqual(occurrencesToCreate([t], [{ id: 'o', taskId: 'w', dueDate: '2026-11-16', status: 'done' }], '2026-11-30'), []);
});

test('a period task is one occurrence due on its last day, shown from its first', () => {
  const t = { id: 'p1', repeat: 'period', startDate: '2026-11-20', endDate: '2026-11-26' };
  assert.deepEqual(occurrencesToCreate([t], [], '2026-11-19'), []);
  assert.deepEqual(occurrencesToCreate([t], [], '2026-11-20'), [{ taskId: 'p1', dueDate: '2026-11-26', showFrom: '2026-11-20' }]);
  const done = [{ id: 'o', taskId: 'p1', dueDate: '2026-11-26', showFrom: '2026-11-20', status: 'done' }];
  assert.deepEqual(occurrencesToCreate([t], done, '2026-11-30'), []);
  assert.equal(missedCount(t, '2026-11-26', '2026-11-30'), 0);
});

test('weeklyCount counts picked weekdays in a range', () => {
  assert.equal(weeklyCount([1], '2026-12-01', '2026-12-30'), 4);
  assert.equal(weeklyCount([0, 1, 2, 3, 4, 5, 6], '2026-12-01', '2026-12-07'), 7);
  assert.equal(weeklyCount([1], '2026-12-08', '2026-12-13'), 0);
});

test('repeatSentence spells the schedule out for the task sheet', () => {
  assert.equal(repeatSentence({ repeat: 'none' }), 'Does not repeat');
  assert.equal(repeatSentence({ repeat: 'weekly', repeatDays: [1, 4] }), 'Every Mon, Thu');
  assert.equal(repeatSentence({ repeat: 'weekly', repeatDays: [0, 1, 2, 3, 4, 5, 6] }), 'Every day');
  assert.equal(repeatSentence({ repeat: 'weekly', repeatDays: [1], endDate: '2026-12-30' }), 'Every Mon, until 30/12');
  assert.equal(repeatSentence({ repeat: 'period', startDate: '2026-12-03', endDate: '2026-12-09' }), 'Once, from 03/12, due 09/12');
  assert.equal(repeatSentence({ repeat: 'weekly', repeatDay: 5 }), 'Every week');
  assert.equal(repeatSentence({ repeat: 'daily' }), 'Every day');
  assert.equal(repeatSentence({ repeat: 'monthly' }), 'Every month');
});

test('repeat labels for the new schedules', () => {
  const occ = { dueDate: '2026-11-20', status: 'open' };
  const tag = extra => taskTagParts({ ...other, ...extra }, { ...ctx, occ }).text;
  assert.equal(tag({ repeat: 'weekly', repeatDays: [1, 4] }), 'Assigned to AN, every Mon, Thu');
  assert.equal(tag({ repeat: 'weekly', repeatDays: [0, 1, 2, 3, 4, 5, 6] }), 'Assigned to AN, daily');
  assert.equal(tag({ repeat: 'weekly', repeatDays: [1], endDate: '2026-12-30' }), 'Assigned to AN, every Mon, until 30/12');
  assert.equal(tag({ repeat: 'period', endDate: '2026-11-26' }), 'Assigned to AN, by 26/11');
});
