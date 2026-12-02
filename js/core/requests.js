// Shift change / leave requests. Pure logic: the Excel roster is never edited by the app.
import { fmtDay } from './dates.js';
import { WORK_CODE_ORDER, REQUESTABLE_LEAVE } from './shifts.js';

/**
 * @typedef {Object} ShiftRequest
 * @property {string} id
 * @property {string} requester user id
 * @property {'change'|'dayoff'} kind
 * @property {{ date: string, fromCode: string|null }[]} days
 * @property {string} toCode
 * @property {string} reason
 * @property {'pending'|'approved'|'rejected'|'applied'|'cancelled'} status
 * @property {string} [decidedBy]
 * @property {string} [decidedAt]
 * @property {string} createdAt
 */

const fail = error => ({ ok: false, error });

export function validateRequest(input, ctx) {
  const days = [...new Set(input.days)].sort();
  const { kind, toCode } = input;
  if (days.length === 0) return fail('Pick at least one day.');
  if (days.some(d => d < ctx.today)) return fail('You can only request today or later.');
  if (kind === 'change' && days.length !== 1) return fail('Shift change is for one day only.');
  if (kind === 'change' && !WORK_CODE_ORDER.includes(toCode)) return fail('Pick a shift.');
  if (kind === 'dayoff' && !REQUESTABLE_LEAVE.includes(toCode)) return fail('Pick a leave type.');
  if (kind === 'change' && ctx.fromCodeOn(days[0]) === toCode) return fail('That is already your shift.');
  if (kind === 'dayoff') {
    const same = days.find(d => ctx.fromCodeOn(d) === toCode);
    if (same) return fail(`${fmtDay(same)} is already ${toCode}.`);
  }
  const pending = days.find(d => ctx.pendingDays.has(d));
  if (pending) return fail(`${fmtDay(pending)} already has a pending request. Cancel it first.`);
  return { ok: true };
}

export function refreshApplied(requests, codeFor) {
  return requests.map(r => {
    if (r.status !== 'pending' && r.status !== 'approved') return r;
    const done = r.days.length > 0 && r.days.every(d => codeFor(r.requester, d.date) === r.toCode);
    return done ? { ...r, status: 'applied' } : r;
  });
}

export function sendLabel({ kind, days, toCode, fromCode = null }) {
  if (kind === 'change') {
    return fromCode ? `Send request: ${fromCode} → ${toCode}` : `Send request: ${toCode}`;
  }
  const n = days.length;
  return `Send request: ${toCode}, ${n} ${n === 1 ? 'day' : 'days'}`;
}
