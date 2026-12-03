// Users: managers and the Admin manage accounts. Row buttons follow can(); only the Admin sees role buttons.
import { html, mount, delegate } from '../dom.js';
import { openSheet, toast } from '../sheet.js';
import { can } from '../../core/permissions.js';

const ROLE_LABEL = { admin: 'Admin', manager: 'Manager', member: 'Member' };
const NO_ACCESS = html`<section class="card"><p>You don't have access to this page.</p></section>`;

// vm: { actor, users }
export function renderUsers({ actor, users }) {
  if (!can(actor, 'users.view')) return NO_ACCESS;
  return html`<section class="admin-users">
    <div class="tools-head"><h1>Users</h1>
      ${can(actor, 'users.create') ? html`<button type="button" class="btn btn-small btn-primary" data-action="user-add">Add user</button>` : ''}
    </div>
    <ul class="user-list">
      ${users.map(u => html`<li class="user-row card" data-user="${u.id}">
        <div class="user-main">
          <strong>${u.displayName}</strong>
          <span class="muted">${u.username} · ${u.rosterName}</span>
        </div>
        <div class="user-badges">
          <span class="role-badge role-${u.role}">${ROLE_LABEL[u.role] ?? u.role}</span>
          ${u.active === false ? html`<span class="role-badge badge-locked">Locked</span>` : ''}
          ${u.role === 'member' && u.canRecheck ? html`<span class="role-badge badge-recheck">Can recheck</span>` : ''}
        </div>
        <div class="user-actions">
          ${can(actor, 'users.resetPassword', u) ? html`<button type="button" class="btn btn-small" data-action="user-reset" data-id="${u.id}">Reset password</button>` : ''}
          ${can(actor, 'users.lock', u) ? html`<button type="button" class="btn btn-small" data-action="user-lock" data-id="${u.id}">${u.active === false ? 'Unlock' : 'Lock'}</button>` : ''}
          ${can(actor, 'users.setRole', u) ? html`<button type="button" class="btn btn-small" data-action="user-role" data-id="${u.id}">${u.role === 'manager' ? 'Remove manager' : 'Make manager'}</button>` : ''}
          ${can(actor, 'users.setRecheck', u) ? html`<button type="button" class="btn btn-small" data-action="user-recheck" data-id="${u.id}">${u.canRecheck ? 'Remove recheck' : 'Allow recheck'}</button>` : ''}
        </div>
      </li>`)}
    </ul>
  </section>`;
}

// rosterNames are roster names that no user has yet; "Other…" opens a free-text field.
export function renderAddUser({ rosterNames = [] }) {
  return html`<form class="sheet-body" data-action="sheet-submit" novalidate>
    <h2>Add user</h2>
    <div class="field"><label for="nu-username">Username</label>
      <input id="nu-username" name="username" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" autofocus></div>
    <div class="field"><label for="nu-display">Display name</label>
      <input id="nu-display" name="displayName" type="text" autocomplete="off"></div>
    <div class="field"><label for="nu-roster">Roster name</label>
      <select id="nu-roster" name="rosterChoice" data-action="roster-choice">
        ${rosterNames.map(n => html`<option value="${n}">${n}</option>`)}
        <option value="">Other…</option>
      </select>
      <input id="nu-roster-other" name="rosterOther" type="text" autocomplete="off" aria-label="Other roster name" placeholder="Roster name"${rosterNames.length ? html` hidden` : ''}></div>
    <div class="field"><label for="nu-temp">Temporary password</label>
      <input id="nu-temp" name="tempPassword" type="text" autocomplete="off" autocapitalize="none" spellcheck="false"></div>
    <p class="form-error" role="alert" data-role="error"></p>
    <div class="sheet-actions">
      <button type="submit" class="btn btn-primary">Add user</button>
      <button type="button" class="btn" data-action="close">Cancel</button>
    </div>
  </form>`;
}

export function renderResetPassword({ displayName }) {
  return html`<form class="sheet-body" data-action="sheet-submit" novalidate>
    <h2>Reset password</h2>
    <p class="muted">Set a temporary password for ${displayName}. They must change it at next login.</p>
    <div class="field"><label for="rp-temp">Temporary password</label>
      <input id="rp-temp" name="tempPassword" type="text" autocomplete="off" autocapitalize="none" spellcheck="false" autofocus></div>
    <p class="form-error" role="alert" data-role="error"></p>
    <div class="sheet-actions">
      <button type="submit" class="btn btn-primary">Reset password</button>
      <button type="button" class="btn" data-action="close">Cancel</button>
    </div>
  </form>`;
}

