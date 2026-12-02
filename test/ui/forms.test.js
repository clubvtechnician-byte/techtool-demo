import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderTaskForm, validateTaskDraft, createTaskSaver } from '../../js/ui/views/task-form.js';
import { renderReportForm } from '../../js/ui/views/report-form.js';
import { renderAddMenu } from '../../js/ui/views/add-menu.js';
import { fitWithin } from '../../js/ui/image.js';

const D = '2026-11-30';
const users = [
  { id: 'u-an', displayName: 'Mr An', active: true },
  { id: 'u-x', displayName: 'Gone <b>', active: false },
];

test('task form defaults to priority x2 with its help line', () => {
  const f = String(renderTaskForm({ draft: {}, users }));
  assert.match(f, /aria-pressed="true"[^>]*>×2</);
  assert.match(f, /If missed, text grows 0\.5× bigger each day, up to 2\.5×\./);
  assert.match(f, /Mr An/);
  assert.doesNotMatch(f, /Gone/);
});

test('task form shows shift chips and escapes typed text', () => {
  const f = String(renderTaskForm({ draft: { title: '<i>x</i>', assignType: 'shifts', shiftCodes: ['A3'] }, users }));
  assert.match(f, /aria-pressed="true"[^>]*>A3</);
  assert.match(f, /aria-pressed="false"[^>]*>A1</);
  assert.doesNotMatch(f, /<i>x/);
});

test('validateTaskDraft reports the first failure', () => {
  assert.deepEqual(validateTaskDraft({ title: ' ', assignType: 'shifts', shiftCodes: ['A'] }), { ok: false, error: 'Give the task a name.' });
  assert.deepEqual(validateTaskDraft({ title: 'X', assignType: 'person' }), { ok: false, error: 'Pick a person.' });
  assert.deepEqual(validateTaskDraft({ title: 'X', assignType: 'shifts', shiftCodes: [] }), { ok: false, error: 'Pick at least one shift.' });
  assert.equal(validateTaskDraft({ title: 'X', assignType: 'shifts', shiftCodes: ['A', 'A3'] }).input.priority, 2);
});

test('validateTaskDraft builds a store-ready input', () => {
  const r = validateTaskDraft({ title: '  Clean  ', note: 'n', assignType: 'person', assigneeUser: 'u-an', repeat: 'weekly', repeatDay: 3, startDate: '2026-11-30', priority: 3 });
  assert.deepEqual(r, { ok: true, input: { title: 'Clean', note: 'n', assignType: 'person', assigneeUser: 'u-an', repeat: 'weekly', repeatDay: 3, startDate: '2026-11-30', priority: 3 } });
  const s = validateTaskDraft({ title: 'S', assignType: 'shifts', shiftCodes: ['A3'], startDate: '2026-11-30' });
  assert.deepEqual(s.input.shiftCodes, ['A3']);
  assert.equal(s.input.repeat, 'none');
});

test('report form has two hidden file inputs, previews and the photo limit', () => {
  const f = String(renderReportForm({ text: 'hi', photos: [{ url: 'blob:1' }, { url: 'blob:2' }] }));
  assert.match(f, /capture="environment"/);
  assert.match(f, /accept="image\/\*" multiple/);
  assert.equal((f.match(/type="file"/g) || []).length, 2);
  assert.equal((f.match(/data-action="photo-remove"/g) || []).length, 2);
  assert.match(String(renderReportForm({ text: '', photos: [], error: 'Up to 4 photos' })), /Up to 4 photos/);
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

test('validateTaskDraft requires a valid ISO start date, checked after the title', () => {
  const base = { title: 'X', assignType: 'shifts', shiftCodes: ['A'] };
  const err = { ok: false, error: 'Pick a start date.' };
  assert.deepEqual(validateTaskDraft({ ...base, startDate: '' }), err);
  assert.equal(validateTaskDraft({ ...base, startDate: null }).ok, true);
  assert.deepEqual(validateTaskDraft({ ...base, startDate: '2026-13-45' }), err);
  assert.deepEqual(validateTaskDraft({ ...base, startDate: '30/11/2026' }), err);
  assert.deepEqual(validateTaskDraft({ title: ' ', startDate: '' }), { ok: false, error: 'Give the task a name.' });
  assert.deepEqual(validateTaskDraft({ title: 'X', assignType: 'person', startDate: '' }), err);
  assert.equal(validateTaskDraft({ ...base, startDate: '2026-11-30' }).ok, true);
  const absent = validateTaskDraft({ ...base });
  assert.equal(absent.ok, true);
  assert.equal(absent.input.startDate, undefined);
});

test('a double submit creates exactly one task', async () => {
  let calls = 0;
  let release;
  const store = { createTask: () => { calls += 1; return new Promise((r) => { release = r; }); } };
  const save = createTaskSaver(store, () => ({ title: 'X', assignType: 'shifts', shiftCodes: ['A3'], startDate: D }));
  const first = save();
  const second = await save();
  release();
  assert.equal(second, null);
  assert.deepEqual(await first, { ok: true });
  assert.equal(calls, 1);
});
