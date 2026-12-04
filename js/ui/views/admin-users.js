// Users & Role Permissions: Admin and Manager manage accounts, assign 5-tier roles,
// and live-configure permissions for Supervisor, Assistant Supervisor, and Staff.
import { html, delegate } from '../dom.js';
import { openSheet, toast } from '../sheet.js';
import {
  can, roleLabel, normalizeRole, assignableRoles,
  CONFIGURABLE_ROLES, PERMISSION_DEFS, resolveRolePermissions,
} from '../../core/permissions.js';
import { icon } from '../icons.js';

const NO_ACCESS = html`<section class="card"><p>You don't have access to this page.</p></section>`;

function renderPermissionsPanel({ rolePerms, selectedRole }) {
  const perms = resolveRolePermissions(rolePerms);
  const current = perms[selectedRole] ?? perms.supervisor;
  return html`
    <div class="card perm-panel">
      <div class="perm-intro">
        <h2>Role permissions</h2>
        <p class="muted">Admin and Manager always keep full operational access. Toggle what each lower role can do across the app:</p>
      </div>
      <div class="filter-bar" role="tablist" aria-label="Configure role">
        ${CONFIGURABLE_ROLES.map(r => html`
          <button type="button" class="filter-chip" role="tab" data-action="perm-role" data-role="${r}" aria-selected="${selectedRole === r ? 'true' : 'false'}" aria-pressed="${selectedRole === r ? 'true' : 'false'}">${roleLabel(r)}</button>`)}
      </div>
      <ul class="perm-list">
        ${PERMISSION_DEFS.map(def => {
          const on = current[def.key] === true;
          return html`<li>
            <button type="button" class="perm-row${on ? ' is-on' : ''}" role="switch" aria-checked="${on ? 'true' : 'false'}" data-action="perm-toggle" data-role-key="${selectedRole}" data-perm="${def.key}">
              <span class="perm-copy">
                <strong>${def.label}</strong>
                <span class="muted">${def.desc}</span>
              </span>
              <span class="switch-pill" aria-hidden="true"><span class="switch-knob"></span></span>
            </button>
          </li>`;
        })}
      </ul>
      <div class="sheet-actions">
        <button type="button" class="btn btn-small" data-action="perm-reset">Reset defaults</button>
      </div>
    </div>`;
}

// vm: { actor, users, tab?, rolePerms?, selectedRole? }
export function renderUsers({ actor, users, tab = 'users', rolePerms = null, selectedRole = 'supervisor' }) {
  const canUsers = can(actor, 'users.view');
  const canPerms = can(actor, 'permissions.manage');
  if (!canUsers && !canPerms) return NO_ACCESS;
  const activeTab = tab === 'permissions' && canPerms ? 'permissions' : 'users';
  const rolesToGive = assignableRoles(actor);

  return html`<section class="admin-users">
    <div class="tools-head">
      <h1>Users & Roles <span class="count-pill">${users.length}</span></h1>
      ${activeTab === 'users' && can(actor, 'users.create')
        ? html`<button type="button" class="btn btn-small btn-primary" data-action="user-add">${icon('plus', 15)} Add user</button>` : ''}
    </div>
    ${canPerms && canUsers ? html`
      <div class="roster-seg" role="tablist" aria-label="Users and permissions">
        <button type="button" class="seg-btn" role="tab" data-action="admin-tab" data-tab="users" aria-selected="${activeTab === 'users' ? 'true' : 'false'}" aria-pressed="${activeTab === 'users' ? 'true' : 'false'}">Users</button>
        <button type="button" class="seg-btn" role="tab" data-action="admin-tab" data-tab="permissions" aria-selected="${activeTab === 'permissions' ? 'true' : 'false'}" aria-pressed="${activeTab === 'permissions' ? 'true' : 'false'}">Role permissions</button>
      </div>` : ''}
    ${activeTab === 'permissions'
      ? renderPermissionsPanel({ rolePerms, selectedRole })
      : html`<ul class="user-list">
        ${users.map(u => {
          const r = normalizeRole(u.role) ?? u.role;
          const canSetRole = can(actor, 'users.setRole', u) && rolesToGive.length > 0;
          return html`<li class="user-row card" data-user="${u.id}">
            <div class="user-main">
              <strong>${u.displayName}</strong>
              <span class="muted">${u.username} · ${u.rosterName}</span>
            </div>
            <div class="user-badges">
              <span class="role-badge role-${r}">${roleLabel(r)}</span>
              ${u.active === false ? html`<span class="role-badge badge-locked">Locked</span>` : ''}
              ${r !== 'admin' && r !== 'manager' && u.canRecheck ? html`<span class="role-badge badge-recheck">Can recheck</span>` : ''}
            </div>
            <div class="user-actions">
              ${canSetRole ? html`
                <label class="role-select-wrap">
                  <span class="sr-only">Role for ${u.displayName}</span>
                  <select class="role-select" data-action="user-role-select" data-id="${u.id}" aria-label="Role for ${u.displayName}">
                    ${rolesToGive.map(opt => html`<option value="${opt}"${opt === r ? html` selected` : ''}>${roleLabel(opt)}</option>`)}
                  </select>
                </label>` : ''}
              ${can(actor, 'users.resetPassword', u) ? html`<button type="button" class="btn btn-small" data-action="user-reset" data-id="${u.id}">Reset password</button>` : ''}
              ${can(actor, 'users.lock', u) ? html`<button type="button" class="btn btn-small" data-action="user-lock" data-id="${u.id}">${u.active === false ? 'Unlock' : 'Lock'}</button>` : ''}
              ${can(actor, 'users.setRecheck', u) ? html`<button type="button" class="btn btn-small" data-action="user-recheck" data-id="${u.id}">${u.canRecheck ? 'Remove recheck' : 'Allow recheck'}</button>` : ''}
            </div>
          </li>`;
        })}
      </ul>`}
  </section>`;
}

