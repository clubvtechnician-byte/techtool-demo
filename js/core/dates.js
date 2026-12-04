// Date helpers. ISO 'YYYY-MM-DD' strings throughout; all arithmetic is UTC-based
// so results never depend on the machine's local time zone.
export const CLUB_TZ = 'Asia/Ho_Chi_Minh';

const DAY_MS = 86400000;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = n => String(n).padStart(2, '0');
const parse = iso => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
};
const toIso = ms => new Date(ms).toISOString().slice(0, 10);

export function addDays(iso, n) {
  return toIso(parse(iso) + n * DAY_MS);
}

// Asia/Ho_Chi_Minh is UTC+7 all year (no daylight saving).
const CLUB_OFFSET_MS = 7 * 3600 * 1000;

// The instant at club midnight that ends the `days`-th calendar day, counting the calendar day
// of `instantIso` as day one. Pins and recheck windows end here (calendar days, not duty days).
export function endOfCalendarDays(instantIso, days) {
  const localDate = toIso(Date.parse(instantIso) + CLUB_OFFSET_MS);
  return new Date(parse(addDays(localDate, days)) - CLUB_OFFSET_MS).toISOString();
}

// The duty day (06:00 -> 06:00, club time) an instant belongs to.
export function dutyDateOf(instantIso) {
  return toIso(Date.parse(instantIso) + CLUB_OFFSET_MS - 6 * 3600 * 1000);
}

// The club's wall clock at an instant (ms since epoch): calendar date and minutes since midnight.
function wallClockAt(ms) {
  const local = ms + CLUB_OFFSET_MS;
  return { date: toIso(local), minutes: Math.floor((((local % DAY_MS) + DAY_MS) % DAY_MS) / 60000) };
}

// The club's wall clock of an ISO instant, as { date, time: 'HH:MM' }.
export function clubWallClock(instantIso) {
  const { date, minutes } = wallClockAt(Date.parse(instantIso));
  return { date, time: fmtTime(minutes) };
}

// "Thu 3 Dec, 14:05": an instant in the club's wall clock.
export function fmtClubStamp(instantIso) {
  const { date, time } = clubWallClock(instantIso);
  return `${fmtDay(date)}, ${time}`;
}

export function diffDays(fromIso, toIsoStr) {
  return Math.round((parse(toIsoStr) - parse(fromIso)) / DAY_MS);
}

export function weekdayOf(iso) {
  return new Date(parse(iso)).getUTCDay();
}

export function fmtDay(iso) {
  const d = new Date(parse(iso));
  return `${DAYS[d.getUTCDay()].slice(0, 3)} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function fmtDayLong(iso) {
  const d = new Date(parse(iso));
  return `${DAYS[d.getUTCDay()]} ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

export function fmtDM(iso) {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
}

export function fmtTime(min) {
  return `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
}

export function monthDates(year, month) {
  const first = `${year}-${pad(month)}-01`;
  const count = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return Array.from({ length: count }, (_, i) => addDays(first, i));
}

// Excel serial day numbers count from 1899-12-30.
export function serialToIso(serial) {
  return toIso(Date.UTC(1899, 11, 30) + Math.floor(serial) * DAY_MS);
}

// The club's wall clock now, as { dutyDate, offset }. The duty day runs
// 06:00 -> 06:00 next day; offset is minutes since 06:00 of dutyDate (0..1439).
// Plain +7h arithmetic: building an Intl formatter per call was the slowest part of a paint.
export function dutyNow(instant = new Date()) {
  const { date, minutes } = wallClockAt(instant.getTime());
  return minutes >= 360
    ? { dutyDate: date, offset: minutes - 360 }
    : { dutyDate: addDays(date, -1), offset: minutes + 1080 };
}
