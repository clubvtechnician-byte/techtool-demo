// Account: own profile, password, log out and (demo only) reset of the sample data.
import { html } from '../dom.js';
import { openSheet, toast } from '../sheet.js';
import { codeOn, shiftCodesOn } from '../../core/roster-merge.js';
import { findShift, fmtRange, isLeave } from '../../core/shifts.js';
import { myTodo } from '../../core/tasks.js';
import { renderTask, taskSheet } from './board.js';
import { renderProjects, projectHandlers } from './projects.js';
import { createTapShield } from '../tap-shield.js';
import { icon } from '../icons.js';
import { getTheme, setTheme } from '../theme.js';

// A tick repaints the list, so a double tap must not tick the row that moves up.
const todoShield = createTapShield();
// The to-do as last painted, so a tap on a task title can open its details.
let latestTodo = { items: [], ctx: null };

// "A4 07:00–15:00", "Off (AL)" or "—" for the person's code on a day.
export function todayShiftText(periods, rosterName, iso) {
  const code = codeOn(periods, rosterName, iso);
  if (!code) return '—';
  if (isLeave(code)) return `Off (${code})`;
  const sc = findShift(shiftCodesOn(periods, iso), code);
  return sc ? `${code} ${fmtRange(sc)}` : code;
}

// vm: { user, shift, demo?, todo?: { items, ctx } (my tasks only, see myTodo), projects? (mine), theme? }
export function renderAccount({ user, shift, demo = true, todo = null, projects = null, theme = 'dark' }) {
  const hasPrimary = Boolean(todo || projects);
  return html`<section class="account">
    <h1>Account</h1>
    <div class="account-grid">
      ${hasPrimary ? html`<div class="account-col">
        ${todo ? html`<section class="card account-card account-todo">
          <h2>To-do list</h2>
          ${todo.items.length
            ? html`<ul class="task-list">${todo.items.map(i => renderTask(i, todo.ctx))}</ul>`
            : html`<p class="muted">Nothing for you today</p>`}
        </section>` : ''}
        ${projects ? renderProjects({ title: 'Personal projects', projects, actor: user, canCreate: true }) : ''}
      </div>` : ''}
      <div class="account-col">
        <section class="card account-card">
          <h2>Appearance</h2>
          <div class="theme-cards" role="group" aria-label="Color theme">
            <button type="button" class="theme-card" data-action="set-theme" data-theme="dark" aria-pressed="${theme !== 'light' ? 'true' : 'false'}">
              ${icon('moon', 18)}
              <span>Obsidian Dark</span>
            </button>
            <button type="button" class="theme-card" data-action="set-theme" data-theme="light" aria-pressed="${theme === 'light' ? 'true' : 'false'}">
              ${icon('sun', 18)}
              <span>Daylight Light</span>
            </button>
          </div>
        </section>
        <form class="card account-card" data-action="profile-save" novalidate>
          <h2>Profile</h2>
          <div class="field"><label for="acc-name">Display name</label>
            <input id="acc-name" name="displayName" type="text" value="${user.displayName}" autocomplete="name"></div>
          <div class="field"><label for="acc-phone">Phone number</label>
            <input id="acc-phone" name="phone" type="tel" value="${user.phone ?? ''}" autocomplete="tel">
            <span class="muted field-hint">Everyone on the team can see this number to call you.</span></div>
          <div class="account-facts">
            <div><span class="muted">Roster name</span><strong>${user.rosterName}</strong></div>
            <div><span class="muted">Today's shift</span><strong>${shift}</strong></div>
          </div>
          <p class="form-error" role="alert" data-role="profile-error"></p>
          <div class="sheet-actions"><button type="submit" class="btn btn-primary">Save profile</button></div>
        </form>
        <form class="card account-card" data-action="password-save" novalidate>
          <h2>Change password</h2>
          ${user.mustChangePassword ? html`<p class="account-notice" role="status">Set a new password to continue</p>` : ''}
          <div class="field"><label for="acc-old">Current password</label>
            <input id="acc-old" name="current" type="password" autocomplete="current-password"></div>
          <div class="field"><label for="acc-new">New password</label>
            <input id="acc-new" name="next" type="password" autocomplete="new-password"></div>
          <div class="field"><label for="acc-confirm">Confirm new password</label>
            <input id="acc-confirm" name="confirm" type="password" autocomplete="new-password"></div>
          <p class="form-error" role="alert" data-role="password-error"></p>
          <div class="sheet-actions"><button type="submit" class="btn btn-primary">Change password</button></div>
        </form>
        <div class="account-actions">
          <button type="button" class="btn" data-action="logout">${icon('logout', 16)} Log out</button>
          ${demo ? html`<button type="button" class="btn danger" data-action="demo-reset">Reset demo data</button>` : ''}
        </div>
      </div>
    </div>
  </section>`;
}

