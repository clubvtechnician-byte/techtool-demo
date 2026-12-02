import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { uuid } from '../../js/data/uuid.js';

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

test('uuid uses crypto.randomUUID when it exists', () => {
  assert.equal(uuid({ randomUUID: () => 'from-random-uuid' }), 'from-random-uuid');
});

test('uuid falls back to getRandomValues when randomUUID is missing (plain http)', () => {
  const insecure = { getRandomValues: a => webcrypto.getRandomValues(a) };
  const ids = Array.from({ length: 50 }, () => uuid(insecure));
  for (const id of ids) assert.match(id, V4);
  assert.equal(new Set(ids).size, ids.length);
});

test('uuid fallback sets the version and variant bits on any random bytes', () => {
  assert.equal(uuid({ getRandomValues: a => a.fill(0xff) }), 'ffffffff-ffff-4fff-bfff-ffffffffffff');
  assert.equal(uuid({ getRandomValues: a => a.fill(0) }), '00000000-0000-4000-8000-000000000000');
});
