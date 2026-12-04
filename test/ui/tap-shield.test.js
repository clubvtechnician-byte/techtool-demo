import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTapShield } from '../../js/ui/tap-shield.js';
import { boardView } from '../../js/ui/views/board.js';
import { rosterDayView } from '../../js/ui/views/roster.js';

const fakeClock = () => {
  const clock = { t: 1000 };
  clock.now = () => clock.t;
  return clock;
};

test('a second tap within 500 ms of a finished action is ignored, a later one runs', async () => {
  const clock = fakeClock();
  const shield = createTapShield({ ms: 500, now: clock.now });
  const ran = [];
  await shield.run(async () => { ran.push('first'); });
  clock.t += 150;
  assert.equal(shield.run(() => { ran.push('double tap'); }), null);
  clock.t += 349;
  assert.equal(shield.run(() => { ran.push('still shielded'); }), null);
  clock.t += 1;
  await shield.run(() => { ran.push('later tap'); });
  assert.deepEqual(ran, ['first', 'later tap']);
});

test('taps are ignored while an action is still running, and for 500 ms after it settles', async () => {
  const clock = fakeClock();
  const shield = createTapShield({ ms: 500, now: clock.now });
  let finish;
  const first = shield.run(() => new Promise((resolve) => { finish = resolve; }));
  clock.t += 5000;
  assert.equal(shield.run(() => assert.fail('ran while the first action was running')), null);
  finish();
  await first;
  clock.t += 499;
  assert.equal(shield.run(() => assert.fail('ran inside the shield')), null);
  clock.t += 1;
  assert.notEqual(shield.run(() => {}), null);
});

test('a failed action still lowers the shield after the delay and passes the error on', async () => {
  const clock = fakeClock();
  const shield = createTapShield({ ms: 500, now: clock.now });
  await assert.rejects(shield.run(() => { throw new Error('boom'); }), /boom/);
  clock.t += 500;
  assert.notEqual(shield.run(() => {}), null);
});

test('hold raises the shield now: a sheet backdrop ignores the second tap of the opening double tap', async () => {
  const clock = fakeClock();
  const shield = createTapShield({ ms: 500, now: clock.now });
  shield.hold();
  clock.t += 150;
  assert.equal(shield.run(() => assert.fail('closed by the second tap')), null);
  clock.t += 350;
  let closed = false;
  await shield.run(() => { closed = true; });
  assert.equal(closed, true);
});

test('board: a double tap on Done lines unticks only the first one', async () => {
  const calls = [];
  const store = {
    untick: async (id) => { calls.push(['untick', id]); },
    undoService: async (id) => { calls.push(['undoService', id]); },
  };
  const { click } = boardView.handlers({ store, today: '2026-11-20', navigate: () => {} });
  await click.untick({ dataset: { occ: 'o1' } });
  await click.untick({ dataset: { occ: 'o2' } });
  await click['service-undo']({ dataset: { log: 'l1' } });
  assert.deepEqual(calls, [['untick', 'o1']]);
});

test('roster: a second tap on an own cell is ignored while the request sheet is opening', async () => {
  let fail;
  const opening = new Promise((_, reject) => { fail = reject; });
  let loads = 0;
  const store = {
    listPeriods: () => { loads += 1; return opening; },
    listUsers: async () => [],
    listRequests: async () => [],
  };
  const ctx = { store, session: { id: 'u-binh', rosterName: 'BINH' }, today: '2026-11-20', navigate: () => {} };
  const { click } = rosterDayView.handlers(ctx);
  const first = click['request-open']({ dataset: { date: '2026-11-20' } });
  assert.equal(click['request-open']({ dataset: { date: '2026-11-21' } }), null);
  assert.equal(loads, 1);
  fail(new Error('offline'));
  await assert.rejects(first, /offline/);
});

test('held() says whether the shield is up, so a sheet can ignore taps that arrive too soon', () => {
  const clock = fakeClock();
  const shield = createTapShield({ ms: 400, now: clock.now });
  assert.equal(shield.held(), false);
  shield.hold();
  assert.equal(shield.held(), true);
  clock.t += 399;
  assert.equal(shield.held(), true);
  clock.t += 1;
  assert.equal(shield.held(), false);
});