// ---- Browser wiring ---------------------------------------------------------
let busy = false;

// Runs fn once at a time; the submit button is disabled meanwhile.
async function guarded(form, fn) {
  if (busy) return;
  busy = true;
  const btn = form.querySelector('[type="submit"]');
  if (btn) btn.disabled = true;
  try { await fn(); } finally {
    busy = false;
    if (btn?.isConnected) btn.disabled = false;
  }
}

function confirmReset(ctx) {
  const sheet = openSheet(html`<div class="sheet-body">
    <h2>Reset demo data</h2>
    <p>This puts back the sample data and logs you out.</p>
    <div class="sheet-actions">
      <button type="button" class="btn danger" data-action="reset-confirm" autofocus>Reset demo data</button>
      <button type="button" class="btn" data-action="close">Cancel</button>
    </div>
  </div>`);
  sheet.el.addEventListener('click', async (ev) => {
    const action = ev.target.closest('[data-action]')?.dataset.action;
    if (action === 'close') sheet.close();
    if (action !== 'reset-confirm' || busy) return;
    busy = true;
    try {
      await ctx.store.resetDemo();
      sheet.close();
      ctx.navigate('#/login');
    } catch (err) {
      toast(err.message || 'Could not reset the demo data.');
    } finally { busy = false; }
  });
}

async function render(ctx) {
  const [periods, board, users] = await Promise.all([ctx.store.listPeriods(), ctx.store.listBoard(ctx.today), ctx.store.listUsers()]);
  const user = ctx.session;
  const myCode = codeOn(periods, user.rosterName, ctx.today);
  const todoCtx = {
    actor: user, userId: user.id, myCode, today: ctx.today, date: ctx.today,
    usersById: Object.fromEntries(users.map(u => [u.id, u])),
  };
  const todo = { items: myTodo(board.items, todoCtx), ctx: todoCtx };
  latestTodo = todo;
  const projects = await ctx.store.listProjects(user.id);
  return renderAccount({ user, shift: todayShiftText(periods, user.rosterName, ctx.today), todo, projects, theme: getTheme() });
}

function handlers(ctx) {
  return {
    click: {
      ...projectHandlers(ctx, { ownerId: ctx.session.id }),
      'set-theme': (el) => { setTheme(el.dataset.theme); ctx.refresh(); },
      async logout() { await ctx.store.logout(); ctx.navigate('#/login'); },
      // Ticking from the to-do works like the Board: the Done line still appears in reports.
      tick: el => todoShield.run(async () => {
        const occId = el.dataset.occ;
        try {
          await ctx.store.tick(occId);
          toast('Done', { actionLabel: 'Undo', onAction: () => ctx.store.untick(occId).catch(err => toast(err.message)) });
        } catch (err) { toast(err.message || 'Something went wrong'); }
      }),
      'task-open': (el) => {
        const found = latestTodo.items.find(i => i.occ.id === el.dataset.occ);
        if (!found) return;
        taskSheet(found.task, found.occ, latestTodo.ctx, task => ctx.store.deleteTask(task.id).catch(err => toast(err.message || 'Something went wrong')));
      },
      'demo-reset': () => confirmReset(ctx),
    },
    submit: {
      'profile-save': (form, ev) => {
        ev.preventDefault();
        return guarded(form, async () => {
          const err = form.querySelector('[data-role="profile-error"]');
          err.textContent = '';
          try {
            await ctx.store.updateProfile({ displayName: form.elements.displayName.value, phone: form.elements.phone.value });
            toast('Profile saved');
          } catch (e) { err.textContent = e.message || 'Could not save the profile.'; }
        });
      },
      'password-save': (form, ev) => {
        ev.preventDefault();
        return guarded(form, async () => {
          const err = form.querySelector('[data-role="password-error"]');
          const { current, next, confirm } = form.elements;
          err.textContent = '';
          if (next.value !== confirm.value) { err.textContent = "The new passwords don't match."; return; }
          if (next.value.length < 4) { err.textContent = 'Use at least 4 characters.'; return; }
          try {
            await ctx.store.changePassword(current.value, next.value);
            form.reset();
            document.activeElement?.blur?.();
            toast('Password changed');
          } catch (e) { err.textContent = e.message || 'Could not change the password.'; }
        });
      },
    },
  };
}

export const accountView = { title: 'Account', tab: null, render, handlers };
