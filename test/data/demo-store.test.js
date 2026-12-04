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

// The team helps each other: anyone may tick any task, even one given to a single person.
test('anyone can tick a task given to someone else', async () => {
  const store = await as('binh');
  const t = await store.createTask({ title: 'Swap headset', assignType: 'person', assigneeUser: 'u-cuong' });
  await store.login('dung', 'demo');
  const occ = (await store.listBoard(TODAY)).items.find(x => x.task.id === t.id).occ;
  await store.tick(occ.id);
  const board = await store.listBoard(TODAY);
  assert.equal(board.items.find(x => x.occ.id === occ.id)?.occ.status ?? 'done', 'done');
  assert.equal(board.reports.find(r => r.occId === occ.id).authorName, 'DUNG');
});

test('anyone can send a ticket without logging in, and the shift is told', async () => {
  const store = make();
  await store.submitTicket({ text: 'Printer 2 jams\nBy Hoa, front desk' });
  const [t] = await store.listTickets();
  // The public page gets ticket fields only, nothing internal.
  assert.deepEqual(Object.keys(t).sort(), ['doneAt', 'doneByName', 'id', 'status', 'submittedAt', 'text']);
  assert.deepEqual([t.status, t.text], ['open', 'Printer 2 jams\nBy Hoa, front desk']);
  await store.login('cuong', 'demo');
  const item = (await store.listBoard(TODAY)).items.find(x => x.task.assignType === 'ticket');
  assert.equal(item.task.title, 'Printer 2 jams');
  assert.equal((await store.listNotifications())[0].text, 'Floor request: Printer 2 jams');
});

// ---- Share to Floor and Available (spec 7.8) ----
const FLOOR_KEYS = ['askAvailable', 'askedAt', 'availableAt', 'doneAt', 'doneByName', 'dueDate', 'id', 'note', 'shift', 'status', 'title'];
const shared = (over = {}) => ({
  title: 'Move machine 12', note: '@dung check', assignType: 'person', assigneeUser: 'u-dung', shareToFloor: true, ...over,
});
const floorTold = async (store, name) => {
  await store.login(name, 'demo');
  return (await store.listNotifications()).filter(n => n.text === 'Floor: available for Move machine 12').length;
};

test('only shared tasks reach Floor, with public fields only', async () => {
  const store = await as('binh');
  await store.createTask({ title: 'Internal', assignType: 'person', assigneeUser: 'u-dung' });
  await store.createTask(shared());
  await store.logout();
  const list = await store.listFloorTasks();
  assert.equal(list.length, 1);
  assert.deepEqual(Object.keys(list[0]).sort(), FLOOR_KEYS);
  assert.deepEqual([list[0].title, list[0].note, list[0].shift, list[0].status], ['Move machine 12', '@Mr Dung check', 'A', 'open']);
  assert.equal(list[0].askedAt, NOW.toISOString());
});

test('askAvailable needs shareToFloor', async () => {
  const store = await as('binh');
  const t = await store.createTask({ title: 'X', assignType: 'person', assigneeUser: 'u-dung', askAvailable: true });
  assert.deepEqual([t.shareToFloor, t.askAvailable], [false, false]);
  const s = await store.createTask(shared({ askAvailable: true }));
  assert.deepEqual([s.shareToFloor, s.askAvailable], [true, true]);
});

test('Floor ticks Available once and the maker and the assignee are told', async () => {
  const store = await as('binh');
  await store.createTask(shared({ askAvailable: true }));
  await store.logout();
  const [item] = await store.listFloorTasks();
  await store.setFloorAvailable(item.id, true);
  await store.setFloorAvailable(item.id, true);
  assert.equal((await store.listFloorTasks())[0].availableAt, NOW.toISOString());
  assert.equal(await floorTold(store, 'binh'), 1);
  assert.equal(await floorTold(store, 'dung'), 1);
  const occ = (await store.listBoard(TODAY)).items.find(x => x.occ.id === item.id).occ;
  assert.equal(occ.availableAt, NOW.toISOString());
});

test('untick Available, then tick again, tells again', async () => {
  const store = await as('binh');
  await store.createTask(shared({ askAvailable: true }));
  await store.logout();
  const [item] = await store.listFloorTasks();
  await store.setFloorAvailable(item.id, true);
  await store.setFloorAvailable(item.id, false);
  assert.equal((await store.listFloorTasks())[0].availableAt, null);
  await store.setFloorAvailable(item.id, true);
  assert.equal(await floorTold(store, 'dung'), 2);
});

