import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { renderFloorPage, floorPageView, SEEN_KEY } from '../../js/ui/views/floor-page.js';

const NOW = '2026-12-04T08:00:00Z'; // 15:00 club time
const memSeen = (value = null) => {
  const m = new Map(value ? [[SEEN_KEY, value]] : []);
  return { getItem: k => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
};
const pageCtx = (over = {}) => ({
  store: { listTickets: async () => [], listFloorTasks: async () => [], ...over.store },
  seenStorage: over.seenStorage ?? memSeen(NOW),
  refresh: () => {},
});

test('what is typed survives the page refreshing itself', async () => {
  const ctx = pageCtx();
  floorPageView.handlers(ctx).input['ticket-text']({ value: 'Printer 2 jams, by Hoa' });
  const out = String(await floorPageView.render(ctx));
  assert.match(out, /<textarea[^>]*data-action="ticket-text"[^>]*>Printer 2 jams, by Hoa<\/textarea>/);
  floorPageView.handlers(ctx).input['ticket-text']({ value: '' }); // leave the module clean for other tests
});

const ticket = (id, text, submittedAt, done = false) => ({
  id, text, submittedAt, status: done ? 'done' : 'open',
  doneByName: done ? 'Mr Cuong' : null, doneAt: done ? '2026-12-04T07:05:00Z' : null,
});
const task = (id, over = {}) => ({
  id, title: id, note: '', dueDate: '2026-12-04', shift: 'B', status: 'open', doneByName: null, doneAt: null,
  askAvailable: false, availableAt: null, askedAt: null, ...over,
});
const tickets = {
  carried: [ticket('c1', 'Printer 2 jams', '2026-12-03T04:00:00Z')],
  groups: [{ key: 'A', label: 'Shift A', tickets: [ticket('a1', '<b>x</b>\nBy Hoa', '2026-12-04T02:00:00Z', true)] }],
};
const tasksOf = (...items) => ({ carried: [], groups: [{ key: 'B', label: 'Shift B', items }] });
const empty = { carried: [], groups: [] };

test('the Floor page has both columns, one box, the reminder, and nothing internal', () => {
  const out = String(renderFloorPage({ tickets, tasks: empty, now: NOW }));
  assert.match(out, /<h1>Floor requests<\/h1>/);
  assert.match(out, />Request to Tech</);
  assert.match(out, />Request from Tech</);
  assert.match(out, /Everyone with this link can read these requests\./);
  assert.match(out, /Nothing from Tech yet/);
  assert.equal((out.match(/<textarea/g) || []).length, 1);
  assert.doesNotMatch(out, /class="tabs"|class="fab"|class="bell"|data-action="tick"/);
});

test('requests to Tech are escaped and show open or done by whom and when', () => {
  const out = String(renderFloorPage({ tickets, tasks: empty, now: NOW }));
  assert.match(out, /&lt;b&gt;x&lt;\/b&gt;/);
  assert.doesNotMatch(out, /<b>x<\/b>/);
  assert.match(out, />Open</);
  assert.match(out, /Done by Mr Cuong · 14:05/);
});

test('a shared task is escaped and shows its Available box', () => {
  const waiting = String(renderFloorPage({ tickets: empty, tasks: tasksOf(task('<i>Move</i>', { askAvailable: true, note: 'Ask @Mr Dung' })), now: NOW }));
  assert.match(waiting, /&lt;i&gt;Move&lt;\/i&gt;/);
  assert.match(waiting, /Ask @Mr Dung/);
  assert.match(waiting, /Tech asks: tell us when this can be done\./);
  assert.match(waiting, /data-action="floor-available"[^>]*aria-checked="false"|aria-checked="false"[^>]*data-action="floor-available"/);
  const ticked = String(renderFloorPage({ tickets: empty, tasks: tasksOf(task('m', { askAvailable: true, availableAt: '2026-12-04T07:05:00Z' })), now: NOW }));
  assert.match(ticked, /aria-checked="true"/);
  assert.match(ticked, /Available · 14:05/);
  const done = String(renderFloorPage({ tickets: empty, tasks: tasksOf(task('m', { askAvailable: true, status: 'done', doneByName: 'Mr Dung', doneAt: '2026-12-04T07:30:00Z' })), now: NOW }));
  assert.match(done, /<button[^>]*data-action="floor-available"[^>]*disabled/);
  assert.match(done, /Done by Mr Dung · 14:30/);
  const plain = String(renderFloorPage({ tickets: empty, tasks: tasksOf(task('m')), now: NOW }));
  assert.doesNotMatch(plain, /floor-available|Tech asks/);
});

test('the news strip lists what was done and what Tech newly asks', () => {
  const news = [
    { kind: 'done', title: 'Printer 2 jams', doneByName: 'Mr Cuong', at: '2026-12-04T07:05:00Z' },
    { kind: 'ask', title: 'Move machine 12', doneByName: null, at: '2026-12-04T07:10:00Z' },
  ];
  const out = String(renderFloorPage({ tickets: empty, tasks: empty, news, now: NOW }));
  assert.match(out, /class="floor-news"/);
  assert.match(out, /Done by Mr Cuong · 14:05: Printer 2 jams/);
  assert.match(out, /Tech asks: Move machine 12/);
  assert.match(out, /data-action="news-dismiss"/);
  assert.doesNotMatch(String(renderFloorPage({ tickets: empty, tasks: empty, now: NOW })), /floor-news/);
});

test('the first visit only remembers the time; later visits show news until dismissed', async () => {
  const seenStorage = memSeen();
  const doneTicket = { ...ticket('t1', 'Printer 2 jams', '2026-12-04T01:00:00Z', true), doneAt: new Date(Date.now() - 60_000).toISOString() };
  let refreshed = 0;
  const ctx = { ...pageCtx({ store: { listTickets: async () => [doneTicket] }, seenStorage }), refresh: () => { refreshed += 1; } };
  assert.doesNotMatch(String(await floorPageView.render(ctx)), /floor-news/);
  assert.ok(seenStorage.getItem(SEEN_KEY));
  seenStorage.setItem(SEEN_KEY, '2026-01-01T00:00:00Z');
  assert.match(String(await floorPageView.render(ctx)), /Done by Mr Cuong · \d\d:\d\d: Printer 2 jams/);
  await floorPageView.handlers(ctx).click['news-dismiss']();
  assert.ok(seenStorage.getItem(SEEN_KEY) > '2026-01-01T00:00:00Z');
  assert.equal(refreshed, 1);
  assert.doesNotMatch(String(await floorPageView.render(ctx)), /floor-news/);
});

test('Dismiss remembers when the strip was drawn, not when it was clicked', async () => {
  const news = [{ kind: 'done', title: 'Printer 2 jams', doneByName: 'Mr Cuong', at: '2026-12-04T07:05:00Z' }];
  const out = String(renderFloorPage({ tickets: empty, tasks: empty, news, now: NOW }));
  assert.match(out, /data-action="news-dismiss"[^>]*data-seen="2026-12-04T08:00:00Z"|data-seen="2026-12-04T08:00:00Z"[^>]*data-action="news-dismiss"/);
  const seenStorage = memSeen('2026-01-01T00:00:00Z');
  const ctx = pageCtx({ seenStorage });
  await floorPageView.handlers(ctx).click['news-dismiss']({ dataset: { seen: NOW } });
  assert.equal(seenStorage.getItem(SEEN_KEY), NOW);
});

test('blocked browser storage never breaks the Floor page', async () => {
  const before = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, get() { throw new Error('SecurityError: storage is blocked'); } });
  try {
    const { seenStorage, ...ctx } = pageCtx();
    const out = String(await floorPageView.render(ctx));
    assert.match(out, /Floor requests/);
  } finally {
    if (before) Object.defineProperty(globalThis, 'localStorage', before);
    else delete globalThis.localStorage;
  }
});

