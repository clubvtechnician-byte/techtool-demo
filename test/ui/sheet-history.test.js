import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSheetHistory } from '../../js/ui/sheet-history.js';

// A browser history in miniature: back() is asynchronous, as in browsers; deliver() fires the
// popstate it queued. userBack() is the phone's Back button.
function fakeBrowser() {
  const entries = [{ state: null }];
  let index = 0;
  const queued = [];
  const history = {
    get state() { return entries[index].state; },
    pushState(state) { entries.splice(index + 1); entries.push({ state }); index += 1; },
    back() { queued.push(() => { index -= 1; }); },
  };
  const b = {
    history,
    get depth() { return index; },
    get length() { return entries.length; },
    sheets: null,
    deliver() { while (queued.length) { queued.shift()(); b.sheets.onPopState(); } },
    userBack() { index -= 1; b.sheets.onPopState(); },
  };
  b.sheets = createSheetHistory(history);
  return b;
}
const sheet = (b, { locked = false } = {}) => {
  const s = { closed: false, locked, close() { s.closed = true; b.sheets.closed(s); } };
  b.sheets.opened(s);
  return s;
};

test('a sheet adds one history entry, and closing it with a button gives the entry back', () => {
  const b = fakeBrowser();
  const s = sheet(b);
  assert.equal(b.depth, 1);
  s.close();
  b.deliver();
  assert.equal(b.depth, 0);
});

test('Back closes the top sheet only; the one below keeps an entry of its own', () => {
  const b = fakeBrowser();
  const under = sheet(b);
  const top = sheet(b);
  b.userBack();
  assert.equal(top.closed, true);
  assert.equal(under.closed, false);
  assert.equal(b.depth, 1);
  b.userBack();
  assert.equal(under.closed, true);
  assert.equal(b.depth, 0);
});

test('Back on a locked sheet (the announcement popup) keeps it open', () => {
  const b = fakeBrowser();
  const popup = sheet(b, { locked: true });
  b.userBack();
  assert.equal(popup.closed, false);
  assert.equal(b.depth, 1);
});

test('navigation waits until the closed sheet has given its entry back', async () => {
  const b = fakeBrowser();
  const s = sheet(b);
  s.close();
  let ready = false;
  const waiting = b.sheets.settled().then(() => { ready = true; });
  await Promise.resolve();
  assert.equal(ready, false);
  b.deliver();
  await waiting;
  assert.equal(ready, true);
  assert.equal(b.depth, 0);
});

test('a sheet opened while the last one is still giving its entry back gets its own entry', () => {
  const b = fakeBrowser();
  const menu = sheet(b);
  menu.close(); // "+" menu -> Write report
  const form = sheet(b);
  b.deliver();
  assert.equal(b.depth, 1);
  b.userBack();
  assert.equal(form.closed, true);
  assert.equal(b.depth, 0);
});

test('closing a sheet after the page has moved on never takes the user back a page', () => {
  const b = fakeBrowser();
  const s = sheet(b);
  b.history.pushState(null, ''); // a link inside the sheet went to another page
  s.close();
  b.deliver();
  assert.equal(b.depth, 2);
});
