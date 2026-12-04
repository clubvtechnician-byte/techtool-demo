// Chrome around every screen: top bar, tabs, floating add button. Pure render functions.
import { html } from '../dom.js';
import { codeStyle } from '../code-pill.js';

export const TABS = [
  { id: 'board', label: 'Board', hash: '#/board' },
  { id: 'roster', label: 'Roster', hash: '#/roster/day' },
  { id: 'maintenance', label: 'Maintenance', hash: '#/maintenance' },
  { id: 'tools', label: 'Tech tools', hash: '#/tools' },
];

const BELL = html`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/></svg>`;

// unread: the signed-in person's unread notifications; more than 9 reads "9+".
export function renderTopBar({ displayName, todayCode, menuOpen, canAdmin, unread = 0 }) {
  return html`
    <header class="topbar">
      <span class="brand">techtool</span>
      <button type="button" class="bell" data-action="bell-open" aria-label="${unread > 0 ? `Notifications, ${unread} unread` : 'Notifications'}">${BELL}${unread > 0
        ? html`<b class="bell-count">${unread > 9 ? '9+' : unread}</b>` : ''}</button>
      <button type="button" class="chip" data-action="toggle-menu" aria-haspopup="menu" aria-expanded="${menuOpen ? 'true' : 'false'}">
        <span>${displayName}</span>${todayCode
          ? html`<span class="badge" style="${codeStyle(todayCode)}" title="Today's shift">${todayCode}</span>`
          : html`<span class="badge" title="Today's shift">—</span>`}
      </button>
      ${menuOpen ? html`
        <nav class="menu" role="menu" aria-label="Account menu">
          <a role="menuitem" href="#/account" data-action="close-menu">Account</a>
          ${canAdmin ? html`
            <a role="menuitem" href="#/admin/users" data-action="close-menu">Users</a>
            <a role="menuitem" href="#/admin/roster" data-action="close-menu">Upload roster</a>
            <a role="menuitem" href="#/requests" data-action="close-menu">Requests</a>` : ''}
          <button type="button" role="menuitem" class="danger" data-action="logout">Log out</button>
        </nav>` : ''}
    </header>`;
}

export function renderTabs(active) {
  return html`
    <nav class="tabs" aria-label="Sections">
      ${TABS.map(t => html`<a class="tab" href="${t.hash}"${t.id === active ? html` aria-current="page"` : ''}>${t.label}</a>`)}
    </nav>`;
}

const PLUS = html`<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;
// The round "+" in the bottom-right corner; it opens Write report / Add task.
export function renderFab() {
  return html`<button type="button" class="fab" data-action="add" aria-label="Add">${PLUS}</button>`;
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
      <span class="brand">techtool</span>
      <h1>Something went wrong.</h1>
      <p class="muted">Reload the page. If this keeps happening, reset the demo data.</p>
      <div class="sheet-actions">
        <button type="button" class="btn btn-primary" data-action="crash-reload">Reload</button>
        <button type="button" class="btn" data-action="crash-reset">Reset demo data</button>
      </div>
    </section>`;
}
