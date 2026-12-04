import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  renderRosterDay, renderRosterMonth, updatedLine, rosterDayVm, rosterMonthVm, monthKey,
} from '../../js/ui/views/roster.js';
import { renderPerson, personVm } from '../../js/ui/views/person.js';
import { DEFAULT_SHIFT_CODES } from '../../js/core/shifts.js';

const dates = Array.from({ length: 30 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`);
const codesFor = (fn) => Object.fromEntries(dates.map(d => [d, fn(d)]));
const period = (extra = {}) => ({
  id: 'p1', startDate: '2026-11-01', endDate: '2026-11-30', dates, shiftCodes: DEFAULT_SHIFT_CODES,
  uploadedAt: '2026-11-28T07:05:00Z', uploadedBy: 'BINH', fileName: 'x.xlsx',
  people: [
    { name: 'AN', codes: codesFor(d => (d === '2026-11-20' ? 'A3' : 'A1')) },
    { name: 'BINH', codes: codesFor(d => (d === '2026-11-20' ? 'OFF' : 'B')) },
    { name: 'GHOST', codes: codesFor(() => 'A') },
  ],
  ...extra,
});
const users = [
  { id: 'u-an', displayName: 'Mr An', rosterName: 'AN', phone: '0900 000 003' },
  { id: 'u-binh', displayName: 'Mr Binh', rosterName: 'BINH', phone: '' },
];
const me = users[1];

test('updatedLine uses the club wall clock', () => {
  assert.equal(updatedLine({ uploadedAt: '2026-11-28T07:05:00Z', uploadedBy: 'BINH' }), 'Updated Sat 28 Nov, 14:05 by BINH');
});

test('month grid: sticky name column, today header, leave cells, links, own cells', () => {
  const vm = rosterMonthVm([period()], users, 2026, 11, { today: '2026-11-20', me, pendingDates: [] });
  const m = String(renderRosterMonth(vm));
  assert.match(m, /class="nm[^"]*sticky/);
  assert.match(m, /<th[^>]*class="[^"]*today/);
  // Month cells use the colour faded 20% into the dark card #12151C (OFF #FFFF00 -> #D0D006).
  assert.match(m, /style="--code-bg:#D0D006;--code-ink:#0F1720" class="[^"]*leave[^"]*">OFF</);
  assert.match(m, /href="#\/person\/u-an"/);
  assert.doesNotMatch(m, /href="#\/person\/undefined/);
  assert.match(m, /GHOST/);
  assert.match(m, /data-action="request-open" data-date="2026-11-20"/);
  assert.match(m, /Updated Sat 28 Nov, 14:05 by BINH/);
  assert.match(m, /Prev/);
  assert.match(m, /data-month="2026-12"/);
});

test('month grid marks my pending days and leaves no-data cells empty', () => {
  const p = period({ startDate: '2026-11-10', dates: dates.slice(9) });
  const vm = rosterMonthVm([p], users, 2026, 11, { today: '2026-11-20', me, pendingDates: ['2026-11-20'] });
  const m = String(renderRosterMonth(vm));
  assert.match(m, /class="[^"]*pending[^"]*"[^>]*>OFF</);
  assert.match(m, /<td class="c"><\/td>/);
});

test('month without any roster shows a message', () => {
  const vm = rosterMonthVm([], users, 2026, 11, { today: '2026-11-20', me, pendingDates: [] });
  assert.match(String(renderRosterMonth(vm)), /No roster for this month yet\./);
});

test('month lines are joined per period in startDate order', () => {
  const a = period({ id: 'a', endDate: '2026-11-14', uploadedBy: 'AN' });
  const b = period({ id: 'b', startDate: '2026-11-15', uploadedBy: 'BINH' });
  const vm = rosterMonthVm([b, a], users, 2026, 11, { today: '2026-11-20', me, pendingDates: [] });
  const m = String(renderRosterMonth(vm));
  assert.ok(m.indexOf('by AN') < m.indexOf('by BINH'));
});

test('monthKey falls back to the current month', () => {
  assert.equal(monthKey('2026-13', '2026-11-20'), '2026-11');
  assert.equal(monthKey(undefined, '2026-11-20'), '2026-11');
  assert.equal(monthKey('2026-02', '2026-11-20'), '2026-02');
});

test('day view: strip, timeline bar, off line, update line, now marker only today', () => {
  const vm = rosterDayVm([period()], users, { date: '2026-11-20', today: '2026-11-20', nowOffset: 320, me });
  const d = String(renderRosterDay(vm));
  assert.match(d, /style="left:8.33%;width:33.33%;--code-bg:/);
  assert.doesNotMatch(d, /Off: /);
  // BINH (me) is OFF on the 20th: a full-day row that still opens my request sheet.
  assert.match(d, /class="tl-bar is-off is-me"[^>]*data-action="request-open" data-date="2026-11-20"/);
  assert.match(d, /tl-now/);
  assert.match(d, /Updated Sat 28 Nov, 14:05 by BINH/);
  assert.equal((d.match(/data-action="roster-day"/g) || []).length, 7);
  assert.match(d, /aria-current="date"/);
  const other = String(renderRosterDay(rosterDayVm([period()], users, { date: '2026-11-21', today: '2026-11-20', nowOffset: 320, me })));
  assert.doesNotMatch(other, /tl-now/);
});

test('day view without a roster', () => {
  const d = String(renderRosterDay(rosterDayVm([period()], users, { date: '2026-12-05', today: '2026-11-20', nowOffset: 320, me })));
  assert.match(d, /No roster for this day yet\./);
  assert.doesNotMatch(d, /Updated/);
});

test('person page: status, call link, next 7 days', () => {
  const an = users[0];
  const out = String(renderPerson(personVm([period()], an, '2026-11-20')));
  assert.match(out, /Mr An/);
  assert.match(out, /On shift, 08:00–16:00/);
  assert.match(out, /code-pill" style="--code-bg:#FF6600;--code-ink:#0F1720">A3</);
  assert.match(out, /href="tel:0900000003"/);
  assert.match(out, />Call 0900 000 003</);
  assert.match(out, /Next 7 days/);
  assert.match(out, /Sun 22 Nov/);
  assert.match(out, /href="#\/roster\/day"/);
});

test('person page: leave, no shift, no phone', () => {
  const off = String(renderPerson(personVm([period()], users[1], '2026-11-20')));
  assert.match(off, /Off today/);
  assert.match(off, /code-pill[^>]*>OFF</);
  assert.match(off, /No phone number yet/);
  assert.doesNotMatch(off, /tel:/);
  const none = String(renderPerson(personVm([period()], users[1], '2026-12-20')));
  assert.match(none, /No shift today/);
  assert.match(none, /—/);
});

test('person page shows the projects I may see, and New only for a manager', () => {
  const p = { id: 'p1', owner: 'u-an', createdBy: 'u-binh', createdByName: 'BINH', title: 'Label cables', note: '', status: 'active', visibility: 'public', createdAt: '2026-12-02' };
  const vm = { ...personVm([period()], users[0], '2026-11-20'), projects: [p], actor: { id: 'u-x', role: 'member' }, canCreate: false };
  const out = String(renderPerson(vm));
  assert.match(out, /Projects/);
  assert.match(out, /Label cables/);
  assert.doesNotMatch(out, /project-new/);
  assert.match(String(renderPerson({ ...vm, actor: { id: 'u-binh', role: 'manager' }, canCreate: true })), /data-action="project-new"/);
});

test('person page escapes names and handles a missing person', () => {
  const evil = { id: 'x', displayName: '<b>x</b>', rosterName: 'X', phone: '' };
  assert.match(String(renderPerson(personVm([], evil, '2026-11-20'))), /&lt;b&gt;x/);
  assert.match(String(renderPerson(personVm([], null, '2026-11-20'))), /Person not found/);
});

test('day view bar states follow the viewed date, not the clock', () => {
  const at = (date) => String(renderRosterDay(rosterDayVm([period()], users, { date, today: '2026-11-20', nowOffset: 320, me })));
  const past = at('2026-11-19');
  assert.match(past, /is-past/);
  assert.doesNotMatch(past, /is-now|is-next/);
  const future = at('2026-11-21');
  assert.match(future, /is-next/);
  assert.doesNotMatch(future, /is-now|is-past/);
  // nowOffset 500 = 14:20 today: A (06-14) is past, A3 (08-16) is now.
  const today = String(renderRosterDay(rosterDayVm([period()], users, { date: '2026-11-20', today: '2026-11-20', nowOffset: 500, me })));
  assert.match(today, /is-past/);
  assert.match(today, /is-now/);
});

test('the "Updated" lines sit at the top of both roster screens', () => {
  const d = String(renderRosterDay(rosterDayVm([period()], users, { date: '2026-11-20', today: '2026-11-20', nowOffset: 320, me })));
  assert.ok(d.indexOf('Updated Sat 28 Nov, 14:05 by BINH') < d.indexOf('class="day-strip"'));
  const vm = rosterMonthVm([period()], users, 2026, 11, { today: '2026-11-20', me, pendingDates: [] });
  const m = String(renderRosterMonth(vm));
  assert.ok(m.indexOf('Updated Sat 28 Nov, 14:05 by BINH') < m.indexOf('class="month-nav"'));
});

test('month grid marks my whole row, name cell included', () => {
  const m = String(renderRosterMonth(rosterMonthVm([period()], users, 2026, 11, { today: '2026-11-20', me, pendingDates: [] })));
  assert.match(m, /<tr class="mine">\s*<th class="nm sticky" scope="row"><a href="#\/person\/u-binh">BINH<\/a><\/th>/);
  assert.match(m, /<tr>\s*<th class="nm sticky" scope="row"><a href="#\/person\/u-an">AN<\/a><\/th>/);
});

test('person page: the Call link keeps one leading + and otherwise only digits', () => {
  const call = phone => String(renderPerson(personVm([period()], { ...users[0], phone }, '2026-11-20')));
  assert.match(call('+84 90 000 0003'), /href="tel:\+84900000003"/);
  assert.match(call('090<script>'), /href="tel:090"/);
  assert.match(call('090<script>'), />Call 090&lt;script&gt;</);
  assert.match(call(' ++84 (90) 000-0003'), /href="tel:\+84900000003"/);
  assert.match(call('84+90'), /href="tel:8490"/);
  assert.doesNotMatch(call('+'), /tel:/);
});

test('month grid blends shift colours into light surface and shows Today jump on non-current month', () => {
  const sameMonth = rosterMonthVm([period()], users, 2026, 11, { today: '2026-11-20', me, pendingDates: [] });
  const lightHtml = String(renderRosterMonth({ ...sameMonth, theme: 'light' }));
  // OFF #FFFF00 blended 80% into #FFFFFF -> #FFFF33.
  assert.match(lightHtml, /style="--code-bg:#FFFF33;--code-ink:#0F1720" class="[^"]*leave[^"]*">OFF</);
  assert.doesNotMatch(lightHtml, />Today<\/button>/);

  const otherMonth = rosterMonthVm([period()], users, 2026, 10, { today: '2026-11-20', me, pendingDates: [] });
  const otherHtml = String(renderRosterMonth(otherMonth));
  assert.match(otherHtml, /data-action="month-go" data-month="2026-11">Today<\/button>/);
});
