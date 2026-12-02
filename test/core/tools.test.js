import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isWebLink, validateTool } from '../../js/core/tools.js';

test('isWebLink accepts only http(s) links', () => {
  const no = ['javascript:alert(1)', ' javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'java\tscript:alert(1)',
    'data:text/html,x', '//evil.example', 'vbscript:x', '', null, undefined];
  for (const t of no) assert.equal(isWebLink(t), false, String(t));
  for (const t of ['http://a.b', 'HTTPS://a.b/x', '  https://a.b  ']) assert.equal(isWebLink(t), true, t);
});

test('validateTool returns the exact messages', () => {
  assert.deepEqual(validateTool({ name: 'A', type: 'path', target: '\\\\x\\y' }), { ok: true });
  assert.deepEqual(validateTool({ name: 'A', type: 'url', target: 'https://a.b' }), { ok: true });
  assert.deepEqual(validateTool({ name: '  ', type: 'path', target: 'x' }), { ok: false, error: 'Give the tool a name.' });
  assert.deepEqual(validateTool({ name: 'A', type: 'path', target: ' ' }), { ok: false, error: 'Enter the path.' });
  assert.deepEqual(validateTool({ name: 'A', type: 'url', target: 'javascript:x' }),
    { ok: false, error: 'Enter a link starting with http:// or https://' });
  assert.deepEqual(validateTool({ name: '', type: 'url', target: 'javascript:x' }), { ok: false, error: 'Give the tool a name.' });
});
