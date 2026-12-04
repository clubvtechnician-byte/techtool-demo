// Tickets sent by other departments. A ticket has no sender shift, so it belongs to the shift
// whose hours it was sent in: Shift A 06:00–14:00, B 14:00–22:00, C 22:00–06:00 (duty day).
import { dutyNow } from './dates.js';

const ORDER = ['A', 'B', 'C'];
const LABELS = { A: 'Shift A', B: 'Shift B', C: 'Shift C' };
const byTime = (a, b) => (a.submittedAt < b.submittedAt ? -1 : a.submittedAt > b.submittedAt ? 1 : 0);

export function shiftOfTime(instantIso) {
  const { dutyDate, offset } = dutyNow(new Date(instantIso));
  return { dutyDate, shift: offset < 480 ? 'A' : offset < 960 ? 'B' : 'C' };
}

// Is shift a (dutyDate + shift) before shift b?
const before = (a, b) => a.dutyDate < b.dutyDate || (a.dutyDate === b.dutyDate && ORDER.indexOf(a.shift) < ORDER.indexOf(b.shift));

// The public page: open tickets from earlier shifts first (oldest first), then today's tickets
// by the shift they were sent in (earliest first). A ticket sent on an earlier day and done today
// shows under the shift that did it, so its sender sees "Done by …". Tickets done on earlier
// days are left out.
export function ticketView(tickets, nowIso) {
  const now = shiftOfTime(nowIso);
  const carried = [];
  const today = { A: [], B: [], C: [] };
  for (const t of tickets) {
    const sent = shiftOfTime(t.submittedAt);
    if (t.status !== 'done') {
      if (before(sent, now)) carried.push(t);
      else if (sent.dutyDate === now.dutyDate) today[sent.shift].push(t);
      continue;
    }
    const done = t.doneAt ? shiftOfTime(t.doneAt) : sent;
    if (sent.dutyDate === now.dutyDate) today[sent.shift].push(t);
    else if (done.dutyDate === now.dutyDate) today[done.shift].push(t);
  }
  return {
    carried: carried.sort(byTime),
    groups: ORDER.filter(k => today[k].length).map(key => ({ key, label: LABELS[key], tickets: today[key].sort(byTime) })),
  };
}

// The task name for a ticket: its first line, at most 80 characters.
export function ticketTitle(text) {
  const first = String(text ?? '').trim().split('\n')[0].trim();
  return first.length > 80 ? `${first.slice(0, 79)}…` : first;
}
