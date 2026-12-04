import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codePill, codeStyle, softCodeStyle } from '../../js/ui/code-pill.js';

test('codePill colours the code from the table', () => {
  assert.match(String(codePill('A3')), /<span class="code-pill" style="--code-bg:#FF6600;--code-ink:#0F1720">A3<\/span>/);
});

test('codePill escapes the code and never puts it in the style', () => {
  const out = String(codePill('<b>x'));
  assert.match(out, /&lt;b&gt;x/);
  assert.match(out, /--code-bg:#5B7085/);
  assert.doesNotMatch(out, /style="[^"]*</);
});

test('codeStyle is the two custom properties only', () => {
  assert.equal(codeStyle('OFF'), '--code-bg:#FFFF00;--code-ink:#0F1720');
});

test('softCodeStyle fades the colour into the active surface and re-picks the ink', () => {
  assert.equal(softCodeStyle('A1', 0.8, 'dark'), '--code-bg:#2B6F82;--code-ink:#FFFFFF');
  assert.equal(softCodeStyle('OFF', 0.8, 'dark'), '--code-bg:#D0D006;--code-ink:#0F1720');
  assert.equal(softCodeStyle('A1', 0.8, 'light'), '--code-bg:#5A9EAF;--code-ink:#0F1720');
  assert.equal(softCodeStyle('OFF', 0.8, 'light'), '--code-bg:#FFFF33;--code-ink:#0F1720');
});
