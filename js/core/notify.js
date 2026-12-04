// Who gets a notification. Pure logic: the store saves one notification per recipient.
import { codeOn } from './roster-merge.js';
import { mainShift } from './shift-colors.js';
import { taskMainShifts } from './tasks.js';

// Active users whose code on `date` belongs to one of the main shifts (A takes A, A1–A4…).
export function shiftMembers(periods, users, mains, date) {
  return users
    .filter(u => u.active !== false && mains.includes(mainShift(codeOn(periods, u.rosterName, date))))
    .map(u => u.id);
}

// The people a new task is for: its person, or everyone in its main shifts on its first day.
// Never the person who made it.
export function taskRecipients(task, { periods, users, actorId }) {
  const ids = task.assignType === 'person'
    ? [task.assigneeUser]
    : shiftMembers(periods, users, taskMainShifts(task), task.startDate);
  return [...new Set(ids)].filter(id => id && id !== actorId);
}

// Who hears that the Floor said "available": the task's maker, plus its person or everyone in its
// main shifts on `date` (the day the Floor ticked).
export function availableRecipients(task, { periods, users, date }) {
  const assigned = task.assignType === 'person'
    ? [task.assigneeUser]
    : shiftMembers(periods, users, taskMainShifts(task), date);
  return [...new Set([task.createdBy, ...assigned])].filter(Boolean);
}
