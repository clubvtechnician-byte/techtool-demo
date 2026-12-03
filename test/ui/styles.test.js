// Style rules that tests elsewhere cannot see: focus rings and "my row" markers on
// coloured cells, and no CSS features older phone browsers would drop silently.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../css/components.css', import.meta.url), 'utf8');
const rule = selector => {
  const at = css.indexOf(`${selector} {`);
  return at < 0 ? null : css.slice(at, css.indexOf('}', at));
};

test('focus on my own roster bar changes the ring itself', () => {
  const r = rule('.tl-bar.is-me:focus-visible');
  assert.ok(r, 'rule missing');
  assert.match(r, /box-shadow:[^;]*var\(--warn\)/);
});

test('focus on my month cells is drawn inside the cell', () => {
  const r = rule('.month-grid td[role="button"]:focus-visible');
  assert.ok(r, 'rule missing');
  assert.match(r, /outline-offset:\s*-\d/);
});

test('only my own name is teal on the roster', () => {
  assert.match(rule('.tl-name a, .month-grid .nm a') ?? '', /color:\s*var\(--text\)/);
});

test('no color-mix, which older Safari drops', () => {
  assert.doesNotMatch(css, /color-mix\(/);
});
