import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDemoStore } from '../../js/data/demo-store.js';
import { safeStorage } from '../../js/data/safe-storage.js';
import { createMemoryBlobDb } from '../../js/data/blob-db.js';
import { createStore } from '../../js/data/store.js';
import { parseRoster } from '../../js/core/roster-parse.js';
import { winningPeriod, codeOn } from '../../js/core/roster-merge.js';

const memStorage = () => {
  const m = new Map();
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) };
};
const novParsed = parseRoster(JSON.parse(readFileSync(new URL('../fixtures/roster-2026-11.json', import.meta.url), 'utf8'))).roster;
const TODAY = '2026-11-20';
const NOW = new Date('2026-11-20T04:20:00Z');

const make = (extra = {}) => createDemoStore({
  storage: safeStorage(memStorage()), blobs: createMemoryBlobDb(), now: () => NOW, ...extra,
});
const as = async (name, store = make()) => { await store.login(name, 'demo'); return store; };

test('double tick is serialized; untick restores the task', async () => {
  const store = await as('cuong');
  const { items } = await store.listBoard(TODAY);
  const occ = items.find(x => x.occ.status === 'open').occ;
  await Promise.all([store.tick(occ.id), store.tick(occ.id)]);
  let board = await store.listBoard(TODAY);
  assert.equal(board.reports.filter(r => r.kind === 'task_done' && r.occId === occ.id).length, 1);
  await store.untick(occ.id);
  board = await store.listBoard(TODAY);
  assert.equal(board.reports.some(r => r.occId === occ.id), false);
  assert.equal(board.items.find(x => x.occ.id === occ.id).occ.status, 'open');
});

test('service log creates a report and undo removes it', async () => {
  const store = await as('cuong');
  const [m] = await store.listMachines();
  const log = await store.logService(m.machine.id, { note: '', photos: [] });
  assert.equal((await store.listBoard(TODAY)).reports[0].text, `CUONG serviced machine #${m.machine.number}`);
  assert.equal((await store.listMachines())[0].last.byName, 'CUONG');
  await store.undoService(log.id);
  assert.equal((await store.listBoard(TODAY)).reports.some(r => r.logId === log.id), false);
});

test('roster upload needs manager and records the uploader', async () => {
  const store = await as('cuong');
  await assert.rejects(store.saveRoster(novParsed, 'x.xlsx'), /Not allowed/);
  await store.login('binh', 'demo');
  await store.saveRoster(novParsed, 'TECH_nov.xlsx');
  const [latest] = await store.listUploads();
  assert.equal(latest.uploadedBy, 'BINH');
  assert.equal(latest.fileName, 'TECH_nov.xlsx');
  const stored = (await store.listPeriods()).find(p => p.startDate === novParsed.startDate);
  assert.deepEqual(Object.keys(stored).sort(),
    ['dates', 'endDate', 'fileName', 'id', 'people', 'shiftCodes', 'startDate', 'uploadedAt', 'uploadedBy', 'warnings']);
});

test('writes without a session are rejected', async () => {
  const store = make();
  await assert.rejects(store.createReport({ text: 'hi', photos: [] }), /Not allowed/);
  await assert.rejects(store.listUsers(), /Not allowed/);
});

test('login, lock and password rules', async () => {
  const store = make();
  await assert.rejects(store.login('cuong', 'nope'), /Wrong username or password\./);
  const me = await store.login('cuong', 'demo');
  assert.equal(me.password, undefined);
  assert.equal((await store.session()).username, 'cuong');
  await assert.rejects(store.changePassword('bad', 'x'), /Current password is wrong\./);
  await store.logout();
  assert.equal(await store.session(), null);
  await store.login('binh', 'demo');
  const cuong = (await store.listUsers()).find(u => u.username === 'cuong');
  await store.setActive(cuong.id, false);
  await store.logout();
  await assert.rejects(store.login('cuong', 'demo'), /This account is locked\./);
});

