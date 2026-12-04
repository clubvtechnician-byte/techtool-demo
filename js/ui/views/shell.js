// Chrome around every screen: desktop sidebar, top bar, mobile bottom nav, crash fallback. Pure render functions.
import { html } from '../dom.js';
import { codeStyle } from '../code-pill.js';
import { icon } from '../icons.js';
import { fmtDay } from '../../core/dates.js';

export const TABS = [
  { id: 'board', label: 'Board', hash: '#/board', icon: 'board' },
  { id: 'roster', label: 'Roster', hash: '#/roster/day', icon: 'roster' },
  { id: 'maintenance', label: 'Maintenance', hash: '#/maintenance', icon: 'maintenance' },
  { id: 'tools', label: 'Tech tools', hash: '#/tools', icon: 'tools' },
];

const shiftBadge = (todayCode) => (todayCode
  ? html`<span class="badge" style="${codeStyle(todayCode)}" title="Today's shift">${todayCode}</span>`
  : html`<span class="badge" title="Today's shift">—</span>`);

// unread: the signed-in person's unread notifications; more than 9 reads "9+".
export function renderTopBar({
  displayName, todayCode, menuOpen, canAdmin = false,
  canUsers = canAdmin, canUploadRoster = canAdmin, canRequests = canAdmin,
  unread = 0, theme = 'dark',
}) {
  const nextThemeLabel = theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme';
  return html`
    <header class="topbar">
      <span class="brand"><span class="brand-dot" aria-hidden="true"></span>techtool</span>
      <span class="topbar-spacer"></span>
      <button type="button" class="icon-btn" data-action="toggle-theme" aria-label="${nextThemeLabel}">${icon(theme === 'light' ? 'moon' : 'sun', 18)}</button>
      <button type="button" class="bell" data-action="bell-open" aria-label="${unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}">${icon('bell', 19)}${unread > 0
        ? html`<b class="bell-count">${unread > 9 ? '9+' : unread}</b>` : ''}</button>
      <button type="button" class="chip" data-action="toggle-menu" aria-haspopup="menu" aria-expanded="${menuOpen ? 'true' : 'false'}">
        <span>${displayName}</span>${shiftBadge(todayCode)}
      </button>
      ${menuOpen ? html`
        <nav class="menu" role="menu" aria-label="Account menu">
          <a role="menuitem" href="#/account" data-action="close-menu">${icon('user', 16)}<span>Account</span></a>
          ${canUsers ? html`<a role="menuitem" href="#/admin/users" data-action="close-menu">${icon('users', 16)}<span>Users</span></a>` : ''}
          ${canUploadRoster ? html`<a role="menuitem" href="#/admin/roster" data-action="close-menu">${icon('upload', 16)}<span>Upload roster</span></a>` : ''}
          ${canRequests ? html`<a role="menuitem" href="#/requests" data-action="close-menu">${icon('inbox', 16)}<span>Requests</span></a>` : ''}
          <div class="menu-sep" role="separator"></div>
          <button type="button" role="menuitem" class="danger" data-action="logout">${icon('logout', 16)}<span>Log out</span></button>
        </nav>` : ''}
    </header>`;
}

