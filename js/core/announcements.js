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
