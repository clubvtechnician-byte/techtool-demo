import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sortMachines, renderMaintenance, renderMachineList, renderServiceSheet, renderMachineHistory } from '../../js/ui/views/maintenance.js';

const row = (number, at = null, byName = 'CUONG') => ({ machine: { id: `m-${number}`, number }, last: at ? { at, byName } : null });
const rows = [
  row(5, '2026-11-18T08:00:00Z'), row(33, '2026-11-15T08:00:00Z'), row(12, '2026-11-15T08:00:00Z'),
  row(810), row(809),
];

test('sortMachines puts never-serviced first, then oldest, ties by number', () => {
  assert.deepEqual(sortMachines(rows, '2026-11-20').map(r => r.machine.number), [809, 810, 12, 33, 5]);
});

test('sortMachines does not reorder its input', () => {
  const copy = rows.map(r => r.machine.number);
  sortMachines(rows, '2026-11-20');
  assert.deepEqual(rows.map(r => r.machine.number), copy);
});

test('the list filters by number substring and shows the status line', () => {
  const out = String(renderMaintenance({ rows, query: '80', today: '2026-11-20', canManage: false }));
  assert.match(out, /#809/);
  assert.doesNotMatch(out, /#12\b/);
  assert.doesNotMatch(out, /Add machine/);
  assert.match(out, /Never serviced/);
  assert.match(out, /type="search"[^>]*inputmode="numeric"|inputmode="numeric"[^>]*type="search"/);
  assert.match(String(renderMaintenance({ rows, query: '', today: '2026-11-20', canManage: true })), /Add machine/);
});

test("searching '8' matches #8, #18 and #801 but not #12", () => {
  const r = [row(8), row(18), row(801), row(12)];
  const out = String(renderMachineList({ rows: r, query: '8' }));
  assert.match(out, /#8\b/); assert.match(out, /#18\b/); assert.match(out, /#801\b/);
  assert.doesNotMatch(out, /#12\b/);
  assert.match(String(renderMachineList({ rows: r, query: '99' })), /No machine matches/);
});

test('the service button reads Done', () => {
  const out = String(renderMachineList({ rows: [row(12, '2026-11-19T07:05:00Z')], query: '' }));
  assert.match(out, /data-action="service-open" data-id="[^"]+">Done<\/button>/);
  assert.doesNotMatch(out, />Serviced<\/button>/);
});

test('a serviced row shows the club wall-clock date, time and name', () => {
  // 07:05 UTC is 14:05 in the club (UTC+7).
  const out = String(renderMachineList({ rows: [row(12, '2026-11-19T07:05:00Z', 'CUONG')], query: '' }));
  assert.match(out, /Serviced Thu 19 Nov, 14:05 by CUONG/);
  assert.match(out, /data-action="service-open"/);
  assert.match(out, /data-action="machine-history"/);
  // 18:00 UTC is 01:00 the next day in the club.
  assert.match(String(renderMachineList({ rows: [row(1, '2026-11-19T18:00:00Z')], query: '' })), /Fri 20 Nov, 01:00/);
});

test('the service sheet has a note, the photo picker and a busy state', () => {
  const out = String(renderServiceSheet({ number: 12, note: '<b>x</b>', photos: [{ url: 'blob:1' }], error: '', busy: false }));
  assert.match(out, /Service #12/);
  assert.match(out, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.match(out, /data-action="take-photo"/);
  assert.match(out, /blob:1/);
  assert.match(String(renderServiceSheet({ number: 12, busy: true })), /disabled/);
});

test('the history sheet lists newest first with escaped notes, thumbnails and gated actions', () => {
  const logs = [
    { id: 'l2', at: '2026-11-19T07:05:00Z', byName: 'CUONG', note: '<i>fan</i>\nclean', photos: ['k1'], canUndo: true },
    { id: 'l1', at: '2026-11-18T07:00:00Z', byName: 'AN', note: '', photos: [], canUndo: false },
  ];
  const out = String(renderMachineHistory({ number: 12, logs, photoUrls: { k1: 'blob:k1' }, canManage: false, confirming: false }));
  assert.ok(out.indexOf('CUONG') < out.indexOf('AN'));
  assert.match(out, /&lt;i&gt;fan&lt;\/i&gt;/);
  assert.match(out, /data-action="photo-open"/);
  assert.equal((out.match(/data-action="history-undo"/g) || []).length, 1);
  assert.doesNotMatch(out, /Remove machine/);
  const mgr = String(renderMachineHistory({ number: 12, logs, photoUrls: {}, canManage: true, confirming: false }));
  assert.match(mgr, /data-action="remove-open"/);
  assert.match(String(renderMachineHistory({ number: 12, logs, photoUrls: {}, canManage: true, confirming: true })), /data-action="remove-confirm"/);
  assert.match(String(renderMachineHistory({ number: 12, logs: [], photoUrls: {}, canManage: false, confirming: false })), /No service logged yet/);
});

test('machines to redo come first with their tag', () => {
  const again = { ...row(33, '2026-11-18T08:00:00Z', 'LAM'), again: { logId: 'l', by: 'u-lam', byName: 'LAM', reviewerName: 'BINH', comment: 'Fan still <b>loud</b>' } };
  const sorted = sortMachines([row(809), again, row(5, '2026-11-01T08:00:00Z')], '2026-11-20');
  assert.equal(sorted[0].machine.number, 33);
  const out = String(renderMachineList({ rows: [row(809), again], query: '' }));
  assert.match(out, /class="again-tag">Again · LAM</);
  assert.match(out, /Fan still &lt;b&gt;loud/);
});

test('the recheck filter shows its count and narrows the list', () => {
  const rows2 = [row(12, '2026-11-19T07:05:00Z'), row(13, '2026-11-19T07:05:00Z')];
  const toRecheck = [{ machine: rows2[1].machine, log: { id: 'l13' } }];
  const off = String(renderMaintenance({ rows: rows2, query: '', today: '2026-11-20', canManage: false, toRecheck }));
  assert.match(off, /data-action="recheck-filter" aria-pressed="false">To recheck \(1\)</);
  const on = String(renderMaintenance({ rows: rows2, query: '', today: '2026-11-20', canManage: false, toRecheck, recheckOnly: true }));
  assert.match(on, /#13</);
  assert.doesNotMatch(on, /#12</);
  assert.doesNotMatch(String(renderMaintenance({ rows: rows2, query: '', today: '2026-11-20', canManage: false })), /recheck-filter/);
});

test('history shows review results and the two buttons only when allowed', () => {
  const logs = [
    { id: 'l2', at: '2026-11-19T07:05:00Z', byName: 'LAM', note: '', photos: [], review: null, options: { approve: true, again: true } },
    { id: 'l1', at: '2026-11-18T07:05:00Z', byName: 'DUNG', note: '', photos: [], review: { result: 'approve', byName: 'BINH', comment: 'Clean' }, options: { approve: true, again: false } },
    { id: 'l0', at: '2026-11-10T07:05:00Z', byName: 'AN', note: '', photos: [], review: { result: 'again', byName: 'BINH', comment: 'Dusty' }, options: { approve: false, again: false } },
  ];
  const out = String(renderMachineHistory({ number: 12, logs, photoUrls: {}, canManage: false, confirming: false }));
  assert.match(out, /Approved by BINH: Clean/);
  assert.match(out, /Again by BINH: Dusty/);
  assert.match(out, /data-action="review" data-result="approve" data-log="l2"/);
  assert.match(out, /data-action="review" data-result="again" data-log="l2"/);
  assert.match(out, /data-action="review" data-result="approve" data-log="l1"/);
  assert.doesNotMatch(out, /data-result="again" data-log="l1"/);
  assert.doesNotMatch(out, /data-log="l0"/);
  assert.match(out, /name="review-comment" data-log="l2"/);
});
