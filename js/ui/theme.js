// Theme preference (Obsidian Dark default, optional Daylight Light).
// Persisted only under techtool's own localStorage key via safeStorage.
import { safeStorage } from '../data/safe-storage.js';

export const THEME_KEY = 'techtool.theme';
const VALID = new Set(['dark', 'light']);

let cachedStore = null;
function browserStorage() {
  try { return globalThis.localStorage; } catch { return undefined; }
}
const defaultStore = () => (cachedStore ??= safeStorage(browserStorage()));

export function getTheme(storage = null) {
  try {
    const raw = (storage ?? defaultStore()).getItem(THEME_KEY);
    return VALID.has(raw) ? raw : 'dark';
  } catch {
    return 'dark';
  }
}

export function applyTheme(theme) {
  const next = VALID.has(theme) ? theme : 'dark';
  if (typeof document !== 'undefined' && document.documentElement) {
    document.documentElement.dataset.theme = next;
  }
  return next;
}

export function setTheme(theme, storage = null) {
  const next = VALID.has(theme) ? theme : 'dark';
  try { (storage ?? defaultStore()).setItem(THEME_KEY, next); } catch { /* ignore */ }
  return applyTheme(next);
}

export function toggleTheme(storage = null) {
  return setTheme(getTheme(storage) === 'dark' ? 'light' : 'dark', storage);
}
