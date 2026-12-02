import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPhotoUrlCache } from '../../js/ui/photo-urls.js';

function withRevokeSpy(fn) {
  const revoked = [];
  const real = URL.revokeObjectURL;
  URL.revokeObjectURL = u => revoked.push(u);
  return fn(revoked).finally(() => { URL.revokeObjectURL = real; });
}

test('a photo URL cache reuses URLs and revokes dropped keys', () => withRevokeSpy(async (revoked) => {
  const calls = [];
  const store = { photoUrl: async (k) => { calls.push(k); return `blob:${k}`; } };
  const cache = createPhotoUrlCache();
  assert.deepEqual(await cache.urls(store, ['a', 'b']), { a: 'blob:a', b: 'blob:b' });
  assert.deepEqual(await cache.urls(store, ['a']), { a: 'blob:a' });
  assert.deepEqual(calls, ['a', 'b']);
  assert.deepEqual(revoked, ['blob:b']);
}));

test('caches are independent and releaseAll revokes only its own URLs', () => withRevokeSpy(async (revoked) => {
  const store = { photoUrl: async (k) => `blob:${k}` };
  const one = createPhotoUrlCache();
  const two = createPhotoUrlCache();
  await one.urls(store, ['a']);
  await two.urls(store, ['b', 'c']);
  await two.urls(store, ['b']);
  assert.deepEqual(revoked, ['blob:c']);
  two.releaseAll();
  assert.deepEqual(revoked, ['blob:c', 'blob:b']);
  assert.deepEqual(await one.urls(store, ['a']), { a: 'blob:a' });
}));
