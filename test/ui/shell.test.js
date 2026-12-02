import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderTopBar, renderTabs, renderDock, renderCrash } from '../../js/ui/views/shell.js';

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

test('dock buttons have aria-labels', () => {
  const out = String(renderDock('board'));
  assert.match(out, /aria-label="Add"/);
  assert.match(out, /aria-label="Roster"/);
});

test('crash screen says something went wrong and offers a demo reset', () => {
  const out = String(renderCrash());
  assert.match(out, /role="alert"/);
  assert.match(out, /Something went wrong\./);
  assert.match(out, /<button type="button" class="btn btn-primary" data-action="crash-reset">Reset demo data<\/button>/);
});
