import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CLUB_TZ, dutyNow, dutyDateOf, addDays, diffDays, weekdayOf, fmtDay, fmtDayLong, fmtDM, fmtTime, monthDates, serialToIso,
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

test('dutyDateOf: the duty day of an instant turns at 06:00 club time', () => {
  assert.equal(dutyDateOf('2026-11-24T22:59:00Z'), '2026-11-24'); // 05:59 on 25 Nov at the club
  assert.equal(dutyDateOf('2026-11-24T23:00:00Z'), '2026-11-25'); // 06:00 on 25 Nov
  assert.equal(dutyDateOf('2026-12-31T23:30:00Z'), '2027-01-01');
});

test('monthDates and serialToIso', () => {
  assert.equal(monthDates(2026, 11).length, 30);
  assert.equal(monthDates(2026, 11)[0], '2026-11-01');
  assert.equal(serialToIso(46319), '2026-10-24');
});

test('dutyNow agrees with the club time zone across the year, without building a formatter', () => {
  const viaIntl = (instant) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone: CLUB_TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(instant).map(x => [x.type, x.value]));
    const minutes = Number(p.hour) * 60 + Number(p.minute);
    const date = `${p.year}-${p.month}-${p.day}`;
    return minutes >= 360 ? { dutyDate: date, offset: minutes - 360 } : { dutyDate: addDays(date, -1), offset: minutes + 1080 };
  };
  const instants = Array.from({ length: 2000 }, (_, i) => new Date(Date.UTC(2026, 0, 1) + i * 4.38 * 3600 * 1000 + i * 7919));
  const expected = instants.map(viaIntl);
  const RealFormat = Intl.DateTimeFormat;
  Intl.DateTimeFormat = function NoFormatter() { throw new Error('dutyNow built a formatter'); };
  try {
    instants.forEach((instant, i) => assert.deepEqual(dutyNow(instant), expected[i], instant.toISOString()));
  } finally { Intl.DateTimeFormat = RealFormat; }
});
