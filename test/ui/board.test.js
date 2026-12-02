import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBoard } from '../../js/ui/views/board.js';
import { renderDayTimeline, dayTimelineVm } from '../../js/ui/views/day-timeline.js';

const TODAY = '2026-11-23';
const users = {
  'u-cuong': { id: 'u-cuong', displayName: 'Mr Cuong', rosterName: 'CUONG', role: 'member' },
  'u-binh': { id: 'u-binh', displayName: 'Mr Binh', rosterName: 'BINH', role: 'manager' },
};
const task = (id, title, extra = {}) => ({
  id, title, assignType: 'person', assigneeUser: 'u-cuong', repeat: 'none', priority: 2,
  createdBy: 'u-binh', createdAt: '2026-10-01T00:00:00Z', startDate: '2026-10-01', ...extra,
});
const item = (t, dueDate) => ({ task: t, occ: { id: `o-${t.id}`, taskId: t.id, dueDate, status: 'open' } });
const late3 = item(task('t1', 'Backup server', { priority: 3 }), '2026-11-20'); // 3 days x priority 3 -> 2.5
const mine = item(task('t2', 'Check cameras'), TODAY);
const xss = item(task('t3', '<script>alert(1)</script>'), TODAY);

const member = users['u-cuong'];
const ctxFor = actor => ({ actor, userId: actor.id, myCode: 'A', today: TODAY, date: TODAY, usersById: users, nowOffset: 300 });
const report = (id, author, kind = 'note', extra = {}) => ({
  id, kind, author, authorName: users[author].rosterName, text: `text ${id}`, photos: [],
  dutyDate: TODAY, createdAt: '2026-11-23T03:30:00Z', ...extra,
});
const vm = (items, reports = [], actor = member, extra = {}) => ({ items, reports, ctx: ctxFor(actor), wide: false, timeline: null, photoUrls: {}, ...extra });
const count = (s, re) => (s.match(re) || []).length;

test('board orders overdue first, shows heat, flame, escaping and headings', () => {
  const out = String(renderBoard(vm([mine, xss, late3])));
  assert.ok(out.indexOf('Backup server') < out.indexOf('Check cameras'));
  assert.match(out, /data-heat="3"[^>]*style="--scale:2.5"/);
  assert.match(out, /class="flame"/);
  assert.match(out, /&lt;script&gt;/);
  assert.doesNotMatch(out, /<script>/);
  assert.match(out, /Today's tasks/);
  assert.match(out, /Today's reports/);
  assert.match(out, /Previous day/);
  assert.match(out, /Mark done: Backup server/);
});

test('board shows an empty message', () => {
  assert.match(String(renderBoard(vm([]))), /Nothing to do today/);
});

test('member can delete only their own report', () => {
  const out = String(renderBoard(vm([], [report('a', 'u-cuong'), report('b', 'u-binh')])));
  assert.equal(count(out, /data-action="report-delete"/g), 1);
  assert.equal(count(out, /data-action="report-edit"/g), 1);
});

test('manager can delete any report', () => {
  const out = String(renderBoard(vm([], [report('a', 'u-cuong'), report('b', 'u-binh')], users['u-binh'])));
  assert.equal(count(out, /data-action="report-delete"/g), 2);
});

test('done line shows untick only for the doer, and service line undo for the owner', () => {
  const done = (id, author) => report(id, author, 'task_done', { occId: `o-${id}`, text: 'Check cameras' });
  const svc = (id, author) => report(id, author, 'service', { logId: `l-${id}`, text: 'BINH serviced machine #1' });
  const reports = [done('d1', 'u-cuong'), done('d2', 'u-binh'), svc('s1', 'u-cuong'), svc('s2', 'u-binh')];
  const out = String(renderBoard(vm([], reports)));
  assert.equal(count(out, /data-action="untick"/g), 1);
  assert.equal(count(out, /data-action="service-undo"/g), 1);
  assert.match(out, /<b>CUONG<\/b> Done: Check cameras, <time>10:30<\/time>/);
});

test('other day shows a dated heading and next day is disabled only today', () => {
  const past = vm([], [], member, { ctx: { ...ctxFor(member), date: '2026-11-19' } });
  const out = String(renderBoard(past));
  assert.match(out, /Reports, Thu 19 Nov/);
  assert.doesNotMatch(out, /Today's reports/);
  assert.match(String(renderBoard(vm([]))), /data-action="day-next"[^>]*disabled/);
  assert.doesNotMatch(out, /data-action="day-next"[^>]*disabled/);
});

test('wide layout includes the timeline column', () => {
  const timeline = { rows: [], offPeople: ['AN'], nowPct: 10 };
  const out = String(renderBoard(vm([], [], member, { wide: true, timeline })));
  assert.match(out, /class="board board-wide"/);
  assert.match(out, /Off: AN/);
});

test('timeline renders bars, now line, off list and links', () => {
  const sc = { code: 'A', start: 360, end: 840 };
  const out = String(renderDayTimeline({
    rows: [
      { name: 'CUONG', userId: 'u-cuong', code: 'A', sc, state: 'now', isMe: true },
      { name: 'ZED', userId: null, code: 'A', sc, state: 'past', isMe: false },
    ],
    offPeople: ['AN', 'BINH'], nowPct: 25,
  }));
  assert.match(out, /style="left:0%;width:33.33%"/);
  assert.match(out, /tl-bar is-now is-me/);
  assert.match(out, /href="#\/person\/u-cuong"/);
  assert.match(out, /left:25%/);
  assert.match(out, /Off: AN, BINH/);
});

test('dayTimelineVm builds rows from periods', () => {
  const periods = [{
    id: 'p', startDate: TODAY, endDate: TODAY, uploadedAt: 'x',
    shiftCodes: [{ code: 'A', start: 360, end: 840 }, { code: 'B', start: 840, end: 1320 }],
    people: [{ name: 'CUONG', codes: { [TODAY]: 'B' } }, { name: 'AN', codes: { [TODAY]: 'A' } }, { name: 'BINH', codes: { [TODAY]: 'OFF' } }],
  }];
  const vmOut = dayTimelineVm(periods, Object.values(users), TODAY, 300, users['u-cuong']);
  assert.deepEqual(vmOut.rows.map(r => [r.name, r.state, r.isMe, r.userId]), [['AN', 'now', false, null], ['CUONG', 'next', true, 'u-cuong']]);
  assert.deepEqual(vmOut.offPeople, ['BINH']);
  assert.equal(vmOut.nowPct, 20.83);
});

test('heat 3 nowrap span holds only the last character and the flame', () => {
  const long = item(task('t9', 'Check Supercalifragilistic', { priority: 3 }), '2026-11-20');
  const out = String(renderBoard(vm([long])));
  assert.match(out, /Check Supercalifragilisti<span class="nowrap">c<svg class="flame"/);
});

test('heat 3 keeps a trailing emoji whole inside the nowrap span', () => {
  const t = item(task('t10', 'Fix router 🔥', { priority: 3 }), '2026-11-20');
  assert.match(String(renderBoard(vm([t]))), /Fix router <span class="nowrap">🔥<svg class="flame"/);
});

test('heat 3 keeps a decomposed Vietnamese letter with its marks', () => {
  const decomposed = 'Kiểm tra camera tầng hai thấ'.normalize('NFD'); // ends in a + combining marks
  const t = item(task('t11', decomposed, { priority: 3 }), '2026-11-20');
  const out = String(renderBoard(vm([t])));
  assert.match(out, /hai th<span class="nowrap">ấ<svg class="flame"/);
});
