// localStorage wrapper that never throws. Missing or blocked storage: values live in an in-memory Map
// and `persistent` is false. Full storage: setItem keeps that value in memory and returns false; the
// next setItem tries storage again, so once there is room (old data pruned, demo reset) saving resumes.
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
    // true when the value reached storage.
    setItem(key, value) {
      if (usable) {
        try {
          storage.setItem(key, value);
          mem.delete(key);
          return true;
        } catch { /* full: keep it in memory below */ }
      }
      mem.set(key, String(value));
      return false;
    },
    removeItem(key) {
      mem.delete(key);
      if (usable) { try { storage.removeItem(key); } catch { /* ignore */ } }
    },
  };
}
