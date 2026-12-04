// Tasks: recurrence, overdue scale and heat. Pure logic, ISO 'YYYY-MM-DD' dates.
import { addDays, diffDays, weekdayOf, fmtDM, dutyDateOf } from './dates.js';
import { mainShift } from './shift-colors.js';

const MAX_SCALE = 2.5;

const pad = n => String(n).padStart(2, '0');
const daysInMonth = (y, m) => new Date(Date.UTC(y, m, 0)).getUTCDate();

// Scheduled date of a monthly task within year/month (1-12), clamped to month end.
function monthlyDate(task, y, m) {
  return `${y}-${pad(m)}-${pad(Math.min(task.repeatDay, daysInMonth(y, m)))}`;
}

const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

// Weekdays (0 = Sunday) a repeating task falls on. Older weekly tasks keep a single repeatDay.
export function scheduleDays(task) {
  if (task.repeat === 'daily') return ALL_DAYS;
  if (Array.isArray(task.repeatDays)) return task.repeatDays;
  return task.repeatDay === undefined || task.repeatDay === null ? [] : [Number(task.repeatDay)];
}

// How many of the given weekdays fall in [from, to].
export function weeklyCount(days, from, to) {
  let n = 0;
  for (let d = from; d <= to; d = addDays(d, 1)) if (days.includes(weekdayOf(d))) n += 1;
  return n;
}

