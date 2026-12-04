// Add task: name, note, assignee (a person or main shifts), when, and priority.
// "When" has three ways to pick the date: On a day stands alone; Every (weekdays) and
// For a period (from–to) each have a tick box and may be combined.
import { html, raw, mount, delegate } from '../dom.js';
import { codePill, codeStyle } from '../code-pill.js';
import { trailingMention, exactMention, mentionSuggestions } from '../../core/mentions.js';
import { shiftMembers } from '../../core/notify.js';
import { openSheet, toast } from '../sheet.js';
import { priorityHelp, weeklyCount } from '../../core/tasks.js';
import { addDays, diffDays, fmtDay, weekdayOf } from '../../core/dates.js';

// Tasks go to the main shifts; split shifts (A1–A4, C1, C2) follow theirs.
const MAIN_SHIFTS = ['A', 'B', 'C'];
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const CHECK = raw('<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5L19 7"/></svg>');

const pressed = on => (on ? 'true' : 'false');
const dayMonth = iso => fmtDay(iso).split(' ').slice(1).join(' '); // "3 Dec"
const relDay = n => (n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `In ${n} days`);

// A picked @mention applied to the draft: shifts add up; a person replaces them (and the other way round).
export function applyMention(draft, m) {
  if (m.kind === 'shift') {
    const wasPerson = draft.assignType !== 'shifts';
    const codes = wasPerson ? [] : (draft.shiftCodes || []);
    return {
      draft: { ...draft, assignType: 'shifts', shiftCodes: codes.includes(m.code) ? codes : [...codes, m.code] },
      note: wasPerson && draft.assigneeUser ? 'Switched to Shift.' : '',
    };
  }
  const hadShifts = draft.assignType === 'shifts' && (draft.shiftCodes || []).length > 0;
  return { draft: { ...draft, assignType: 'person', assigneeUser: m.id }, note: hadShifts ? 'Switched to Person.' : '' };
}

// The note with the half-typed @word before the caret completed as @A or @ROSTERNAME and a space.
// The mention stays in the note; screens show a person by display name.
export function completeMention(text, caret, pick) {
  const token = pick.kind === 'shift' ? pick.code : pick.rosterName;
  const before = String(text).slice(0, caret).replace(/@[\p{L}\p{M}\p{N}_]*$/u, `@${token} `);
  return before + String(text).slice(caret);
}

// The @ suggestions under the note (draft.suggest), and a line when a pick switched the assignee.
export function renderMentionList(suggest = [], note = '') {
  return html`${suggest.length ? html`<ul class="mention-list" aria-label="Suggestions">${suggest.map(s => html`<li>
      <button type="button" class="mention-pick" data-action="mention-pick" data-kind="${s.kind}" data-value="${s.kind === 'shift' ? s.code : s.id}">${s.kind === 'shift'
        ? html`${codePill(s.code)} <span class="muted">Shift ${s.code}</span>`
        : html`<b>${s.rosterName}</b> <span class="muted">${s.displayName ?? ''}</span>`}</button></li>`)}</ul>` : ''}
    ${note ? html`<p class="muted help">${note}</p>` : ''}`;
}

export function defaultWhen(today) {
  return { offset: 0, every: false, range: false, days: [weekdayOf(today)], from: today, to: addDays(today, 6) };
}

const pickedDays = w => DAY_ORDER.filter(d => w.days.includes(d));

// The store input for a When choice, or { error }.
export function whenToInput(w, today) {
  if (!w.every && !w.range) return { repeat: 'none', startDate: addDays(today, w.offset) };
  const days = pickedDays(w);
  if (w.every && days.length === 0) return { error: 'Pick at least one day.' };
  if (w.range && w.to < w.from) return { error: 'The end date must not be before the start date.' };
  if (w.every && w.range && weeklyCount(days, w.from, w.to) === 0) return { error: 'None of the picked days falls in this period.' };
  if (w.every && !w.range) return { repeat: 'weekly', repeatDays: days, startDate: today };
  if (!w.every) return { repeat: 'period', startDate: w.from, endDate: w.to };
  return { repeat: 'weekly', repeatDays: days, startDate: w.from, endDate: w.to };
}

