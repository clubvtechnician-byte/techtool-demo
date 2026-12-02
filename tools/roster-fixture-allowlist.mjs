// Allowlist of string cells that may appear in an anonymised roster fixture.
// Anything else (titles, notes, stray text such as credentials) is redacted.
import { WORK_CODE_ORDER, LEAVE_CODES } from '../js/core/shifts.js';
import { LEGEND_RE } from '../js/core/roster-parse.js';

const WEEKDAYS = new Set(['SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI']);
const GENERIC_WORDS = [
  'Name', 'Total', 'Code', 'Type', 'Vlookup', 'Index match', 'Day-Off', 'Off bù', 'OFF in LIEU', 'Off in lieu',
  'Public Holiday', 'Public Holiday remain', 'Public Holiday Chính', 'Business Trip/Bike tour/Outing', 'Unpay',
].map(w => w.toLowerCase());
const CODES = new Set([...WORK_CODE_ORDER, ...LEAVE_CODES.map(l => l.code)]);
const LABELS = new Set(LEAVE_CODES.map(l => l.label.toLowerCase()));

export function isAllowedFixtureString(value, fakeNames) {
  const s = String(value).trim();
  const lower = s.toLowerCase();
  return fakeNames.includes(s) || CODES.has(s) || LABELS.has(lower) || GENERIC_WORDS.includes(lower)
    || WEEKDAYS.has(s.toUpperCase()) || LEGEND_RE.test(s);
}