// Latest scheduled date <= iso (and >= startDate), or null if none yet.
// A weekly task with an endDate never schedules after it. A period task, like 'none', has one date.
export function latestScheduledOnOrBefore(task, iso) {
  if (iso < task.startDate) return null;
  switch (task.repeat) {
    case 'daily':
      return iso;
    case 'weekly': {
      const days = scheduleDays(task);
      const top = task.endDate && iso > task.endDate ? task.endDate : iso;
      for (let back = 0; back < 7; back += 1) {
        const d = addDays(top, -back);
        if (d < task.startDate) return null;
        if (days.includes(weekdayOf(d))) return d;
      }
      return null;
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

// A task's occurrences so far, folded into what the next one depends on: is one open, how many
// there are, and the last day they cover. A tick covers every missed period up to the duty day it
// was made on, so a late tick never brings the task straight back overdue (spec: "Tick xong thì
// tới kỳ kế tiếp mới sinh bản mới").
function historyByTask(occs) {
  const map = new Map();
  for (const o of occs) {
    let h = map.get(o.taskId);
    if (!h) { h = { open: false, count: 0, covered: '' }; map.set(o.taskId, h); }
    h.count += 1;
    if (o.status === 'open') h.open = true;
    if (o.dueDate > h.covered) h.covered = o.dueDate;
    // A tick time the app cannot read adds nothing (its due date still counts).
    if (o.status === 'done' && !Number.isNaN(Date.parse(o.doneAt))) {
      const doneDay = dutyDateOf(o.doneAt);
      if (doneDay > h.covered) h.covered = doneDay;
    }
  }
  return map;
}

const NO_HISTORY = { open: false, count: 0, covered: '' };

export function occurrencesToCreate(tasks, occs, today) {
  const out = [];
  const history = historyByTask(occs);
  for (const task of tasks) {
    const h = history.get(task.id) ?? NO_HISTORY;
    if (h.open) continue;
    const latest = latestScheduledOnOrBefore(task, today);
    if (!latest) continue;
    if (task.repeat === 'period') {
      // One occurrence ever: shown from the first day, due on the last.
      if (h.count === 0) out.push({ taskId: task.id, dueDate: task.endDate, showFrom: task.startDate });
      continue;
    }
    if (latest > h.covered) out.push({ taskId: task.id, dueDate: latest });
  }
  return out;
}

export function overdueDays(dueDate, today) {
  return Math.max(0, diffDays(dueDate, today));
}

// Scheduled dates falling in (dueDate, today].
export function missedCount(task, dueDate, today) {
  if (task.repeat === 'none' || task.repeat === 'period') return 0;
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

const MAIN_ORDER = ['A', 'B', 'C'];

// The main shifts (A, B, C) a shift task is for. Tasks go to main shifts and split shifts
// follow theirs, so older tasks saved with a split code (A3) count as their main shift (A).
export function taskMainShifts(task) {
  if (task.assignType !== 'shifts') return [];
  const mains = new Set((task.shiftCodes || []).map(mainShift).filter(Boolean));
  return MAIN_ORDER.filter(m => mains.has(m));
}

export function relationTo(task, userId, myCode) {
  if (task.assignType === 'person' && task.assigneeUser === userId) return 'mine';
  const myMain = mainShift(myCode);
  // A ticket from another department is for whoever is working today.
  if (myMain && task.assignType === 'ticket') return 'myShift';
  if (myMain && taskMainShifts(task).includes(myMain)) return 'myShift';
  return 'other';
}

const RELATION_RANK = { mine: 0, myShift: 1, other: 2 };

function scaleOf({ task, occ }, today) {
  return occ.status === 'done' ? 1 : textScale(task.priority, overdueDays(occ.dueDate, today));
}

// My to-do (Account page): only tasks given to me or to my main shift today, in Board order.
export function myTodo(items, { userId, myCode, today }) {
  return boardOrder(items, { userId, myCode, today }).filter(i => relationTo(i.task, userId, myCode) !== 'other');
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
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MON_FIRST = [1, 2, 3, 4, 5, 6, 0];

// The schedule spelled out for the task sheet: "Every Mon, Thu", "Once, from 03/12, due 09/12"…
export function repeatSentence(task) {
  if (task.repeat === 'period') return `Once, from ${fmtDM(task.startDate)}, due ${fmtDM(task.endDate)}`;
  if (task.repeat === 'weekly' && Array.isArray(task.repeatDays)) {
    const label = repeatLabel(task);
    return label.startsWith('daily') ? `Every day${label.slice(5)}` : `E${label.slice(1)}`;
  }
  return { none: 'Does not repeat', daily: 'Every day', weekly: 'Every week', monthly: 'Every month' }[task.repeat] ?? 'Does not repeat';
}

// "every Mon, Thu", "daily", "…, until 30/12", "by 26/11"; older weekly tasks just say "weekly".
function repeatLabel(task) {
  if (task.repeat === 'period') return task.endDate ? `by ${fmtDM(task.endDate)}` : '';
  if (task.repeat === 'weekly' && Array.isArray(task.repeatDays)) {
    const days = MON_FIRST.filter(d => task.repeatDays.includes(d));
    const base = days.length === 7 ? 'daily' : `every ${days.map(d => DAY_NAMES[d]).join(', ')}`;
    return task.endDate ? `${base}, until ${fmtDM(task.endDate)}` : base;
  }
  return REPEAT_LABEL[task.repeat] ?? '';
}

// The tag under a task, split so the UI can draw shift codes as coloured pills:
// codes is non-empty only for a task given to shifts that is not overdue, and text is then
// just its repeat label (or ''). Every other tag is all text.
export function taskTagParts(task, { userId, usersById, today, occ }) {
  const days = occ && occ.status === 'open' ? overdueDays(occ.dueDate, today) : 0;
  if (days >= 1) {
    const missed = missedCount(task, occ.dueDate, today);
    const what = missed >= 1 ? `${missed}×` : `${days} ${days === 1 ? 'day' : 'days'}`;
    return { codes: [], text: `Missed ${what}, due ${fmtDM(occ.dueDate)}` };
  }
  const repeat = repeatLabel(task);
  if (task.assignType === 'shifts') return { codes: taskMainShifts(task), text: repeat };
  if (task.assignType === 'ticket') return { codes: [], text: 'From Floor' };
  const who = task.assigneeUser === userId
    ? 'Assigned to you'
    : `Assigned to ${usersById[task.assigneeUser]?.displayName ?? 'someone'}`;
  return { codes: [], text: repeat ? `${who}, ${repeat}` : who };
}

export function taskTag(task, opts) {
  const { codes, text } = taskTagParts(task, opts);
  if (!codes.length) return text;
  const who = `${codes.length === 1 ? 'Shift' : 'Shifts'} ${codes.join(', ')}`;
  return text ? `${who}, ${text}` : who;
}

export function priorityHelp(p) {
  return `If missed, text grows ${0.25 * p}× bigger each day, up to 2.5×.`;
}
