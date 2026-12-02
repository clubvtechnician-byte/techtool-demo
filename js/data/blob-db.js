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

// IndexedDB-backed; silently falls back to memory when IndexedDB is unavailable.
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
      return await wrap(op(d.transaction(STORE, mode).objectStore(STORE)));
    } catch {
      return alt();
    }
  };
  return {
    put: (key, blob) => run('readwrite', s => s.put(blob, key), () => fallback.put(key, blob)),
    get: async key => (await run('readonly', s => s.get(key), () => fallback.get(key))) ?? null,
    del: key => run('readwrite', s => s.delete(key), () => fallback.del(key)),
  };
}
