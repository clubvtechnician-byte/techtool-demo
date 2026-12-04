import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderTopBar, renderSidebar, renderBottomNav, renderTabs, renderFab, renderCrash, renderStorageBanner } from '../../js/ui/views/shell.js';
import { renderLogin } from '../../js/ui/views/login.js';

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

test('top bar renders a theme toggle button matching the active theme', () => {
  const dark = String(renderTopBar({ displayName: 'Mr An', todayCode: 'A1', menuOpen: false, canAdmin: false, theme: 'dark' }));
  assert.match(dark, /data-action="toggle-theme" aria-label="Switch to light theme"/);
  const light = String(renderTopBar({ displayName: 'Mr An', todayCode: 'A1', menuOpen: false, canAdmin: false, theme: 'light' }));
  assert.match(light, /data-action="toggle-theme" aria-label="Switch to dark theme"/);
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

test('sidebar marks active section, gates admin links, and opens Floor kiosk in a new tab', () => {
  const member = String(renderSidebar({
    active: 'board',
    routeName: 'board',
    displayName: 'Mr <Cuong>',
    todayCode: 'C',
    canAdmin: false,
    today: '2026-12-04',
    theme: 'dark',
    pendingRequests: 2,
  }));
  assert.match(member, /href="#\/board"[^>]*aria-current="page"/);
  assert.equal((member.match(/aria-current/g) || []).length, 1);
  assert.match(member, /Mr &lt;Cuong&gt;/);
  assert.match(member, /Fri 4 Dec/);
  assert.match(member, /data-action="add"/);
  assert.match(member, /data-action="toggle-theme"/);
  assert.match(member, /href="#\/floor" target="_blank" rel="noopener"/);
  assert.doesNotMatch(member, /href="#\/admin\/users"/);
  assert.doesNotMatch(member, /href="#\/requests"/);
  // mobile.html is a dev-only preview, kept out of the export; the shipped sidebar must not link it.
  assert.doesNotMatch(member, /mobile\.html/);

  const admin = String(renderSidebar({
    active: null,
    routeName: 'requests',
    displayName: 'Mr Binh',
    todayCode: 'A1',
    canAdmin: true,
    today: '2026-12-04',
    theme: 'light',
    pendingRequests: 3,
  }));
  assert.match(admin, /href="#\/admin\/users"/);
  assert.match(admin, /href="#\/admin\/roster"/);
  assert.match(admin, /href="#\/requests"[^>]*aria-current="page"/);
  assert.match(admin, /class="snav-pill">3</);
  assert.match(admin, /Switch to dark theme/);
});

test('bottom nav renders four tabs with a centered add action and marks the active tab', () => {
  const out = String(renderBottomNav('tools'));
  assert.match(out, /<nav class="bottom-nav" aria-label="Bottom navigation">/);
  assert.match(out, /<button type="button" class="bnav-add" data-action="add" aria-label="Add">/);
  assert.match(out, /href="#\/tools"[^>]*aria-current="page"/);
  assert.equal((out.match(/aria-current/g) || []).length, 1);
  assert.ok(out.indexOf('Board') < out.indexOf('Roster'));
  assert.ok(out.indexOf('Roster') < out.indexOf('data-action="add"'));
  assert.ok(out.indexOf('data-action="add"') < out.indexOf('Maintenance'));
  assert.ok(out.indexOf('Maintenance') < out.indexOf('Tools'));
});

test('login screen offers demo quick-fill chips, escapes errors, and opens Floor portal in a new tab', () => {
  const out = String(renderLogin({ error: 'Bad <creds>', theme: 'dark', demo: true }));
  assert.match(out, /Bad &lt;creds&gt;/);
  assert.match(out, /data-action="demo-fill" data-user="an"/);
  assert.match(out, /data-action="demo-fill" data-user="binh"/);
  assert.match(out, /data-action="demo-fill" data-user="cuong"/);
  assert.match(out, /href="#\/floor" target="_blank" rel="noopener"/);
  assert.match(out, /Open Floor Requests Portal/);
  assert.match(out, /data-action="toggle-theme"/);
});

test('the login page offers demo accounts only in the demo', () => {
  const demo = String(renderLogin({ demo: true }));
  assert.match(demo, /data-action="demo-fill"/);
  assert.match(demo, /Demo accounts/);
  const real = String(renderLogin({}));
  assert.doesNotMatch(real, /data-action="demo-fill"/);
  assert.doesNotMatch(real, /Demo accounts/);
});
