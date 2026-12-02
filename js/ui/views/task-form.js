// Add task: name, note, assignee (person or shifts), repeat, start date and priority.
import { html, mount, delegate } from '../dom.js';
import { openSheet, toast } from '../sheet.js';
import { WORK_CODE_ORDER } from '../../core/shifts.js';
import { priorityHelp } from '../../core/tasks.js';
import { weekdayOf } from '../../core/dates.js';

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const REPEATS = [['none', 'None'], ['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly']];
const DATES = Array.from({ length: 31 }, (_, i) => i + 1);

const pressed = on => (on ? 'true' : 'false');

// vm: { draft, users, error? }. Missing draft fields fall back to defaults.
export function renderTaskForm({ draft, users, error = '', busy = false }) {
  const d = draft || {};
  const assignType = d.assignType === 'shifts' ? 'shifts' : 'person';
  const repeat = d.repeat || 'none';
  const priority = d.priority ?? 2;
  const codes = d.shiftCodes || [];
  const active = users.filter(u => u.active !== false);
  return html`
    <form class="sheet-body" data-action="save" novalidate>
      <h2>Add task</h2>
      <div class="field"><label for="task-title">Task</label><input id="task-title" name="title" value="${d.title ?? ''}" autocomplete="off" autofocus></div>
      <div class="field"><label for="task-note">Note (optional)</label><textarea id="task-note" name="note" rows="3">${d.note ?? ''}</textarea></div>
      <fieldset class="field"><legend>Assign to</legend>
        <div class="seg">
          <button type="button" class="seg-btn" data-action="assign-type" data-value="person" aria-pressed="${pressed(assignType === 'person')}">Person</button>
          <button type="button" class="seg-btn" data-action="assign-type" data-value="shifts" aria-pressed="${pressed(assignType === 'shifts')}">Shift</button>
        </div>
        ${assignType === 'person'
          ? html`<select name="assigneeUser" aria-label="Person"><option value="">Pick a person…</option>${active.map(u => html`<option value="${u.id}"${u.id === d.assigneeUser ? html` selected` : ''}>${u.displayName}</option>`)}</select>`
          : html`<div class="chips">${WORK_CODE_ORDER.map(c => html`<button type="button" class="chip-toggle" data-action="shift-toggle" data-value="${c}" aria-pressed="${pressed(codes.includes(c))}">${c}</button>`)}</div>`}
      </fieldset>
      <fieldset class="field"><legend>Repeat</legend>
        <div class="seg">${REPEATS.map(([v, label]) => html`<button type="button" class="seg-btn" data-action="repeat" data-value="${v}" aria-pressed="${pressed(repeat === v)}">${label}</button>`)}</div>
        ${repeat === 'weekly' ? html`<label class="inline">Weekly on <select name="repeatDay">${WEEKDAYS.map((n, i) => html`<option value="${i}"${i === d.repeatDay ? html` selected` : ''}>${n}</option>`)}</select></label>` : ''}
        ${repeat === 'monthly' ? html`<label class="inline">Monthly on day <select name="repeatDay">${DATES.map(n => html`<option value="${n}"${n === d.repeatDay ? html` selected` : ''}>${n}</option>`)}</select></label>` : ''}
      </fieldset>
      <div class="field"><label for="task-start">Start date</label><input id="task-start" type="date" name="startDate" value="${d.startDate ?? ''}"></div>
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

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const isIsoDate = v => typeof v === 'string' && ISO_DATE.test(v)
  && (d => !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v)(new Date(`${v}T00:00:00Z`));

// First failure wins. An absent startDate is allowed (the store fills in today); '' or garbage is not. On success returns the input for store.createTask.
export function validateTaskDraft(draft) {
  const title = String(draft.title ?? '').trim();
  if (!title) return { ok: false, error: 'Give the task a name.' };
  if (draft.startDate != null && !isIsoDate(draft.startDate)) return { ok: false, error: 'Pick a start date.' };
  const shifts = draft.assignType === 'shifts';
  if (!shifts && !draft.assigneeUser) return { ok: false, error: 'Pick a person.' };
  if (shifts && !(draft.shiftCodes || []).length) return { ok: false, error: 'Pick at least one shift.' };
  const repeat = draft.repeat || 'none';
  const input = {
    title,
    note: String(draft.note ?? '').trim(),
    assignType: shifts ? 'shifts' : 'person',
    ...(shifts ? { shiftCodes: [...draft.shiftCodes] } : { assigneeUser: draft.assigneeUser }),
    repeat,
    ...(repeat === 'weekly' || repeat === 'monthly' ? { repeatDay: Number(draft.repeatDay) } : {}),
    startDate: draft.startDate,
    priority: draft.priority ?? 2,
  };
  return { ok: true, input };
}

// Returns a save function that ignores calls while a save is pending, so a double tap posts once.
// Resolves to { ok: true }, { ok: false, error }, or null when ignored.
export function createTaskSaver(store, getDraft, onBusy = () => {}) {
  let busy = false;
  return async () => {
    if (busy) return null;
    const r = validateTaskDraft(getDraft());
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

export async function openTaskForm(ctx) {
  const users = await ctx.store.listUsers();
  const draft = { title: '', note: '', assignType: 'person', assigneeUser: '', shiftCodes: [], repeat: 'none', startDate: ctx.today, priority: 2 };
  let error = '';
  let busy = false;
  const sheet = openSheet(html`<div data-role="body"></div>`);
  const body = sheet.el.querySelector('[data-role="body"]');

  function paint() {
    const { action, value } = document.activeElement?.dataset ?? {};
    mount(body, renderTaskForm({ draft, users, error, busy }));
    if (action) body.querySelector(`[data-action="${action}"]${value !== undefined ? `[data-value="${value}"]` : ''}`)?.focus();
  }
  paint();

  sheet.el.addEventListener('input', (ev) => {
    const { name, value } = ev.target;
    if (['title', 'note', 'startDate', 'assigneeUser'].includes(name)) draft[name] = value;
    if (name === 'repeatDay') draft.repeatDay = Number(value);
  });
  delegate(sheet.el, 'click', {
    close: () => sheet.close(),
    'assign-type': (el) => { draft.assignType = el.dataset.value; paint(); },
    'shift-toggle': (el) => {
      const c = el.dataset.value;
      draft.shiftCodes = draft.shiftCodes.includes(c) ? draft.shiftCodes.filter(x => x !== c) : [...draft.shiftCodes, c];
      paint();
    },
    repeat: (el) => {
      draft.repeat = el.dataset.value;
      if (draft.repeat === 'weekly') draft.repeatDay = weekdayOf(ctx.today);
      if (draft.repeat === 'monthly') draft.repeatDay = Number(ctx.today.slice(8, 10));
      paint();
    },
    priority: (el) => { draft.priority = Number(el.dataset.value); paint(); },
  });
  const save = createTaskSaver(ctx.store, () => draft, (b) => { busy = b; if (b) { error = ''; paint(); } });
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
