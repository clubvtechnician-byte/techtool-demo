// Person page: today's status, a Call link, and the next seven days.
import { html } from '../dom.js';
import { codePill } from '../code-pill.js';
import { icon } from '../icons.js';
import { codeOn, shiftCodesOn } from '../../core/roster-merge.js';
import { findShift, isLeave, fmtRange } from '../../core/shifts.js';
import { addDays, fmtDay } from '../../core/dates.js';
import { can } from '../../core/permissions.js';
import { renderProjects, projectHandlers } from './projects.js';

// { code, text }: the code is shown as a coloured pill next to the text.
function statusOn(periods, rosterName, iso) {
  const code = codeOn(periods, rosterName, iso);
  if (!code) return { code: null, text: 'No shift today' };
  if (isLeave(code)) return { code, text: 'Off today' };
  const sc = findShift(shiftCodesOn(periods, iso), code);
  return sc ? { code, text: `On shift, ${fmtRange(sc)}` } : { code: null, text: 'No shift today' };
}

// user may be null when the id is unknown.
export function personVm(periods, user, today) {
  if (!user) return { user: null };
  return {
    user,
    status: statusOn(periods, user.rosterName, today),
    week: Array.from({ length: 7 }, (_, i) => {
      const iso = addDays(today, i + 1);
      return { label: fmtDay(iso), code: codeOn(periods, user.rosterName, iso) };
    }),
  };
}

const BACK = html`<a class="back-link" href="#/roster/day">${icon('chevronLeft', 16)} Roster</a>`;

function initials(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  if (words.length === 1) return Array.from(words[0]).slice(0, 2).join('').toUpperCase();
  return (Array.from(words[0])[0] + Array.from(words[words.length - 1])[0]).toUpperCase();
}

// What the tel: link dials: one leading + (international numbers) and digits, nothing else typed.
function dialString(phone) {
  const text = String(phone || '').trim();
  const digits = text.replace(/\D/g, '');
  return digits && text.startsWith('+') ? `+${digits}` : digits;
}

export function renderPerson(vm) {
  if (!vm.user) {
    return html`<div class="person">${BACK}<section class="card"><p class="muted">Person not found.</p></section></div>`;
  }
  const { user } = vm;
  const dial = dialString(user.phone);
  return html`
    <div class="person">
      ${BACK}
      <section class="card person-hero">
        <div class="person-hero-top">
          <div class="avatar" aria-hidden="true">${initials(user.displayName)}</div>
          <div>
            <h1>${user.displayName}</h1>
            <p class="person-status">${vm.status.code ? codePill(vm.status.code) : ''} ${vm.status.text}</p>
          </div>
        </div>
        ${dial
          ? html`<a class="btn btn-ok btn-big person-call" href="tel:${dial}">${icon('phone', 18)}<span>Call ${user.phone}</span></a>`
          : html`<p class="muted">No phone number yet</p>`}
      </section>
      ${vm.projects ? renderProjects({ title: 'Projects', projects: vm.projects, actor: vm.actor, canCreate: !!vm.canCreate }) : ''}
      <section class="card">
        <h2>Next 7 days</h2>
        <ul class="person-week">
          ${vm.week.map(d => html`<li><span>${d.label}</span>${d.code ? codePill(d.code) : html`<b>—</b>`}</li>`)}
        </ul>
      </section>
    </div>`;
}

// The person this page shows, for the project buttons' handlers.
let shown = null;

async function renderPersonView(ctx, params) {
  const users = await ctx.store.listUsers();
  const user = users.find(u => u.id === params.userId) ?? null;
  shown = user;
  const vm = personVm(await ctx.store.listPeriods(), user, ctx.today);
  if (!user) return renderPerson(vm);
  // Their projects I may see; a manager (or the person themselves) can add one here.
  const projects = await ctx.store.listProjects(user.id);
  const canCreate = can(ctx.session, 'project.create', { ownerId: user.id });
  return renderPerson({ ...vm, projects, actor: ctx.session, canCreate });
}

function handlers(ctx) {
  const forShown = name => (el) => projectHandlers(ctx, { ownerId: shown?.id, forName: shown?.rosterName ?? '' })[name](el);
  return {
    click: Object.fromEntries(['project-new', 'project-edit', 'project-status', 'project-visibility', 'project-delete'].map(n => [n, forShown(n)])),
  };
}

export const personView = { title: 'Person', tab: 'roster', render: renderPersonView, handlers };
