// Day timeline: one row per person on the roster that day, across the 06:00 -> 06:00 duty day.
// Working shifts are bars at their hours; a day off (or a code without hours) fills the day.
// Used by the Board (wide layout) and Roster Day.
import { html } from '../dom.js';
import { codeStyle, softCodeStyle } from '../code-pill.js';
import { dayRoster, shiftCodesOn } from '../../core/roster-merge.js';
import { findShift, isLeave, barGeometry, shiftState, dutyWindow, fmtRange } from '../../core/shifts.js';

const DAY = 1440;
const AXIS = ['06', '12', '18', '00', '06'];
// Share of its colour a bar keeps when it is not on shift now (upcoming, past, day off).
const DIM = 0.4;

// rows: shifts sorted by start then name, then days off by name. Blank cells get no row.
export function dayTimelineVm(periods, users, today, nowOffset, me) {
  const codes = shiftCodesOn(periods, today);
  const shifts = [];
  const offs = [];
  for (const { name, code } of dayRoster(periods, today)) {
    if (!code || !String(code).trim()) continue;
    const userId = users.find(u => u.rosterName === name)?.id ?? null;
    const isMe = !!me && me.rosterName === name;
    const sc = isLeave(code) ? null : findShift(codes, code);
    if (sc) {
      shifts.push({ name, userId, code, kind: 'shift', state: shiftState(sc, nowOffset), isMe, ...barGeometry(sc), range: fmtRange(sc), from: dutyWindow(sc).from });
    } else {
      offs.push({ name, userId, code, kind: 'off', state: 'off', isMe, leftPct: 0, widthPct: 100, range: null });
    }
  }
  shifts.sort((a, b) => a.from - b.from || a.name.localeCompare(b.name));
  offs.sort((a, b) => a.name.localeCompare(b.name));
  const rows = [...shifts.map(({ from, ...row }) => row), ...offs];
  return { rows, nowPct: Math.round((nowOffset / DAY) * 10000) / 100 };
}

// date (optional): makes my own bar, shift or day off, tappable (data-action="request-open").
export function renderDayTimeline({ rows, nowPct, date = null, theme = 'dark' }) {
  const hasShifts = rows.some(r => r.kind === 'shift');
  const onNow = nowPct === null ? 0 : rows.filter(r => r.kind === 'shift' && r.state === 'now').length;
  const spotlight = nowPct !== null && hasShifts
    ? html`<div class="tl-spotlight"><span class="tl-spotlight-dot" aria-hidden="true"></span><span>${onNow ? `On shift now: ${onNow}` : 'No active shift now'}</span></div>`
    : '';
  return html`${spotlight}
    <div class="timeline">
      <div class="tl-axis" aria-hidden="true"><span></span><div>${AXIS.map((h, i) => html`<i style="left:${i * 25}%">${h}</i>`)}</div></div>
      ${hasShifts ? '' : html`<p class="muted tl-empty">Nobody on shift today</p>`}
      ${rows.map(r => html`
          <div class="tl-row">
            <span class="tl-name${r.isMe ? ' is-me' : ''}">${r.userId ? html`<a href="#/person/${r.userId}">${r.name}</a>` : r.name}</span>
            <div class="tl-track">
              ${nowPct === null ? '' : html`<i class="tl-now" style="left:${nowPct}%"></i>`}
              <span class="tl-bar is-${r.state}${r.isMe ? ' is-me' : ''}" style="left:${r.leftPct}%;width:${r.widthPct}%;${r.state === 'now' ? codeStyle(r.code) : softCodeStyle(r.code, DIM, theme)}"${r.range ? html` title="${r.range}"` : ''}${r.isMe && date ? html` data-action="request-open" data-date="${date}" role="button" tabindex="0"` : ''}>${r.code}</span>
            </div>
          </div>`)}
    </div>`;
}
