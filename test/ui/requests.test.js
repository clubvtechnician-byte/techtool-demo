import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderRequestSheet, statusText, calendarFrom, existingRequest } from '../../js/ui/views/request-sheet.js';
import { renderRequests } from '../../js/ui/views/requests.js';
import { renderRosterDay, renderRosterMonth, rosterDayVm, rosterMonthVm } from '../../js/ui/views/roster.js';

const calendarDays = calendarFrom('2026-11-21'); // Saturday: the week starts Mon 16 Nov
const users = { u1: { id: 'u1', displayName: 'Mr Cuong' }, u2: { id: 'u2', displayName: 'Mr Binh' } };
const pendingReq = { id: 'r1', requester: 'u1', kind: 'change', days: [{ date: '2026-11-23', fromCode: 'B' }], toCode: 'A1', reason: 'Dentist <b>', status: 'pending', createdAt: '2026-11-20T01:00:00Z' };
const approvedReq = { id: 'r2', requester: 'u1', kind: 'dayoff', days: [{ date: '2026-11-21', fromCode: 'A3' }, { date: '2026-11-22', fromCode: 'A3' }, { date: '2026-11-24', fromCode: 'A3' }], toCode: 'AL', reason: '', status: 'approved', decidedBy: 'u2', decidedAt: '2026-11-20T02:00:00Z', createdAt: '2026-11-19T01:00:00Z' };

test('calendar: 42 days from the Monday of the duty week', () => {
  assert.equal(calendarDays.length, 42);
  assert.equal(calendarDays[0], '2026-11-16');
  assert.equal(calendarDays[41], '2026-12-27');
});