test('Available is refused on unshared, not-asked, unknown and done tasks', async () => {
  const store = await as('binh');
  const plain = await store.createTask({ title: 'Internal', assignType: 'person', assigneeUser: 'u-dung' });
  const onlyShared = await store.createTask(shared({ title: 'Only shared' }));
  const asked = await store.createTask(shared({ title: 'Asked', askAvailable: true }));
  const occOf = async id => (await store.listBoard(TODAY)).items.find(x => x.task.id === id).occ.id;
  const [plainOcc, sharedOcc, askedOcc] = [await occOf(plain.id), await occOf(onlyShared.id), await occOf(asked.id)];
  await store.tick(askedOcc);
  await store.logout();
  for (const id of [plainOcc, sharedOcc, 'nope']) {
    await assert.rejects(store.setFloorAvailable(id, true), /This request is not open to Floor\./);
  }
  await assert.rejects(store.setFloorAvailable(askedOcc, true), /This task is already done\./);
});

test('a shared task done on night shift still reaches the morning Floor', async () => {
  let at = new Date('2026-11-19T21:30:00Z'); // 04:30 on the 20th, club time: Shift C of the 19th
  const store = make({ now: () => at });
  await store.login('binh', 'demo');
  const t = await store.createTask(shared());
  const occ = (await store.listBoard('2026-11-19')).items.find(x => x.task.id === t.id).occ;
  await store.tick(occ.id);
  await store.logout();
  at = new Date('2026-11-20T00:00:00Z'); // 07:00, the next duty day
  const done = (await store.listFloorTasks()).find(x => x.id === occ.id);
  assert.deepEqual([done?.status, done?.doneAt], ['done', '2026-11-19T21:30:00.000Z']);
  at = new Date('2026-11-27T00:00:00Z'); // a week later it is gone
  assert.equal((await store.listFloorTasks()).find(x => x.id === occ.id), undefined);
});

test('a done shared task shows done by display name today', async () => {
  const store = await as('binh');
  const t = await store.createTask(shared());
  await store.login('dung', 'demo');
  const occ = (await store.listBoard(TODAY)).items.find(x => x.task.id === t.id).occ;
  await store.tick(occ.id);
  await store.logout();
  const [item] = await store.listFloorTasks();
  assert.deepEqual([item.status, item.doneByName, item.doneAt], ['done', 'Mr Dung', NOW.toISOString()]);
});

test('a ticked ticket shows done by display name', async () => {
  const store = make();
  await store.submitTicket({ text: 'Fan loud in zone 3' });
  await store.login('cuong', 'demo');
  const item = (await store.listBoard(TODAY)).items.find(x => x.task.assignType === 'ticket');
  await store.tick(item.occ.id);
  await store.logout();
  const [t] = await store.listTickets();
  assert.deepEqual([t.status, t.doneByName], ['done', 'Mr Cuong']);
  assert.ok(t.doneAt);
});

test('an empty ticket is refused', async () => {
  await assert.rejects(make().submitTicket({ text: '  \n ' }), /Write what is wrong\./);
});

test('a member cannot delete a ticket, a manager can', async () => {
  const store = make();
  await store.submitTicket({ text: 'Spam' });
  await store.login('dung', 'demo');
  const id = (await store.listBoard(TODAY)).items.find(x => x.task.assignType === 'ticket').task.id;
  await assert.rejects(store.deleteTask(id), /Not allowed/);
  await store.login('binh', 'demo');
  await store.deleteTask(id);
  assert.deepEqual(await store.listTickets(), []);
});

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

test('a task for a person notifies that person only', async () => {
  const store = await as('binh');
  await store.createTask({ title: 'Swap headset', assignType: 'person', assigneeUser: 'u-cuong' });
  assert.equal(await store.unreadCount(), 0);
  await store.login('cuong', 'demo');
  assert.equal(await store.unreadCount(), 1);
  const [note] = await store.listNotifications();
  assert.match(note.text, /^BINH gave you a task: Swap headset/);
  assert.equal(note.kind, 'task_assigned');
  assert.equal(note.readAt, null);
});

