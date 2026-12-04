import { test } from 'node:test';
import assert from 'node:assert/strict';
import { safeStorage } from '../../js/data/safe-storage.js';

// localStorage with a size limit, like a phone's: a value over `limit` characters throws.
const smallStorage = (limit) => {
  const m = new Map();
  return {
    getItem: k => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { if (String(v).length > limit) throw new Error('QuotaExceededError'); m.set(k, String(v)); },
    removeItem: k => m.delete(k),
    raw: m,
  };
};

test('a value too big for storage is kept for now, and the next one that fits is saved again', () => {
  const backing = smallStorage(10);
  const store = safeStorage(backing);
  assert.equal(store.setItem('k', 'x'.repeat(20)), false);
  assert.equal(store.getItem('k'), 'x'.repeat(20));
  assert.equal(store.persistent, true);
  assert.equal(store.setItem('k', 'small'), true);
  assert.equal(backing.raw.get('k'), 'small');
  assert.equal(store.getItem('k'), 'small');
});

test('without storage nothing is saved, and setItem says so', () => {
  const store = safeStorage(null);
  assert.equal(store.persistent, false);
  assert.equal(store.setItem('k', 'v'), false);
  assert.equal(store.getItem('k'), 'v');
});
