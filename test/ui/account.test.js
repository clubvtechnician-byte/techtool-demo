import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderAccount, accountView } from '../../js/ui/views/account.js';

const user = { id: 'u-cuong', displayName: 'Mr Cuong', rosterName: 'CUONG', phone: '', role: 'member' };
const todoCtx = { userId: 'u-cuong', usersById: { 'u-cuong': user }, today: '2026-11-23', date: '2026-11-23' };
const task = { id: 't1', title: 'Wipe screens', assignType: 'person', assigneeUser: 'u-cuong', repeat: 'none', priority: 1, startDate: '2026-11-23' };
const occ = { id: 'o1', taskId: 't1', dueDate: '2026-11-23', status: 'open' };

test('account shows my to-do with tick buttons, above the profile', () => {
  const out = String(renderAccount({ user, shift: 'A3 08:00–16:00', todo: { items: [{ task, occ }], ctx: todoCtx } }));
  assert.match(out, /To-do list/);
  assert.match(out, /data-action="tick" data-occ="o1"/);
  assert.match(out, /Wipe screens/);
  assert.ok(out.indexOf('To-do list') < out.indexOf('Profile'));
});

test('account shows my personal projects after the to-do', () => {
  const p = { id: 'p1', owner: 'u-cuong', createdBy: 'u-cuong', createdByName: 'CUONG', title: 'Learn the router', note: '', status: 'active', visibility: 'private', createdAt: '2026-12-02' };
  const out = String(renderAccount({ user, shift: '—', todo: { items: [], ctx: todoCtx }, projects: [p] }));
  assert.ok(out.indexOf('To-do list') < out.indexOf('Personal projects') && out.indexOf('Personal projects') < out.indexOf('Profile'));
  assert.match(out, /Learn the router/);
  assert.match(out, /data-action="project-new"/);
});

test('an empty to-do says so', () => {
  const out = String(renderAccount({ user, shift: '—', todo: { items: [], ctx: todoCtx } }));
  assert.match(out, /Nothing for you today/);
});

test('account renders Appearance theme switcher cards with active aria-pressed state', () => {
  const dark = String(renderAccount({ user, shift: '—', todo: { items: [], ctx: todoCtx }, theme: 'dark' }));
  assert.match(dark, /class="account-grid"/);
  assert.match(dark, /Appearance/);
  assert.match(dark, /data-action="set-theme" data-theme="dark" aria-pressed="true"[\s\S]*?Obsidian Dark/);
  assert.match(dark, /data-action="set-theme" data-theme="light" aria-pressed="false"[\s\S]*?Daylight Light/);

  const light = String(renderAccount({ user, shift: '—', todo: { items: [], ctx: todoCtx }, theme: 'light' }));
  assert.match(light, /data-action="set-theme" data-theme="dark" aria-pressed="false"/);
  assert.match(light, /data-action="set-theme" data-theme="light" aria-pressed="true"/);
});

// Just enough of a browser for openSheet: what lands on the page is collected in `shown`.
function fakeBrowser(shown) {
  const node = () => ({
    innerHTML: '', className: '', addEventListener() {}, remove() {}, focus() {}, append() {},
    querySelector: () => null, get firstElementChild() { return node(); },
  });
  globalThis.document = { createElement: node, addEventListener() {}, removeEventListener() {}, activeElement: null, body: { append: el => shown.push(el) } };
  globalThis.window = { history: { state: null, pushState() {}, back() {} }, addEventListener() {} };
  return () => { delete globalThis.document; delete globalThis.window; };
}

test('tapping a task in my to-do opens its details, as on the Board', async () => {
  const shown = [];
  const restore = fakeBrowser(shown);
  try {
    const store = {
      listPeriods: async () => [], listUsers: async () => [user], listProjects: async () => [],
      listBoard: async () => ({ items: [{ task, occ }], reports: [] }),
    };
    const ctx = { store, session: user, today: '2026-11-23', navigate() {}, refresh() {} };
    assert.match(String(await accountView.render(ctx)), /data-action="task-open" data-occ="o1"/);
    accountView.handlers(ctx).click['task-open']({ dataset: { occ: 'o1' } });
    assert.equal(shown.length, 1);
    assert.match(shown[0].innerHTML, /Wipe screens/);
    assert.match(shown[0].innerHTML, /Assigned to/);
  } finally { restore(); }
});
