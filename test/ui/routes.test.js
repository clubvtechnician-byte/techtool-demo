import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute } from '../../js/ui/routes.js';

test('a hash that cannot be decoded is unknown, so the app goes to the Board instead of crashing', () => {
  assert.equal(parseRoute('#/person/50%'), null);
  assert.equal(parseRoute('#/tools/%E0%A4%A'), null);
});

test('known routes still parse', () => {
  assert.deepEqual(parseRoute(''), { name: 'board', params: {} });
  assert.deepEqual(parseRoute('#/board/2026-11-20'), { name: 'board', params: { iso: '2026-11-20' } });
  assert.deepEqual(parseRoute('#/floor'), { name: 'floor', params: {} });
  assert.deepEqual(parseRoute('#/person/u%2D1'), { name: 'person', params: { userId: 'u-1' } });
  assert.deepEqual(parseRoute('#/roster/month/2026-11'), { name: 'roster-month', params: { month: '2026-11' } });
  assert.equal(parseRoute('#/nowhere'), null);
});
