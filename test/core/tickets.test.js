import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shiftOfTime, ticketView, ticketTitle } from '../../js/core/tickets.js';

test('shiftOfTime follows the duty day', () => {
  assert.deepEqual(shiftOfTime('2026-12-03T23:00:00Z'), { dutyDate: '2026-12-04', shift: 'A' }); // 06:00 club time
  assert.deepEqual(shiftOfTime('2026-12-04T07:30:00Z'), { dutyDate: '2026-12-04', shift: 'B' }); // 14:30
  assert.deepEqual(shiftOfTime('2026-12-04T15:30:00Z'), { dutyDate: '2026-12-04', shift: 'C' }); // 22:30
  assert.deepEqual(shiftOfTime('2026-12-04T22:59:00Z'), { dutyDate: '2026-12-04', shift: 'C' }); // 05:59 next day
});

const t = (id, submittedAt, status = 'open', doneAt = status === 'done' ? submittedAt : null) => (
  { id, text: id, submittedAt, status, doneByName: status === 'done' ? 'Mr Cuong' : null, doneAt });

test('a ticket sent at night and done in the morning still shows as done, under the shift that did it', () => {
  const now = '2026-12-04T00:00:00Z'; // 07:00 club time, Shift A of the 4th
  // Sent 05:30 on the 4th (Shift C of the 3rd), done 06:30 (Shift A of the 4th).
  const view = ticketView([t('night', '2026-12-03T22:30:00Z', 'done', '2026-12-03T23:30:00Z')], now);
  assert.deepEqual(view.carried, []);
  assert.deepEqual(view.groups.map(g => [g.key, g.tickets.map(x => x.id)]), [['A', ['night']]]);
  // Done on an earlier day: no longer shown.
  assert.deepEqual(ticketView([t('old', '2026-12-02T04:00:00Z', 'done')], now), { carried: [], groups: [] });
});

test('open tickets of earlier shifts come first, then today\'s by shift', () => {
  const now = '2026-12-04T08:00:00Z'; // 15:00 club time, Shift B of the 4th
  const view = ticketView([
    t('yesterday-open', '2026-12-03T04:00:00Z'),
    t('yesterday-done', '2026-12-03T05:00:00Z', 'done'),
    t('morning-open', '2026-12-04T02:00:00Z'),
    t('morning-done', '2026-12-04T03:00:00Z', 'done'),
    t('afternoon-open', '2026-12-04T07:30:00Z'),
  ], now);
  assert.deepEqual(view.carried.map(x => x.id), ['yesterday-open', 'morning-open']);
  assert.deepEqual(view.groups.map(g => [g.key, g.label, g.tickets.map(x => x.id)]), [
    ['A', 'Shift A', ['morning-done']],
    ['B', 'Shift B', ['afternoon-open']],
  ]);
});

test('ticketTitle takes the first line, cut at 80', () => {
  assert.equal(ticketTitle('  Printer 2 jams  \nBy Hoa, front desk'), 'Printer 2 jams');
  const long = 'x'.repeat(100);
  assert.equal(ticketTitle(long), `${'x'.repeat(79)}…`);
  assert.equal(ticketTitle('x'.repeat(80)), 'x'.repeat(80));
});
