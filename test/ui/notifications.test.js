import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderNotifications } from '../../js/ui/views/notifications.js';

const note = (id, text, readAt = null) => ({ id, text, readAt, createdAt: '2026-12-03T07:05:00Z', kind: 'task_assigned', refType: 'task', date: '2026-12-03' });

test('unread rows are marked, text is escaped, and read-all shows only when needed', () => {
  const out = String(renderNotifications({ items: [note('n1', 'BINH gave you a task: <b>x</b>'), note('n2', 'Old', 'x')] }));
  assert.match(out, /class="note is-unread" data-action="note-open" data-id="n1"/);
  assert.match(out, /class="note" data-action="note-open" data-id="n2"/);
  assert.match(out, /&lt;b&gt;x/);
  assert.match(out, /Thu 3 Dec, 14:05/);
  assert.match(out, /data-action="notes-read-all"/);
  assert.doesNotMatch(String(renderNotifications({ items: [note('n2', 'Old', 'x')] })), /notes-read-all/);
});

test('an empty list says so', () => {
  assert.match(String(renderNotifications({ items: [] })), /No notifications yet/);
});
