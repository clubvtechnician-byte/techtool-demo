import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can } from '../../js/core/permissions.js';
import { recheckDeadline, recheckOptions, againOf, RECHECK_DAYS } from '../../js/core/recheck.js';

const admin = { id: 'u-an', role: 'admin' };
const manager = { id: 'u-binh', role: 'manager' };
const member = { id: 'u-cuong', role: 'member' };
const checker = { id: 'u-dung', role: 'member', canRecheck: true };

test('a member needs the flag to recheck', () => {
  assert.equal(can(member, 'maintenance.recheck', { ownerId: 'u-lam' }), false);
  assert.equal(can(checker, 'maintenance.recheck', { ownerId: 'u-lam' }), true);
  assert.equal(can(manager, 'maintenance.recheck', { ownerId: 'u-lam' }), true);
  assert.equal(can(admin, 'maintenance.recheck', { ownerId: 'u-binh' }), true); // a manager's lot too
});

test('nobody rechecks their own lot', () => {
  assert.equal(can(manager, 'maintenance.recheck', { ownerId: 'u-binh' }), false);
  assert.equal(can(checker, 'maintenance.recheck', { ownerId: 'u-dung' }), false);
});

test('managers and the admin grant recheck to members only', () => {
  assert.equal(can(manager, 'users.setRecheck', { id: 'u-cuong', role: 'member' }), true);
  assert.equal(can(admin, 'users.setRecheck', { id: 'u-cuong', role: 'member' }), true);
  assert.equal(can(manager, 'users.setRecheck', { id: 'u-x', role: 'manager' }), false);
  assert.equal(can(checker, 'users.setRecheck', { id: 'u-cuong', role: 'member' }), false);
});

test('the window closes at club midnight after three calendar days', () => {
  assert.equal(RECHECK_DAYS, 3);
  assert.equal(recheckDeadline('2026-12-03T08:00:00Z'), '2026-12-05T17:00:00.000Z');
});

test('Approve on any lot in time, Again only on the latest', () => {
  const log = { id: 'l1', by: 'u-lam', at: '2026-12-03T08:00:00Z' };
  const at = nowIso => recheckOptions(manager, log, { nowIso, isLatest: true });
  assert.deepEqual(at('2026-12-04T00:00:00Z'), { approve: true, again: true });
  assert.deepEqual(recheckOptions(manager, log, { nowIso: '2026-12-04T00:00:00Z', isLatest: false }), { approve: true, again: false });
  assert.deepEqual(at('2026-12-05T17:00:00.000Z'), { approve: false, again: false });
  assert.deepEqual(recheckOptions(member, log, { nowIso: '2026-12-04T00:00:00Z', isLatest: true }), { approve: false, again: false });
});

test('againOf follows the latest lot only', () => {
  const again = { id: 'l1', by: 'u-lam', byName: 'LAM', at: '2026-12-03T08:00:00Z', review: { result: 'again', byName: 'BINH', comment: 'Fan still loud' } };
  assert.deepEqual(againOf([again]), { logId: 'l1', by: 'u-lam', byName: 'LAM', reviewerName: 'BINH', comment: 'Fan still loud' });
  const newer = { id: 'l2', by: 'u-an', byName: 'AN', at: '2026-12-03T09:00:00Z', review: null };
  assert.equal(againOf([again, newer]), null);
  assert.equal(againOf([]), null);
});
