// Team announcements: pinned to the top of the Board for whole calendar days, ending at club midnight.
import { endOfCalendarDays } from './dates.js';

export const PIN_CHOICES = [0, 1, 3, 7];
export const DEFAULT_PIN = 3;

// null when not pinned (0 days).
export function pinnedUntil(postedAtIso, days) {
  return days > 0 ? endOfCalendarDays(postedAtIso, days) : null;
}

export function isPinned(a, nowIso) {
  return !!a.pinnedUntil && nowIso < a.pinnedUntil;
}

// A new announcement pops up once for everyone but its author, until they press "I've read it",
// and only for 7 calendar days, so someone back from a long leave is not met by a pile of old news.
export const POPUP_DAYS = 7;

export function needsPopup(a, userId, nowIso) {
  return a.author !== userId
    && !(a.readBy ?? []).includes(userId)
    && nowIso < endOfCalendarDays(a.createdAt, POPUP_DAYS);
}
