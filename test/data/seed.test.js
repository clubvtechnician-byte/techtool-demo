import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSeed, FAKE_NAMES } from '../../js/data/seed.js';
import { dayRoster } from '../../js/core/roster-merge.js';
import { addDays, dutyNow } from '../../js/core/dates.js';
import { textScale, heatLevel, overdueDays } from '../../js/core/tasks.js';

const TODAY = '2026-11-20';

test('seed holds no real-looking data', () => {
  assert.ok(!JSON.stringify(buildSeed(TODAY)).includes(['192', '168', ''].join('.')));
  assert.deepEqual(buildSeed(TODAY).users.map(u => u.rosterName), FAKE_NAMES);
});

test('seed users: roles, names and phones', () => {
  const users = buildSeed(TODAY).users;
  assert.equal(users.length, 10);
  assert.equal(users.find(u => u.rosterName === 'AN').role, 'admin');
  assert.equal(users.find(u => u.rosterName === 'BINH').role, 'manager');
  assert.equal(users.find(u => u.rosterName === 'KHANH').role, 'supervisor');
  assert.equal(users.find(u => u.rosterName === 'MINH').role, 'asst_supervisor');
  assert.equal(users.filter(u => u.role === 'staff').length, 6);
  const binh = users.find(u => u.username === 'binh');
  assert.equal(binh.displayName, 'Mr Binh');
  assert.equal(binh.password, 'demo');
  assert.equal(binh.phone, '0900 000 002');
});

test('every day in the seed period has the required codes and a day off', () => {
  const { periods } = buildSeed(TODAY);
  for (let n = -30; n <= 30; n++) {
    const codes = dayRoster(periods, addDays(TODAY, n)).map(r => r.code);
    for (const c of ['A', 'A1', 'A3', 'A4', 'B', 'C', 'OFF']) assert.ok(codes.includes(c), `${c} on day ${n}`);
  }
  assert.equal(dayRoster(periods, addDays(TODAY, 31)).length, 0);
  const cuong = dayRoster(periods, TODAY).find(r => r.name === 'CUONG').code;
  assert.notEqual(cuong, 'OFF');
});

test('seed machines and tools', () => {
  const { machines, tools } = buildSeed(TODAY);
  assert.equal(machines.length, 61);
  const nums = machines.map(m => m.number);
  assert.ok(nums.includes(12) && !nums.includes(13) && nums.includes(46) && !nums.includes(47) && nums.includes(810));
  assert.ok(tools.some(t => t.type === 'url' && t.name === 'Club V Audit' && t.target === 'https://clubvtechnician-byte.github.io/rtp-web/'));
  assert.ok(tools.filter(t => t.type === 'path').every(t => t.target.startsWith('\\\\tech-files\\tools\\')));
});

test('seed tasks cover heat 0 to 3 and every assignment kind', () => {
  const { tasks, occs } = buildSeed(TODAY);
  const heats = new Set(occs.map(o => {
    const t = tasks.find(x => x.id === o.taskId);
    return heatLevel(textScale(t.priority, overdueDays(o.dueDate, TODAY)));
  }));
  assert.deepEqual([...heats].sort(), [0, 1, 2, 3]);
  assert.ok(tasks.some(t => t.assignType === 'shifts'));
  assert.ok(tasks.some(t => t.assignType === 'person'));
  assert.ok(tasks.some(t => t.repeat === 'weekly'));
});

test('seed has requests in pending and approved states', () => {
  const { requests } = buildSeed(TODAY);
  assert.ok(requests.some(r => r.status === 'pending'));
  assert.ok(requests.some(r => r.status === 'approved'));
});

// Every timestamp the seed writes.
const stamps = s => [
  ...s.reports.map(r => r.createdAt), ...s.logs.map(l => l.at), ...s.tasks.map(t => t.createdAt),
  ...s.requests.flatMap(r => [r.createdAt, r.decidedAt].filter(Boolean)), ...s.periods.map(p => p.uploadedAt),
];

test('seed times are club wall-clock times early in the duty day', () => {
  const s = buildSeed(TODAY, new Date('2026-11-20T10:00:00Z')); // 17:00 club time
  // 06:10 and 06:50 in Ho Chi Minh City (+07:00) on the duty day.
  assert.equal(s.reports.find(r => r.id === 'r3').createdAt, '2026-11-19T23:10:00.000Z');
  assert.equal(s.reports.find(r => r.id === 'r4').createdAt, '2026-11-19T23:50:00.000Z');
  assert.equal(s.reports.find(r => r.id === 'r1').createdAt, '2026-11-19T00:00:00.000Z');
  for (const r of s.reports) assert.equal(dutyNow(new Date(r.createdAt)).dutyDate, r.dutyDate, r.id);
});

test('seeded items are never after now, even right after the duty day starts', () => {
  for (const now of [new Date('2026-11-19T23:01:00Z'), new Date('2026-11-19T23:40:00Z'), new Date('2026-11-20T10:00:00Z')]) {
    const s = buildSeed(TODAY, now);
    for (const iso of stamps(s)) {
      assert.match(iso, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/);
      assert.ok(iso <= now.toISOString(), `${iso} is after ${now.toISOString()}`);
    }
    for (const r of s.reports.filter(x => x.dutyDate === TODAY)) assert.equal(dutyNow(new Date(r.createdAt)).dutyDate, TODAY, r.id);
  }
});
