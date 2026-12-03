import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderProjects, projectHandlers } from '../../js/ui/views/projects.js';
import { handleAnnouncementAction } from '../../js/ui/views/announcement.js';

test('deleting a project or an announcement asks first', async () => {
  const deleted = [];
  const ctx = { store: { deleteProject: async id => deleted.push(id), deleteAnnouncement: async id => deleted.push(id) } };
  const asked = [];
  const confirm = (title, label, onYes) => asked.push({ title, onYes });
  await projectHandlers(ctx, { ownerId: 'u-cuong', confirm })['project-delete']({ dataset: { id: 'p1' } });
  await handleAnnouncementAction(ctx, 'ann-delete', 'a1', { confirm });
  assert.deepEqual(deleted, []);
  assert.deepEqual(asked.map(a => a.title), ['Delete this project?', 'Delete this announcement?']);
  // Confirming deletes; the toast that follows needs a browser, so its error is ignored here.
  for (const a of asked) await Promise.resolve(a.onYes()).catch(() => {});
  assert.deepEqual(deleted, ['p1', 'a1']);
});

const me = { id: 'u-cuong', role: 'member' };
const mine = { id: 'p1', owner: 'u-cuong', createdBy: 'u-cuong', createdByName: 'CUONG', title: 'Learn <b>it</b>', note: '', status: 'active', visibility: 'private', createdAt: '2026-12-02' };
const given = { id: 'p2', owner: 'u-cuong', createdBy: 'u-binh', createdByName: 'BINH', title: 'Label cables', note: 'Zone 2', status: 'done', visibility: 'public', createdAt: '2026-12-03' };

test('account lists my projects, active first, with New', () => {
  const out = String(renderProjects({ title: 'Personal projects', projects: [mine, given], actor: me, canCreate: true }));
  assert.match(out, /Personal projects/);
  assert.match(out, /data-action="project-new"/);
  assert.ok(out.indexOf('Learn &lt;b&gt;it') < out.indexOf('Label cables'));
  assert.match(out, /Private/);
  assert.match(out, /Public/);
  assert.match(out, /Given by BINH/);
});

test('buttons follow who made the project', () => {
  const out = String(renderProjects({ title: 'Personal projects', projects: [given], actor: me, canCreate: true }));
  assert.match(out, /data-action="project-status" data-id="p2">Reopen</);
  assert.match(out, /data-action="project-visibility" data-id="p2">Make private</);
  assert.doesNotMatch(out, /data-action="project-delete" data-id="p2"/);
  assert.doesNotMatch(out, /data-action="project-edit" data-id="p2"/);
  const own = String(renderProjects({ title: 'Personal projects', projects: [mine], actor: me, canCreate: true }));
  assert.match(own, /data-action="project-delete" data-id="p1"/);
});

test('someone else\'s page without projects says so, and has no New for a member', () => {
  const out = String(renderProjects({ title: 'Projects', projects: [], actor: { id: 'u-dung', role: 'member' }, canCreate: false }));
  assert.match(out, /No projects to show/);
  assert.doesNotMatch(out, /project-new/);
});
