import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRequest, refreshApplied, sendLabel } from '../../js/core/requests.js';

const ctx = {
  today: '2026-11-20',
  fromCodeOn: d => ({ '2026-11-21': 'A3', '2026-11-23': 'B' })[d] ?? null,
  pendingDays: new Set(['2026-11-23']),
};
const bad = error => ({ ok: false, error });

test('validateRequest rejects empty and past days', () => {
  assert.deepEqual(validateRequest({ kind: 'change', days: [], toCode: 'A1' }, ctx), bad('Pick at least one day.'));
  assert.deepEqual(validateRequest({ kind: 'change', days: ['2026-11-19'], toCode: 'A1' }, ctx), bad('You can only request today or later.'));
});

test('validateRequest enforces one day for a shift change', () => {
  assert.deepEqual(validateRequest({ kind: 'change', days: ['2026-11-21', '2026-11-22'], toCode: 'A1' }, ctx), bad('Shift change is for one day only.'));
});

test('validateRequest checks the target code', () => {
  assert.deepEqual(validateRequest({ kind: 'change', days: ['2026-11-21'], toCode: 'AL' }, ctx), bad('Pick a shift.'));
  assert.deepEqual(validateRequest({ kind: 'dayoff', days: ['2026-11-21'], toCode: 'A1' }, ctx), bad('Pick a leave type.'));
});

test('validateRequest rejects a no-op request', () => {
  assert.deepEqual(validateRequest({ kind: 'change', days: ['2026-11-21'], toCode: 'A3' }, ctx), bad('That is already your shift.'));
  assert.deepEqual(validateRequest({ kind: 'dayoff', days: ['2026-11-22', '2026-11-21'], toCode: 'AL' }, { ...ctx, fromCodeOn: () => 'AL' }), bad('Sat 21 Nov is already AL.'));
});

test('validateRequest rejects days with a pending request', () => {
  assert.deepEqual(validateRequest({ kind: 'dayoff', days: ['2026-11-21', '2026-11-23'], toCode: 'AL' }, ctx), bad('Mon 23 Nov already has a pending request. Cancel it first.'));
});

test('validateRequest accepts a valid request and dedupes days', () => {
  assert.deepEqual(validateRequest({ kind: 'dayoff', days: ['2026-11-21', '2026-11-22'], toCode: 'AL' }, ctx), { ok: true });
  assert.deepEqual(validateRequest({ kind: 'change', days: ['2026-11-21', '2026-11-21'], toCode: 'A1' }, ctx), { ok: true });
});

test('sendLabel formats change and dayoff', () => {
  assert.equal(sendLabel({ kind: 'dayoff', days: ['a', 'b', 'c'], toCode: 'AL' }), 'Send request: AL, 3 days');
  assert.equal(sendLabel({ kind: 'dayoff', days: ['a'], toCode: 'OFF' }), 'Send request: OFF, 1 day');
  assert.equal(sendLabel({ kind: 'change', days: ['a'], fromCode: 'B', toCode: 'A1' }), 'Send request: B → A1');
  assert.equal(sendLabel({ kind: 'change', days: ['a'], fromCode: null, toCode: 'A1' }), 'Send request: A1');
  assert.equal(sendLabel({ kind: 'change', days: ['a'], toCode: 'A1' }), 'Send request: A1');
});

const req = (id, status, days, toCode = 'AL') => ({
  id, requester: 'u1', kind: 'dayoff', days: days.map(date => ({ date, fromCode: 'A' })), toCode, reason: '', status, createdAt: 't',
});

test('refreshApplied moves matching pending/approved requests to applied', () => {
  const codeFor = (u, d) => (u === 'u1' && ['2026-11-21', '2026-11-22'].includes(d) ? 'AL' : 'A');
  const input = [
    req('1', 'pending', ['2026-11-21', '2026-11-22']),
    req('2', 'approved', ['2026-11-21']),
    req('3', 'pending', ['2026-11-21', '2026-11-23']),
    req('4', 'rejected', ['2026-11-21']),
    req('5', 'cancelled', ['2026-11-21']),
  ];
  const out = refreshApplied(input, codeFor);
  assert.deepEqual(out.map(r => r.status), ['applied', 'applied', 'pending', 'rejected', 'cancelled']);
  assert.notEqual(out, input);
  assert.equal(input[0].status, 'pending');
});
