// localStorage wrapper that never throws: when storage is missing, blocked or full,
// values live in an in-memory Map and `persistent` turns false.
export function safeStorage(storage) {
  const mem = new Map();
  let usable = false;
  try {
    if (storage) {
      storage.setItem('techtool.probe', '1');
      storage.removeItem?.('techtool.probe');
      usable = true;
    }
  } catch {
    usable = false;
  }
  return {
    get persistent() { return usable; },
    getItem(key) {
      if (mem.has(key)) return mem.get(key);
      if (!usable) return null;
      try { return storage.getItem(key); } catch { return null; }
    },
    setItem(key, value) {
      if (usable) {
        try {
          storage.setItem(key, value);
          mem.delete(key);
          return;
        } catch {
          usable = false;
        }
      }
      mem.set(key, String(value));
    },
    removeItem(key) {
      mem.delete(key);
      if (usable) { try { storage.removeItem(key); } catch { /* ignore */ } }
    },
  };
}
