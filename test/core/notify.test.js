import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shiftMembers, taskRecipients, availableRecipients } from '../../js/core/notify.js';

const D = '2026-12-03';
const periods = [{
  id: 'p', startDate: D, endDate: D, uploadedAt: 'x', shiftCodes: [],
  people: [
    { name: 'AN', codes: { [D]: 'A3' } }, { name: 'BINH', codes: { [D]: 'B' } },
    { name: 'CUONG', codes: { [D]: 'A' } }, { name: 'DUNG', codes: { [D]: 'OFF' } },
    { name: 'LAM', codes: { [D]: 'A1' } },
  ],
}];
const users = [
  { id: 'u-an', rosterName: 'AN' }, { id: 'u-binh', rosterName: 'BINH' }, { id: 'u-cuong', rosterName: 'CUONG' },
  { id: 'u-dung', rosterName: 'DUNG' }, { id: 'u-lam', rosterName: 'LAM', active: false },
];

test('shiftMembers takes split shifts with their main shift', () => {
  assert.deepEqual(shiftMembers(periods, users, ['A'], D), ['u-an', 'u-cuong']); // LAM is locked
  assert.deepEqual(shiftMembers(periods, users, ['B', 'C'], D), ['u-binh']);
  assert.deepEqual(shiftMembers(periods, users, ['A'], '2026-12-25'), []); // no roster that day
});

test('taskRecipients never includes the actor', () => {
  const forA = { assignType: 'shifts', shiftCodes: ['A'], startDate: D };
  assert.deepEqual(taskRecipients(forA, { periods, users, actorId: 'u-an' }), ['u-cuong']);
  const forMe = { assignType: 'person', assigneeUser: 'u-an', startDate: D };
  assert.deepEqual(taskRecipients(forMe, { periods, users, actorId: 'u-an' }), []);
  assert.deepEqual(taskRecipients(forMe, { periods, users, actorId: 'u-binh' }), ['u-an']);
});

test('availableRecipients: the maker plus the person or the main shift on that day', () => {
  const forPerson = { assignType: 'person', assigneeUser: 'u-an', createdBy: 'u-binh' };
  assert.deepEqual(availableRecipients(forPerson, { periods, users, date: D }), ['u-binh', 'u-an']);
  const forA = { assignType: 'shifts', shiftCodes: ['A'], createdBy: 'u-dung' };
  assert.deepEqual(availableRecipients(forA, { periods, users, date: D }), ['u-dung', 'u-an', 'u-cuong']);
  const byAnInA = { assignType: 'shifts', shiftCodes: ['A'], createdBy: 'u-an' };
  assert.deepEqual(availableRecipients(byAnInA, { periods, users, date: D }), ['u-an', 'u-cuong']);
});
