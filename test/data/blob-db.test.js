import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createBlobDb } from '../../js/data/blob-db.js';

// IndexedDB in miniature, with real IndexedDB's order of events: a request succeeds first and the
// transaction commits after it. A write transaction started while failCommit() is true aborts at
// commit, as on a full disk, after its request has already reported success.
function fakeIndexedDB({ failCommit = () => false } = {}) {
  const data = new Map();
  const later = fn => setTimeout(fn, 0);
  const db = {
    createObjectStore() {},
    transaction(_store, mode) {
      const tx = { oncomplete: null, onerror: null, onabort: null, error: null };
      const failing = mode === 'readwrite' && failCommit();
      const writes = [];
      const request = (fn) => {
        const req = { onsuccess: null, onerror: null, result: undefined };
        later(() => { req.result = fn(); req.onsuccess?.(); });
        return req;
      };
      tx.objectStore = () => ({
        put: (blob, key) => request(() => { writes.push(() => data.set(key, blob)); return key; }),
        get: key => request(() => data.get(key)),
        delete: key => request(() => { writes.push(() => data.delete(key)); }),
      });
      later(() => later(() => {
        if (failing) { tx.error = new Error('QuotaExceededError'); tx.onabort?.(); return; }
        writes.forEach(w => w());
        tx.oncomplete?.();
      }));
      return tx;
    },
  };
  return {
    data,
    open() {
      const req = { result: db, onupgradeneeded: null, onsuccess: null, onerror: null };
      later(() => { req.onupgradeneeded?.(); req.onsuccess?.(); });
      return req;
    },
  };
}

const withIndexedDB = async (fake, fn) => {
  globalThis.indexedDB = fake;
  try { await fn(); } finally { delete globalThis.indexedDB; }
};

test('photos are saved in IndexedDB and read back', () => withIndexedDB(fakeIndexedDB(), async () => {
  const db = createBlobDb('photos-test');
  await db.put('photo:1', 'jpeg bytes');
  assert.equal(await db.get('photo:1'), 'jpeg bytes');
  await db.del('photo:1');
  assert.equal(await db.get('photo:1'), null);
}));

test('a photo whose save fails at commit is kept in memory and still shows', async () => {
  let full = true;
  const fake = fakeIndexedDB({ failCommit: () => full });
  await withIndexedDB(fake, async () => {
    const db = createBlobDb('photos-test');
    await db.put('photo:1', 'jpeg bytes');
    assert.equal(fake.data.has('photo:1'), false);
    full = false;
    assert.equal(await db.get('photo:1'), 'jpeg bytes');
    await db.del('photo:1');
    assert.equal(await db.get('photo:1'), null);
  });
});
