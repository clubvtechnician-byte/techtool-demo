import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLUB_TZ, dutyNow, addDays, diffDays, weekdayOf, fmtDay, fmtDayLong, fmtDM, fmtTime, monthDates, serialToIso,
} from '../../js/core/dates.js';

test('club time zone', () => {
  assert.equal(CLUB_TZ, 'Asia/Ho_Chi_Minh');
});

test('dutyNow maps instants to duty day and offset from 06:00', () => {
  assert.deepEqual(dutyNow(new Date('2026-11-20T19:00:00Z')), { dutyDate: '2026-11-20', offset: 1200 }); // 02:00 on 21/11 at the club
  assert.deepEqual(dutyNow(new Date('2026-11-19T22:59:00Z')), { dutyDate: '2026-11-19', offset: 1439 }); // 05:59
  assert.deepEqual(dutyNow(new Date('2026-11-19T23:00:00Z')), { dutyDate: '2026-11-20', offset: 0 });    // 06:00
  assert.deepEqual(dutyNow(new Date('2026-11-20T04:20:00Z')), { dutyDate: '2026-11-20', offset: 320 });  // 11:20
});

test('date formatting', () => {
  assert.equal(fmtDay('2026-11-20'), 'Fri 20 Nov');
  assert.equal(fmtDayLong('2026-11-20'), 'Friday 20 Nov');
  assert.equal(fmtDM('2026-11-20'), '20/11');
  assert.equal(fmtTime(360), '06:00');
  assert.equal(fmtTime(0), '00:00');
});

test('date arithmetic', () => {
  assert.equal(diffDays('2026-11-20', '2026-11-23'), 3);
  assert.equal(addDays('2026-11-30', 1), '2026-12-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(weekdayOf('2026-11-22'), 0);
  assert.equal(weekdayOf('2026-11-20'), 5);
});

test('monthDates and serialToIso', () => {
  assert.equal(monthDates(2026, 11).length, 30);
  assert.equal(monthDates(2026, 11)[0], '2026-11-01');
  assert.equal(serialToIso(46319), '2026-10-24');
});
