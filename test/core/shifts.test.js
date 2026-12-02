import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_SHIFT_CODES, findShift, barGeometry, shiftState, isLeave, dutyWindow, fmtRange,
} from '../../js/core/shifts.js';

const g = c => barGeometry(findShift(DEFAULT_SHIFT_CODES, c));

test('bar geometry', () => {
  assert.deepEqual(g('A'),  { leftPct: 0,     widthPct: 33.33 });
  assert.deepEqual(g('A1'), { leftPct: 16.67, widthPct: 33.33 });
  assert.deepEqual(g('C2'), { leftPct: 50,    widthPct: 33.33 });
  assert.deepEqual(g('C'),  { leftPct: 66.67, widthPct: 33.33 });
});

test('shift lookup, window and range', () => {
  assert.equal(findShift(DEFAULT_SHIFT_CODES, 'A4').start, 420);
  assert.equal(findShift(DEFAULT_SHIFT_CODES, 'ZZ'), undefined);
  assert.deepEqual(dutyWindow(findShift(DEFAULT_SHIFT_CODES, 'C')), { from: 960, to: 1440 });
  assert.equal(fmtRange(findShift(DEFAULT_SHIFT_CODES, 'A')), '06:00–14:00');
});

test('shift state', () => {
  assert.equal(shiftState(findShift(DEFAULT_SHIFT_CODES, 'A3'), 320), 'now');
  assert.equal(shiftState(findShift(DEFAULT_SHIFT_CODES, 'B'), 320), 'next');
  assert.equal(shiftState(findShift(DEFAULT_SHIFT_CODES, 'A'), 600), 'past');
});

test('leave codes', () => {
  assert.equal(isLeave('AL'), true);
  assert.equal(isLeave('A1'), false);
});