test('user management and role rules', async () => {
  const store = await as('an');
  const u = await store.createUser({ username: 'Newbie', displayName: 'Mr New', rosterName: 'new', tempPassword: 't1' });
  assert.equal(u.username, 'newbie');
  assert.equal(u.mustChangePassword, true);
  await assert.rejects(store.setRole(u.id, 'admin'), /Not allowed/);
  await store.setRole(u.id, 'manager');
  await store.login('newbie', 't1');
  await store.changePassword('t1', 't2');
  assert.equal((await store.session()).mustChangePassword, false);
  await store.logout();
  await as('cuong', store);
  await assert.rejects(store.createUser({ username: 'x', displayName: 'x', rosterName: 'X', tempPassword: 'y' }), /Not allowed/);
});

test('reports: validation, ownership and photos', async () => {
  const store = await as('cuong');
  await assert.rejects(store.createReport({ text: ' ', photos: [] }), /Write something or add a photo\./);
  await assert.rejects(store.createReport({ text: 'x', photos: Array(5).fill(new Blob(['a'])) }), /Up to 4 photos/);
  const rep = await store.createReport({ text: 'Fixed it', photos: [new Blob(['a'])] });
  assert.match(rep.photos[0], /^photo:/);
  assert.ok(await store.photoUrl(rep.photos[0]));
  assert.equal(await store.photoUrl('photo:missing'), null);
  await store.login('dung', 'demo');
  await assert.rejects(store.updateReport(rep.id, { text: 'hacked' }), /Not allowed/);
  await store.login('binh', 'demo');
  await store.deleteReport(rep.id);
  assert.equal(await store.photoUrl(rep.photos[0]), null);
});

test('tasks: create, materialise and delete', async () => {
  const store = await as('cuong');
  const t = await store.createTask({ title: 'Wipe screens', assignType: 'person', assigneeUser: 'u-cuong' });
  assert.equal(t.priority, 2);
  assert.ok((await store.listBoard(TODAY)).items.some(x => x.task.id === t.id));
  await store.deleteTask(t.id);
  assert.ok(!(await store.listBoard(TODAY)).items.some(x => x.task.id === t.id));
});

test('requests: validate, scope by role, cancel and decide', async () => {
  const store = await as('cuong');
  await assert.rejects(store.createRequest({ kind: 'dayoff', days: [], toCode: 'AL', reason: '' }), /Pick at least one day\./);
  const r = await store.createRequest({ kind: 'dayoff', days: ['2026-11-25'], toCode: 'AL', reason: 'trip' });
  assert.equal(r.days[0].date, '2026-11-25');
  await assert.rejects(store.createRequest({ kind: 'dayoff', days: ['2026-11-25'], toCode: 'OL', reason: '' }), /pending request/);
  assert.ok((await store.listRequests()).every(x => x.requester === 'u-cuong'));
  await assert.rejects(store.decideRequest(r.id, 'approved'), /Not allowed/);
  await store.login('binh', 'demo');
  assert.ok((await store.listRequests({ status: 'pending' })).length >= 2);
  const decided = await store.decideRequest(r.id, 'approved');
  assert.equal(decided.decidedBy, 'u-binh');
  await store.login('cuong', 'demo');
  const r2 = await store.createRequest({ kind: 'dayoff', days: ['2026-11-26'], toCode: 'AL', reason: '' });
  assert.equal((await store.cancelRequest(r2.id)).status, 'cancelled');
});

test('tools: manage and reorder', async () => {
  const store = await as('binh');
  const tools = await store.listTools();
  assert.equal(tools.at(-1).name, 'Club V Audit');
  await store.reorderTools(tools.map(t => t.id).reverse());
  assert.equal((await store.listTools())[0].name, 'Club V Audit');
  await as('cuong', store);
  await assert.rejects(store.deleteTool(tools[0].id), /Not allowed/);
});

