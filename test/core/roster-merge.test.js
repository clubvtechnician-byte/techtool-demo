import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRoster } from '../../js/core/roster-parse.js';
import { DEFAULT_SHIFT_CODES } from '../../js/core/shifts.js';
import {
  winningPeriod, codeOn, dayRoster, shiftCodesOn, monthGrid, upsertPeriod,
} from '../../js/core/roster-merge.js';

const load = name => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));
const parse = name => {
  const r = parseRoster(load(name));
  assert.equal(r.ok, true);
  return r.roster;
};
const stored = (roster, uploadedAt, id = `p-${roster.startDate}`) =>
  ({ ...roster, id, uploadedAt, uploadedBy: 'BINH', fileName: 'TECH_nov.xlsx' });

const octRoster = parse('roster-2026-10.json');
const novRoster = parse('roster-2026-11.json');
// The older file is uploaded AFTER the newer one.
const oct = stored(octRoster, '2026-11-25T08:00:00Z');
const nov = stored(novRoster, '2026-11-20T08:00:00Z');
const periods = [nov, oct];

test('the period with the latest startDate wins regardless of upload order', () => {
  assert.equal(codeOn(periods, 'PHUC', '2026-11-02'), 'OFF');
  assert.equal(codeOn(periods, 'DUNG', '2026-11-03'), 'B');
  assert.equal(winningPeriod(periods, '2026-11-02').id, nov.id);
});

test('a date covered only by the older file uses that file', () => {
  assert.equal(codeOn(periods, 'BINH', '2026-10-01'), 'A');
  assert.equal(winningPeriod(periods, '2026-10-01').id, oct.id);
});

test('winningPeriod returns null when no period covers the date', () => {
  assert.equal(winningPeriod(periods, '2030-01-01'), null);
  assert.equal(winningPeriod([], '2026-11-02'), null);
});

test('equal startDate: latest uploadedAt wins', () => {
  const a = { ...nov, id: 'a', uploadedAt: '2026-11-01T00:00:00Z' };
  const b = { ...nov, id: 'b', uploadedAt: '2026-11-02T00:00:00Z' };
  assert.equal(winningPeriod([b, a], '2026-11-05').id, 'b');
  assert.equal(winningPeriod([a, b], '2026-11-05').id, 'b');
});

test('codeOn is null for unknown names, uncovered dates and blank cells', () => {
  assert.equal(codeOn(periods, 'NOBODY', '2026-11-02'), null);
  assert.equal(codeOn(periods, 'AN', '2030-01-01'), null);
  assert.equal(codeOn(periods, 'AN', '2026-11-30'), null);
});

test('dayRoster keeps the winning period order; empty without a period', () => {
  const day = dayRoster(periods, '2026-11-02');
  assert.deepEqual(day.map(p => p.name), nov.people.map(p => p.name));
  assert.equal(day.find(p => p.name === 'PHUC').code, 'OFF');
  assert.deepEqual(dayRoster(periods, '2030-01-01'), []);
});

test('shiftCodesOn returns the winning period codes or the defaults', () => {
  assert.equal(shiftCodesOn(periods, '2026-11-02'), nov.shiftCodes);
  assert.equal(shiftCodesOn(periods, '2030-01-01'), DEFAULT_SHIFT_CODES);
});

test('monthGrid merges both files for November', () => {
  const g = monthGrid(periods, 2026, 11);
  assert.equal(g.dates.length, 30);
  assert.equal(g.rows.find(r => r.name === 'AN').codes[29], null);
  assert.deepEqual(g.updates.map(u => u.startDate), ['2026-10-24']);
  assert.deepEqual(g.rows.slice(0, nov.people.length).map(r => r.name), nov.people.map(p => p.name));
  assert.deepEqual(Object.keys(g.updates[0]).sort(), ['endDate', 'startDate', 'uploadedAt', 'uploadedBy']);
});

test('monthGrid updates list periods winning a date, sorted ascending', () => {
  const g = monthGrid(periods, 2026, 10);
  assert.deepEqual(g.updates.map(u => u.startDate), ['2026-09-24', '2026-10-24']);
  assert.equal(g.rows.find(r => r.name === 'BINH').codes[0], 'A');
});

test('upsertPeriod replaces the same startDate, appends others, sorts, never mutates', () => {
  const snapshot = JSON.stringify(periods);
  const replaced = upsertPeriod(periods, { ...nov, id: 'x', uploadedAt: '2026-11-26T00:00:00Z' });
  assert.equal(replaced.length, 2);
  assert.ok(replaced.some(p => p.id === 'x'));
  assert.deepEqual(replaced.map(p => p.startDate), [oct.startDate, nov.startDate].sort());
  const added = upsertPeriod([nov], oct);
  assert.deepEqual(added.map(p => p.startDate), [oct.startDate, nov.startDate].sort());
  assert.equal(JSON.stringify(periods), snapshot);
});

test('a demo seed period loses to any uploaded period, even with a later startDate', () => {
  const seedDates = Array.from({ length: 61 }, (_, i) => new Date(Date.UTC(2026, 10, 1 + i)).toISOString().slice(0, 10));
  const seed = {
    id: 'period-seed', seed: true, startDate: '2026-11-01', endDate: '2026-12-31', dates: seedDates,
    people: [{ name: 'PHUC', codes: Object.fromEntries(seedDates.map(d => [d, 'C'])) }],
    shiftCodes: DEFAULT_SHIFT_CODES, warnings: [], uploadedAt: '2026-12-01T00:00:00Z', uploadedBy: 'AN', fileName: 'demo.xlsx',
  };
  for (const list of [[seed, nov], [nov, seed]]) {
    assert.equal(winningPeriod(list, '2026-11-02').id, nov.id);
    assert.equal(codeOn(list, 'PHUC', '2026-11-02'), 'OFF');
    assert.equal(winningPeriod(list, '2026-11-24').id, 'period-seed');
  }
  const g = monthGrid([seed, nov], 2026, 11);
  assert.deepEqual(g.updates.map(u => u.startDate), ['2026-10-24', '2026-11-01']);
  assert.deepEqual(g.rows.slice(0, nov.people.length).map(r => r.name), nov.people.map(p => p.name));
});
