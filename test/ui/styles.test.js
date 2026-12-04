// Style rules that tests elsewhere cannot see: focus rings and "my row" markers on
// coloured cells, and no CSS features older phone browsers would drop silently.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../css/components.css', import.meta.url), 'utf8');
const tokensCss = readFileSync(new URL('../../css/tokens.css', import.meta.url), 'utf8');
const rule = selector => {
  const at = css.indexOf(`${selector} {`);
  return at < 0 ? null : css.slice(at, css.indexOf('}', at));
};
const tokenRule = selector => {
  const at = tokensCss.indexOf(`${selector} {`);
  return at < 0 ? null : tokensCss.slice(at, tokensCss.indexOf('}', at));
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

test('the overdue glow and burn stop after a few rounds; only the flame keeps moving', () => {
  assert.doesNotMatch(rule('.task[data-heat="2"] .task-title') ?? '', /infinite/);
  assert.doesNotMatch(css.slice(css.indexOf('.task[data-heat="3"] .task-title {'), css.indexOf('.task[data-heat="3"] .task-tag')), /infinite/);
  assert.match(rule('.flame') ?? '', /infinite/);
});

test('a date input laid over its label covers the whole label and cannot be seen', () => {
  const box = rule('.when-pick') ?? '';
  assert.match(box, /position:\s*relative/);
  assert.match(box, /align-self:\s*stretch/); // as tall as its row, so the whole row takes the tap
  // Two classes, so it outranks ".field input" (padding, border, min-height: 44px).
  const r = rule('.when-pick .when-over');
  assert.ok(r, 'rule missing');
  assert.match(r, /position:\s*absolute/);
  assert.match(r, /top:\s*0/);
  assert.match(r, /left:\s*0/);
  assert.match(r, /width:\s*100%/);
  assert.match(r, /height:\s*100%/);
  assert.match(r, /opacity:\s*0/);
  assert.match(r, /min-height:\s*0/);
  assert.doesNotMatch(r, /inset|pointer-events:\s*none/);
});

test('the date overlay follows the theme, not a fixed dark scheme', () => {
  // color-scheme on the overlay would force the native picker dark even in light mode.
  assert.doesNotMatch(rule('.when-pick .when-over') ?? '', /color-scheme/);
  assert.doesNotMatch(rule('.when-hidden') ?? '', /color-scheme/);
  // The scheme is set per theme on the root instead.
  assert.match(tokenRule('[data-theme="dark"]') ?? '', /color-scheme:\s*dark/);
  assert.match(tokenRule('[data-theme="light"]') ?? '', /color-scheme:\s*light/);
});
