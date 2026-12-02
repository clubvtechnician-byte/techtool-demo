// Day timeline: one bar per working person across the 06:00 -> 06:00 duty day.
// Used by the Board (wide layout) and Roster Day.
import { html } from '../dom.js';
import { dayRoster, shiftCodesOn } from '../../core/roster-merge.js';
import { findShift, isLeave, barGeometry, shiftState, dutyWindow, fmtRange } from '../../core/shifts.js';

const DAY = 1440;
const AXIS = ['06', '12', '18', '00', '06'];

// Rows for people on a working shift, sorted by start; everyone else goes to offPeople.
export function dayTimelineVm(periods, users, today, nowOffset, me) {
  const codes = shiftCodesOn(periods, today);
  const rows = [];
  const offPeople = [];
  for (const { name, code } of dayRoster(periods, today)) {
    const sc = code && !isLeave(code) ? findShift(codes, code) : null;
    if (!sc) { offPeople.push(name); continue; }
    const user = users.find(u => u.rosterName === name);
    rows.push({
      name, userId: user?.id ?? null, code, sc,
      state: shiftState(sc, nowOffset),
      isMe: !!me && me.rosterName === name,
    });
  }
  rows.sort((a, b) => dutyWindow(a.sc).from - dutyWindow(b.sc).from || a.name.localeCompare(b.name));
  return { rows, offPeople, nowPct: Math.round((nowOffset / DAY) * 10000) / 100 };
}

const BAR_STATE = { past: 'is-past', now: 'is-now', next: 'is-next' };

// date (optional): makes my own bar tappable (data-action="request-open").
export function renderDayTimeline({ rows, offPeople, nowPct, date = null }) {
  return html`
    <div class="timeline">
      <div class="tl-axis" aria-hidden="true"><span></span><div>${AXIS.map((h, i) => html`<i style="left:${i * 25}%">${h}</i>`)}</div></div>
      ${rows.length === 0 ? html`<p class="muted tl-empty">Nobody on shift today</p>` : ''}
      ${rows.map(r => {
        const { leftPct, widthPct } = barGeometry(r.sc);
        return html`
          <div class="tl-row">
            <span class="tl-name">${r.userId ? html`<a href="#/person/${r.userId}">${r.name}</a>` : r.name}</span>
            <div class="tl-track">
              ${nowPct === null ? '' : html`<i class="tl-now" style="left:${nowPct}%"></i>`}
              <span class="tl-bar ${BAR_STATE[r.state]}${r.isMe ? ' is-me' : ''}" style="left:${leftPct}%;width:${widthPct}%" title="${fmtRange(r.sc)}"${r.isMe && date ? html` data-action="request-open" data-date="${date}" role="button" tabindex="0"` : ''}>${r.code}</span>
            </div>
          </div>`;
      })}
      ${offPeople.length ? html`<p class="tl-off muted">Off: ${offPeople.join(', ')}</p>` : ''}
    </div>`;
}