// rosterNames are roster names that no user has yet; "Other…" opens a free-text field.
export function renderAddUser({ rosterNames = [], roles = ['staff'] }) {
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
    ${roles.length > 1 ? html`<div class="field"><label for="nu-role">Role</label>
      <select id="nu-role" name="role">
        ${roles.map(r => html`<option value="${r}"${r === 'staff' ? html` selected` : ''}>${roleLabel(r)}</option>`)}
      </select></div>` : ''}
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

let latest = { users: [], rosterNames: [], rolePerms: null };
let activeTab = 'users';
let selectedRole = 'supervisor';
let acting = false;

function unlinkedRosterNames(periods, users) {
  const taken = new Set(users.map(u => u.rosterName.toUpperCase()));
  const names = new Set();
  for (const p of periods) for (const person of p.people) if (!taken.has(person.name.toUpperCase())) names.add(person.name);
  return [...names].sort();
}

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
  if (!can(ctx.session, 'users.view') && !can(ctx.session, 'permissions.manage')) {
    return renderUsers({ actor: ctx.session, users: [] });
  }
  const [users, periods, rolePerms] = await Promise.all([
    ctx.store.listUsers(),
    ctx.store.listPeriods(),
    ctx.store.getRolePermissions ? ctx.store.getRolePermissions() : Promise.resolve(null),
  ]);
  latest = { users, rosterNames: unlinkedRosterNames(periods, users), rolePerms };
  return renderUsers({ actor: ctx.session, users, tab: activeTab, rolePerms, selectedRole });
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
      'admin-tab': (el) => {
        activeTab = el.dataset.tab === 'permissions' ? 'permissions' : 'users';
        ctx.refresh();
      },
      'perm-role': (el) => {
        if (CONFIGURABLE_ROLES.includes(el.dataset.role)) {
          selectedRole = el.dataset.role;
          ctx.refresh();
        }
      },
      'perm-toggle': (el) => toggle(async () => {
        const nextOn = el.getAttribute('aria-checked') !== 'true';
        await ctx.store.setRolePermission(el.dataset.roleKey, el.dataset.perm, nextOn);
        toast(`${roleLabel(el.dataset.roleKey)} updated`);
      }),
      'perm-reset': () => toggle(async () => {
        await ctx.store.resetRolePermissions();
        toast('Permissions reset to defaults');
      }),
      'user-add': () => openFormSheet(renderAddUser({
        rosterNames: latest.rosterNames,
        roles: assignableRoles(ctx.session),
      }), {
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
          rosterName: d.rosterChoice || d.rosterOther,
          tempPassword: d.tempPassword,
          role: d.role || 'staff',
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
      'user-recheck': (el) => toggle(async () => {
        const user = find(el.dataset.id);
        if (user) await ctx.store.setCanRecheck(user.id, !user.canRecheck);
      }),
    },
    change: {
      'user-role-select': (el) => toggle(async () => {
        const user = find(el.dataset.id);
        if (!user) return;
        await ctx.store.setRole(user.id, el.value);
        toast(`${user.displayName} is now ${roleLabel(el.value)}`);
      }),
    },
  };
}

export const adminUsersView = { title: 'Users & Roles', tab: null, render, handlers };