// Persistent left sidebar shown on desktop (>= 960px).
export function renderSidebar({
  active, routeName = '', displayName, todayCode, canAdmin = false,
  canUsers = canAdmin, canUploadRoster = canAdmin, canRequests = canAdmin,
  today = '', theme = 'dark', pendingRequests = 0,
}) {
  const nextThemeLabel = theme === 'light' ? 'Switch to dark theme' : 'Switch to light theme';
  return html`
    <aside class="sidebar" aria-label="Main navigation">
      <div class="sidebar-brand">
        <span class="brand"><span class="brand-dot" aria-hidden="true"></span>techtool</span>
        ${today ? html`<span class="sidebar-duty">${fmtDay(today)}</span>` : ''}
      </div>
      <button type="button" class="sidebar-new" data-action="add">${icon('plus', 18)}<span>New entry</span></button>
      <nav class="sidebar-group" aria-label="Sections">
        <div class="sidebar-label">Operations</div>
        ${TABS.map(t => html`<a class="snav-link" href="${t.hash}"${t.id === active ? html` aria-current="page"` : ''}>${icon(t.icon, 18)}<span>${t.label}</span></a>`)}
      </nav>
      <nav class="sidebar-group" aria-label="Workspace">
        <div class="sidebar-label">Workspace</div>
        <a class="snav-link" href="#/account"${routeName === 'account' ? html` aria-current="page"` : ''}>${icon('user', 18)}<span>Account</span></a>
        ${canUsers ? html`<a class="snav-link" href="#/admin/users"${routeName === 'admin-users' ? html` aria-current="page"` : ''}>${icon('users', 18)}<span>Users</span></a>` : ''}
        ${canUploadRoster ? html`<a class="snav-link" href="#/admin/roster"${routeName === 'admin-roster' ? html` aria-current="page"` : ''}>${icon('upload', 18)}<span>Upload roster</span></a>` : ''}
        ${canRequests ? html`<a class="snav-link" href="#/requests"${routeName === 'requests' ? html` aria-current="page"` : ''}>${icon('inbox', 18)}<span>Requests</span>${pendingRequests > 0 ? html`<span class="snav-pill">${pendingRequests}</span>` : ''}</a>` : ''}
        <a class="snav-link" href="#/floor" target="_blank" rel="noopener">${icon('external', 18)}<span>Floor kiosk</span></a>
      </nav>
      <div class="sidebar-footer">
        <div class="sidebar-user">
          <span class="sidebar-user-name">${displayName}</span>
          ${shiftBadge(todayCode)}
        </div>
        <div class="sidebar-foot-actions">
          <button type="button" class="sidebar-foot-btn" data-action="toggle-theme" aria-label="${nextThemeLabel}">${icon(theme === 'light' ? 'moon' : 'sun', 15)}<span>${theme === 'light' ? 'Dark' : 'Light'}</span></button>
          <button type="button" class="sidebar-foot-btn danger" data-action="logout">${icon('logout', 15)}<span>Log out</span></button>
        </div>
      </div>
    </aside>`;
}

// 5-slot thumb-zone bottom navigation shown on mobile (< 960px).
export function renderBottomNav(active) {
  const [board, roster, maintenance, tools] = TABS;
  return html`
    <nav class="bottom-nav" aria-label="Bottom navigation">
      <a class="bnav-item" href="${board.hash}"${active === board.id ? html` aria-current="page"` : ''}>${icon(board.icon, 20)}<span>Board</span></a>
      <a class="bnav-item" href="${roster.hash}"${active === roster.id ? html` aria-current="page"` : ''}>${icon(roster.icon, 20)}<span>Roster</span></a>
      <button type="button" class="bnav-add" data-action="add" aria-label="Add">${icon('plus', 24)}</button>
      <a class="bnav-item" href="${maintenance.hash}"${active === maintenance.id ? html` aria-current="page"` : ''}>${icon(maintenance.icon, 20)}<span>Maintenance</span></a>
      <a class="bnav-item" href="${tools.hash}"${active === tools.id ? html` aria-current="page"` : ''}>${icon(tools.icon, 20)}<span>Tools</span></a>
    </nav>`;
}

export function renderTabs(active) {
  return html`
    <nav class="tabs" aria-label="Sections">
      ${TABS.map(t => html`<a class="tab" href="${t.hash}"${t.id === active ? html` aria-current="page"` : ''}>${t.label}</a>`)}
    </nav>`;
}

// The round "+" button; it opens Write report / Add task / Announcement.
export function renderFab() {
  return html`<button type="button" class="fab" data-action="add" aria-label="Add">${icon('plus', 24)}</button>`;
}

// Shown instead of a blank page when a screen fails to render.
// Above every page: nothing is saved in this browser, or storage is full and recent changes live
// only until reload.
export function renderStorageBanner({ persistent, full }) {
  if (persistent === false) return html`<div class="banner" role="status">Demo data won't be saved in this browser</div>`;
  if (full) return html`<div class="banner" role="status">Storage is full. Changes since then will be lost when you reload. Reset demo data on the Account page to free space.</div>`;
  return '';
}

export function renderCrash() {
  return html`
    <section class="crash" role="alert">
      <span class="brand"><span class="brand-dot" aria-hidden="true"></span>techtool</span>
      <h1>Something went wrong.</h1>
      <p class="muted">Reload the page. If this keeps happening, reset the demo data.</p>
      <div class="sheet-actions">
        <button type="button" class="btn btn-primary" data-action="crash-reload">Reload</button>
        <button type="button" class="btn" data-action="crash-reset">Reset demo data</button>
      </div>
    </section>`;
}