test('sheet: change tab disables the current code and labels the send button', () => {
  const s = String(renderRequestSheet({ date: '2026-11-23', currentCode: 'B', tab: 'change', selectedCode: 'A1', selectedDays: ['2026-11-23'], calendarDays }));
  assert.match(s, /Send request: B → A1/);
  assert.match(s, /data-code="B"[^>]*disabled/);
  assert.match(s, /class="chip-toggle chip-code"[^>]*data-code="A1"[^>]*style="--code-bg:#31869B;/);
  assert.match(s, /now <span class="code-pill"[^>]*>B<\/span>/);
  assert.match(s, /role="tab"[^>]*aria-selected="true"[^>]*>Change shift/);
});

test('sheet: day off tab shows 3 pressed days and the AL code', () => {
  const d = String(renderRequestSheet({ date: '2026-11-21', currentCode: 'A3', tab: 'dayoff', selectedCode: 'AL', selectedDays: ['2026-11-21', '2026-11-22', '2026-11-24'], calendarDays, today: '2026-11-21' }));
  assert.match(d, /Send request: AL, 3 days/);
  assert.equal((d.match(/aria-pressed="true"/g) || []).length, 4);
  assert.match(d, /data-date="2026-11-16"[^>]*disabled/);
});

test('sheet: an existing request replaces the form; cancel only while pending', () => {
  const p = String(renderRequestSheet({ date: '2026-11-23', currentCode: 'B', tab: 'change', existing: pendingReq, usersById: users }));
  assert.match(p, /Pending/);
  assert.match(p, /Cancel request/);
  assert.doesNotMatch(p, /Send request/);
  const a = String(renderRequestSheet({ date: '2026-11-21', currentCode: 'A3', tab: 'change', existing: approvedReq, usersById: users }));
  assert.match(a, /Approved by Mr Binh, update the Excel roster/);
  assert.doesNotMatch(a, /Cancel request/);
});

test('sheet: an inline error is shown', () => {
  const s = String(renderRequestSheet({ date: '2026-11-23', currentCode: 'B', tab: 'change', selectedCode: null, selectedDays: [], calendarDays, error: 'Pick a shift.' }));
  assert.match(s, /role="alert">Pick a shift\./);
});

test('statusText covers every status and an unknown decider', () => {
  assert.equal(statusText(pendingReq, users), 'Pending');
  assert.equal(statusText(approvedReq, users), 'Approved by Mr Binh, update the Excel roster');
  assert.equal(statusText({ ...approvedReq, status: 'rejected' }, users), 'Rejected by Mr Binh');
  assert.equal(statusText({ ...approvedReq, status: 'rejected', decidedBy: 'zz' }, users), 'Rejected by a manager');
  assert.equal(statusText({ ...approvedReq, status: 'applied' }, users), 'Applied in roster');
  assert.equal(statusText({ ...approvedReq, status: 'cancelled' }, users), 'Cancelled');
});

test('requests screen: pending filter shows Approve/Reject, rows are described', () => {
  const r = String(renderRequests({ list: [pendingReq, approvedReq], filter: 'pending', usersById: users }));
  assert.match(r, /Approve/);
  assert.match(r, /Reject/);
  assert.doesNotMatch(r, /update the Excel roster/);
  assert.match(r, /Mr Cuong/);
  assert.match(r, /Shift change/);
  assert.match(r, /Mon 23 Nov: <span class="code-pill"[^>]*>B<\/span> → <span class="code-pill"[^>]*>A1<\/span>/);
  assert.match(r, /Dentist &lt;b&gt;/);
  assert.equal((r.match(/aria-pressed="true"/g) || []).length, 1);
});

test('requests screen: all filter lists decided rows without buttons; day off line', () => {
  const r = String(renderRequests({ list: [approvedReq], filter: 'all' }));
  assert.match(r, /<span class="code-pill"[^>]*>AL<\/span> · Sat 21 Nov, Sun 22 Nov, Tue 24 Nov/);
  assert.match(r, /Day off/);
  assert.match(r, /update the Excel roster/);
  assert.doesNotMatch(r, /data-action="decide"/);
  assert.match(r, /u1/); // falls back to the requester id
});

test('requests screen: empty message', () => {
  assert.match(String(renderRequests({ list: [], filter: 'pending' })), /No requests here\./);
});

test('roster shows the Requests (N) link only when a count is given', () => {
  const dates = ['2026-11-20'];
  const p = { id: 'p', startDate: '2026-11-20', endDate: '2026-11-20', dates, shiftCodes: [], uploadedAt: '2026-11-19T00:00:00Z', uploadedBy: 'X', fileName: 'x', people: [] };
  const withN = String(renderRosterDay({ ...rosterDayVm([p], [], { date: '2026-11-20', today: '2026-11-20', nowOffset: 0, me: null }), requestsCount: 3 }));
  assert.match(withN, /href="#\/requests"[^>]*>Requests \(3\)/);
  assert.doesNotMatch(String(renderRosterDay(rosterDayVm([p], [], { date: '2026-11-20', today: '2026-11-20', nowOffset: 0, me: null }))), /Requests/);
  const m = String(renderRosterMonth({ ...rosterMonthVm([p], [], 2026, 11, { today: '2026-11-20', me: null }), requestsCount: 0 }));
  assert.match(m, /Requests \(0\)/);
});

test('a multi-line reason is escaped and rendered inside .req-reason in both views', () => {
  const req = { ...pendingReq, reason: 'Line one\nLine <b>two</b>' };
  const expected = /<p class="req-reason">Line one\nLine &lt;b&gt;two&lt;\/b&gt;<\/p>/;
  assert.match(String(renderRequests({ list: [req], filter: 'pending', usersById: users })), expected);
  assert.match(String(renderRequestSheet({ date: '2026-11-23', currentCode: 'B', tab: 'change', existing: req, usersById: users })), expected);
});

test('sheet: a rejected or applied request shows its status and a New request button', () => {
  const view = req => String(renderRequestSheet({ date: '2026-11-23', currentCode: 'B', tab: 'change', existing: req, usersById: users }));
  const rejected = view({ ...pendingReq, status: 'rejected', decidedBy: 'u2' });
  assert.match(rejected, /Rejected by Mr Binh/);
  assert.match(rejected, /<button type="button" class="btn btn-primary" data-action="new-request">New request<\/button>/);
  assert.doesNotMatch(rejected, /Cancel request/);
  const applied = view({ ...pendingReq, status: 'applied' });
  assert.match(applied, /Applied in roster/);
  assert.match(applied, /data-action="new-request"/);
  const pending = view(pendingReq);
  assert.match(pending, /Cancel request/);
  assert.doesNotMatch(pending, /New request/);
  assert.doesNotMatch(view(approvedReq), /New request|Cancel request/);
});

test('existingRequest: the newest non-cancelled request covering the day, whatever its status', () => {
  const rejected = { ...pendingReq, id: 'old', status: 'rejected' };
  const cancelled = { ...pendingReq, id: 'new', status: 'cancelled' };
  const otherDay = { ...pendingReq, id: 'other', days: [{ date: '2026-11-30', fromCode: 'B' }] };
  assert.equal(existingRequest([cancelled, otherDay, rejected], '2026-11-23').id, 'old');
  assert.equal(existingRequest([{ ...pendingReq, id: 'newest' }, rejected], '2026-11-23').id, 'newest');
  assert.equal(existingRequest([approvedReq], '2026-11-22').id, 'r2');
  assert.equal(existingRequest([cancelled, otherDay], '2026-11-23'), null);
});