test('mark one and all notifications as read', async () => {
  const store = await as('binh');
  await store.createTask({ title: 'One', assignType: 'person', assigneeUser: 'u-cuong' });
  await store.createTask({ title: 'Two', assignType: 'person', assigneeUser: 'u-cuong' });
  await store.login('cuong', 'demo');
  const [first] = await store.listNotifications();
  await store.markNotificationRead(first.id);
  assert.equal(await store.unreadCount(), 1);
  await store.markAllNotificationsRead();
  assert.equal(await store.unreadCount(), 0);
});

test('old saved state without notifications still works', async () => {
  const mem = memStorage();
  const store = await as('cuong', make({ storage: safeStorage(mem) }));
  const raw = JSON.parse(mem.getItem('techtool.demo.v1'));
  delete raw.notifications;
  mem.setItem('techtool.demo.v1', JSON.stringify(raw));
  assert.deepEqual(await store.listNotifications(), []);
  assert.equal(await store.unreadCount(), 0);
});

const doneBy = async (store, name) => {
  await store.login(name, 'demo');
  const [{ machine }] = await store.listMachines();
  return { machine, log: await store.logService(machine.id, { note: 'Cleaned fans' }) };
};

test('a manager gives a project: public, and the person is told', async () => {
  const store = await as('binh');
  const p = await store.createProject({ ownerId: 'u-cuong', title: 'Label all cables' });
  assert.deepEqual([p.visibility, p.status, p.createdBy, p.owner], ['public', 'active', 'u-binh', 'u-cuong']);
  await store.login('cuong', 'demo');
  assert.equal((await store.listNotifications())[0].text, 'BINH gave you a project: Label all cables');
  await store.login('dung', 'demo');
  assert.equal((await store.listProjects('u-cuong')).length, 1);
  await assert.rejects(store.createProject({ ownerId: 'u-cuong', title: 'Not mine to give' }), /Not allowed/);
});

test('a self-made project starts private and only the owner and managers see it', async () => {
  const store = await as('cuong');
  const p = await store.createProject({ ownerId: 'u-cuong', title: 'Learn the new router' });
  assert.equal(p.visibility, 'private');
  await assert.rejects(store.createProject({ ownerId: 'u-cuong', title: ' ' }), /Give it a name\./);
  await store.login('dung', 'demo');
  assert.deepEqual(await store.listProjects('u-cuong'), []);
  await store.login('binh', 'demo');
  assert.equal((await store.listProjects('u-cuong'))[0].id, p.id);
  assert.ok(!JSON.stringify(await store.listBoard(TODAY)).includes('Learn the new router'), 'projects never reach the board');
});

test('the owner marks done and changes visibility, but cannot edit or delete a manager\'s project', async () => {
  const store = await as('binh');
  const p = await store.createProject({ ownerId: 'u-cuong', title: 'Label all cables' });
  await store.login('cuong', 'demo');
  assert.equal((await store.setProjectStatus(p.id, 'done')).status, 'done');
  assert.equal((await store.setProjectVisibility(p.id, 'private')).visibility, 'private');
  await assert.rejects(store.updateProject(p.id, { title: 'x' }), /Not allowed/);
  await assert.rejects(store.deleteProject(p.id), /Not allowed/);
  await store.login('binh', 'demo');
  await store.deleteProject(p.id);
  assert.deepEqual(await store.listProjects('u-cuong'), []);
});

test('a Done notifies the people who may recheck it, not the doer', async () => {
  const store = make();
  await store.login('binh', 'demo');
  await store.setCanRecheck('u-dung', true);
  const { machine } = await doneBy(store, 'cuong');
  const doneNotes = async name => { await store.login(name, 'demo'); return (await store.listNotifications()).filter(n => n.kind === 'maintenance_done'); };
  const [forBinh] = await doneNotes('binh');
  assert.equal(forBinh.text, `CUONG done machine #${machine.number}. Please check it.`);
  assert.equal((await doneNotes('an')).length, 1);
  assert.equal((await doneNotes('dung')).length, 1);
  assert.equal((await doneNotes('cuong')).length, 0);
  assert.equal((await doneNotes('giang')).length, 0);
});

test('board maintenance lines carry their machine number and the review of their lot', async () => {
  const store = make();
  const { machine, log } = await doneBy(store, 'cuong');
  await store.login('binh', 'demo');
  await store.reviewService(log.id, { result: 'approve' });
  const line = (await store.listBoard(TODAY)).reports.find(r => r.logId === log.id);
  assert.equal(line.machineNumber, machine.number);
  assert.deepEqual([line.review.result, line.review.byName], ['approve', 'BINH']);
});

