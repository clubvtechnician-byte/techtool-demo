import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderBoard, filterBoardItems, boardView } from '../../js/ui/views/board.js';
import { renderDayTimeline, dayTimelineVm } from '../../js/ui/views/day-timeline.js';
import { softCodeStyle } from '../../js/ui/code-pill.js';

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

test('mentions in a report are highlighted and the rest is escaped', () => {
  const out = String(renderBoard(vm([], [report('m', 'u-cuong', 'note', { text: '@A <b>x</b> @BINH and @zz' })])));
  // A person is shown by display name, whichever name was typed.
  assert.match(out, /<span class="code-pill" style="--code-bg:#60497A;--code-ink:#FFFFFF">A<\/span> &lt;b&gt;x&lt;\/b&gt; <b class="mention">@Mr Binh<\/b> and @zz/);
  const byDisplay = String(renderBoard(vm([], [report('n', 'u-cuong', 'note', { text: 'ask @MrBinh, @á' })])));
  assert.match(byDisplay, /ask <b class="mention">@Mr Binh<\/b>, <span class="code-pill"[^>]*>A<\/span>/);
});

test('pinned announcements sit above today\'s tasks', () => {
  const pinned = [{ id: 'a1', author: 'u-binh', authorName: 'BINH', title: 'Mice Friday', text: '', photos: [], createdAt: '2026-11-23T03:00:00Z', pinnedUntil: '2026-11-25T17:00:00.000Z' }];
  const out = String(renderBoard(vm([], [], member, { pinned })));
  assert.ok(out.indexOf('class="board-pinned"') >= 0 && out.indexOf('class="board-pinned"') < out.indexOf("Today's tasks"));
  assert.match(out, /Mice Friday/);
  assert.doesNotMatch(String(renderBoard(vm([]))), /board-pinned/);
});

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