// ---- Browser wiring ---------------------------------------------------------
const attempt = async (fn) => {
  try { await fn(); } catch (err) { toast(err.message || 'Something went wrong'); }
};

let latest = { users: [], rosterNames: [] };
let acting = false;

// Roster names found in any stored period that no user has yet.
function unlinkedRosterNames(periods, users) {
  const taken = new Set(users.map(u => u.rosterName.toUpperCase()));
  const names = new Set();
  for (const p of periods) for (const person of p.people) if (!taken.has(person.name.toUpperCase())) names.add(person.name);
  return [...names].sort();
}

// A sheet with one form. submit.check(data) returns a problem text or ''; submit.run(data) saves.
function openFormSheet(form, submit) {
  const sheet = openSheet(form);
  let busy = false;
  delegate(sheet.el, 'click', { close: () => sheet.close() });
  sheet.el.addEventListener('change', (ev) => {
    if (ev.target.name !== 'rosterChoice') return;
    const other = sheet.el.querySelector('[name="rosterOther"]');
    other.hidden = ev.target.value !== '';
    if (!other.hidden) other.focus();
  });
  sheet.el.addEventListener('submit', async (ev) => {
    ev.preventDefault();
    if (busy) return;
    const errorEl = sheet.el.querySelector('[data-role="error"]');
    const data = Object.fromEntries(new FormData(ev.target));
    const problem = submit.check(data);
    errorEl.textContent = problem;
    if (problem) return;
    busy = true;
    const btn = ev.target.querySelector('[type="submit"]');
    btn.disabled = true;
    try {
      await submit.run(data);
      sheet.close();
      toast(submit.done);
    } catch (err) {
      errorEl.textContent = err.message || 'Something went wrong.';
      busy = false;
      btn.disabled = false;
    }
  });
}

async function render(ctx) {
  if (!can(ctx.session, 'users.view')) return renderUsers({ actor: ctx.session, users: [] });
  const [users, periods] = await Promise.all([ctx.store.listUsers(), ctx.store.listPeriods()]);
  latest = { users, rosterNames: unlinkedRosterNames(periods, users) };
  return renderUsers({ actor: ctx.session, users });
}

function handlers(ctx) {
  const find = id => latest.users.find(u => u.id === id);
  const toggle = run => attempt(async () => {
    if (acting) return;
    acting = true;
    try { await run(); } finally { acting = false; }
  });
  return {
    click: {
      'user-add': () => openFormSheet(renderAddUser({ rosterNames: latest.rosterNames }), {
        done: 'User added',
        check: (d) => {
          if (!d.username.trim()) return 'Username is required.';
          if (!d.displayName.trim()) return 'Display name is required.';
          if (!(d.rosterChoice || d.rosterOther || '').trim()) return 'Roster name is required.';
          if (d.tempPassword.length < 4) return 'Use at least 4 characters for the temporary password.';
          return '';
        },
        run: d => ctx.store.createUser({
          username: d.username, displayName: d.displayName,
          rosterName: d.rosterChoice || d.rosterOther, tempPassword: d.tempPassword,
        }),
      }),
      'user-reset': (el) => {
        const user = find(el.dataset.id);
        if (!user) return;
        openFormSheet(renderResetPassword({ displayName: user.displayName }), {
          done: 'Password reset. They must change it at next login.',
          check: d => (d.tempPassword.length < 4 ? 'Use at least 4 characters.' : ''),
          run: d => ctx.store.resetPassword(user.id, d.tempPassword),
        });
      },
      'user-lock': (el) => toggle(async () => {
        const user = find(el.dataset.id);
        if (user) await ctx.store.setActive(user.id, user.active === false);
      }),
      'user-role': (el) => toggle(async () => {
        const user = find(el.dataset.id);
        if (user) await ctx.store.setRole(user.id, user.role === 'manager' ? 'member' : 'manager');
      }),
      'user-recheck': (el) => toggle(async () => {
        const user = find(el.dataset.id);
        if (user) await ctx.store.setCanRecheck(user.id, !user.canRecheck);
      }),
    },
  };
}

export const adminUsersView = { title: 'Users', tab: null, render, handlers };
