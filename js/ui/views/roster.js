// Roster: Day timeline and Month grid, each topped by its "Updated … by …" lines.
import { html } from '../dom.js';
import { softCodeStyle } from '../code-pill.js';
import { getTheme } from '../theme.js';
import { icon } from '../icons.js';
import { renderDayTimeline, dayTimelineVm } from './day-timeline.js';
import { winningPeriod, monthGrid } from '../../core/roster-merge.js';
import { isLeave } from '../../core/shifts.js';
import { can } from '../../core/permissions.js';
import { openRequestSheet } from './request-sheet.js';
import { createTapShield } from '../tap-shield.js';
import { addDays, fmtClubStamp, fmtDay, weekdayOf } from '../../core/dates.js';

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const pad = n => String(n).padStart(2, '0');

// "Updated Sat 28 Nov, 14:05 by BINH", in the club's wall clock.
export function updatedLine({ uploadedAt, uploadedBy }) {
  return `Updated ${fmtClubStamp(uploadedAt)} by ${uploadedBy}`;
}

const dayHref = (iso, today) => (iso === today ? '#/roster/day' : `#/roster/day/${iso}`);

// requestsCount: pending requests for managers; null hides the link (members never see it).
function renderSeg(active, monthHref, requestsCount = null) {
  return html`
    <div class="roster-bar">
      <nav class="seg roster-seg" aria-label="Roster view">
        <a class="seg-btn" href="#/roster/day"${active === 'day' ? html` aria-current="page"` : ''}>Day</a>
        <a class="seg-btn" href="${monthHref}"${active === 'month' ? html` aria-current="page"` : ''}>Month</a>
      </nav>
      ${requestsCount === null || requestsCount === undefined ? '' : html`<a class="btn btn-small roster-requests" href="#/requests">Requests (${requestsCount})</a>`}
    </div>`;
}

// ---- Day ---------------------------------------------------------------------
export function rosterDayVm(periods, users, { date, today, nowOffset, me }) {
  const win = winningPeriod(periods, date);
  const strip = Array.from({ length: 7 }, (_, i) => {
    const iso = addDays(date, i - 3);
    const [wd, num] = fmtDay(iso).split(' ');
    return { iso, wd, num, isToday: iso === today, selected: iso === date };
  });
  // Bar states are relative to now only on today: every bar is past (1440) before it, upcoming (-1) after it.
  const offset = date === today ? nowOffset : (date < today ? 1440 : -1);
  const timeline = win
    ? { ...dayTimelineVm(periods, users, date, offset, me), date }
    : null;
  if (timeline && date !== today) timeline.nowPct = null;
  return { date, today, strip, timeline, update: win ? updatedLine(win) : null };
}

export function renderRosterDay(vm) {
  return html`
    <div class="roster">
      ${renderSeg('day', `#/roster/month/${vm.date.slice(0, 7)}`, vm.requestsCount)}
      ${vm.update ? html`<p class="muted roster-updated">${vm.update}</p>` : ''}
      <div class="day-strip" role="group" aria-label="Pick a day">
        ${vm.strip.map(d => html`
          <button type="button" class="strip-day${d.selected ? ' is-selected' : ''}${d.isToday ? ' is-today' : ''}" data-action="roster-day" data-date="${d.iso}"${d.selected ? html` aria-current="date"` : ''}>
            <small>${d.wd}</small><b>${d.num}</b>${d.isToday ? html`<i>today</i>` : ''}
          </button>`)}
      </div>
      <section class="card">
        <h2>${fmtDay(vm.date)}</h2>
        ${vm.timeline
          ? renderDayTimeline({ ...vm.timeline, theme: vm.theme ?? 'dark' })
          : html`<p class="muted roster-empty">No roster for this day yet.</p>`}
      </section>
    </div>`;
}

// ---- Month -------------------------------------------------------------------
// A valid 'yyyy-mm' from the route, else the month of today.
export function monthKey(param, today) {
  const m = /^(\d{4})-(\d{2})$/.exec(param ?? '');
  return m && Number(m[2]) >= 1 && Number(m[2]) <= 12 ? param : today.slice(0, 7);
}

const shiftMonth = (year, month, delta) => {
  const i = year * 12 + (month - 1) + delta;
  return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}`;
};

export function rosterMonthVm(periods, users, year, month, { today, me, pendingDates = [] }) {
  const grid = monthGrid(periods, year, month);
  const pending = new Set(pendingDates);
  const rows = grid.rows.map(r => {
    const user = users.find(u => u.rosterName === r.name);
    return { name: r.name, userId: user?.id ?? null, isMe: !!me && me.rosterName === r.name, codes: r.codes };
  });
  return {
    year, month, label: `${MONTH_NAMES[month - 1]} ${year}`, today, dates: grid.dates, rows, pending,
    prev: shiftMonth(year, month, -1), next: shiftMonth(year, month, 1),
    updates: grid.updates.map(updatedLine),
  };
}

function renderCell(row, code, date, vm) {
  const classes = ['c'];
  if (code && isLeave(code)) classes.push('leave');
  if (date === vm.today) classes.push('today');
  const pending = row.isMe && vm.pending.has(date);
  if (pending) classes.push('pending');
  if (row.isMe) classes.push('mine');
  // A cell with a code wears its Excel colour. class stays the last attribute so a cell reads class="…">CODE<.
  const style = code ? html` style="${softCodeStyle(code, 0.8, vm.theme ?? 'dark')}"` : '';
  return row.isMe
    ? html`<td data-action="request-open" data-date="${date}" role="button" tabindex="0"${pending ? html` title="Request pending"` : ''}${style} class="${classes.join(' ')}">${code ?? ''}</td>`
    : html`<td${style} class="${classes.join(' ')}">${code ?? ''}</td>`;
}

