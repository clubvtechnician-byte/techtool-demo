// The repo is private and tracks private working material (real names, internal
// addresses, real roster workbooks). It must never reach a `git archive` export,
// which is what gets served to phones on the LAN. These tests check the export
// set: every tracked file that `.gitattributes` does not mark export-ignore.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BINARY = /\.(woff2|png|jpe?g|gif|ico|xlsx)$/i;
const PRIVATE_PREFIXES = ['test/fixtures/private/', 'docs/superpowers/', '.superpowers/'];

const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: root, encoding: 'utf8' })
  .split('\0')
  .filter(Boolean);

// `git check-attr -z` prints <path> NUL <attribute> NUL <value> NUL per path.
const attrOut = execFileSync('git', ['check-attr', '-z', '--stdin', 'export-ignore'], {
  cwd: root,
  encoding: 'utf8',
  input: tracked.join('\0'),
}).split('\0');
const exportIgnored = new Set();
for (let i = 0; i + 2 < attrOut.length; i += 3) {
  if (attrOut[i + 2] === 'set') exportIgnored.add(attrOut[i]);
}
const exported = tracked.filter((f) => !exportIgnored.has(f));

const isPrivate = (f) => /\.xlsx$/i.test(f) || PRIVATE_PREFIXES.some((p) => f.startsWith(p));

test('the export still carries the app itself', () => {
  for (const f of ['index.html', 'config.js', 'js/ui/app.js', 'vendor/xlsx.mjs']) {
    assert.ok(exported.includes(f), `${f} is missing from the export`);
  }
});

test('private paths and workbooks are left out of the export', () => {
  for (const f of exported) {
    assert.ok(!isPrivate(f), `${f} would be exported`);
  }
});

test('exported text files hold no private network or roster markers', () => {
  const textFiles = exported.filter((f) => !BINARY.test(f));
  assert.ok(textFiles.length > 0);
  for (const f of textFiles) {
    const text = readFileSync(join(root, f), 'utf8');
    assert.doesNotMatch(text, /192\.168\./, `${f} contains a private IP`);
    assert.doesNotMatch(text, /3\. ROSTER/, `${f} contains a real roster sheet name`);
  }
});

// The export is also published as the public demo, so the real roster names (the
// keys of the private name map) must not appear in it as whole words, in any case.
// vendor/ is third-party code we never edit, and SheetJS lists Excel function names
// (the tangent function among them) that collide with short names.
const nameMap = join(root, 'test/fixtures/private/name-map.json');
// Accented Vietnamese spellings of a name must match its plain uppercase key too.
const stripMarks = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
test('exported text files hold no real roster names', { skip: !existsSync(nameMap) && 'no private name map in this copy' }, () => {
  const realNames = Object.keys(JSON.parse(readFileSync(nameMap, 'utf8')));
  assert.ok(realNames.length > 0);
  const alternatives = realNames.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}_])(${alternatives})(?![\\p{L}\\p{N}_])`, 'iu');
  for (const f of exported.filter((f) => !BINARY.test(f) && !f.startsWith('vendor/'))) {
    const hit = stripMarks(readFileSync(join(root, f), 'utf8')).match(pattern);
    assert.equal(hit, null, `${f} contains the real roster name ${hit?.[1]}`);
  }
});

test('the phone preview page is not published', () => {
  // mobile.html is a developer-only phone-size preview, not part of the served app.
  assert.ok(exportIgnored.has('mobile.html'), 'mobile.html should be export-ignored');
});
