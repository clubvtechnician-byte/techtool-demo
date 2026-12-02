// Merges uploaded roster periods. For each date the period with the latest
// startDate wins, so re-uploading an old file never overwrites a newer roster.
// A period marked `seed: true` (the demo's sample roster) loses to every upload.
import { monthDates } from './dates.js';
import { DEFAULT_SHIFT_CODES } from './shifts.js';

/**
 * @typedef {import('./roster-parse.js').ParsedRoster & {
 *   id: string, uploadedAt: string, uploadedBy: string, fileName: string
 * }} StoredPeriod
 */

const covers = (p, iso) => p.startDate <= iso && iso <= p.endDate;

// Uploads before the seed, then latest startDate first; ties broken by latest uploadedAt.
const byPrecedence = (a, b) => {
  if (!!a.seed !== !!b.seed) return a.seed ? 1 : -1;
  if (a.startDate !== b.startDate) return a.startDate < b.startDate ? 1 : -1;
  return a.uploadedAt < b.uploadedAt ? 1 : a.uploadedAt > b.uploadedAt ? -1 : 0;
};
const byStartDate = (a, b) => (a.startDate < b.startDate ? -1 : a.startDate > b.startDate ? 1 : 0);

export function winningPeriod(periods, iso) {
  let best = null;
  for (const p of periods) {
    if (covers(p, iso) && (best === null || byPrecedence(p, best) < 0)) best = p;
  }
  return best;
}

export function codeOn(periods, name, iso) {
  const person = winningPeriod(periods, iso)?.people.find(p => p.name === name);
  return person?.codes[iso] ?? null;
}

export function dayRoster(periods, iso) {
  const win = winningPeriod(periods, iso);
  if (!win) return [];
  return win.people.map(p => ({ name: p.name, code: p.codes[iso] ?? null }));
}

export function shiftCodesOn(periods, iso) {
  return winningPeriod(periods, iso)?.shiftCodes ?? DEFAULT_SHIFT_CODES;
}

export function monthGrid(periods, year, month) {
  const dates = monthDates(year, month);
  const winners = [...new Set(dates.map(d => winningPeriod(periods, d)).filter(Boolean))];
  winners.sort(byPrecedence);
  const names = [];
  for (const p of winners) {
    for (const person of p.people) if (!names.includes(person.name)) names.push(person.name);
  }
  const rows = names.map(name => ({ name, codes: dates.map(d => codeOn(periods, name, d)) }));
  const updates = [...winners].sort(byStartDate).map(({ startDate, endDate, uploadedAt, uploadedBy }) =>
    ({ startDate, endDate, uploadedAt, uploadedBy }));
  return { dates, rows, updates };
}

export function upsertPeriod(periods, incoming) {
  const rest = periods.filter(p => p.startDate !== incoming.startDate);
  return [...rest, incoming].sort(byStartDate);
}