export function whenSummary(w, today) {
  if (!w.every && !w.range) return `One-off, due ${fmtDay(addDays(today, w.offset))} (${relDay(w.offset).toLowerCase()}).`;
  const checked = whenToInput(w, today);
  if (checked.error) return checked.error;
  const days = pickedDays(w);
  const which = days.length === 7 ? 'every day' : `every ${days.map(d => DAY_SHORT[d]).join(', ')}`;
  if (!w.range) return `Repeats ${which}, starting today.`;
  if (!w.every) return `One task, shown from ${fmtDay(w.from)}, due ${fmtDay(w.to)} (${diffDays(w.from, w.to) + 1} days). Tick once when done.`;
  const n = weeklyCount(days, w.from, w.to);
  return `Repeats ${which} from ${fmtDay(w.from)} to ${fmtDay(w.to)}: ${n} time${n === 1 ? '' : 's'}.`;
}

const modeClass = on => (on ? 'is-on' : 'is-off');
const stepRow = (label, offset) => html`
  <div class="when-step-row">
    <button type="button" class="when-step" data-action="when-step" data-step="-1" aria-label="Previous day"${offset === 0 ? html` disabled` : ''}>◀</button>
    ${label}
    <button type="button" class="when-step" data-action="when-step" data-step="1" aria-label="Next day">▶</button>
  </div>`;
// A date label and the date input behind it. Where showPicker exists, the label's handler opens the
// hidden input. Phones without it (iOS before 16.4) cannot open a hidden date input from a button:
// there the input lies, invisible, over its label and takes the tap itself. The box around both has an
// action with no handler, so that tap stops there instead of reaching the mode switch, whose repaint
// would replace the input while its date wheel is open.
function datePicker(action, text, name, value, today, overlay) {
  const button = html`<button type="button" class="when-label" data-action="${action}">${text}</button>`;
  if (!overlay) return { label: button, input: html`<input type="date" class="when-hidden" name="${name}" min="${today}" value="${value}" tabindex="-1" aria-hidden="true">` };
  return { label: html`<span class="when-pick" data-action="when-native">${button}<input type="date" class="when-over" name="${name}" min="${today}" value="${value}"></span>`, input: '' };
}
const tick = (value, on, label) => html`<button type="button" class="when-tick" role="checkbox" aria-checked="${pressed(on)}" aria-label="${label}" data-action="when-tick" data-value="${value}">${CHECK}</button>`;

// Share to Floor and Available request (spec 7.8): a tick box with its words beside it.
const floorCheck = (action, on, label) => html`<button type="button" class="check-row" role="checkbox" aria-checked="${pressed(on)}" data-action="${action}"><span class="check-box" aria-hidden="true">${CHECK}</span><span>${label}</span></button>`;

function renderWhen(w, today, overlay) {
  const date = addDays(today, w.offset);
  const day = datePicker('when-date', dayMonth(date), 'whenDate', date, today, overlay);
  const from = datePicker('when-from', dayMonth(w.from), 'whenFrom', w.from, today, overlay);
  const to = datePicker('when-to', dayMonth(w.to), 'whenTo', w.to, today, overlay);
  return html`
    <fieldset class="field"><legend>When</legend>
      <div class="when">
        <div class="when-mode ${modeClass(!w.every && !w.range)}" data-action="when-mode" data-value="day">
          <div class="when-title">On a day</div>
          ${stepRow(day.label, w.offset)}
          ${stepRow(html`<span class="when-label">${relDay(w.offset)}</span>`, w.offset)}
          ${day.input}
        </div>
        <div class="when-vline" aria-hidden="true"></div>
        <div class="when-right">
          <div class="when-mode ${modeClass(w.every)}" data-action="when-mode" data-value="every">
            <div class="when-title">Every</div>${tick('every', w.every, 'Use Every')}
            <div class="when-days">${DAY_ORDER.map(d => html`<button type="button" class="when-weekday" data-action="when-day" data-value="${d}" aria-pressed="${pressed(w.days.includes(d))}">${DAY_SHORT[d]}</button>`)}</div>
          </div>
          <div class="when-hline" aria-hidden="true"></div>
          <div class="when-mode ${modeClass(w.range)}" data-action="when-mode" data-value="range">
            <div class="when-title">For a period</div>${tick('range', w.range, 'Use For a period')}
            <div class="when-range">
              <span>From</span>${from.label}
              <span>to</span>${to.label}
            </div>
            ${from.input}
            ${to.input}
          </div>
        </div>
      </div>
      <p class="when-summary">${whenSummary(w, today)}</p>
    </fieldset>`;
}

