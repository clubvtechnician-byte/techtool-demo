import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupReports, REPORT_GROUPS } from '../../js/core/report-groups.js';

// The Board hands reports over newest first; groups must read like the day's log.
const r = (id, authorName, time) => ({ id, authorName, createdAt: `2026-12-03T${time}:00Z` });
const codes = { QUAN: 'C2', AN: 'A1', GIANG: 'B', LAM: 'OFF', DUNG: 'A4' };
const codeOf = name => codes[name] ?? null;

test('groups go A, B, C, then Other, as the shifts run through the day', () => {
  const groups = groupReports([r(1, 'QUAN', '05'), r(2, 'AN', '04'), r(3, 'GIANG', '03'), r(4, 'LAM', '02'), r(5, 'DUNG', '01')], codeOf);
  assert.deepEqual(groups.map(g => g.key), ['A', 'B', 'C', 'other']);
  assert.deepEqual(groups.find(g => g.key === 'other').reports.map(x => x.authorName), ['LAM']);
  assert.equal(groups.find(g => g.key === 'C').label, 'Shift C');
});

test('inside a group, reports run from earliest to latest', () => {
  const newestFirst = [r(1, 'AN', '04'), r(2, 'DUNG', '03'), r(3, 'AN', '01')];
  const [a] = groupReports(newestFirst, codeOf);
  assert.deepEqual(a.reports.map(x => x.id), [3, 2, 1]);
});

test('no roster puts every report in Other', () => {
  const all = [r(1, 'QUAN', '03'), r(2, 'AN', '02'), r(3, 'NOBODY', '01')];
  const groups = groupReports(all, () => null);
  assert.deepEqual(groups.map(g => [g.key, g.label]), [['other', 'Other']]);
  assert.deepEqual(groups[0].reports.map(x => x.id), [3, 2, 1]);
});

test('no reports, no groups', () => {
  assert.deepEqual(groupReports([], () => 'A'), []);
});

test('the four groups and their labels', () => {
  assert.deepEqual(REPORT_GROUPS, [
    { key: 'A', label: 'Shift A' },
    { key: 'B', label: 'Shift B' },
    { key: 'C', label: 'Shift C' },
    { key: 'other', label: 'Other' },
  ]);
});
