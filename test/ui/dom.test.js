import { test } from 'node:test';
import assert from 'node:assert/strict';
import { html, raw, SafeHtml } from '../../js/ui/dom.js';

test('html escapes interpolated strings', () => {
  assert.equal(String(html`<p>${'<img src=x onerror=alert(1)>'}</p>`), '<p>&lt;img src=x onerror=alert(1)&gt;</p>');
});

test('html keeps Vietnamese text verbatim', () => {
  assert.equal(String(html`<p>${'Thay chuột quầy'}</p>`), '<p>Thay chuột quầy</p>');
});

test('html escapes all five special characters', () => {
  assert.equal(String(html`${`&<>"'`}`), '&amp;&lt;&gt;&quot;&#39;');
});

test('html does not escape SafeHtml, and joins arrays', () => {
  const inner = html`<b>${'x<y'}</b>`;
  assert.ok(inner instanceof SafeHtml);
  assert.equal(String(html`<p>${inner}</p>`), '<p><b>x&lt;y</b></p>');
  assert.equal(String(html`<ul>${['a', html`<li>b</li>`]}</ul>`), '<ul>a<li>b</li></ul>');
  assert.equal(String(html`${raw('<i>ok</i>')}`), '<i>ok</i>');
});

test('html renders null, undefined and false as empty, but keeps 0', () => {
  assert.equal(String(html`[${null}${undefined}${false}${0}]`), '[0]');
});
