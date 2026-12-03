// Board reports grouped by the writer's main shift that day, read like the day's log:
// Shift A, then B, then C, each from earliest to latest; anyone off, unknown or not on the
// roster goes to Other, last.
import { mainShift } from './shift-colors.js';

export const REPORT_GROUPS = [
  { key: 'A', label: 'Shift A' },
  { key: 'B', label: 'Shift B' },
  { key: 'C', label: 'Shift C' },
  { key: 'other', label: 'Other' },
];

const byTime = (a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0);

// codeOf(rosterName) -> the writer's code on the viewed day, or null.
export function groupReports(reports, codeOf) {
  const byKey = new Map(REPORT_GROUPS.map(g => [g.key, []]));
  for (const r of reports) byKey.get(mainShift(codeOf(r.authorName)) ?? 'other').push(r);
  return REPORT_GROUPS
    .map(g => ({ ...g, reports: [...byKey.get(g.key)].sort(byTime) }))
    .filter(g => g.reports.length > 0);
}
