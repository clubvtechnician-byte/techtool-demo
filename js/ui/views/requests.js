// Requests screen (managers): review shift-change and leave requests, then approve or reject.
import { html } from '../dom.js';
import { codePill } from '../code-pill.js';
import { toast } from '../sheet.js';
import { statusText } from './request-sheet.js';
import { can } from '../../core/permissions.js';
import { fmtDay } from '../../core/dates.js';

const FILTERS = [['pending', 'Pending'], ['approved', 'Approved'], ['rejected', 'Rejected'], ['all', 'All']];

const describe = r => (r.kind === 'change'
  ? html`${fmtDay(r.days[0].date)}: ${r.days[0].fromCode ? codePill(r.days[0].fromCode) : '–'} → ${codePill(r.toCode)}`
  : html`${codePill(r.toCode)} · ${r.days.map(d => fmtDay(d.date)).join(', ')}`);

function renderRow(r, usersById, canDecide, busy) {
  const who = usersById?.[r.requester]?.displayName ?? r.requester;
  return html`
    <li class="card req-row account-card">
      <div class="req-head"><b>${who}</b><span class="role-badge">${r.kind === 'change' ? 'Shift change' : 'Day off'}</span></div>
      <p class="req-what">${describe(r)}</p>
      ${r.reason ? html`<p class="req-reason">${r.reason}</p>` : ''}
      <p class="req-status req-${r.status}">${statusText(r, usersById)}</p>
      ${r.status === 'pending' && canDecide ? html`
        <div class="sheet-actions">
          <button type="button" class="btn btn-ok" data-action="decide" data-id="${r.id}" data-decision="approved"${busy ? html` disabled` : ''}>Approve</button>
          <button type="button" class="btn danger" data-action="decide" data-id="${r.id}" data-decision="rejected"${busy ? html` disabled` : ''}>Reject</button>
        </div>` : ''}
    </li>`;
}

// vm: { list, filter, usersById?, canDecide? (default true), busy? }
export function renderRequests({ list, filter, usersById = {}, canDecide = true, busy = false }) {
  const shown = filter === 'all' ? list : list.filter(r => r.status === filter);
  return html`
    <section class="requests roster">
      <div class="roster-bar">
        <h1>Requests</h1>
        <div class="seg" role="group" aria-label="Filter requests">
          ${FILTERS.map(([v, label]) => html`<button type="button" class="seg-btn" data-action="req-filter" data-value="${v}" aria-pressed="${filter === v ? 'true' : 'false'}">${label}</button>`)}
        </div>
      </div>
      ${shown.length === 0
        ? html`<p class="muted">No requests here.</p>`
        : html`<ul class="req-list">${shown.map(r => renderRow(r, usersById, canDecide, busy))}</ul>`}
    </section>`;
}

let filter = 'pending';
let busy = false;

async function renderView(ctx) {
  if (!can(ctx.session, 'requests.viewAll')) {
    return html`<section class="card"><p>You don't have access to this page.</p></section>`;
  }
  const [list, users] = await Promise.all([ctx.store.listRequests(), ctx.store.listUsers()]);
  return renderRequests({
    list, filter, usersById: Object.fromEntries(users.map(u => [u.id, u])),
    canDecide: can(ctx.session, 'requests.decide'), busy,
  });
}

function handlers(ctx) {
  return {
    click: {
      'req-filter': (el) => { filter = el.dataset.value; ctx.refresh(); },
      decide: async (el) => {
        if (busy) return;
        const { id, decision } = el.dataset;
        busy = true;
        try {
          await ctx.store.decideRequest(id, decision);
          toast(decision === 'approved' ? 'Approved' : 'Rejected');
        } catch (err) {
          toast(err.message || 'Could not save');
        } finally {
          busy = false;
          ctx.refresh();
        }
      },
    },
  };
}

export const requestsView = { title: 'Requests', tab: null, render: renderView, handlers };