// A shift task tells the people on that shift on its first day; with no roster for that day
// nobody would hear of it, so the form says so (spec 7.3). periods: null when not known.
function nobodyToTell(d, users, today, periods) {
  if (!periods || d.assignType !== 'shifts' || !(d.shiftCodes || []).length) return false;
  const schedule = whenToInput(d.when ?? defaultWhen(today), today);
  if (schedule.error) return false;
  return shiftMembers(periods, users, d.shiftCodes, schedule.startDate).length === 0;
}

// vm: { draft, users, today, periods?, error?, busy? }. Missing draft fields fall back to defaults.
// overlayDates: the browser has no showPicker (see datePicker).
export function renderTaskForm({ draft, users, today, periods = null, error = '', busy = false, overlayDates = false }) {
  const d = draft || {};
  const assignType = d.assignType === 'shifts' ? 'shifts' : 'person';
  const priority = d.priority ?? 1;
  const codes = d.shiftCodes || [];
  const active = users.filter(u => u.active !== false);
  return html`
    <form class="sheet-body" data-action="save" novalidate>
      <h2>Add task</h2>
      <div class="field"><label for="task-title">Task</label><input id="task-title" name="title" value="${d.title ?? ''}" autocomplete="off" autofocus></div>
      <div class="field"><label for="task-note">Note (optional)</label><textarea id="task-note" name="note" rows="3" placeholder="Type @A, @B, @C or @name to assign">${d.note ?? ''}</textarea>
        <div data-role="mentions">${renderMentionList(d.suggest, d.mentionNote)}</div></div>
      <fieldset class="field"><legend>Assign to</legend>
        <div class="seg">
          <button type="button" class="seg-btn" data-action="assign-type" data-value="person" aria-pressed="${pressed(assignType === 'person')}">Person</button>
          <button type="button" class="seg-btn" data-action="assign-type" data-value="shifts" aria-pressed="${pressed(assignType === 'shifts')}">Shift</button>
        </div>
        ${assignType === 'person'
          ? html`<select name="assigneeUser" aria-label="Person"><option value="">Pick a person…</option>${active.map(u => html`<option value="${u.id}"${u.id === d.assigneeUser ? html` selected` : ''}>${u.displayName}</option>`)}</select>`
          : html`<div class="chips">${MAIN_SHIFTS.map(c => html`<button type="button" class="chip-toggle chip-code" data-action="shift-toggle" data-value="${c}" aria-pressed="${pressed(codes.includes(c))}" style="${codeStyle(c)}">${c}</button>`)}</div>`}
        ${nobodyToTell(d, users, today, periods) ? html`<p class="warn-text help" role="status">No roster for that day yet. Nobody will be notified.</p>` : ''}
      </fieldset>
      ${renderWhen(d.when ?? defaultWhen(today), today, overlayDates)}
      <fieldset class="field"><legend>Floor</legend>
        ${floorCheck('share-floor', !!d.shareToFloor, 'Share to Floor')}
        ${d.shareToFloor ? html`${floorCheck('ask-available', !!d.askAvailable, 'Available request')}
          <p class="muted help">Floor ticks Available when this can be done.</p>` : ''}
      </fieldset>
      <fieldset class="field"><legend>Priority</legend>
        <div class="seg">${[1, 2, 3].map(p => html`<button type="button" class="seg-btn" data-action="priority" data-value="${p}" aria-pressed="${pressed(priority === p)}">×${p}</button>`)}</div>
        <p class="muted help">${priorityHelp(priority)}</p>
      </fieldset>
      <p class="form-error" role="alert">${error}</p>
      <div class="sheet-actions">
        <button type="submit" class="btn btn-primary"${busy ? html` disabled` : ''}>${busy ? 'Saving…' : 'Save'}</button>
        <button type="button" class="btn" data-action="close">Cancel</button>
      </div>
    </form>`;
}

