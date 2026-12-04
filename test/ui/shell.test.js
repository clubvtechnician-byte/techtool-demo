import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderTopBar, renderTabs, renderFab, renderCrash, renderStorageBanner } from '../../js/ui/views/shell.js';

test('top bar escapes the display name', () => {
  assert.match(String(renderTopBar({ displayName: 'Mr <b>An</b>', todayCode: 'A3', menuOpen: false, canAdmin: false })), /Mr &lt;b&gt;An&lt;\/b&gt;/);
});

test('top bar shows a dash when there is no code today', () => {
  assert.match(String(renderTopBar({ displayName: 'Mr An', todayCode: null, menuOpen: false, canAdmin: false })), /badge[^>]*>—</);
});

test('menu is hidden when closed', () => {
  assert.doesNotMatch(String(renderTopBar({ displayName: 'Mr An', todayCode: 'B', menuOpen: false, canAdmin: true })), /Log out/);
});

test('menu hides admin links from non-admins', () => {
  const out = String(renderTopBar({ displayName: 'Mr Cuong', todayCode: 'B', menuOpen: true, canAdmin: false }));
  assert.doesNotMatch(out, /Upload roster/);
  assert.doesNotMatch(out, /Users/);
  assert.doesNotMatch(out, /Requests/);
  assert.match(out, /Account/);
  assert.match(out, /Log out/);
});

test('menu shows admin links in order for admins', () => {
  const out = String(renderTopBar({ displayName: 'Mr Binh', todayCode: 'A1', menuOpen: true, canAdmin: true }));
  const at = s => out.indexOf(s);
  assert.ok(at('Account') > 0 && at('Account') < at('Users'));
  assert.ok(at('Users') < at('Upload roster') && at('Upload roster') < at('Requests') && at('Requests') < at('Log out'));
});

test('tabs mark the active one', () => {
  const out = String(renderTabs('maintenance'));
  assert.match(out, /Board/);
  assert.match(out, /Tech tools/);
  assert.match(out, /href="#\/maintenance"[^>]*aria-current="page"/);
  assert.equal((out.match(/aria-current/g) || []).length, 1);
});

test('the add button floats and keeps the add action', () => {
  const out = String(renderFab());
  assert.match(out, /<button type="button" class="fab" data-action="add" aria-label="Add">/);
  assert.doesNotMatch(out, /Roster/);
});

test('tabs put Roster second and mark it on roster screens', () => {
  const out = String(renderTabs('roster'));
  assert.ok(out.indexOf('Board') < out.indexOf('Roster'));
  assert.ok(out.indexOf('Roster') < out.indexOf('Maintenance'));
  assert.ok(out.indexOf('Maintenance') < out.indexOf('Tech tools'));
  assert.match(out, /href="#\/roster\/day"[^>]*aria-current="page"/);
  assert.equal((out.match(/aria-current/g) || []).length, 1);
});

test('bell shows the unread count', () => {
  const bar = unread => String(renderTopBar({ displayName: 'Mr An', todayCode: 'B', menuOpen: false, canAdmin: false, unread }));
  assert.match(bar(3), /<button type="button" class="bell" data-action="bell-open" aria-label="Notifications, 3 unread">/);
  assert.match(bar(3), /class="bell-count">3</);
  assert.match(bar(12), /class="bell-count">9\+</);
  assert.doesNotMatch(bar(0), /bell-count/);
  assert.match(bar(0), /aria-label="Notifications"/);
});

test('top bar colours today\'s code', () => {
  const out = String(renderTopBar({ displayName: 'Mr An', todayCode: 'B', menuOpen: false, canAdmin: false }));
  assert.match(out, /class="badge" style="--code-bg:#632523;--code-ink:#FFFFFF"[^>]*>B</);
});

test('crash screen offers Reload first; resetting the demo is a second, plain button', () => {
  const out = String(renderCrash());
  assert.match(out, /role="alert"/);
  assert.match(out, /Something went wrong\./);
  assert.match(out, /<button type="button" class="btn btn-primary" data-action="crash-reload">Reload<\/button>/);
  assert.match(out, /<button type="button" class="btn" data-action="crash-reset">Reset demo data<\/button>/);
  assert.ok(out.indexOf('crash-reload') < out.indexOf('crash-reset'));
});

test('the storage banner says when nothing is saved, or when storage is full', () => {
  assert.equal(String(renderStorageBanner({ persistent: true, full: false })), '');
  assert.match(String(renderStorageBanner({ persistent: false, full: false })), /Demo data won't be saved in this browser/);
  assert.match(String(renderStorageBanner({ persistent: true, full: true })),
    /role="status">Storage is full. Changes since then will be lost when you reload. Reset demo data on the Account page to free space.</);
});
