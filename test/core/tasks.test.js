import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  latestScheduledOnOrBefore, occurrencesToCreate, overdueDays, missedCount,
  textScale, heatLevel, relationTo, boardOrder, taskTag, priorityHelp,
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
  assert.equal(taskTag({ ...shiftA3, repeat: 'weekly' }, { ...ctx, occ: todayOcc }), 'Shift A3, weekly');
  assert.equal(taskTag({ ...shiftA3, shiftCodes: ['A', 'A3'] }, { ...ctx, occ: todayOcc }), 'Shifts A, A3');
  assert.equal(taskTag({ ...mine, repeat: 'daily' }, { ...ctx, occ: todayOcc }), 'Assigned to you, daily');
  const doneOcc = { dueDate: '2026-11-10', status: 'done' };
  assert.equal(taskTag(mine, { ...ctx, occ: doneOcc }), 'Assigned to you');
});
