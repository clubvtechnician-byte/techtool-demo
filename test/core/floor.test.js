import { test } from 'node:test';
import assert from 'node:assert/strict';
import { floorShiftOf, floorTaskView, availableLabel, floorFlag, floorNews, publicNote } from '../../js/core/floor.js';

const D = '2026-12-04';
const periods = [{
  id: 'p', startDate: D, endDate: D, uploadedAt: 'x', shiftCodes: [],
  people: [{ name: 'BINH', codes: { [D]: 'B' } }, { name: 'DUNG', codes: { [D]: 'OFF' } }],
}];
const users = [
  { id: 'u-binh', rosterName: 'BINH', displayName: 'Mr Binh' },
  { id: 'u-dung', rosterName: 'DUNG', displayName: 'Mr Dung' },
  { id: 'u-lam', rosterName: 'LAM', displayName: 'Mr Lam' },
];

test('floorShiftOf: the first main shift given, or the person\'s shift that day', () => {
  assert.equal(floorShiftOf({ assignType: 'shifts', shiftCodes: ['C1', 'A2'] }, { periods, users, date: D }), 'A');
  assert.equal(floorShiftOf({ assignType: 'person', assigneeUser: 'u-binh' }, { periods, users, date: D }), 'B');
  assert.equal(floorShiftOf({ assignType: 'person', assigneeUser: 'u-dung' }, { periods, users, date: D }), null);
  assert.equal(floorShiftOf({ assignType: 'person', assigneeUser: 'u-nobody' }, { periods, users, date: D }), null);
});

const item = (id, over = {}) => ({
  id, title: id, note: '', dueDate: D, shift: null, status: 'open', doneByName: null, doneAt: null,
  askAvailable: false, availableAt: null, askedAt: null, ...over,
});
const NOW = '2026-12-04T08:00:00Z'; // 15:00 club time, duty day 04

test('floorTaskView: overdue open first, then today by shift, done after open', () => {
  const view = floorTaskView([
    item('due-03', { dueDate: '2026-12-03' }),
    item('due-02', { dueDate: '2026-12-02' }),
    item('today-b', { shift: 'B' }),
    item('period', { dueDate: '2026-12-06' }),
    item('done-today-b', { shift: 'B', status: 'done', doneAt: '2026-12-04T03:00:00Z', doneByName: 'Mr Binh' }),
    item('done-yesterday', { shift: 'B', status: 'done', dueDate: '2026-12-03', doneAt: '2026-12-03T03:00:00Z' }),
  ], NOW);
  assert.deepEqual(view.carried.map(x => x.id), ['due-02', 'due-03']);
  assert.deepEqual(view.groups.map(g => [g.key, g.label, g.items.map(x => x.id)]), [
    ['B', 'Shift B', ['today-b', 'done-today-b']],
    ['any', 'Any shift', ['period']],
  ]);
});

test('availableLabel: time today, date and time from an earlier duty day', () => {
  assert.equal(availableLabel(null, NOW), null);
  assert.equal(availableLabel('2026-12-04T07:05:00Z', NOW), 'Available · 14:05');
  assert.equal(availableLabel('2026-12-03T07:05:00Z', NOW), 'Available · 3 Dec 14:05');
  assert.equal(availableLabel('2026-12-03T23:30:00Z', NOW), 'Available · 06:30'); // 06:30 on the 4th
});

test('floorFlag: nothing, Floor, Waiting for Floor, or Available', () => {
  const occ = { availableAt: null };
  assert.equal(floorFlag({ shareToFloor: false }, occ, NOW), null);
  assert.equal(floorFlag({ shareToFloor: true, askAvailable: false }, occ, NOW), 'Floor');
  assert.equal(floorFlag({ shareToFloor: true, askAvailable: true }, occ, NOW), 'Waiting for Floor');
  assert.equal(floorFlag({ shareToFloor: true, askAvailable: true }, { availableAt: '2026-12-04T07:05:00Z' }, NOW), 'Available · 14:05');
});

test('floorNews: what was done or newly asked since the page was last seen', () => {
  const seen = '2026-12-04T05:00:00Z';
  const news = floorNews({
    toTech: [
      { id: 't1', text: 'Printer 2 jams\nBy Hoa', submittedAt: '2026-12-04T01:00:00Z', status: 'done', doneByName: 'Mr Binh', doneAt: '2026-12-04T06:00:00Z' },
      { id: 't2', text: 'Old', submittedAt: '2026-12-04T01:00:00Z', status: 'open', doneByName: null, doneAt: null },
    ],
    fromTech: [
      item('ask', { askAvailable: true, askedAt: '2026-12-04T07:00:00Z' }),
      item('done-before', { status: 'done', doneAt: '2026-12-04T04:00:00Z', doneByName: 'Mr Binh' }),
      item('ask-answered', { askAvailable: true, askedAt: '2026-12-04T07:30:00Z', availableAt: '2026-12-04T07:40:00Z' }),
    ],
  }, seen);
  assert.deepEqual(news, [
    { kind: 'done', title: 'Printer 2 jams', doneByName: 'Mr Binh', at: '2026-12-04T06:00:00Z' },
    { kind: 'ask', title: 'ask', doneByName: null, at: '2026-12-04T07:00:00Z' },
  ]);
});

test('publicNote shows people by display name', () => {
  assert.equal(publicNote('Ask @lam and @A', users), 'Ask @Mr Lam and @A');
  assert.equal(publicNote('', users), '');
});