test('a maintenance line says who did it and who checked it', () => {
  const svc = (id, review) => report(id, 'u-binh', 'service', { logId: `l-${id}`, machineNumber: 12, text: 'BINH serviced machine #12', review });
  const line = r => String(renderBoard(vm([], [r])));
  assert.match(line(svc('a', null)), /Machine #12 done by <b>BINH<\/b>, <time>10:30<\/time>/);
  assert.match(line(svc('b', { result: 'approve', byName: 'AN' })), /Machine #12 done by <b>BINH<\/b> · checked by <b>AN<\/b>, <time>/);
  assert.match(line(svc('c', { result: 'again', byName: 'AN' })), /Machine #12 done by <b>BINH<\/b> · redo asked by <b>AN<\/b>, <time>/);
});

test('other day shows a dated heading and next day is disabled only today', () => {
  const past = vm([], [], member, { ctx: { ...ctxFor(member), date: '2026-11-19' } });
  const out = String(renderBoard(past));
  assert.match(out, /Reports, Thu 19 Nov/);
  assert.doesNotMatch(out, /Today's reports/);
  assert.match(String(renderBoard(vm([]))), /data-action="day-next"[^>]*disabled/);
  assert.doesNotMatch(out, /data-action="day-next"[^>]*disabled/);
});

test('reports show under their shift headers', () => {
  const ctx = { ...ctxFor(member), codeOf: name => ({ CUONG: 'C1', BINH: 'A' })[name] ?? null };
  const out = String(renderBoard({ ...vm([], [report('a', 'u-cuong'), report('b', 'u-binh')]), ctx }));
  // Shift A comes first, as the day runs; BINH (A) is under it, CUONG (C1) under Shift C.
  assert.ok(out.indexOf('Shift A') < out.indexOf('Shift C'));
  assert.match(out, /class="report-group-h"><span class="code-pill" style="--code-bg:#76933C;--code-ink:#0F1720">C<\/span>/);
  assert.ok(out.indexOf('Shift A') < out.indexOf('text b') && out.indexOf('text b') < out.indexOf('Shift C') && out.indexOf('Shift C') < out.indexOf('text a'));
  // Headers name the main shift only, never the sub-shifts.
  assert.match(out, /<span>Shift C<\/span><\/h3>/);
  assert.doesNotMatch(out, /C1, C2|A1–A4/);
});

test('without a roster every report sits under Other', () => {
  const out = String(renderBoard(vm([], [report('a', 'u-cuong')])));
  assert.match(out, /class="report-group-h"><span>Other<\/span>/);
  assert.match(out, /text a/);
});

test('a request from Floor on the board wears the From Floor badge', () => {
  const ticket = item(task('tk', 'Printer 2 jams', { assignType: 'ticket', assigneeUser: undefined, note: 'Printer 2 jams\nBy Hoa' }), TODAY);
  const out = String(renderBoard(vm([ticket])));
  assert.match(out, /class="task-tag"><span class="ticket-badge">From Floor<\/span><\/span>/);
  const late = item(task('tl', 'Old ticket', { assignType: 'ticket', assigneeUser: undefined }), '2026-11-20');
  assert.match(String(renderBoard(vm([late]))), /class="ticket-badge">From Floor<\/span> Missed 3 days/);
});

test('a task waiting for Floor wears the label, then Available', () => {
  const at = items => String(renderBoard({ ...vm(items), ctx: { ...ctxFor(member), nowIso: '2026-11-23T08:00:00Z' } }));
  const asks = task('fa', 'Move machine 12', { shareToFloor: true, askAvailable: true });
  const waiting = item(asks, TODAY);
  assert.match(at([waiting]), /<span class="floor-flag">Waiting for Floor<\/span>/);
  const ticked = { task: asks, occ: { ...waiting.occ, availableAt: '2026-11-23T07:05:00Z' } };
  assert.match(at([ticked]), /<span class="floor-flag">Available · 14:05<\/span>/);
  assert.match(at([item(task('fs', 'Clean zone 3', { shareToFloor: true }), TODAY)]), /<span class="floor-flag">Floor<\/span>/);
  assert.doesNotMatch(at([mine]), /floor-flag/);
});

test('a task for a shift shows the code in its colour', () => {
  const forShift = item(task('t9', 'Wipe screens', { assignType: 'shifts', shiftCodes: ['A'] }), TODAY);
  const out = String(renderBoard(vm([forShift])));
  assert.match(out, /class="task-tag"><span class="code-pill" style="--code-bg:#60497A;--code-ink:#FFFFFF">A<\/span>/);
});

// A day off as the timeline draws it: a full-width bar with the leave code.
const offRow = { name: 'AN', userId: null, code: 'OFF', kind: 'off', state: 'off', isMe: false, leftPct: 0, widthPct: 100, range: null };

test('wide layout includes the timeline column', () => {
  const timeline = { rows: [offRow], nowPct: 10 };
  const out = String(renderBoard(vm([], [], member, { wide: true, timeline })));
  assert.match(out, /class="board board-wide"/);
  assert.match(out, /is-off/);
});

test('timeline renders bars, now line, off list and links', () => {
  const shift = { code: 'A', kind: 'shift', leftPct: 0, widthPct: 33.33, range: '06:00–14:00' };
  const out = String(renderDayTimeline({
    rows: [
      { ...shift, name: 'CUONG', userId: 'u-cuong', state: 'now', isMe: true },
      { ...shift, name: 'ZED', userId: null, state: 'past', isMe: false },
      offRow,
    ],
    nowPct: 25,
  }));
  assert.match(out, /class="tl-bar is-now is-me" style="left:0%;width:33.33%;--code-bg:#60497A;--code-ink:#FFFFFF"/);
  // Bars not on shift now are faded in JS (40% colour over the card), so old browsers without color-mix still draw them.
  assert.match(out, /class="tl-bar is-off" style="left:0%;width:100%;--code-bg:#717311;--code-ink:#FFFFFF"/);
  assert.match(out, /class="tl-bar is-past" style="left:0%;width:33.33%;--code-bg:#312A42;--code-ink:#FFFFFF"/);
  assert.match(out, /tl-name is-me/);
  assert.match(out, /href="#\/person\/u-cuong"/);
  assert.match(out, /left:25%/);
  assert.doesNotMatch(out, /Off: /);
});

test('blank codes get no row, unknown codes get a full-day row', () => {
  const periods = [{
    id: 'p', startDate: TODAY, endDate: TODAY, uploadedAt: 'x',
    shiftCodes: [{ code: 'A', start: 360, end: 840 }],
    people: [{ name: 'AN', codes: { [TODAY]: 'A' } }, { name: 'DUNG', codes: {} }, { name: 'GIANG', codes: { [TODAY]: 'XYZ' } }],
  }];
  const vmOut = dayTimelineVm(periods, Object.values(users), TODAY, 300, users['u-cuong']);
  assert.ok(!vmOut.rows.some(r => r.name === 'DUNG'));
  const giang = vmOut.rows.find(r => r.name === 'GIANG');
  assert.equal(giang.kind, 'off');
  assert.equal(giang.code, 'XYZ');
  // The unknown-code grey, faded like every bar that is not on shift now.
  assert.match(String(renderDayTimeline(vmOut)), /--code-bg:#2F3946/);
});

test('dayTimelineVm builds rows from periods', () => {
  const periods = [{
    id: 'p', startDate: TODAY, endDate: TODAY, uploadedAt: 'x',
    shiftCodes: [{ code: 'A', start: 360, end: 840 }, { code: 'B', start: 840, end: 1320 }],
    people: [{ name: 'CUONG', codes: { [TODAY]: 'B' } }, { name: 'AN', codes: { [TODAY]: 'A' } }, { name: 'BINH', codes: { [TODAY]: 'OFF' } }],
  }];
  const vmOut = dayTimelineVm(periods, Object.values(users), TODAY, 300, users['u-cuong']);
  assert.deepEqual(vmOut.rows.map(r => [r.name, r.kind, r.state, r.isMe]),
    [['AN', 'shift', 'now', false], ['CUONG', 'shift', 'next', true], ['BINH', 'off', 'off', false]]);
  assert.equal(vmOut.rows[1].userId, 'u-cuong');
  assert.equal(vmOut.offPeople, undefined);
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

test('renderDayTimeline supports light theme surface blending and On shift now spotlight', () => {
  const shift = { code: 'A', kind: 'shift', leftPct: 0, widthPct: 33.33, range: '06:00–14:00' };
  const lightOut = String(renderDayTimeline({
    rows: [
      { ...shift, name: 'CUONG', userId: 'u-cuong', state: 'now', isMe: true },
      { ...shift, name: 'BINH', userId: 'u-binh', state: 'past', isMe: false },
      offRow,
    ],
    nowPct: 25,
    theme: 'light',
  }));
  assert.match(lightOut, /class="tl-spotlight"/);
  assert.match(lightOut, /On shift now: 1/);
  assert.ok(lightOut.includes(softCodeStyle('A', 0.4, 'light')));
  assert.ok(lightOut.includes(softCodeStyle('OFF', 0.4, 'light')));
  // Active shift now still uses vivid full colour.
  assert.match(lightOut, /class="tl-bar is-now is-me" style="left:0%;width:33\.33%;--code-bg:#60497A;--code-ink:#FFFFFF"/);

  // When shifts exist today but none are active right now.
  const idleOut = String(renderDayTimeline({
    rows: [{ ...shift, name: 'BINH', userId: 'u-binh', state: 'next', isMe: false }],
    nowPct: 10,
  }));
  assert.match(idleOut, /No active shift now/);

  // No spotlight when nowPct is null (other days) or when nobody has a shift row.
  const noNow = String(renderDayTimeline({ rows: [{ ...shift, name: 'BINH', userId: 'u-binh', state: 'next', isMe: false }], nowPct: null }));
  assert.doesNotMatch(noNow, /tl-spotlight/);
  const onlyOff = String(renderDayTimeline({ rows: [offRow], nowPct: 20 }));
  assert.doesNotMatch(onlyOff, /tl-spotlight/);
});

test('board renders Shift Pulse metrics using myTodo(), filter chips, and Today jump on past dates', () => {
  const myPerson = item(task('p1', 'Check projector', { assigneeUser: 'u-cuong' }), TODAY);
  const myShiftTask = item(task('s1', 'Shift A sweep', { assignType: 'shifts', shiftCodes: ['A'] }), TODAY);
  const otherPerson = item(task('p2', 'Binh task', { assigneeUser: 'u-binh' }), TODAY);
  const otherShift = item(task('s2', 'Shift B sweep', { assignType: 'shifts', shiftCodes: ['B'] }), TODAY);
  const floorTicket = item(task('f1', 'Fix printer', { assignType: 'ticket', assigneeUser: undefined }), TODAY);
  const overdueOther = item(task('o1', 'Late Binh task', { assigneeUser: 'u-binh', priority: 2 }), '2026-11-21');
  const allItems = [myPerson, myShiftTask, otherPerson, otherShift, floorTicket, overdueOther];

  const baseCtx = { ...ctxFor(member), myCode: 'A', myShiftRange: '06:00–14:00' };
  const allOut = String(renderBoard({ ...vm(allItems), ctx: baseCtx, filter: 'all' }));

  // Shift pulse strip sits at top with 4 tiles: My shift, My tasks (3: p1 + s1 + f1 via myTodo), Overdue (1), From Floor (1).
  assert.match(allOut, /class="pulse-grid" aria-label="Shift pulse"/);
  assert.match(allOut, /My shift[\s\S]*?>A<\/span>[\s\S]*?06:00–14:00/);
  assert.match(allOut, /data-action="board-filter" data-filter="mine"[\s\S]*?My tasks[\s\S]*?class="pulse-value">3<\/span>/);
  assert.match(allOut, /class="pulse-card is-danger" data-action="board-filter" data-filter="overdue"[\s\S]*?class="pulse-value">1<\/span>/);
  assert.match(allOut, /class="pulse-card is-warn" data-action="board-filter" data-filter="floor"[\s\S]*?class="pulse-value">1<\/span>/);

  // Filter chips render with aria-pressed state and count-pill reflects filtered length.
  assert.match(allOut, /Today's tasks <span class="count-pill">6<\/span>/);
  assert.match(allOut, /class="filter-chip" data-action="board-filter" data-filter="all" aria-pressed="true"/);
  assert.doesNotMatch(allOut, /data-action="day-today"/);

  // Mine filter matches myTodo() 1-to-1 (includes my person task, Shift A task, and Floor ticket; excludes Binh & Shift B).
  const mineOut = String(renderBoard({ ...vm(allItems), ctx: baseCtx, filter: 'mine' }));
  assert.match(mineOut, /Today's tasks <span class="count-pill">3<\/span>/);
  assert.match(mineOut, /data-filter="mine" aria-pressed="true"/);
  assert.match(mineOut, /Check projector/);
  assert.match(mineOut, /Shift A sweep/);
  assert.match(mineOut, /Fix printer/);
  assert.doesNotMatch(mineOut, /Binh task/);
  assert.doesNotMatch(mineOut, /Shift B sweep/);

  // Floor filter shows only Floor tickets.
  const floorOut = String(renderBoard({ ...vm(allItems), ctx: baseCtx, filter: 'floor' }));
  assert.match(floorOut, /Today's tasks <span class="count-pill">1<\/span>/);
  assert.match(floorOut, /Fix printer/);
  assert.doesNotMatch(floorOut, /Check projector/);

  // Overdue filter shows only overdue tasks.
  const overdueOut = String(renderBoard({ ...vm(allItems), ctx: baseCtx, filter: 'overdue' }));
  assert.match(overdueOut, /Today's tasks <span class="count-pill">1<\/span>/);
  assert.match(overdueOut, /Late Binh task/);
  assert.doesNotMatch(overdueOut, /Check projector/);

  // Direct filterBoardItems verification.
  assert.equal(filterBoardItems(allItems, 'all', baseCtx).length, 6);
  assert.equal(filterBoardItems(allItems, 'mine', baseCtx).length, 3);
  assert.equal(filterBoardItems(allItems, 'floor', baseCtx).length, 1);
  assert.equal(filterBoardItems(allItems, 'overdue', baseCtx).length, 1);

  // Past date shows Today jump button in day-nav; missing shift falls back cleanly and escapes dynamic values.
  const pastOut = String(renderBoard({
    ...vm([]),
    ctx: { ...ctxFor(member), myCode: null, myShiftRange: '<b>06:00</b>', date: '2026-11-19' },
  }));
  assert.match(pastOut, /data-action="day-today" data-date="2026-11-23">Today<\/button>/);
  assert.match(pastOut, /&lt;b&gt;06:00&lt;\/b&gt;/);
  assert.doesNotMatch(pastOut, /<b>06:00<\/b>/);

  // Wide board passes theme into renderDayTimeline.
  const wideLight = String(renderBoard({
    ...vm([]),
    wide: true,
    timeline: { rows: [offRow], nowPct: 10 },
    theme: 'light',
  }));
  assert.ok(wideLight.includes(softCodeStyle('OFF', 0.4, 'light')));
});

test('today\'s Board asks the store for the day once', async () => {
  const days = [];
  const store = {
    listBoard: async (d) => { days.push(d); return { items: [], reports: [] }; },
    listUsers: async () => Object.values(users), listPeriods: async () => [], listPinnedAnnouncements: async () => [],
  };
  const ctx = { store, session: users['u-cuong'], today: TODAY, nowOffset: 600, refresh: () => {} };
  await boardView.render(ctx, {});
  assert.deepEqual(days, [TODAY]);
  days.length = 0;
  await boardView.render(ctx, { iso: '2026-11-20' });
  assert.deepEqual(days.sort(), ['2026-11-20', TODAY]);
});
