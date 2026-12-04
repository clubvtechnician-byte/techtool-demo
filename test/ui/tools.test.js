import { test } from 'node:test';
import assert from 'node:assert/strict';
import { copyText } from '../../js/ui/clipboard.js';
import { renderTools, renderToolDetail, renderToolEditor } from '../../js/ui/views/tools.js';

function fakeDoc({ execOk = true, throws = false } = {}) {
  const log = { added: 0, removed: 0 };
  return {
    log,
    body: { append: () => { log.added++; } },
    createElement: () => ({ style: {}, setAttribute() {}, select() {}, setSelectionRange() {}, remove: () => { log.removed++; } }),
    execCommand: () => { if (throws) throw new Error('blocked'); return execOk; },
  };
}

const tools = [
  { id: 'test', name: 'Machine test', type: 'path', target: '\\\\tech-files\\tools\\machine-test', instructions: '1. Open it\n2. Run <b>it</b>\nThen wait.\n3. Done', order: 0 },
  { id: 'audit', name: 'Club V Audit', type: 'url', target: 'https://clubvtechnician-byte.github.io/rtp-web/', instructions: '', order: 1 },
];

test('copyText tries the clipboard, then execCommand, then gives up', async () => {
  assert.equal(await copyText('x', { navigator: { clipboard: { writeText: async () => {} } }, document: fakeDoc() }), 'clipboard');
  assert.equal(await copyText('x', { navigator: {}, document: fakeDoc({ execOk: true }) }), 'execCommand');
  assert.equal(await copyText('x', { navigator: {}, document: fakeDoc({ execOk: false }) }), 'manual');
});

test('copyText falls through on a rejected clipboard or a throwing execCommand, and cleans up', async () => {
  const rejecting = { clipboard: { writeText: async () => { throw new Error('denied'); } } };
  const doc = fakeDoc();
  assert.equal(await copyText('x', { navigator: rejecting, document: doc }), 'execCommand');
  assert.deepEqual(doc.log, { added: 1, removed: 1 });
  const bad = fakeDoc({ throws: true });
  assert.equal(await copyText('x', { navigator: {}, document: bad }), 'manual');
  assert.equal(bad.log.removed, 1);
  assert.equal(await copyText('x', { navigator: undefined, document: undefined }), 'manual');
});

test('a link tool is an anchor that opens a new tab', () => {
  const out = String(renderTools({ tools, selectedId: 'audit', canManage: false, wide: true }));
  assert.match(out, /href="https:\/\/clubvtechnician-byte\.github\.io\/rtp-web\/" target="_blank" rel="noopener"/);
  assert.match(out, /Opens link/);
});

test('a link that is not http(s) never becomes an href', () => {
  const bad = [{ id: 'b', name: 'Bad', type: 'url', target: 'javascript:alert(1)', instructions: '', order: 0 }];
  const out = String(renderTools({ tools: bad, selectedId: null, canManage: false, wide: false }));
  assert.doesNotMatch(out, /href=/);
  assert.match(out, /javascript:alert\(1\)/);
  const upper = [{ id: 'u', name: 'Up', type: 'url', target: 'HTTPS://example.test/', instructions: '', order: 0 }];
  assert.match(String(renderTools({ tools: upper, canManage: false, wide: false })), /href="HTTPS:\/\/example\.test\/"/);
});

test('wide view shows the selected path tool inline with code, Copy and numbered steps', () => {
  const p = String(renderTools({ tools, selectedId: 'test', canManage: false, wide: true }));
  assert.match(p, /<code>\\\\tech-files\\tools\\machine-test<\/code>/);
  assert.match(p, /data-action="tool-copy"[^>]*>Copy</);
  assert.match(p, /<ol><li>Open it<\/li><li>Run &lt;b&gt;it&lt;\/b&gt;<\/li><\/ol><p>Then wait\.<\/p><ol><li>Done<\/li><\/ol>/);
  const narrow = String(renderTools({ tools, selectedId: 'test', canManage: false, wide: false }));
  assert.doesNotMatch(narrow, /<code>/);
  assert.match(narrow, /data-action="tool-open" data-id="test"/);
});

test('manage controls only show for managers; arrange hides the end arrows', () => {
  assert.doesNotMatch(String(renderTools({ tools, canManage: false, wide: false, arranging: true })), /Add tool|Arrange|Move /);
  const m = String(renderTools({ tools, canManage: true, wide: false }));
  assert.match(m, /Add tool/); assert.match(m, /aria-pressed="false">Arrange/);
  assert.doesNotMatch(m, /Move /);
  const a = String(renderTools({ tools, canManage: true, wide: false, arranging: true }));
  assert.match(a, /aria-label="Move Machine test down"/);
  assert.doesNotMatch(a, /aria-label="Move Machine test up"/);
  assert.match(a, /aria-label="Move Club V Audit up"/);
  assert.doesNotMatch(a, /aria-label="Move Club V Audit down"/);
});

test('detail escapes the name, path and instructions', () => {
  const out = String(renderToolDetail({ tool: { id: 'x', name: '<i>n</i>', type: 'path', target: '\\\\a\\<b>', instructions: '<script>' }, canManage: true }));
  assert.doesNotMatch(out, /<i>|<b>|<script>/);
  assert.match(out, /data-action="tool-edit"/);
});

test('editor labels follow the type and delete only exists for existing tools', () => {
  const add = String(renderToolEditor({ isNew: true }));
  assert.match(add, /<label for="tool-target">Path<\/label>/);
  assert.match(add, /Start a line with 1\. 2\. 3\. to make steps/);
  assert.doesNotMatch(add, /Delete/);
  const edit = String(renderToolEditor({ isNew: false, type: 'url', name: 'A', target: 'https://x.test' }));
  assert.match(edit, /<label for="tool-target">URL<\/label>/);
  assert.match(edit, /data-type="url" aria-pressed="true"/);
  assert.match(edit, /data-action="tool-delete-open"/);
  assert.match(String(renderToolEditor({ isNew: false, confirming: true })), /tool-delete-confirm/);
});

test('tool tiles render folder vs external icon badges and copy button includes copy icon', () => {
  const out = String(renderTools({ tools, selectedId: 'test', canManage: false, wide: true }));
  assert.match(out, /class="tool-ico"><svg class="ico ico-folder"/);
  assert.match(out, /class="tool-ico"><svg class="ico ico-external"/);
  assert.match(out, /data-action="tool-copy">Copy<svg class="ico ico-copy"/);
});