test('again needs a comment and notifies the doer', async () => {
  const store = make();
  const { machine, log } = await doneBy(store, 'cuong');
  await store.login('binh', 'demo');
  await assert.rejects(store.reviewService(log.id, { result: 'again', comment: ' ' }), /Say what needs redoing\./);
  await store.reviewService(log.id, { result: 'again', comment: 'Fan still loud' });
  const row = (await store.listMachines()).find(r => r.machine.id === machine.id);
  assert.deepEqual([row.again.byName, row.again.reviewerName, row.again.comment], ['CUONG', 'BINH', 'Fan still loud']);
  await store.login('cuong', 'demo');
  const note = (await store.listNotifications()).find(n => n.kind === 'maintenance_again');
  assert.match(note.text, new RegExp(`^BINH asked you to redo machine #${machine.number}: Fan still loud`));
});

test('a recheck after the window is refused', async () => {
  let t = NOW;
  const store = make({ now: () => t });
  const { log } = await doneBy(store, 'cuong');
  await store.login('binh', 'demo');
  t = new Date('2026-11-22T17:00:00Z'); // club midnight ending the third calendar day
  await assert.rejects(store.reviewService(log.id, { result: 'approve' }), /Not allowed/);
});

test('any rechecker can change another\'s result', async () => {
  const store = make();
  const { log } = await doneBy(store, 'cuong');
  await store.login('binh', 'demo');
  await store.reviewService(log.id, { result: 'approve' });
  await store.login('an', 'demo');
  const changed = await store.reviewService(log.id, { result: 'again', comment: 'Dust left' });
  assert.deepEqual([changed.review.result, changed.review.byName], ['again', 'AN']);
});

test('a rechecked lot cannot be undone by its member', async () => {
  const store = make();
  const { log } = await doneBy(store, 'cuong');
  await store.login('binh', 'demo');
  await store.reviewService(log.id, { result: 'approve' });
  await store.login('cuong', 'demo');
  await assert.rejects(store.undoService(log.id), /Not allowed/);
  await store.login('binh', 'demo');
  await store.undoService(log.id);
});

test('setCanRecheck lets a member recheck, and lists what is left to check', async () => {
  const store = make();
  const { log } = await doneBy(store, 'cuong');
  await store.login('dung', 'demo');
  await assert.rejects(store.reviewService(log.id, { result: 'approve' }), /Not allowed/);
  assert.deepEqual(await store.listToRecheck(), []);
  await assert.rejects(store.setCanRecheck('u-giang', true), /Not allowed/);
  await store.login('binh', 'demo');
  await store.setCanRecheck('u-dung', true);
  await store.login('dung', 'demo');
  assert.ok((await store.listToRecheck()).some(x => x.log.id === log.id));
  await store.reviewService(log.id, { result: 'approve' });
  assert.ok(!(await store.listToRecheck()).some(x => x.log.id === log.id));
});

