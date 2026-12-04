import { test } from 'node:test';
import assert from 'node:assert/strict';
import { endOfCalendarDays } from '../../js/core/dates.js';
import { pinnedUntil, isPinned, PIN_CHOICES, DEFAULT_PIN, needsPopup, POPUP_DAYS } from '../../js/core/announcements.js';

test('endOfCalendarDays ends at club midnight, counting the first day', () => {
  // 08:00 UTC is 15:00 in the club; one day ends at 00:00 club time next day (17:00 UTC).
  assert.equal(endOfCalendarDays('2026-12-03T08:00:00Z', 1), '2026-12-03T17:00:00.000Z');
  assert.equal(endOfCalendarDays('2026-12-03T08:00:00Z', 3), '2026-12-05T17:00:00.000Z');
  // 20:00 UTC on the 3rd is 03:00 on the 4th in the club: that calendar day is day one.
  assert.equal(endOfCalendarDays('2026-12-03T20:00:00Z', 1), '2026-12-04T17:00:00.000Z');
});

test('pin choices, and 0 means not pinned', () => {
  assert.deepEqual(PIN_CHOICES, [0, 1, 3, 7]);
  assert.equal(DEFAULT_PIN, 3);
  assert.equal(pinnedUntil('2026-12-03T08:00:00Z', 0), null);
  assert.equal(pinnedUntil('2026-12-03T08:00:00Z', 3), '2026-12-05T17:00:00.000Z');
});

test('isPinned turns off at the deadline', () => {
  const a = { pinnedUntil: '2026-12-05T17:00:00.000Z' };
  assert.equal(isPinned(a, '2026-12-05T16:59:59.000Z'), true);
  assert.equal(isPinned(a, '2026-12-05T17:00:00.000Z'), false);
  assert.equal(isPinned({ pinnedUntil: null }, '2026-12-01T00:00:00Z'), false);
});

test('needsPopup: not for the author, not once read, and only for 7 calendar days', () => {
  assert.equal(POPUP_DAYS, 7);
  const a = { author: 'u-binh', readBy: ['u-dung'], createdAt: '2026-12-03T08:00:00Z' }; // 15:00 on the 3rd
  assert.equal(needsPopup(a, 'u-binh', '2026-12-03T09:00:00Z'), false);
  assert.equal(needsPopup(a, 'u-dung', '2026-12-03T09:00:00Z'), false);
  assert.equal(needsPopup(a, 'u-cuong', '2026-12-03T09:00:00Z'), true);
  assert.equal(needsPopup(a, 'u-cuong', '2026-12-09T16:59:00Z'), true);
  assert.equal(needsPopup(a, 'u-cuong', '2026-12-09T17:00:00Z'), false); // 00:00 on the 10th, club time
  // Saved before readBy existed.
  assert.equal(needsPopup({ author: 'u-binh', createdAt: '2026-12-03T08:00:00Z' }, 'u-cuong', '2026-12-03T09:00:00Z'), true);
});
