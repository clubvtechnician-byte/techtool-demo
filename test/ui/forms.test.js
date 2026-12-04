import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderTaskForm, validateTaskDraft, createTaskSaver, defaultWhen, whenToInput, whenSummary, applyMention, completeMention } from '../../js/ui/views/task-form.js';
import { renderReportForm } from '../../js/ui/views/report-form.js';
import { renderAddMenu } from '../../js/ui/views/add-menu.js';
import { fitWithin } from '../../js/ui/image.js';

const D = '2026-11-30';
const users = [
  { id: 'u-an', displayName: 'Mr An', active: true },
  { id: 'u-x', displayName: 'Gone <b>', active: false },
];

test('task form defaults to priority x1 with its help line', () => {
  const f = String(renderTaskForm({ draft: {}, users, today: D }));
  assert.match(f, /aria-pressed="true"[^>]*>×1</);
  assert.match(f, /If missed, text grows 0\.25× bigger each day, up to 2\.5×\./);
  assert.match(f, /Mr An/);
  assert.doesNotMatch(f, /Gone/);
});

test('task form shows shift chips and escapes typed text', () => {
  const f = String(renderTaskForm({ draft: { title: '<i>x</i>', assignType: 'shifts', shiftCodes: ['A'] }, users, today: D }));
  // Tasks go to the three main shifts only; split shifts follow their main shift.
  assert.deepEqual([...f.matchAll(/data-action="shift-toggle" data-value="([^"]+)"/g)].map(m => m[1]), ['A', 'B', 'C']);
  assert.match(f, /aria-pressed="false"[^>]*>B</);
  assert.match(f, /class="chip-toggle chip-code"[^>]*aria-pressed="true"[^>]*style="--code-bg:#60497A;--code-ink:#FFFFFF"[^>]*>A</);
  assert.doesNotMatch(f, /<i>x/);
});

const T = '2026-12-03'; // a Thursday
const when = extra => ({ ...defaultWhen(T), ...extra });

test('validateTaskDraft reports the first failure', () => {
  assert.deepEqual(validateTaskDraft({ title: ' ', assignType: 'shifts', shiftCodes: ['A'] }, T), { ok: false, error: 'Give the task a name.' });
  assert.deepEqual(validateTaskDraft({ title: 'X', assignType: 'person' }, T), { ok: false, error: 'Pick a person.' });
  assert.deepEqual(validateTaskDraft({ title: 'X', assignType: 'shifts', shiftCodes: [] }, T), { ok: false, error: 'Pick at least one shift.' });
  assert.equal(validateTaskDraft({ title: 'X', assignType: 'shifts', shiftCodes: ['A'] }, T).input.priority, 1);
  assert.deepEqual(validateTaskDraft({ title: 'X', assignType: 'shifts', shiftCodes: ['A'], when: when({ every: true, days: [] }) }, T),
    { ok: false, error: 'Pick at least one day.' });
});

test('Available request shows only once Share to Floor is ticked', () => {
  const off = String(renderTaskForm({ draft: {}, users, today: D }));
  assert.match(off, /<legend>Floor<\/legend>/);
  assert.match(off, /data-action="share-floor"[^>]*aria-checked="false"|aria-checked="false"[^>]*data-action="share-floor"/);
  assert.match(off, />Share to Floor</);
  assert.doesNotMatch(off, /ask-available|Available request/);
  const on = String(renderTaskForm({ draft: { shareToFloor: true }, users, today: D }));
  assert.match(on, /aria-checked="true"[^>]*data-action="share-floor"|data-action="share-floor"[^>]*aria-checked="true"/);
  assert.match(on, /data-action="ask-available"/);
  assert.match(on, />Available request</);
  assert.match(on, /Floor ticks Available when this can be done\./);
});

test('a shared task\'s draft carries the Floor flags, an unshared one does not', () => {
  const base = { title: 'Move machine 12', assignType: 'person', assigneeUser: 'u-an' };
  const shared = validateTaskDraft({ ...base, shareToFloor: true, askAvailable: true }, T);
  assert.deepEqual([shared.input.shareToFloor, shared.input.askAvailable], [true, true]);
  const onlyShared = validateTaskDraft({ ...base, shareToFloor: true }, T);
  assert.deepEqual([onlyShared.input.shareToFloor, onlyShared.input.askAvailable], [true, false]);
  const plain = validateTaskDraft({ ...base, askAvailable: true }, T);
  assert.equal('shareToFloor' in plain.input, false);
  assert.equal('askAvailable' in plain.input, false);
});

test('validateTaskDraft builds a store-ready input', () => {
  const r = validateTaskDraft({ title: '  Clean  ', note: 'n', assignType: 'person', assigneeUser: 'u-an', when: when({ every: true, days: [3] }), priority: 3 }, T);
  assert.deepEqual(r, { ok: true, input: { title: 'Clean', note: 'n', assignType: 'person', assigneeUser: 'u-an', repeat: 'weekly', repeatDays: [3], startDate: T, priority: 3 } });
  const s = validateTaskDraft({ title: 'S', assignType: 'shifts', shiftCodes: ['A'] }, T);
  assert.deepEqual(s.input.shiftCodes, ['A']);
  assert.equal(s.input.repeat, 'none');
  assert.equal(s.input.startDate, T);
});

test('task form opens on today with three ways to pick the date', () => {
  const f = String(renderTaskForm({ draft: {}, users, today: T }));
  assert.match(f, />3 Dec</);
  assert.match(f, />Today</);
  assert.match(f, /data-action="when-step" data-step="-1"[^>]*disabled/);
  assert.equal((f.match(/data-action="when-day"/g) || []).length, 7);
  assert.equal((f.match(/data-action="when-tick"/g) || []).length, 2);
  assert.doesNotMatch(f, /name="startDate"|data-action="repeat"/);
  assert.match(f, /One-off, due Thu 3 Dec \(today\)\./);
});

test('whenToInput maps each mode', () => {
  assert.deepEqual(whenToInput(when({ offset: 2 }), T), { repeat: 'none', startDate: '2026-12-05' });
  assert.deepEqual(whenToInput(when({ every: true, days: [1, 4] }), T), { repeat: 'weekly', repeatDays: [1, 4], startDate: T });
  assert.deepEqual(whenToInput(when({ range: true, from: T, to: '2026-12-09' }), T), { repeat: 'period', startDate: T, endDate: '2026-12-09' });
  assert.deepEqual(whenToInput(when({ every: true, range: true, days: [1], from: '2026-12-01', to: '2026-12-30' }), T),
    { repeat: 'weekly', repeatDays: [1], startDate: '2026-12-01', endDate: '2026-12-30' });
});

test('whenToInput rejects impossible choices', () => {
  assert.deepEqual(whenToInput(when({ every: true, days: [] }), T), { error: 'Pick at least one day.' });
  assert.deepEqual(whenToInput(when({ range: true, from: '2026-12-09', to: T }), T), { error: 'The end date must not be before the start date.' });
  assert.deepEqual(whenToInput(when({ every: true, range: true, days: [1], from: '2026-12-08', to: '2026-12-13' }), T),
    { error: 'None of the picked days falls in this period.' });
});

test('whenSummary reads like the prototype', () => {
  assert.equal(whenSummary(when({}), T), 'One-off, due Thu 3 Dec (today).');
  assert.equal(whenSummary(when({ offset: 1 }), T), 'One-off, due Fri 4 Dec (tomorrow).');
  assert.equal(whenSummary(when({ every: true, days: [1, 4] }), T), 'Repeats every Mon, Thu, starting today.');
  assert.equal(whenSummary(when({ every: true, days: [0, 1, 2, 3, 4, 5, 6] }), T), 'Repeats every day, starting today.');
  assert.equal(whenSummary(when({ range: true, from: T, to: '2026-12-09' }), T), 'One task, shown from Thu 3 Dec, due Wed 9 Dec (7 days). Tick once when done.');
  assert.equal(whenSummary(when({ every: true, range: true, days: [1], from: '2026-12-01', to: '2026-12-30' }), T),
    'Repeats every Mon from Tue 1 Dec to Wed 30 Dec: 4 times.');
});

test('report form has two hidden file inputs, previews and the photo limit', () => {
  const f = String(renderReportForm({ text: 'hi', photos: [{ url: 'blob:1' }, { url: 'blob:2' }] }));
  assert.match(f, /capture="environment"/);
  assert.match(f, /accept="image\/\*" multiple/);
  assert.equal((f.match(/type="file"/g) || []).length, 2);
  assert.equal((f.match(/data-action="photo-remove"/g) || []).length, 2);
  assert.match(String(renderReportForm({ text: '', photos: [], error: 'Up to 4 photos' })), /Up to 4 photos/);
});

test('report form shows @ suggestions under the text', () => {
  const f = String(renderReportForm({ text: 'Fan @l', photos: [], suggest: [{ kind: 'user', id: 'u-lam', rosterName: 'LAM', displayName: 'Mr Lam' }] }));
  assert.match(f, /data-action="mention-pick" data-kind="user" data-value="u-lam"/);
  assert.doesNotMatch(String(renderReportForm({ text: '', photos: [] })), /mention-pick/);
});

test('add menu offers both choices', () => {
  const m = String(renderAddMenu());
  assert.match(m, /Write report/);
  assert.match(m, /Add task/);
});

test('fitWithin scales the long side down and never up', () => {
  assert.deepEqual(fitWithin(4000, 3000, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(fitWithin(3000, 4000, 1600), { width: 1200, height: 1600 });
  assert.deepEqual(fitWithin(800, 600, 1600), { width: 800, height: 600 });
});

test('Add task warns when nobody is on the roster for the shift that day', () => {
  const staff = [{ id: 'u-an', rosterName: 'AN', displayName: 'Mr An', active: true }];
  const draft = { assignType: 'shifts', shiftCodes: ['A'] };
  const warning = /No roster for that day yet\. Nobody will be notified\./;
  assert.match(String(renderTaskForm({ draft, users: staff, today: T, periods: [] })), warning);
  const periods = [{ id: 'p', startDate: T, endDate: T, uploadedAt: 'x', shiftCodes: [], people: [{ name: 'AN', codes: { [T]: 'A3' } }] }];
  assert.doesNotMatch(String(renderTaskForm({ draft, users: staff, today: T, periods })), warning);
  assert.doesNotMatch(String(renderTaskForm({ draft: { assignType: 'person', assigneeUser: 'u-an' }, users: staff, today: T, periods: [] })), warning);
});

test('applyMention adds shifts and switches the kind of assignee', () => {
  const toShift = applyMention({ assignType: 'person', assigneeUser: 'u-an' }, { kind: 'shift', code: 'A' });
  assert.deepEqual([toShift.draft.assignType, toShift.draft.shiftCodes, toShift.note], ['shifts', ['A'], 'Switched to Shift.']);
  const more = applyMention({ assignType: 'shifts', shiftCodes: ['A'] }, { kind: 'shift', code: 'B' });
  assert.deepEqual([more.draft.shiftCodes, more.note], [['A', 'B'], '']);
  const same = applyMention({ assignType: 'shifts', shiftCodes: ['A'] }, { kind: 'shift', code: 'A' });
  assert.deepEqual(same.draft.shiftCodes, ['A']);
  const toPerson = applyMention({ assignType: 'shifts', shiftCodes: ['A'] }, { kind: 'user', id: 'u-an', rosterName: 'AN' });
  assert.deepEqual([toPerson.draft.assignType, toPerson.draft.assigneeUser, toPerson.note], ['person', 'u-an', 'Switched to Person.']);
});

test('@ goes in the note: its suggestion list sits under the note, the task name has none', () => {
  const draft = { note: 'Fix @', suggest: [{ kind: 'shift', code: 'A' }, { kind: 'user', id: 'u-an', rosterName: 'AN', displayName: 'Mr An' }] };
  const f = String(renderTaskForm({ draft, users, today: D }));
  assert.match(f, /data-action="mention-pick" data-kind="shift" data-value="A"/);
  assert.match(f, /data-action="mention-pick" data-kind="user" data-value="u-an"/);
  assert.ok(f.indexOf('id="task-note"') < f.indexOf('mention-pick') && f.indexOf('mention-pick') < f.indexOf('Assign to'));
  assert.match(f, /id="task-note"[^>]*placeholder="Type @A, @B, @C or @name to assign"/);
  assert.doesNotMatch(f, /id="task-title"[^>]*placeholder/);
  assert.doesNotMatch(String(renderTaskForm({ draft: {}, users, today: D })), /mention-pick/);
});

test('picking from the note keeps the mention in the note as the roster name', () => {
  assert.equal(completeMention('Ask @l', 6, { kind: 'user', id: 'u-lam', rosterName: 'LAM' }), 'Ask @LAM ');
  assert.equal(completeMention('@á then', 2, { kind: 'shift', code: 'A' }), '@A  then');
});

test('a task given with @A is a shift task for A', () => {
  const { draft } = applyMention({ title: 'Backup server', assignType: 'person' }, { kind: 'shift', code: 'A' });
  const r = validateTaskDraft(draft, T);
  assert.equal(r.ok, true);
  assert.deepEqual([r.input.assignType, r.input.shiftCodes], ['shifts', ['A']]);
});

test('a double submit creates exactly one task', async () => {
  let calls = 0;
  let release;
  const store = { createTask: () => { calls += 1; return new Promise((r) => { release = r; }); } };
  const save = createTaskSaver(store, () => ({ title: 'X', assignType: 'shifts', shiftCodes: ['A'] }), () => {}, D);
  const first = save();
  const second = await save();
  release();
  assert.equal(second, null);
  assert.deepEqual(await first, { ok: true });
  assert.equal(calls, 1);
});

test('on phones without showPicker the date inputs lie over their labels, so a tap opens the date wheel', () => {
  const f = String(renderTaskForm({ draft: {}, users, today: T, overlayDates: true }));
  const inputs = f.match(/<input type="date"[^>]*>/g) || [];
  assert.equal(inputs.length, 3);
  for (const i of inputs) {
    assert.match(i, /class="when-over"/);
    assert.doesNotMatch(i, /tabindex="-1"|aria-hidden/);
  }
  // Each one shares a box with the label it covers; a tap on it never reaches the mode switch,
  // whose repaint would replace the input while its date wheel is open.
  for (const [action, name] of [['when-date', 'whenDate'], ['when-from', 'whenFrom'], ['when-to', 'whenTo']]) {
    assert.match(f, new RegExp(`<span class="when-pick" data-action="when-native"><button[^>]*data-action="${action}"[^>]*>[^<]*</button><input type="date" class="when-over" name="${name}"`));
  }
});

test('where showPicker exists the date inputs stay hidden and the labels open them', () => {
  const f = String(renderTaskForm({ draft: {}, users, today: T }));
  const inputs = f.match(/<input type="date"[^>]*>/g) || [];
  assert.equal(inputs.length, 3);
  for (const i of inputs) assert.match(i, /class="when-hidden"[^>]*tabindex="-1" aria-hidden="true"/);
});