// Seed roster today: AN A, BINH A1, CUONG A3, DUNG A4, MINH A2, GIANG B, KHANH C, PHUC C1, QUAN C2, LAM OFF.
test('a report mention notifies the person and the main shift, not the writer', async () => {
  const store = await as('cuong');
  const rep = await store.createReport({ text: '@A please check fan #12, @lam too' });
  assert.deepEqual(rep.mentions, { shifts: ['A'], userIds: ['u-lam'] });
  const unread = async name => { await store.login(name, 'demo'); return store.unreadCount(); };
  assert.equal(await unread('binh'), 1);
  assert.equal(await unread('minh'), 1);
  assert.equal(await unread('lam'), 1);
  assert.equal(await unread('giang'), 0);
  assert.equal(await unread('cuong'), 0);
  await store.login('lam', 'demo');
  assert.match((await store.listNotifications())[0].text, /^CUONG mentioned you: @A please check fan #12/);
});

test('editing a report only notifies newly mentioned people', async () => {
  const store = await as('cuong');
  const rep = await store.createReport({ text: 'Fan noise @lam' });
  await store.updateReport(rep.id, { text: 'Fan noise @lam and @giang' });
  await store.login('lam', 'demo');
  assert.equal(await store.unreadCount(), 1);
  await store.login('giang', 'demo');
  assert.equal(await store.unreadCount(), 1);
});

test('an announcement reaches everyone else and is pinned', async () => {
  const store = await as('binh');
  const a = await store.createAnnouncement({ title: 'New mice arrive Friday', text: 'Store them in cabinet 2', pinDays: 3 });
  assert.equal(a.pinnedUntil, '2026-11-22T17:00:00.000Z');
  assert.equal((await store.listPinnedAnnouncements())[0].id, a.id);
  assert.equal(await store.unreadCount(), 0);
  await store.login('cuong', 'demo');
  assert.equal(await store.unreadCount(), 1);
  assert.equal((await store.listNotifications())[0].text, 'BINH: New mice arrive Friday');
  assert.equal((await store.getAnnouncement(a.id)).title, 'New mice arrive Friday');
  await assert.rejects(store.createAnnouncement({ title: '  ', pinDays: 0 }), /Give it a title\./);
});

test('an announcement pops up once for everyone but its author', async () => {
  const store = await as('binh');
  const a = await store.createAnnouncement({ title: 'New mice arrive Friday', pinDays: 0 });
  assert.deepEqual(await store.listAnnouncementsToRead(), []);
  await store.login('cuong', 'demo');
  assert.deepEqual((await store.listAnnouncementsToRead()).map(x => x.id), [a.id]);
  await store.markAnnouncementRead(a.id);
  assert.deepEqual(await store.listAnnouncementsToRead(), []);
  assert.equal(await store.unreadCount(), 0, 'its bell notification is read too');
  await store.login('dung', 'demo');
  assert.equal((await store.listAnnouncementsToRead()).length, 1);
  await store.logout();
  assert.deepEqual(await store.listAnnouncementsToRead(), []);
});

test('unread announcements pop up oldest first', async () => {
  const store = await as('binh');
  const first = await store.createAnnouncement({ title: 'First', pinDays: 0 });
  const second = await store.createAnnouncement({ title: 'Second', pinDays: 0 });
  await store.login('cuong', 'demo');
  assert.deepEqual((await store.listAnnouncementsToRead()).map(x => x.id), [first.id, second.id]);
});

test('marking a deleted announcement read is harmless', async () => {
  const store = await as('binh');
  const a = await store.createAnnouncement({ title: 'Oops', pinDays: 0 });
  await store.deleteAnnouncement(a.id);
  await store.login('cuong', 'demo');
  await store.markAnnouncementRead(a.id);
  assert.deepEqual(await store.listAnnouncementsToRead(), []);
});

test('only the author or a manager can unpin', async () => {
  const store = await as('cuong');
  const a = await store.createAnnouncement({ title: 'Mine', pinDays: 7 });
  await store.login('dung', 'demo');
  await assert.rejects(store.unpinAnnouncement(a.id), /Not allowed/);
  await store.login('binh', 'demo');
  await store.unpinAnnouncement(a.id);
  assert.deepEqual(await store.listPinnedAnnouncements(), []);
  assert.ok(await store.getAnnouncement(a.id), 'still readable after unpinning');
});

test('old saved state without announcements still works', async () => {
  const mem = memStorage();
  const store = await as('cuong', make({ storage: safeStorage(mem) }));
  const raw = JSON.parse(mem.getItem('techtool.demo.v1'));
  delete raw.announcements;
  mem.setItem('techtool.demo.v1', JSON.stringify(raw));
  assert.deepEqual(await store.listPinnedAnnouncements(), []);
  assert.equal(await store.getAnnouncement('nope'), null);
});

test('a period task shows from its first day, due on its last', async () => {
  const store = await as('cuong');
  const t = await store.createTask({ title: 'Clean all headsets', assignType: 'person', assigneeUser: 'u-cuong', repeat: 'period', startDate: TODAY, endDate: '2026-11-26' });
  const item = (await store.listBoard(TODAY)).items.find(x => x.task.id === t.id);
  assert.ok(item, 'period task missing from the board');
  assert.equal(item.occ.dueDate, '2026-11-26');
});

test('tasks: create, materialise and delete', async () => {
  const store = await as('cuong');
  const t = await store.createTask({ title: 'Wipe screens', assignType: 'person', assigneeUser: 'u-cuong' });
  assert.equal(t.priority, 1);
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
