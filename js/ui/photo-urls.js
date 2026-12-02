// Object URLs for stored photos, scoped per consumer. Each cache reuses a URL per key and revokes
// the ones no longer requested; releaseAll() revokes everything it still holds.
export function createPhotoUrlCache() {
  const cache = new Map();

  async function urls(store, keys) {
    const wanted = new Set(keys);
    const out = {};
    await Promise.all([...wanted].map(async (key) => {
      if (!cache.has(key)) {
        const url = await store.photoUrl(key);
        if (url) cache.set(key, url);
      }
      if (cache.has(key)) out[key] = cache.get(key);
    }));
    for (const [key, url] of cache) {
      if (!wanted.has(key)) { URL.revokeObjectURL(url); cache.delete(key); }
    }
    return out;
  }

  function releaseAll() {
    for (const url of cache.values()) URL.revokeObjectURL(url);
    cache.clear();
  }

  return { urls, releaseAll };
}