test('every write works without crypto.randomUUID (plain http on the LAN)', async () => {
  Object.defineProperty(globalThis.crypto, 'randomUUID', { value: undefined, configurable: true, writable: true });
  try {
    const store = await as('binh');
    const { items } = await store.listBoard(TODAY);
    await store.tick(items[0].occ.id);
    const rep = await store.createReport({ text: 'over http', photos: [new Blob(['a'])] });
    assert.match(rep.photos[0], /^photo:[0-9a-f-]{36}$/);
    const [m] = await store.listMachines();
    await store.logService(m.machine.id, { note: '', photos: [] });
    const task = await store.createTask({ title: 'Daily check', assignType: 'person', assigneeUser: 'u-binh', repeat: 'daily', startDate: '2026-11-18' });
    assert.ok((await store.listBoard(TODAY)).items.some(x => x.task.id === task.id));
    await store.createRequest({ kind: 'dayoff', days: ['2026-11-27'], toCode: 'AL', reason: '' });
    await store.createUser({ username: 'newbie', displayName: 'New', rosterName: 'NEW', tempPassword: 'x' });
    await store.saveRoster(novParsed, 'TECH_nov.xlsx');
    await store.saveTool({ name: 'Wiki', type: 'url', target: 'https://example.com/wiki' });
    await store.addMachine(900);
  } finally {
    delete globalThis.crypto.randomUUID;
  }
  assert.equal(typeof globalThis.crypto.randomUUID, 'function');
});

test('subscribe notifies after writes; resetDemo restores the seed and logs out', async () => {
  const store = await as('binh');
  let calls = 0;
  const off = store.subscribe(() => { calls += 1; });
  await store.createReport({ text: 'ping', photos: [] });
  assert.equal(calls, 1);
  off();
  await store.createReport({ text: 'pong', photos: [] });
  assert.equal(calls, 1);
  await store.resetDemo();
  assert.equal(await store.session(), null);
  await store.login('binh', 'demo');
  assert.ok(!(await store.listBoard(TODAY)).reports.some(r => r.text === 'pong'));
});

test('state persists in storage and survives a new store instance', async () => {
  const storage = safeStorage(memStorage());
  const blobs = createMemoryBlobDb();
  const a = make({ storage, blobs });
  await as('cuong', a);
  await a.createReport({ text: 'persist me', photos: [] });
  const b = make({ storage, blobs });
  assert.equal((await b.session()).username, 'cuong');
  assert.ok((await b.listBoard(TODAY)).reports.some(r => r.text === 'persist me'));
});

test('safeStorage falls back to memory', () => {
  assert.equal(safeStorage({ setItem() { throw new Error('quota'); }, getItem() { return null; } }).persistent, false);
  assert.equal(safeStorage(undefined).persistent, false);
  const s = safeStorage(undefined);
  s.setItem('k', 'v');
  assert.equal(s.getItem('k'), 'v');
  assert.equal(safeStorage(memStorage()).persistent, true);
});

test('createStore works without localStorage or indexedDB', async () => {
  const store = createStore({ store: 'demo' });
  assert.equal(store.info().persistent, false);
  await store.login('cuong', 'demo');
  await store.createReport({ text: 'ok', photos: [new Blob(['a'])] });
  assert.throws(() => createStore({ store: 'nope' }), /Unknown store/);
});

test('a write that fails midway leaves state unchanged', async () => {
  const storage = safeStorage(memStorage());
  const memory = createMemoryBlobDb();
  let puts = 0;
  const blobs = { ...memory, put: (k, b) => (++puts === 2 ? Promise.reject(new Error('disk full')) : memory.put(k, b)) };
  const a = make({ storage, blobs });
  await as('cuong', a);
  const before = (await a.listBoard(TODAY)).reports.length;
  await assert.rejects(a.createReport({ text: 'x', photos: [new Blob(['a']), new Blob(['b'])] }), /disk full/);
  const b = make({ storage, blobs: memory });
  assert.equal((await b.listBoard(TODAY)).reports.length, before);
  await a.createReport({ text: 'still works', photos: [] });
  assert.equal((await b.listBoard(TODAY)).reports.length, before + 1);
});

