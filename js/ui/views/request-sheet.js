// Request sheet: ask to change one day's shift, or for leave over several days.
// The app never edits the roster; the manager fixes the Excel file and uploads it again.
import { html, mount, delegate } from '../dom.js';
import { codePill, codeStyle } from '../code-pill.js';
import { openSheet, toast } from '../sheet.js';
import { WORK_CODE_ORDER, REQUESTABLE_LEAVE } from '../../core/shifts.js';
import { validateRequest, sendLabel } from '../../core/requests.js';
import { codeOn } from '../../core/roster-merge.js';
import { addDays, fmtDay, weekdayOf } from '../../core/dates.js';

const CALENDAR_DAYS = 42;
const WEEKDAY_HEADS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const pressed = on => (on ? 'true' : 'false');

// 42 days starting on the Monday of the duty week that contains `today`.
export function calendarFrom(today) {
  const monday = addDays(today, -((weekdayOf(today) + 6) % 7));
  return Array.from({ length: CALENDAR_DAYS }, (_, i) => addDays(monday, i));
}

export function statusText(req, usersById = {}) {
  const decider = usersById[req.decidedBy]?.displayName ?? 'a manager';
  switch (req.status) {
    case 'pending': return 'Pending';
    case 'approved': return `Approved by ${decider}, update the Excel roster`;
    case 'rejected': return `Rejected by ${decider}`;
    case 'applied': return 'Applied in roster';
    case 'cancelled': return 'Cancelled';
    default: return req.status;
  }
}

// The request a tap on my own `date` shows: the newest one covering it that I did not cancel, so a
// rejection or an "Applied in roster" reaches me too. `myReqs` is newest first.
export function existingRequest(myReqs, date) {
  return myReqs.find(r => r.status !== 'cancelled' && r.days.some(d => d.date === date)) ?? null;
}

// A decided request can be followed by a new one; pending ones are cancelled first.
const CAN_ASK_AGAIN = new Set(['rejected', 'applied']);

function renderExisting(vm) {
  const r = vm.existing;
  const codes = r.kind === 'change' ? `${r.days[0]?.fromCode ?? '–'} → ${r.toCode}` : r.toCode;
  return html`
    <div class="sheet-body">
      <h2>${fmtDay(vm.date)}</h2>
      <p><b>${r.kind === 'change' ? 'Shift change' : 'Day off'}</b>: ${codes}</p>
      <p class="muted">${r.days.map(d => fmtDay(d.date)).join(', ')}</p>
      ${r.reason ? html`<p class="req-reason">${r.reason}</p>` : ''}
      <p class="req-status req-${r.status}">${statusText(r, vm.usersById)}</p>
      <p class="form-error" role="alert">${vm.error ?? ''}</p>
      <div class="sheet-actions">
        ${r.status === 'pending' ? html`<button type="button" class="btn" data-action="cancel-request"${vm.busy ? html` disabled` : ''}>Cancel request</button>` : ''}
        ${CAN_ASK_AGAIN.has(r.status) ? html`<button type="button" class="btn btn-primary" data-action="new-request">New request</button>` : ''}
        <button type="button" class="btn" data-action="close">Close</button>
      </div>
    </div>`;
}

function renderCalendar(vm) {
  const selected = new Set(vm.selectedDays ?? []);
  return html`
    <div class="req-cal" role="group" aria-label="Pick days">
      ${WEEKDAY_HEADS.map(w => html`<small class="req-cal-head" aria-hidden="true">${w}</small>`)}
      ${vm.calendarDays.map((d, i) => html`
        <button type="button" class="req-day" data-action="day-toggle" data-date="${d}" aria-label="${fmtDay(d)}" aria-pressed="${pressed(selected.has(d))}"${vm.today && d < vm.today ? html` disabled` : ''}>${i === 0 || d.endsWith('-01') ? html`<small>${fmtDay(d).split(' ')[2]}</small>` : ''}${Number(d.slice(8))}</button>`)}
    </div>`;
}

// vm: { date, currentCode, tab, selectedCode, selectedDays, calendarDays, today?, existing?, usersById?, reason?, error?, busy? }
export function renderRequestSheet(vm) {
  if (vm.existing) return renderExisting(vm);
  const change = vm.tab !== 'dayoff';
  const days = change ? [vm.date] : (vm.selectedDays ?? []);
  const label = vm.selectedCode
    ? sendLabel({ kind: change ? 'change' : 'dayoff', days, toCode: vm.selectedCode, fromCode: vm.currentCode })
    : 'Send request';
  const codes = change ? WORK_CODE_ORDER : REQUESTABLE_LEAVE;
  return html`
    <form class="sheet-body" data-action="send" novalidate>
      <h2>${fmtDay(vm.date)}${vm.currentCode ? html` <span class="muted">now ${codePill(vm.currentCode)}</span>` : ''}</h2>
      <div class="seg" role="tablist" aria-label="Request type">
        <button type="button" class="seg-btn" role="tab" data-action="tab" data-value="change" aria-selected="${pressed(change)}">Change shift</button>
        <button type="button" class="seg-btn" role="tab" data-action="tab" data-value="dayoff" aria-selected="${pressed(!change)}">Day off</button>
      </div>
      <fieldset class="field"><legend>${change ? 'New shift' : 'Leave type'}</legend>
        <div class="chips">${codes.map(c => html`<button type="button" class="chip-toggle chip-code" data-action="code" data-code="${c}" aria-pressed="${pressed(vm.selectedCode === c)}" style="${codeStyle(c)}"${change && c === vm.currentCode ? html` disabled` : ''}>${c}</button>`)}</div>
      </fieldset>
      ${change ? '' : html`<fieldset class="field"><legend>Days</legend>${renderCalendar(vm)}</fieldset>`}
      <div class="field"><label for="req-reason">Reason (optional)</label><textarea id="req-reason" name="reason" rows="2">${vm.reason ?? ''}</textarea></div>
      <p class="form-error" role="alert">${vm.error ?? ''}</p>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-primary"${vm.busy ? html` disabled` : ''}>${vm.busy ? 'Sending…' : label}</button>
        <button type="button" class="btn" data-action="close">Cancel</button>
      </div>
    </form>`;
}