export function renderRosterMonth(vm) {
  const hasData = vm.rows.length > 0;
  const currentMonth = `${vm.year}-${pad(vm.month)}`;
  const todayMonth = vm.today.slice(0, 7);
  return html`
    <div class="roster">
      ${renderSeg('month', `#/roster/month/${currentMonth}`, vm.requestsCount)}
      ${hasData ? html`<div class="roster-updates">${vm.updates.map(u => html`<p class="muted roster-updated">${u}</p>`)}</div>` : ''}
      <div class="month-nav">
        <button type="button" class="btn btn-small" data-action="month-go" data-month="${vm.prev}">${icon('chevronLeft', 15)} Prev</button>
        <h2>${vm.label}</h2>
        <div class="month-nav-right">
          ${currentMonth !== todayMonth ? html`<button type="button" class="btn btn-small" data-action="month-go" data-month="${todayMonth}">Today</button>` : ''}
          <button type="button" class="btn btn-small" data-action="month-go" data-month="${vm.next}">Next ${icon('chevronRight', 15)}</button>
        </div>
      </div>
      ${hasData ? html`
        <div class="month-scroll">
          <table class="month-grid">
            <thead><tr>
              <th class="nm sticky" scope="col">Name</th>
              ${vm.dates.map(d => html`<th scope="col" class="dt${d === vm.today ? ' today' : ''}"><small>${WEEKDAYS[weekdayOf(d)]}</small>${Number(d.slice(8))}</th>`)}
            </tr></thead>
            <tbody>
              ${vm.rows.map(r => html`<tr${r.isMe ? html` class="mine"` : ''}>
                <th class="nm sticky" scope="row">${r.userId ? html`<a href="#/person/${r.userId}">${r.name}</a>` : r.name}</th>
                ${vm.dates.map((d, i) => renderCell(r, r.codes[i], d, vm))}
              </tr>`)}
            </tbody>
          </table>
        </div>`
        : html`<p class="muted roster-empty">No roster for this month yet.</p>`}
    </div>`;
}

// ---- Browser wiring ------------------------------------------------------------
// Month scroll memory (R14): centre on today only on the first paint of a month route;
// later repaints (tick, store change, visibility) keep the user's scrollLeft.
const scrollState = { routeKey: null, scrollLeft: 0 };
let pendingScroll = { first: true, key: null };

async function loadRoster(ctx) {
  const { store, session } = ctx;
  const [periods, users, pending] = await Promise.all([
    store.listPeriods(), store.listUsers(), store.listRequests({ status: 'pending' }),
  ]);
  const pendingDates = pending.filter(r => r.requester === session.id).flatMap(r => r.days.map(d => d.date));
  const requestsCount = can(session, 'requests.viewAll') ? pending.length : null;
  return { periods, users, pendingDates, requestsCount };
}

async function renderDayView(ctx, params) {
  const { periods, users, requestsCount } = await loadRoster(ctx);
  const date = params?.iso && ISO.test(params.iso) ? params.iso : ctx.today;
  return renderRosterDay({ ...rosterDayVm(periods, users, { date, today: ctx.today, nowOffset: ctx.nowOffset, me: ctx.session }), requestsCount, theme: getTheme() });
}

async function renderMonthView(ctx, params) {
  const { periods, users, pendingDates, requestsCount } = await loadRoster(ctx);
  const key = monthKey(params?.month, ctx.today);
  // The container is replaced on every repaint, so read its scroll position before it goes.
  const existing = typeof document === 'undefined' ? null : document.querySelector('.month-scroll');
  pendingScroll = { key, first: !existing || scrollState.routeKey !== key };
  if (!pendingScroll.first) scrollState.scrollLeft = existing.scrollLeft;
  const [year, month] = key.split('-').map(Number);
  return renderRosterMonth({ ...rosterMonthVm(periods, users, year, month, { today: ctx.today, me: ctx.session, pendingDates }), requestsCount, theme: getTheme() });
}

function afterMonthMount() {
  const box = document.querySelector('.month-scroll');
  const { key, first } = pendingScroll;
  scrollState.routeKey = key;
  if (!box) return;
  if (first) {
    box.querySelector('th.today')?.scrollIntoView({ inline: 'center', block: 'nearest' });
    scrollState.scrollLeft = box.scrollLeft;
  } else {
    box.scrollLeft = scrollState.scrollLeft;
  }
}

// One request sheet at a time: while one is opening or open a second tap is ignored, and so is a
// tap that lands on the grid just after it closes. Handlers are rebuilt on every paint.
const requestShield = createTapShield();

function rosterHandlers(ctx) {
  const openRequest = el => requestShield.run(() => new Promise((resolve, reject) => {
    openRequestSheet(ctx, el.dataset.date, { onClose: resolve }).catch(reject);
  }));
  return {
    click: {
      'roster-day': el => ctx.navigate(dayHref(el.dataset.date, ctx.today)),
      'month-go': el => ctx.navigate(`#/roster/month/${el.dataset.month}`),
      'request-open': openRequest,
    },
    // Own cells and the own bar are role="button": Enter and Space open the sheet too.
    keydown: {
      'request-open': (el, ev) => {
        if (ev.key !== 'Enter' && ev.key !== ' ') return;
        ev.preventDefault();
        openRequest(el);
      },
    },
  };
}

export const rosterDayView = { title: 'Roster', tab: 'roster', render: renderDayView, handlers: rosterHandlers };
export const rosterMonthView = { title: 'Roster', tab: 'roster', render: renderMonthView, handlers: rosterHandlers, afterMount: afterMonthMount };