// First failure wins. On success returns the input for store.createTask.
export function validateTaskDraft(draft, today) {
  const title = String(draft.title ?? '').trim();
  if (!title) return { ok: false, error: 'Give the task a name.' };
  const shifts = draft.assignType === 'shifts';
  if (!shifts && !draft.assigneeUser) return { ok: false, error: 'Pick a person.' };
  if (shifts && !(draft.shiftCodes || []).length) return { ok: false, error: 'Pick at least one shift.' };
  const schedule = whenToInput(draft.when ?? defaultWhen(today), today);
  if (schedule.error) return { ok: false, error: schedule.error };
  const input = {
    title,
    note: String(draft.note ?? '').trim(),
    assignType: shifts ? 'shifts' : 'person',
    ...(shifts ? { shiftCodes: [...draft.shiftCodes] } : { assigneeUser: draft.assigneeUser }),
    ...schedule,
    priority: draft.priority ?? 1,
    ...(draft.shareToFloor ? { shareToFloor: true, askAvailable: !!draft.askAvailable } : {}),
  };
  return { ok: true, input };
}

// Returns a save function that ignores calls while a save is pending, so a double tap posts once.
// Resolves to { ok: true }, { ok: false, error }, or null when ignored.
export function createTaskSaver(store, getDraft, onBusy = () => {}, today) {
  let busy = false;
  return async () => {
    if (busy) return null;
    const r = validateTaskDraft(getDraft(), today);
    if (!r.ok) return r;
    busy = true;
    onBusy(true);
    try {
      await store.createTask(r.input);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err.message || 'Could not add the task.' };
    } finally {
      busy = false;
      onBusy(false);
    }
  };
}

const openPicker = (root, name) => { try { root.querySelector(`input[name="${name}"]`)?.showPicker(); } catch { /* no picker here */ } };

