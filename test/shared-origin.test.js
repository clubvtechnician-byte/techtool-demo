// The public demo is served from clubvtechnician-byte.github.io, the same origin as
// rtp-web, so both share the browser's storage, service workers and caches there.
// techtool must only ever touch its own keys and database, never anything origin-wide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const appFiles = [
  'index.html',
  'config.js',
  ...readdirSync(join(root, 'js'), { recursive: true })
    .filter((f) => f.endsWith('.js'))
    .map((f) => join('js', f)),
];

const FORBIDDEN = [
  [/\b(local|session)Storage\s*\.\s*clear\b/, 'clears all of the origin storage'],
  [/\bdeleteDatabase\s*\(\s*(?!['"`]techtool)/, 'deletes a database that is not techtool\'s own'],
  [/\bserviceWorker\b/, 'uses service workers, which are shared with rtp-web'],
  [/\bcaches\s*\./, 'uses CacheStorage, which rtp-web clears'],
  [/\bdocument\s*\.\s*cookie\b/, 'uses cookies, which are shared with rtp-web'],
];

test('the app reaches nothing origin-wide that rtp-web also uses', () => {
  assert.ok(appFiles.length > 10);
  for (const f of appFiles) {
    const text = readFileSync(join(root, f), 'utf8');
    for (const [pattern, why] of FORBIDDEN) {
      assert.doesNotMatch(text, pattern, `${f} ${why}`);
    }
  }
});

test('the demo keeps its data under techtool names', () => {
  const store = readFileSync(join(root, 'js/data/store.js'), 'utf8');
  assert.match(store, /createBlobDb\('techtool-demo'\)/);
  const demo = readFileSync(join(root, 'js/data/demo-store.js'), 'utf8');
  assert.match(demo, /const KEY = 'techtool\.demo\.v1';/);
});

test('the theme is kept under a techtool name', () => {
  const theme = readFileSync(join(root, 'js/ui/theme.js'), 'utf8');
  assert.match(theme, /THEME_KEY = 'techtool\.theme';/);
});
