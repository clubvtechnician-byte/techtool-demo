import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderAnnouncementForm, renderAnnouncementCard, renderAnnouncementPopup } from '../../js/ui/views/announcement.js';
import { renderAddMenu } from '../../js/ui/views/add-menu.js';

const ann = { id: 'a1', author: 'u-binh', authorName: 'BINH', title: 'New <b>mice</b>', text: 'Cabinet 2', photos: [], createdAt: '2026-12-03T08:00:00Z', pinnedUntil: '2026-12-05T17:00:00.000Z' };

test('add menu offers Announcement as the third choice', () => {
  const m = String(renderAddMenu());
  assert.ok(m.indexOf('Write report') < m.indexOf('Add task') && m.indexOf('Add task') < m.indexOf('Announcement'));
  assert.match(m, /data-action="add-announcement"/);
});

test('the form pins for 3 days unless told otherwise', () => {
  const f = String(renderAnnouncementForm({}));
  assert.match(f, /data-action="pin" data-value="3" aria-pressed="true"/);
  assert.match(f, /data-action="pin" data-value="0" aria-pressed="false">Don&#39;t pin</); // the apostrophe is escaped
  assert.match(f, /name="title"/);
});

test('a card shows until when it is pinned, escapes text, and manage buttons only when allowed', () => {
  const c = String(renderAnnouncementCard(ann, { canManage: true, now: '2026-12-04T00:00:00Z' }));
  assert.match(c, /Pinned until Sun 6 Dec, 00:00/);
  assert.match(c, /New &lt;b&gt;mice/);
  assert.match(c, /data-action="ann-unpin" data-id="a1"/);
  assert.match(c, /data-action="ann-delete" data-id="a1"/);
  const other = String(renderAnnouncementCard(ann, { canManage: false, now: '2026-12-04T00:00:00Z' }));
  assert.doesNotMatch(other, /ann-unpin|ann-delete/);
});

test('the popup shows the announcement with only the read button', () => {
  const p = String(renderAnnouncementPopup(ann, { now: '2026-12-04T00:00:00Z' }));
  assert.match(p, /New &lt;b&gt;mice/);
  assert.match(p, /Cabinet 2/);
  assert.match(p, /<button[^>]*data-action="ann-read"[^>]*>I've read it<\/button>/); // fixed markup, not escaped
  assert.doesNotMatch(p, /ann-edit|ann-delete|ann-unpin|data-action="close"/);
});
