// Chrome around every screen: top bar, tabs, dock. Pure render functions.
import { html } from '../dom.js';

export const TABS = [
  { id: 'board', label: 'Board', hash: '#/board' },
  { id: 'maintenance', label: 'Maintenance', hash: '#/maintenance' },
  { id: 'tools', label: 'Tech tools', hash: '#/tools' },
];

export function renderTopBar({ displayName, todayCode, menuOpen, canAdmin }) {
  return html`
    <header class="topbar">
      <span class="brand">techtool</span>
      <button type="button" class="chip" data-action="toggle-menu" aria-haspopup="menu" aria-expanded="${menuOpen ? 'true' : 'false'}">
        <span>${displayName}</span><span class="badge" title="Today's shift">${todayCode || '—'}</span>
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
const CAL = html`<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/></svg>`;

// active: the current route name; the calendar button is lit on roster screens.
export function renderDock(active) {
  return html`
    <footer class="dock">
      <button type="button" class="dock-btn dock-add" data-action="add" aria-label="Add">${PLUS}</button>
      <a class="dock-btn dock-cal" href="#/roster/day"${active === 'roster' ? html` aria-current="page"` : ''} aria-label="Roster">${CAL}</a>
    </footer>`;
}

// Shown instead of a blank page when a screen fails to render.
export function renderCrash() {
  return html`
    <section class="crash" role="alert">
      <span class="brand">techtool</span>
      <h1>Something went wrong.</h1>
      <p class="muted">Reload the page. If this keeps happening, reset the demo data.</p>
      <button type="button" class="btn btn-primary" data-action="crash-reset">Reset demo data</button>
    </section>`;
}
