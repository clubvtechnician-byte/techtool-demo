import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRoster } from '../../js/core/roster-parse.js';
import { renderUsers } from '../../js/ui/views/admin-users.js';
import { renderRosterUpload, createUploadFlow, adminRosterView } from '../../js/ui/views/admin-roster.js';
import { renderAccount, todayShiftText } from '../../js/ui/views/account.js';
import { DEFAULT_SHIFT_CODES } from '../../js/core/shifts.js';

const novRoster = parseRoster(JSON.parse(readFileSync(new URL('../fixtures/roster-2026-11.json', import.meta.url), 'utf8'))).roster;

const adminU = { id: 'u-an', username: 'an', displayName: 'Mr An', rosterName: 'AN', role: 'admin', active: true };
const mgrU = { id: 'u-binh', username: 'binh', displayName: 'Mr Binh', rosterName: 'BINH', role: 'manager', active: true };
const mgrU2 = { id: 'u-lam', username: 'lam', displayName: 'Mr Lam', rosterName: 'LAM', role: 'manager', active: true };
const memberU = { id: 'u-cuong', username: 'cuong', displayName: 'Mr <Cuong>', rosterName: 'CUONG', role: 'member', active: false };

// The markup of one user row, from its data-user marker to the next one.
const rowFor = (markup, user) => {
  const parts = markup.split('data-user="');
  return parts.find(p => p.startsWith(`${user.id}"`)) ?? '';
};

test('Users: row buttons follow can(), role selectors respect rank, and Role permissions tab is shown for leads', () => {
  const u = String(renderUsers({ actor: mgrU, users: [adminU, mgrU2, memberU] }));
  assert.equal(rowFor(u, adminU).includes('Reset password'), false);
  assert.equal(rowFor(u, mgrU2).includes('Reset password'), false);
  assert.equal(rowFor(u, memberU).includes('Reset password'), true);
  // Manager can assign lower roles (Supervisor, Asst. Supervisor, Staff), never Manager.
  assert.match(rowFor(u, memberU), /data-action="user-role-select"/);
  assert.doesNotMatch(rowFor(u, memberU), /value="manager"/);
  assert.match(u, /Role permissions/);
  // Admin can assign Manager as well as lower roles.
  const a = String(renderUsers({ actor: adminU, users: [adminU, mgrU2, memberU] }));
  assert.match(rowFor(a, mgrU2), /data-action="user-role-select"/);
  assert.match(rowFor(a, memberU), /value="manager"/);
  // Permissions tab renders live switch matrix for configurable roles.
  const permsView = String(renderUsers({ actor: mgrU, users: [adminU, mgrU2, memberU], tab: 'permissions', selectedRole: 'supervisor' }));
  assert.match(permsView, /data-action="perm-toggle"[^>]*data-role-key="supervisor"/);
  assert.match(permsView, /data-action="perm-reset"/);
});

