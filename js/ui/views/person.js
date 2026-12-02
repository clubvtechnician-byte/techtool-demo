// Person page: today's status, a Call link, and the next seven days.
import { html } from '../dom.js';
import { codeOn, shiftCodesOn } from '../../core/roster-merge.js';
import { findShift, isLeave, fmtRange } from '../../core/shifts.js';
import { addDays, fmtDay } from '../../core/dates.js';

function statusOn(periods, rosterName, iso) {
  const code = codeOn(periods, rosterName, iso);
  if (!code) return 'No shift today';
  if (isLeave(code)) return `Off today (${code})`;
  const sc = findShift(shiftCodesOn(periods, iso), code);
  return sc ? `On shift ${code}, ${fmtRange(sc)}` : 'No shift today';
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

const BACK = html`<a class="back-link" href="#/roster/day">‹ Roster</a>`;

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
      <section class="card">
        <h1>${user.displayName}</h1>
        <p class="person-status">${vm.status}</p>
        ${dial
          ? html`<a class="btn btn-primary btn-big person-call" href="tel:${dial}">Call ${user.phone}</a>`
          : html`<p class="muted">No phone number yet</p>`}
      </section>
      <section class="card">
        <h2>Next 7 days</h2>
        <ul class="person-week">
          ${vm.week.map(d => html`<li><span>${d.label}</span><b>${d.code ?? '—'}</b></li>`)}
        </ul>
      </section>
    </div>`;
}

async function renderPersonView(ctx, params) {
  const users = await ctx.store.listUsers();
  const user = users.find(u => u.id === params.userId) ?? null;
  return renderPerson(personVm(await ctx.store.listPeriods(), user, ctx.today));
}

export const personView = { title: 'Person', tab: 'roster', render: renderPersonView };
