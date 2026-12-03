// Board reports grouped by the writer's main shift that day: C on top, then B, then A,
// so the newest work stays first; anyone off, unknown or not on the roster goes to Other.
import { mainShift } from './shift-colors.js';

export const REPORT_GROUPS = [
  { key: 'C', label: 'Shift C' },
  { key: 'B', label: 'Shift B' },
  { key: 'A', label: 'Shift A' },
  { key: 'other', label: 'Other' },
];

// codeOf(rosterName) -> the writer's code on the viewed day, or null. Order inside a group is kept.
export function groupReports(reports, codeOf) {
  const byKey = new Map(REPORT_GROUPS.map(g => [g.key, []]));
  for (const r of reports) byKey.get(mainShift(codeOf(r.authorName)) ?? 'other').push(r);
  return REPORT_GROUPS
    .map(g => ({ ...g, reports: byKey.get(g.key) }))
    .filter(g => g.reports.length > 0);
}