test('Users: badges, lock state, escaping and the no-access message', () => {
  const a = String(renderUsers({ actor: adminU, users: [adminU, mgrU2, memberU] }));
  assert.match(rowFor(a, adminU), /Admin/);
  assert.match(rowFor(a, mgrU2), /Manager/);
  assert.match(rowFor(a, memberU), /Staff/);
  assert.match(rowFor(a, memberU), /Locked/);
  assert.match(rowFor(a, memberU), /Unlock/);
  assert.doesNotMatch(rowFor(a, mgrU2), /Locked/);
  assert.match(rowFor(a, mgrU2), />Lock</);
  assert.match(a, /Mr &lt;Cuong&gt;/);
  assert.match(a, /Add user/);
  const no = String(renderUsers({ actor: memberU, users: [] }));
  assert.match(no, /You don't have access to this page\./);
  assert.doesNotMatch(no, /Add user/);
});

test('Roster upload: preview shows period, people, shift hours, warnings and unlinked names', () => {
  const pv = String(renderRosterUpload({ state: 'preview', parsed: novRoster, uploads: [], unlinkedNames: ['QUAN'] }));
  assert.match(pv, /Sat 24 Oct – Mon 23 Nov/);
  assert.match(pv, /<td><span class="code-pill" style="--code-bg:#87CEEB;--code-ink:#0F1720">A4<\/span><\/td>\s*<td>07:00–15:00/);
  assert.match(pv, /QUAN is not linked to an account/);
  assert.match(pv, new RegExp(`${novRoster.people.length} people`));
  assert.match(pv, /Save roster/);
  assert.match(pv, /Cancel/);
});

test('Roster upload: error, saved log and no-access states', () => {
  assert.match(String(renderRosterUpload({ state: 'error', error: 'This file has no "Name" column. Is it the TECH roster?', uploads: [] })), /Is it the TECH roster/);
  const log = String(renderRosterUpload({
    state: 'idle', unlinkedNames: [],
    uploads: [{ id: 'x', fileName: 'a<b>.xlsx', startDate: '2026-10-24', endDate: '2026-11-23', uploadedAt: '2026-11-28T07:05:00.000Z', uploadedBy: 'BINH' }],
  }));
  assert.match(log, /a&lt;b&gt;\.xlsx/);
  assert.match(log, /14:05 Sat 28 Nov/);
  assert.match(log, /BINH/);
  assert.match(log, /data-action="roster-choose"[\s\S]*?Select Excel roster/);
  assert.match(String(renderRosterUpload({ state: 'idle', uploads: [], denied: true })), /You don't have access to this page\./);
});

test('Account: fields, password form and the forced-change notice', () => {
  const user = { id: 'u-cuong', displayName: 'Mr Cuong', phone: '0900', rosterName: 'CUONG', mustChangePassword: false };
  const out = String(renderAccount({ user, shift: '—' }));
  assert.match(out, /Everyone on the team can see this number to call you\./);
  assert.match(out, /Save profile/);
  assert.match(out, /Reset demo data/);
  assert.match(out, /Log out/);
  assert.doesNotMatch(out, /Set a new password to continue/);
  assert.match(String(renderAccount({ user: { ...user, mustChangePassword: true }, shift: '—' })), /Set a new password to continue/);
});

test('todayShiftText: work code with hours, leave, none', () => {
  const periods = [{ id: 'p', startDate: '2026-11-01', endDate: '2026-11-02', dates: ['2026-11-01', '2026-11-02'], shiftCodes: DEFAULT_SHIFT_CODES, uploadedAt: '2026-11-01T00:00:00Z',
    people: [{ name: 'AN', codes: { '2026-11-01': 'A4', '2026-11-02': 'AL' } }] }];
  assert.equal(todayShiftText(periods, 'AN', '2026-11-01'), 'A4 07:00–15:00');
  assert.equal(todayShiftText(periods, 'AN', '2026-11-02'), 'Off (AL)');
  assert.equal(todayShiftText(periods, 'AN', '2026-12-09'), '—');
  assert.equal(todayShiftText(periods, 'ZED', '2026-11-01'), '—');
});

const deferred = () => { let resolve; const promise = new Promise(r => { resolve = r; }); return { promise, resolve }; };

test('Upload flow: a second pick during a read is ignored', async () => {
  const flow = createUploadFlow();
  const gate = deferred();
  let reads = 0;
  const read = async (file) => { reads++; await gate.promise; return { ok: true, roster: { people: [], name: file.name } }; };
  const first = flow.pick({ name: 'one.xlsx' }, 'u-binh', read);
  assert.equal(flow.get().reading, true);
  assert.equal(await flow.pick({ name: 'two.xlsx' }, 'u-binh', read), false);
  assert.equal(reads, 1);
  gate.resolve();
  assert.equal(await first, true);
  assert.equal(flow.get().state, 'preview');
  assert.equal(flow.get().fileName, 'one.xlsx');
  assert.equal(flow.get().reading, false);
});

test('Upload flow: picks and a second save are ignored while a save runs', async () => {
  const flow = createUploadFlow();
  await flow.pick({ name: 'a.xlsx' }, 'u-binh', async () => ({ ok: true, roster: { people: [] } }));
  const gate = deferred();
  let saves = 0;
  const save = async () => { saves++; await gate.promise; };
  const first = flow.save('u-binh', save);
  assert.equal(await flow.save('u-binh', save), false);
  assert.equal(await flow.pick({ name: 'b.xlsx' }, 'u-binh', async () => ({ ok: false, error: 'x' })), false);
  assert.equal(flow.get().busy, true);
  gate.resolve();
  assert.equal(await first, true);
  assert.equal(saves, 1);
  assert.equal(flow.get().state, 'idle');
});

test('Upload flow: a preview owned by user A is dropped for user B, who cannot save it', async () => {
  const flow = createUploadFlow();
  await flow.pick({ name: 'a.xlsx' }, 'u-a', async () => ({ ok: true, roster: { people: [] } }));
  assert.equal(flow.forUser('u-a').state, 'preview');
  assert.equal(await flow.save('u-b', async () => { throw new Error('must not run'); }), false);
  const seen = flow.forUser('u-b');
  assert.equal(seen.state, 'idle');
  assert.equal(seen.parsed, null);
});

test('users screen toggles recheck for members only', () => {
  const mgr = { id: 'u-m', role: 'manager', displayName: 'Mr M', username: 'm', rosterName: 'M' };
  const mem = { id: 'u-c', role: 'member', displayName: 'Mr C', username: 'c', rosterName: 'C', canRecheck: true };
  const other = { id: 'u-o', role: 'manager', displayName: 'Mr O', username: 'o', rosterName: 'O' };
  const out = String(renderUsers({ actor: mgr, users: [mem, other] }));
  assert.match(out, /Can recheck/);
  assert.match(out, /data-action="user-recheck" data-id="u-c">Remove recheck</);
  assert.doesNotMatch(out, /data-action="user-recheck" data-id="u-o"/);
});

test('a roster file chosen while the page repaints still reaches the preview', async () => {
  // A real .xlsx of the November roster, made the way Excel would save it.
  const XLSX = await import('../../vendor/xlsx.mjs');
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(JSON.parse(readFileSync(new URL('../fixtures/roster-2026-11.json', import.meta.url), 'utf8'))), 'TECH');
  const bytes = XLSX.write(wb, { type: 'array', bookType: 'xlsx' });
  // The page's own markup is gone (repainted while the phone's file picker was open): only what
  // the handler put on the page body is left to receive the file.
  const added = [];
  const input = () => {
    const el = { listeners: {}, clicked: false, removed: false, files: null, addEventListener(type, fn) { el.listeners[type] = fn; }, click() { el.clicked = true; }, remove() { el.removed = true; } };
    return el;
  };
  globalThis.document = { createElement: input, querySelector: () => null, body: { append: el => added.push(el) } };
  try {
    const ctx = { session: adminU, store: { listUsers: async () => [adminU], listUploads: async () => [] }, refresh() {} };
    adminRosterView.handlers(ctx).click['roster-choose']();
    assert.equal(added.length, 1);
    assert.equal(added[0].clicked, true);
    added[0].files = [{ name: 'roster-nov.xlsx', arrayBuffer: async () => bytes }];
    await added[0].listeners.change();
    assert.equal(added[0].removed, true);
    assert.match(String(await adminRosterView.render(ctx)), /Save roster/);
  } finally {
    delete globalThis.document;
    adminRosterView.handlers({ session: adminU, refresh() {} }).click['roster-cancel']();
  }
});
