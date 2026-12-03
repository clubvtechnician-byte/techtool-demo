import { test } from 'node:test';
import assert from 'node:assert/strict';
import { groupReports, REPORT_GROUPS } from '../../js/core/report-groups.js';

const r = (id, authorName) => ({ id, authorName });
const codes = { QUAN: 'C2', AN: 'A1', GIANG: 'B', LAM: 'OFF', DUNG: 'A4' };
const codeOf = name => codes[name] ?? null;

test('groups by the writer\'s main shift, C first', () => {
  const groups = groupReports([r(1, 'QUAN'), r(2, 'AN'), r(3, 'GIANG'), r(4, 'LAM'), r(5, 'DUNG')], codeOf);
  assert.deepEqual(groups.map(g => g.key), ['C', 'B', 'A', 'other']);
  assert.deepEqual(groups.find(g => g.key === 'A').reports.map(x => x.authorName), ['AN', 'DUNG']);
  assert.deepEqual(groups.find(g => g.key === 'other').reports.map(x => x.authorName), ['LAM']);
  assert.equal(groups.find(g => g.key === 'C').label, 'Shift C');
});

test('no roster puts every report in Other', () => {
  const all = [r(1, 'QUAN'), r(2, 'AN'), r(3, 'NOBODY')];
  const groups = groupReports(all, () => null);
  assert.deepEqual(groups.map(g => [g.key, g.label]), [['other', 'Other']]);
  assert.deepEqual(groups[0].reports, all);
});

test('no reports, no groups', () => {
  assert.deepEqual(groupReports([], () => 'A'), []);
});

test('the four groups and their labels', () => {
  assert.deepEqual(REPORT_GROUPS, [
    { key: 'C', label: 'Shift C' },
    { key: 'B', label: 'Shift B' },
    { key: 'A', label: 'Shift A' },
    { key: 'other', label: 'Other' },
  ]);
});