const box = on => ({ dataset: { occ: 'o1' }, getAttribute: () => (on ? 'true' : 'false') });

// The tap shield reads the clock, so these tests drive Date by hand; each starts far from the last.
let clockBase = 1e12;
const withClock = async (fn) => {
  clockBase += 1e6;
  mock.timers.enable({ apis: ['Date', 'setTimeout'], now: clockBase });
  try { await fn(); } finally { mock.timers.reset(); }
};

test('ticking Available asks the store with the opposite of the box', () => withClock(async () => {
  const calls = [];
  const ctx = { ...pageCtx({ store: { setFloorAvailable: async (id, on) => { calls.push([id, on]); } } }) };
  await floorPageView.handlers(ctx).click['floor-available'](box(false));
  mock.timers.tick(600);
  await floorPageView.handlers(ctx).click['floor-available'](box(true));
  assert.deepEqual(calls, [['o1', true], ['o1', false]]);
}));

test('mobile floor-tabs count open items only, toggle is-mobile-hidden, and keep zero internal links', async () => {
  const mixedTasks = {
    carried: [task('old-open')],
    groups: [{
      key: 'B',
      label: 'Shift B',
      items: [
        task('open-1'),
        task('done-1', { status: 'done', doneByName: 'Mr Cuong', doneAt: '2026-12-04T07:05:00Z' }),
      ],
    }],
  };
  // tickets fixture has 1 open (carried c1) + 1 done (a1) -> open count = 1.
  // mixedTasks has 2 open (old-open, open-1) + 1 done (done-1) -> open count = 2.
  const toHtml = String(renderFloorPage({ tickets, tasks: mixedTasks, now: NOW, activeTab: 'to' }));
  assert.match(toHtml, /class="kiosk-head"/);
  assert.match(toHtml, /data-action="toggle-theme"/);
  assert.match(toHtml, /data-action="floor-tab" data-tab="to" aria-selected="true">[\s\S]*?Request to Tech <span class="floor-tab-count">1<\/span>/);
  assert.match(toHtml, /data-action="floor-tab" data-tab="from" aria-selected="false">[\s\S]*?Request from Tech <span class="floor-tab-count">2<\/span>/);
  assert.match(toHtml, /<section class="floor-col" aria-labelledby="floor-to-h">/);
  assert.match(toHtml, /<section class="floor-col is-mobile-hidden" aria-labelledby="floor-from-h">/);
  assert.doesNotMatch(toHtml, /#\/login|#\/board|class="sidebar"|class="bottom-nav"|class="tabs"|class="fab"|class="bell"/);

  const fromHtml = String(renderFloorPage({ tickets, tasks: mixedTasks, now: NOW, activeTab: 'from' }));
  assert.match(fromHtml, /data-action="floor-tab" data-tab="to" aria-selected="false"/);
  assert.match(fromHtml, /data-action="floor-tab" data-tab="from" aria-selected="true"/);
  assert.match(fromHtml, /<section class="floor-col is-mobile-hidden" aria-labelledby="floor-to-h">/);
  assert.match(fromHtml, /<section class="floor-col" aria-labelledby="floor-from-h">/);

  // Clicking the floor-tab handler switches activeTab and triggers refresh.
  let refreshed = 0;
  const ctx = { ...pageCtx(), refresh: () => { refreshed += 1; } };
  floorPageView.handlers(ctx).click['floor-tab']({ dataset: { tab: 'from' } });
  assert.equal(refreshed, 1);
  assert.match(String(await floorPageView.render(ctx)), /<section class="floor-col is-mobile-hidden" aria-labelledby="floor-to-h">/);
  // Restore default activeTab so module state stays clean.
  floorPageView.handlers(ctx).click['floor-tab']({ dataset: { tab: 'to' } });
});

test('a double tap on Available tells Tech once and leaves it on', () => withClock(async () => {
  const calls = [];
  const ctx = pageCtx({ store: { setFloorAvailable: async (id, on) => { calls.push(on); } } });
  await floorPageView.handlers(ctx).click['floor-available'](box(false));
  mock.timers.tick(150);
  // The repaint after the first tap already shows the box ticked.
  await floorPageView.handlers(ctx).click['floor-available'](box(true));
  assert.deepEqual(calls, [true]);
}));

test('a double tap on Send request sends once and shows no error', () => withClock(async () => {
  const el = () => ({ setAttribute() {}, append() {}, remove() {}, querySelector: () => null, isConnected: true });
  globalThis.document = { createElement: el, body: { append() {} } };
  try {
    const sent = [];
    const ctx = pageCtx({
      store: {
        listTickets: async () => [], listFloorTasks: async () => [],
        submitTicket: async ({ text }) => { if (!text.trim()) throw new Error('Write what is wrong.'); sent.push(text); },
      },
    });
    const form = text => ({ elements: { text: { value: text } } });
    const ev = { preventDefault() {} };
    await floorPageView.handlers(ctx).submit['ticket-send'](form('Printer 2 jams'), ev);
    mock.timers.tick(150);
    await floorPageView.handlers(ctx).submit['ticket-send'](form(''), ev);
    assert.deepEqual(sent, ['Printer 2 jams']);
    assert.doesNotMatch(String(await floorPageView.render(ctx)), /Write what is wrong/);
  } finally { delete globalThis.document; }
}));
