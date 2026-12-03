// Rechecking maintenance: a Done counts as fine; people allowed to recheck may Approve it or ask
// for it Again within three calendar days (ending at club midnight). Again only fits the latest
// Done of a machine, since a later Done has already redone the work.
import { can } from './permissions.js';
import { endOfCalendarDays } from './dates.js';

export const RECHECK_DAYS = 3;

export function recheckDeadline(doneAtIso) {
  return endOfCalendarDays(doneAtIso, RECHECK_DAYS);
}

export function recheckOptions(actor, log, { nowIso, isLatest }) {
  const open = can(actor, 'maintenance.recheck', { ownerId: log.by }) && nowIso < recheckDeadline(log.at);
  return { approve: open, again: open && !!isLatest };
}

// The machine's Again label: its latest Done, when that Done was asked to be redone.
export function againOf(logs) {
  const latest = logs.reduce((best, l) => (!best || l.at > best.at ? l : best), null);
  if (!latest || latest.review?.result !== 'again') return null;
  return { logId: latest.id, by: latest.by, byName: latest.byName, reviewerName: latest.review.byName, comment: latest.review.comment };
}