// Opens the sheet for my own day `date`. onClose runs when the sheet closes.
export async function openRequestSheet(ctx, date, { onClose } = {}) {
  const { store, session: me, today } = ctx;
  const [periods, users, mine] = await Promise.all([store.listPeriods(), store.listUsers(), store.listRequests()]);
  const usersById = Object.fromEntries(users.map(u => [u.id, u]));
  const fromCodeOn = d => codeOn(periods, me.rosterName, d);
  const myReqs = mine.filter(r => r.requester === me.id);
  const calendarDays = calendarFrom(today);
  const base = { date, currentCode: fromCodeOn(date), calendarDays, today, usersById };

  const found = existingRequest(myReqs, date);
  // "New request" after a rejected or applied request swaps the status view for the form.
  let showForm = false;

  const draft = {
    tab: 'change', codeChange: null, codeLeave: 'AL', reason: '',
    selectedDays: calendarDays.includes(date) && date >= today ? [date] : [],
  };
  let error = '';
  let busy = false;
  const sheet = openSheet(html`<div data-role="body"></div>`, { onClose });
  const body = sheet.el.querySelector('[data-role="body"]');

  function paint() {
    const { action, value, code, date: d } = document.activeElement?.dataset ?? {};
    const vm = found && !showForm
      ? { ...base, tab: 'change', existing: found, error, busy }
      : { ...base, tab: draft.tab, selectedCode: draft.tab === 'change' ? draft.codeChange : draft.codeLeave, selectedDays: draft.selectedDays, reason: draft.reason, error, busy };
    mount(body, renderRequestSheet(vm));
    if (!action) return;
    const sel = `[data-action="${action}"]${value !== undefined ? `[data-value="${value}"]` : ''}${code !== undefined ? `[data-code="${code}"]` : ''}${d !== undefined ? `[data-date="${d}"]` : ''}`;
    body.querySelector(sel)?.focus();
  }
  paint();

  // Busy guard (R15): a double tap runs the action once.
  async function guarded(run) {
    if (busy) return;
    busy = true;
    error = '';
    paint();
    try {
      await run();
    } catch (err) {
      error = err.message || 'Something went wrong.';
      busy = false;
      paint();
    }
  }

  sheet.el.addEventListener('input', (ev) => { if (ev.target.name === 'reason') draft.reason = ev.target.value; });
  delegate(sheet.el, 'click', {
    close: () => sheet.close(),
    'new-request': () => {
      showForm = true;
      error = '';
      paint();
      body.querySelector('[data-action="tab"][aria-selected="true"]')?.focus();
    },
    tab: (el) => { draft.tab = el.dataset.value; error = ''; paint(); },
    code: (el) => {
      draft[draft.tab === 'change' ? 'codeChange' : 'codeLeave'] = el.dataset.code;
      error = '';
      paint();
    },
    'day-toggle': (el) => {
      const d = el.dataset.date;
      draft.selectedDays = draft.selectedDays.includes(d) ? draft.selectedDays.filter(x => x !== d) : [...draft.selectedDays, d].sort();
      error = '';
      paint();
    },
    'cancel-request': () => guarded(async () => {
      await store.cancelRequest(found.id);
      sheet.close();
      toast('Request cancelled');
    }),
  });
  delegate(sheet.el, 'submit', {
    send: (form, ev) => {
      ev.preventDefault();
      if (busy) return;
      const change = draft.tab === 'change';
      const input = {
        kind: change ? 'change' : 'dayoff',
        days: change ? [date] : draft.selectedDays,
        toCode: change ? draft.codeChange : draft.codeLeave,
        reason: draft.reason.trim(),
      };
      const pendingDays = new Set(myReqs.filter(r => r.status === 'pending').flatMap(r => r.days.map(x => x.date)));
      const checked = validateRequest(input, { today, fromCodeOn, pendingDays });
      if (!checked.ok) { error = checked.error; paint(); return; }
      guarded(async () => {
        await store.createRequest(input);
        sheet.close();
        toast('Request sent');
      });
    },
  });
  return sheet;
}
