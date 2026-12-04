// Photo storage: { put(key, blob), get(key), del(key) }, all Promise-based.
export function createMemoryBlobDb() {
  const map = new Map();
  return {
    async put(key, blob) { map.set(key, blob); },
    async get(key) { return map.get(key) ?? null; },
    async del(key) { map.delete(key); },
  };
}

const STORE = 'blobs';

function openDb(name) {
  return new Promise((resolve, reject) => {
    const req = globalThis.indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

const wrap = req => new Promise((resolve, reject) => {
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
// A write is only kept once its transaction commits: a full disk aborts it after the request has
// already reported success.
const committed = tx => new Promise((resolve, reject) => {
  tx.oncomplete = () => resolve();
  tx.onerror = () => reject(tx.error);
  tx.onabort = () => reject(tx.error ?? new Error('Transaction aborted'));
});

// IndexedDB-backed; silently falls back to memory when IndexedDB is unavailable or a write fails.
// Reads look in memory too, for photos that had to stay there.
export function createBlobDb(name) {
  const fallback = createMemoryBlobDb();
  let dbPromise = null;
  const db = () => {
    if (!dbPromise) {
      try { dbPromise = openDb(name).catch(() => null); } catch { dbPromise = Promise.resolve(null); }
    }
    return dbPromise;
  };
  const run = async (mode, op, alt) => {
    try {
      const d = await db();
      if (!d) return await alt();
      const tx = d.transaction(STORE, mode);
      const done = committed(tx);
      done.catch(() => {}); // awaited below; a request error rejects it too
      const result = await wrap(op(tx.objectStore(STORE)));
      await done;
      return result;
    } catch {
      return alt();
    }
  };
  return {
    put: (key, blob) => run('readwrite', s => s.put(blob, key), () => fallback.put(key, blob)),
    get: async key => (await run('readonly', s => s.get(key), () => null)) ?? fallback.get(key),
    del: async (key) => {
      await fallback.del(key);
      await run('readwrite', s => s.delete(key), () => undefined);
    },
  };
}
