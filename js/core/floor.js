// The Floor page: tasks the tech team shares with the Floor, and what is new there since the page
// was last seen. Pure logic, no DOM or store.
import { dutyNow, fmtClubStamp } from './dates.js';
import { codeOn } from './roster-merge.js';
import { mainShift } from './shift-colors.js';
import { taskMainShifts } from './tasks.js';
import { mentionParts } from './mentions.js';
import { ticketTitle } from './tickets.js';

const GROUPS = [
  { key: 'A', label: 'Shift A' }, { key: 'B', label: 'Shift B' }, { key: 'C', label: 'Shift C' }, { key: 'any', label: 'Any shift' },
];
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
const byDueThenTitle = (a, b) => cmp(a.dueDate, b.dueDate) || cmp(a.title, b.title);
const dutyDateOf = iso => dutyNow(new Date(iso)).dutyDate;

// The main shift a shared task is shown under: the first of its main shifts (A, B, C order), or the
// main shift of the person it is given to on `date`. null when there is none.
export function floorShiftOf(task, { periods, users, date }) {
  if (task.assignType === 'shifts') return taskMainShifts(task)[0] ?? null;
  const user = users.find(u => u.id === task.assigneeUser);
  return user ? mainShift(codeOn(periods, user.rosterName, date)) : null;
}

// items: FloorTask[] ({ id, title, note, dueDate, shift, status, doneByName, doneAt, askAvailable, availableAt, askedAt }).
// Overdue open ones first (oldest due first); then today's, grouped by shift, open before done.
// Done ones show only on the duty day they were done.
export function floorTaskView(items, nowIso) {
  const today = dutyDateOf(nowIso);
  const carried = [];
  const byKey = { A: [], B: [], C: [], any: [] };
  for (const it of items) {
    if (it.status !== 'done') {
      if (it.dueDate < today) carried.push(it);
      else byKey[it.shift ?? 'any'].push(it);
    } else if (it.doneAt && dutyDateOf(it.doneAt) === today) {
      byKey[it.shift ?? 'any'].push(it);
    }
  }
  const order = (a, b) => {
    const aDone = a.status === 'done';
    const bDone = b.status === 'done';
    if (aDone !== bDone) return aDone ? 1 : -1;
    return aDone ? cmp(a.doneAt, b.doneAt) : byDueThenTitle(a, b);
  };
  return {
    carried: carried.sort(byDueThenTitle),
    groups: GROUPS.filter(g => byKey[g.key].length).map(g => ({ ...g, items: byKey[g.key].sort(order) })),
  };
}

// "Available · 14:05" when ticked in today's duty day, "Available · 3 Dec 14:05" from an earlier one.
export function availableLabel(availableAt, nowIso) {
  if (!availableAt) return null;
  const [day, time] = fmtClubStamp(availableAt).split(', ');
  if (dutyDateOf(availableAt) === dutyDateOf(nowIso)) return `Available · ${time}`;
  return `Available · ${day.split(' ').slice(1).join(' ')} ${time}`;
}

// The Floor label of a task on the tech Board, or null when the Floor does not see it.
export function floorFlag(task, occ, nowIso) {
  if (!task.shareToFloor) return null;
  if (!task.askAvailable) return 'Floor';
  return availableLabel(occ?.availableAt, nowIso) ?? 'Waiting for Floor';
}

// What is new on the Floor page since `seenIso`: requests and shared tasks done since then, and
// shared tasks newly asking for Available that are still unanswered. Oldest first.
export function floorNews({ toTech, fromTech }, seenIso) {
  const news = [];
  for (const t of toTech) {
    if (t.status === 'done' && t.doneAt > seenIso) news.push({ kind: 'done', title: ticketTitle(t.text), doneByName: t.doneByName, at: t.doneAt });
  }
  for (const t of fromTech) {
    if (t.status === 'done') {
      if (t.doneAt > seenIso) news.push({ kind: 'done', title: t.title, doneByName: t.doneByName, at: t.doneAt });
    } else if (t.askAvailable && !t.availableAt && t.askedAt && t.askedAt > seenIso) {
      news.push({ kind: 'ask', title: t.title, doneByName: null, at: t.askedAt });
    }
  }
  return news.sort((a, b) => cmp(a.at, b.at));
}

// A task note for the Floor: @people by display name, @shifts as they are.
export function publicNote(text, users) {
  return mentionParts(String(text ?? ''), users).map((p) => {
    if (!p.mention) return p.text;
    if (p.mention.kind === 'shift') return `@${p.mention.code}`;
    const who = users.find(u => u.id === p.mention.id);
    return `@${who?.displayName || p.mention.rosterName}`;
  }).join('');
}
