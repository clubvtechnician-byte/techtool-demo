import { addDays, weekdayOf } from '../core/dates.js';
import { DEFAULT_SHIFT_CODES } from '../core/shifts.js';

export const FAKE_NAMES = ['AN', 'BINH', 'CUONG', 'DUNG', 'GIANG', 'KHANH', 'LAM', 'MINH', 'PHUC', 'QUAN'];

// Per-day pattern; the six required codes plus a day-off are always present.
const PATTERN = ['A', 'A1', 'A3', 'A4', 'B', 'C', 'OFF', 'A2', 'C1', 'C2'];

const cap = s => s[0] + s.slice(1).toLowerCase();
// Club wall-clock time (Asia/Ho_Chi_Minh is UTC+7 all year) as a UTC ISO instant.
const at = (date, time = '05:00') => new Date(`${date}T${time}:00+07:00`).toISOString();

const SEED_ROLE = {
  AN: 'admin',
  BINH: 'manager',
  KHANH: 'supervisor',
  MINH: 'asst_supervisor',
};

function seedUsers() {
  return FAKE_NAMES.map((name, i) => ({
    id: `u-${name.toLowerCase()}`,
    username: name.toLowerCase(),
    displayName: `Mr ${cap(name)}`,
    rosterName: name,
    role: SEED_ROLE[name] ?? 'staff',
    phone: `0900 000 0${String(i + 1).padStart(2, '0')}`,
    password: 'demo',
    active: true,
    mustChangePassword: false,
  }));
}

// Day k of the period gives person i the code PATTERN[(i + k) % 10]. Today is
// day 30, so CUONG (index 2) works as A3. `seed: true` makes any uploaded roster
// win over this sample on every date they share.
function seedPeriod(today) {
  const startDate = addDays(today, -30);
  const dates = Array.from({ length: 61 }, (_, i) => addDays(startDate, i));
  const people = FAKE_NAMES.map((name, i) => ({
    name,
    codes: Object.fromEntries(dates.map((iso, k) => [iso, PATTERN[(i + k) % PATTERN.length]])),
  }));
  return {
    id: 'period-seed', seed: true, startDate, endDate: addDays(today, 30), dates, people,
    shiftCodes: DEFAULT_SHIFT_CODES.map(s => ({ ...s })), warnings: [],
    uploadedAt: at(addDays(today, -31)), uploadedBy: 'AN', fileName: 'TECH_demo.xlsx',
  };
}

const MACHINE_NUMBERS = [
  ...Array.from({ length: 12 }, (_, i) => i + 1),
  ...Array.from({ length: 33 }, (_, i) => i + 14),
  ...Array.from({ length: 6 }, (_, i) => i + 55),
  ...Array.from({ length: 10 }, (_, i) => i + 801),
];

const TOOLS = [
  ['Disk cleanup', '\\\\tech-files\\tools\\disk-cleanup\\run.bat',
    '1. Open the shared folder.\n2. Double-click run.bat.\n3. Wait for the window to close.'],
  ['Driver pack', '\\\\tech-files\\tools\\drivers\\latest',
    '1. Open the folder.\n2. Pick the machine model.\n3. Run the installer as administrator.'],
  ['Game updater', '\\\\tech-files\\tools\\game-updater\\update.exe',
    '1. Run update.exe on the machine.\n2. Choose "All games".\n3. Restart when asked.'],
  ['Peripheral firmware', '\\\\tech-files\\tools\\firmware',
    '1. Plug in the device.\n2. Run the matching firmware tool.\n3. Do not unplug until it finishes.'],
  ['Imaging', '\\\\tech-files\\tools\\imaging\\restore.cmd',
    '1. Boot the machine from network.\n2. Run restore.cmd.\n3. Check the machine number after restore.'],
];

// Open occurrences overdue by 0, 1, 1 and 2 days give heat 0, 1, 2, 3 today.
function seedTasks(today) {
  const base = { startDate: addDays(today, -60), createdBy: 'u-binh', createdAt: at(addDays(today, -60)) };
  return [
    { ...base, id: 't1', title: 'Check ticket printer paper', assignType: 'shifts', shiftCodes: ['A', 'A3'], repeat: 'daily', priority: 2, due: today },
    { ...base, id: 't2', title: 'Clean keyboards in zone 2', assignType: 'person', assigneeUser: 'u-cuong', repeat: 'none', priority: 2, due: addDays(today, -1) },
    { ...base, id: 't3', title: 'Replace worn mouse pads', assignType: 'shifts', shiftCodes: ['B'], repeat: 'none', priority: 3, due: addDays(today, -1) },
    { ...base, id: 't4', title: 'Reboot the network switch', assignType: 'person', assigneeUser: 'u-dung', repeat: 'none', priority: 3, due: addDays(today, -2) },
    { ...base, id: 't5', title: 'Weekly UPS battery test', assignType: 'shifts', shiftCodes: ['A4', 'C'], repeat: 'weekly', repeatDay: weekdayOf(today), priority: 1, due: today },
  ];
}