export async function openTaskForm(ctx) {
  const [users, periods] = await Promise.all([ctx.store.listUsers(), ctx.store.listPeriods()]);
  const today = ctx.today;
  const draft = { title: '', note: '', assignType: 'person', assigneeUser: '', shiftCodes: [], when: defaultWhen(today), priority: 1 };
  const w = draft.when;
  let error = '';
  let busy = false;
  const sheet = openSheet(html`<div data-role="body"></div>`);
  const body = sheet.el.querySelector('[data-role="body"]');
  const overlayDates = typeof HTMLInputElement === 'function' && !('showPicker' in HTMLInputElement.prototype);

  function paint() {
    const { action, value, step } = document.activeElement?.dataset ?? {};
    mount(body, renderTaskForm({ draft, users, today, periods, error, busy, overlayDates }));
    if (action) {
      const extra = value !== undefined ? `[data-value="${value}"]` : step !== undefined ? `[data-step="${step}"]` : '';
      body.querySelector(`[data-action="${action}"]${extra}`)?.focus();
    }
  }
  paint();

  const useDay = () => { w.every = false; w.range = false; };

  // @ in the note assigns the task: an exact @A / @name followed by a space assigns at once;
  // otherwise suggestions follow the word before the caret. The mention stays in the note.
  // Only the list repaints while typing, so the caret stays put.
  const paintMentions = () => {
    const box = body.querySelector('[data-role="mentions"]');
    if (box) mount(box, renderMentionList(draft.suggest, draft.mentionNote));
  };
  const focusNote = (caret) => {
    const area = body.querySelector('#task-note');
    if (area) { area.focus(); area.setSelectionRange(caret, caret); }
  };
  const assignFromMention = (m, note, caret) => {
    const { draft: next, note: switched } = applyMention(draft, m);
    Object.assign(draft, next, { note, suggest: [], mentionNote: switched });
    paint();
    focusNote(caret);
  };
  const onNote = (value, caret) => {
    draft.note = value;
    const before = value.slice(0, caret);
    const typed = /(?:^|\s)@([\p{L}\p{M}\p{N}_]+)\s$/u.exec(before);
    const exact = typed && exactMention(typed[1], users);
    if (exact) { assignFromMention(exact, value, caret); return; }
    const partial = trailingMention(before);
    draft.suggest = partial === null ? [] : mentionSuggestions(partial, users);
    paintMentions();
  };

  sheet.el.addEventListener('input', (ev) => {
    const { name, value } = ev.target;
    if (name === 'note') { onNote(value, ev.target.selectionStart ?? value.length); return; }
    if (['title', 'assigneeUser'].includes(name)) draft[name] = value;
    if (name === 'whenDate' && value) { useDay(); w.offset = Math.max(0, diffDays(today, value)); paint(); }
    if (name === 'whenFrom' && value) { w.range = true; w.from = value; if (w.to < w.from) w.to = w.from; paint(); }
    if (name === 'whenTo' && value) { w.range = true; w.to = value; paint(); }
  });
  delegate(sheet.el, 'click', {
    close: () => sheet.close(),
    'mention-pick': (el) => {
      const pick = (draft.suggest || []).find(s => s.kind === el.dataset.kind && (s.code ?? s.id) === el.dataset.value);
      if (!pick) return;
      // Complete the half-typed "@par" in the note as @A / @LAM; the pick also goes to Assign to.
      const area = body.querySelector('#task-note');
      const caret = area?.selectionStart ?? String(draft.note).length;
      const note = completeMention(draft.note, caret, pick);
      const head = completeMention(String(draft.note).slice(0, caret), caret, pick);
      assignFromMention(pick, note, head.length);
    },
    'assign-type': (el) => { draft.assignType = el.dataset.value; paint(); },
    'shift-toggle': (el) => {
      const c = el.dataset.value;
      draft.shiftCodes = draft.shiftCodes.includes(c) ? draft.shiftCodes.filter(x => x !== c) : [...draft.shiftCodes, c];
      paint();
    },
    // Tapping a faded mode brings it back: On a day alone, or ticks Every / For a period.
    'when-mode': (el) => {
      if (el.dataset.value === 'day') useDay(); else w[el.dataset.value] = true;
      paint();
    },
    'when-step': (el) => { useDay(); w.offset = Math.max(0, w.offset + Number(el.dataset.step)); paint(); },
    'when-date': () => { useDay(); paint(); openPicker(body, 'whenDate'); },
    'when-tick': (el) => { w[el.dataset.value] = !w[el.dataset.value]; paint(); },
    'when-day': (el) => {
      const d = Number(el.dataset.value);
      w.every = true;
      w.days = w.days.includes(d) ? w.days.filter(x => x !== d) : [...w.days, d];
      paint();
    },
    'when-from': () => { w.range = true; paint(); openPicker(body, 'whenFrom'); },
    'when-to': () => { w.range = true; paint(); openPicker(body, 'whenTo'); },
    priority: (el) => { draft.priority = Number(el.dataset.value); paint(); },
    'share-floor': () => {
      draft.shareToFloor = !draft.shareToFloor;
      if (!draft.shareToFloor) draft.askAvailable = false;
      paint();
    },
    'ask-available': () => { draft.askAvailable = !draft.askAvailable; paint(); },
  });
  const save = createTaskSaver(ctx.store, () => draft, (b) => { busy = b; if (b) { error = ''; paint(); } }, today);
  delegate(sheet.el, 'submit', {
    save: async (form, ev) => {
      ev.preventDefault();
      const r = await save();
      if (!r) return;
      if (r.ok) { sheet.close(); toast('Task added'); return; }
      error = r.error;
      paint();
    },
  });
  return sheet;
}
