// Tasks: recurrence, overdue scale and heat. Pure logic, ISO 'YYYY-MM-DD' dates.
import { addDays, diffDays, weekdayOf, fmtDM } from './dates.js';

const MAX_SCALE = 2.5;

const pad = n => String(n).padStart(2, '0');
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

// Scheduled date of a monthly task within year/month (1-12), clamped to month end.
function monthlyDate(task, y, m) {
  return `${y}-${pad(m)}-${pad(Math.min(task.repeatDay, daysInMonth(y, m)))}`;
}

// Latest scheduled date <= iso (and >= startDate), or null if none yet.
export function latestScheduledOnOrBefore(task, iso) {
  if (iso < task.startDate) return null;
  switch (task.repeat) {
    case 'daily':
      return iso;
    case 'weekly': {
      const back = (weekdayOf(iso) - task.repeatDay + 7) % 7;
      const d = addDays(iso, -back);
      return d >= task.startDate ? d : null;
    }
    case 'monthly': {
      let y = Number(iso.slice(0, 4));
      let m = Number(iso.slice(5, 7));
      let d = monthlyDate(task, y, m);
      if (d > iso) {
        m -= 1;
        if (m === 0) { m = 12; y -= 1; }
        d = monthlyDate(task, y, m);
      }
      return d >= task.startDate ? d : null;
    }
    default:
      return task.startDate;
  }
}

export function occurrencesToCreate(tasks, occs, today) {
  const out = [];
  for (const task of tasks) {
    const mine = occs.filter(o => o.taskId === task.id);
    if (mine.some(o => o.status === 'open')) continue;
    const latest = latestScheduledOnOrBefore(task, today);
    if (!latest) continue;
    const lastDue = mine.reduce((max, o) => (o.dueDate > max ? o.dueDate : max), '');
    if (latest > lastDue) out.push({ taskId: task.id, dueDate: latest });
  }
  return out;
}

export function overdueDays(dueDate, today) {
  return Math.max(0, diffDays(dueDate, today));
}

// Scheduled dates falling in (dueDate, today].
export function missedCount(task, dueDate, today) {
  if (task.repeat === 'none') return 0;
  let count = 0;
  for (let d = latestScheduledOnOrBefore(task, today); d && d > dueDate; d = latestScheduledOnOrBefore(task, addDays(d, -1))) {
    count += 1;
  }
  return count;
}

export function textScale(priority, days) {
  return Math.min(MAX_SCALE, 1 + 0.25 * priority * days);
}

export function heatLevel(scale) {
  if (scale >= MAX_SCALE) return 3;
  if (scale >= 1.75) return 2;
  if (scale > 1) return 1;
  return 0;
}

export function relationTo(task, userId, myCode) {
  if (task.assignType === 'person' && task.assigneeUser === userId) return 'mine';
  if (task.assignType === 'shifts' && (task.shiftCodes || []).includes(myCode)) return 'myShift';
  return 'other';
}

const RELATION_RANK = { mine: 0, myShift: 1, other: 2 };

function scaleOf({ task, occ }, today) {
  return occ.status === 'done' ? 1 : textScale(task.priority, overdueDays(occ.dueDate, today));
}

export function boardOrder(items, { userId, myCode, today }) {
  const keyed = items.map(item => {
    const scale = scaleOf(item, today);
    return {
      item,
      overdue: scale > 1,
      scale,
      rank: RELATION_RANK[relationTo(item.task, userId, myCode)],
    };
  });
  keyed.sort((a, b) => {
    if (a.overdue !== b.overdue) return a.overdue ? -1 : 1;
    if (a.overdue && a.scale !== b.scale) return b.scale - a.scale;
    if (a.rank !== b.rank) return a.rank - b.rank;
    const ca = a.item.task.createdAt;
    const cb = b.item.task.createdAt;
    return ca < cb ? -1 : ca > cb ? 1 : 0;
  });
  return keyed.map(k => k.item);
}

const REPEAT_LABEL = { daily: 'daily', weekly: 'weekly', monthly: 'monthly' };

export function taskTag(task, { userId, usersById, today, occ }) {
  const days = occ && occ.status === 'open' ? overdueDays(occ.dueDate, today) : 0;
  if (days >= 1) {
    const missed = task.repeat !== 'none' ? missedCount(task, occ.dueDate, today) : 0;
    const what = missed >= 1 ? `${missed}×` : `${days} ${days === 1 ? 'day' : 'days'}`;
    return `Missed ${what}, due ${fmtDM(occ.dueDate)}`;
  }
  let who;
  if (task.assignType === 'shifts') {
    const codes = task.shiftCodes || [];
    who = `${codes.length === 1 ? 'Shift' : 'Shifts'} ${codes.join(', ')}`;
  } else {
    who = task.assigneeUser === userId
      ? 'Assigned to you'
      : `Assigned to ${usersById[task.assigneeUser]?.displayName ?? 'someone'}`;
  }
  return REPEAT_LABEL[task.repeat] ? `${who}, ${REPEAT_LABEL[task.repeat]}` : who;
}

export function priorityHelp(p) {
  return `If missed, text grows ${0.25 * p}× bigger each day, up to 2.5×.`;
}