const report = (id, kind, author, authorName, text, dutyDate, createdAt, extra = {}) =>
  ({ id, kind, author, authorName, text, photos: [], dutyDate, createdAt, ...extra });

// now (optional): today's items sit early in the duty day but are never later than now.
export function buildSeed(today, now = null) {
  const nowIso = now ? new Date(now).toISOString() : null;
  const stamp = (date, time) => {
    const t = at(date, time);
    return date === today && nowIso && t > nowIso ? nowIso : t;
  };
  const users = seedUsers();
  const yesterday = addDays(today, -1);
  const seeded = seedTasks(today);
  const tasks = seeded.map(({ due, ...t }) => t);
  const occs = seeded.map(t => ({ id: `o-${t.id}`, taskId: t.id, dueDate: t.due, status: 'open', doneBy: null, doneAt: null }));
  const machines = MACHINE_NUMBERS.map(n => ({ id: `m-${n}`, number: n }));

  const logRows = [
    ['m-1', 'u-cuong', 'CUONG', today, '06:30'], ['m-2', 'u-cuong', 'CUONG', today, '06:45'],
    ['m-5', 'u-dung', 'DUNG', yesterday, '08:10'], ['m-801', 'u-lam', 'LAM', yesterday, '09:00'],
  ];
  const logs = logRows.map(([machineId, by, byName, date, time], i) => ({
    id: `l${i + 1}`, machineId, by, byName, at: stamp(date, time), note: '', photos: [],
  }));
  const serviceReport = (l, dutyDate) => report(`rs-${l.id}`, 'service', l.by, l.byName,
    `${l.byName} serviced machine #${l.machineId.slice(2)}`, dutyDate, l.at, { logId: l.id, machineId: l.machineId });

  // Oldest first: the store lists reports newest first by reversing this order.
  const reports = [
    report('r1', 'note', 'u-dung', 'DUNG', 'Machine 14 fan is noisy, watch it.', yesterday, at(yesterday, '07:00')),
    serviceReport(logs[2], yesterday),
    report('r2', 'note', 'u-lam', 'LAM', 'Restocked headset covers at the counter.', yesterday, at(yesterday, '10:30')),
    serviceReport(logs[3], yesterday),
    report('r3', 'note', 'u-cuong', 'CUONG', 'Zone 3 headsets all tested OK.', today, stamp(today, '06:10')),
    serviceReport(logs[0], today),
    serviceReport(logs[1], today),
    report('r4', 'note', 'u-khanh', 'KHANH', 'Left the spare cables in the top drawer.', today, stamp(today, '06:50')),
  ];

  const tools = [
    ...TOOLS.map(([name, target, instructions], i) => ({ id: `tool${i + 1}`, name, type: 'path', target, instructions, order: i })),
    { id: 'tool-audit', name: 'Club V Audit', type: 'url', target: 'https://clubvtechnician-byte.github.io/rtp-web/', instructions: '', order: TOOLS.length },
  ];

  const period = seedPeriod(today);
  const codeOf = (userId, iso) => period.people.find(p => `u-${p.name.toLowerCase()}` === userId).codes[iso];
  const dayOff = (id, requester, offset, toCode, reason, extra, createdAt) => {
    const date = addDays(today, offset);
    return { id, requester, kind: 'dayoff', days: [{ date, fromCode: codeOf(requester, date) }], toCode, reason, createdAt, ...extra };
  };
  const requests = [
    dayOff('q1', 'u-dung', 5, 'AL', 'Family event.', { status: 'pending' }, at(yesterday, '12:00')),
    dayOff('q2', 'u-giang', 8, 'UP', 'Doctor appointment.',
      { status: 'approved', decidedBy: 'u-binh', decidedAt: at(yesterday, '14:00') }, at(addDays(today, -2), '09:00')),
  ];

  const { id, fileName, startDate, endDate, uploadedAt, uploadedBy } = period;
  return {
    session: null, users, periods: [period],
    uploads: [{ id, fileName, startDate, endDate, uploadedAt, uploadedBy }],
    tasks, occs, reports, machines, logs, tools, requests,
  };
}
