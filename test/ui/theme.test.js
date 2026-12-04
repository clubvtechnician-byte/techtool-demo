import { test } from 'node:test';
import assert from 'node:assert/strict';
import { THEME_KEY, getTheme, setTheme, toggleTheme } from '../../js/ui/theme.js';

function memStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
  };
}

test('getTheme defaults to dark and ignores unknown values', () => {
  assert.equal(getTheme(memStorage()), 'dark');
  assert.equal(getTheme(memStorage({ [THEME_KEY]: 'sepia' })), 'dark');
  assert.equal(getTheme(memStorage({ [THEME_KEY]: 'light' })), 'light');
});

test('setTheme and toggleTheme persist under techtool.theme', () => {
  const store = memStorage();
  assert.equal(setTheme('light', store), 'light');
  assert.equal(store.getItem(THEME_KEY), 'light');
  assert.equal(toggleTheme(store), 'dark');
  assert.equal(store.getItem(THEME_KEY), 'dark');
  assert.equal(toggleTheme(store), 'light');
});

test('blocked localStorage never breaks theme access', () => {
  const throwing = {
    getItem() { throw new Error('SecurityError'); },
    setItem() { throw new Error('SecurityError'); },
  };
  assert.equal(getTheme(throwing), 'dark');
  assert.equal(setTheme('light', throwing), 'light');
});