test('store keeps working when storage starts failing mid-session', async () => {
  const inner = memStorage();
  let broken = false;
  const flaky = {
    getItem: k => inner.getItem(k),
    setItem: (k, v) => { if (broken) throw new Error('quota'); inner.setItem(k, v); },
    removeItem: k => inner.removeItem(k),
  };
  const storage = safeStorage(flaky);
  const store = make({ storage });
  await as('cuong', store);
  broken = true;
  await store.createReport({ text: 'after quota', photos: [] });
  assert.equal(storage.persistent, false);
  assert.equal(store.info().persistent, false);
  assert.ok((await store.listBoard(TODAY)).reports.some(r => r.text === 'after quota'));
  await store.createReport({ text: 'second', photos: [] });
  const texts = (await store.listBoard(TODAY)).reports.map(r => r.text);
  assert.ok(texts.includes('after quota') && texts.includes('second'));
});

test('tick/untick races leave the report and the occurrence consistent', async () => {
  for (const order of ['tickFirst', 'untickFirst']) {
    const store = await as('binh');
    const { items } = await store.listBoard(TODAY);
    const occId = items[0].occ.id;
    if (order === 'untickFirst') await store.tick(occId);
    await Promise.all(order === 'tickFirst'
      ? [store.tick(occId), store.untick(occId)]
      : [store.untick(occId), store.tick(occId)]);
    const board = await store.listBoard(TODAY);
    const doneReports = board.reports.filter(r => r.kind === 'task_done' && r.occId === occId).length;
    const stillOpen = board.items.some(x => x.occ.id === occId);
    assert.equal(doneReports, stillOpen ? 0 : 1, order);
  }
});

test('saveTool rejects unsafe links, empty names and empty paths', async () => {
  const store = await as('binh');
  const before = (await store.listTools()).length;
  const linkMsg = /Enter a link starting with http:\/\/ or https:\/\//;
  await assert.rejects(store.saveTool({ name: 'X', type: 'url', target: 'javascript:alert(1)', instructions: '' }), linkMsg);
  await assert.rejects(store.saveTool({ name: 'X', type: 'url', target: 'data:text/html,hi', instructions: '' }), linkMsg);
  await assert.rejects(store.saveTool({ name: 'X', type: 'url', target: '', instructions: '' }), linkMsg);
  await assert.rejects(store.saveTool({ name: '  ', type: 'path', target: 'x:', instructions: '' }), /Give the tool a name\./);
  await assert.rejects(store.saveTool({ name: 'X', type: 'path', target: ' ', instructions: '' }), /Enter the path\./);
  const [first] = await store.listTools();
  await assert.rejects(store.saveTool({ id: first.id, type: 'url', target: 'javascript:alert(1)' }), linkMsg);
  assert.equal((await store.listTools()).length, before);
  const ok = await store.saveTool({ name: 'Docs', type: 'url', target: 'HTTPS://example.test/a', instructions: '' });
  assert.equal(ok.name, 'Docs');
  const edited = await store.saveTool({ id: ok.id, name: 'Docs 2' });
  assert.equal(edited.name, 'Docs 2');
});

test('resetDemo recovers from a stored state that is valid JSON but malformed', async () => {
  const storage = safeStorage(memStorage());
  storage.setItem('techtool.demo.v1', '{"session":null}');
  const store = make({ storage });
  await store.resetDemo();
  await store.login('cuong', 'demo');
  assert.ok((await store.listBoard(TODAY)).items.length > 0);
});

test('an uploaded roster wins all its dates over the seed period', async () => {
  // Today 1 Dec: the seed period starts 1 Nov, later than the Nov file (24 Oct - 23 Nov).
  const store = await as('binh', make({ now: () => new Date('2026-12-01T03:00:00Z') }));
  const saved = await store.saveRoster(novParsed, 'TECH_nov.xlsx');
  const periods = await store.listPeriods();
  for (const iso of novParsed.dates) {
    assert.equal(winningPeriod(periods, iso).id, saved.id, iso);
    for (const p of novParsed.people) assert.equal(codeOn(periods, p.name, iso), p.codes[iso], `${p.name} ${iso}`);
  }
  assert.equal(winningPeriod(periods, '2026-11-24').id, 'period-seed');
  assert.equal(winningPeriod(periods, '2026-11-24').uploadedBy, 'AN');
});
