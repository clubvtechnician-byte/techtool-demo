import { test } from 'node:test';
import assert from 'node:assert/strict';
import { trailingMention, exactMention, mentionSuggestions, findMentions, stripMention } from '../../js/core/mentions.js';

const users = [
  { id: 'u-an', rosterName: 'AN', displayName: 'Mr An' },
  { id: 'u-binh', rosterName: 'BINH', displayName: 'Mr Binh' },
  { id: 'u-lam', rosterName: 'LAM', displayName: 'Mr Lam' },
  { id: 'u-gone', rosterName: 'GONE', displayName: 'Mr Gone', active: false },
];

test('trailingMention is the word being typed after @', () => {
  assert.equal(trailingMention('Fix fan @la'), 'la');
  assert.equal(trailingMention('done @'), '');
  assert.equal(trailingMention('@a'), 'a');
  assert.equal(trailingMention('a@b'), null);
  assert.equal(trailingMention('no mention'), null);
  assert.equal(trailingMention('@la done'), null);
});

test('exactMention knows main shifts first, then roster names, any case', () => {
  assert.deepEqual(exactMention('a', users), { kind: 'shift', code: 'A' });
  assert.deepEqual(exactMention('lam', users), { kind: 'user', id: 'u-lam', rosterName: 'LAM' });
  assert.equal(exactMention('zz', users), null);
  assert.equal(exactMention('gone', users), null); // locked accounts are not offered
  assert.equal(exactMention('A3', users), null); // tasks go to main shifts only
});

test('a mention ignores Vietnamese accents and also knows display names', () => {
  // A Vietnamese keyboard can turn "@a" into "@á" or "@lam" into "@lâm".
  assert.deepEqual(exactMention('á', users), { kind: 'shift', code: 'A' });
  assert.deepEqual(exactMention('Lâm', users), { kind: 'user', id: 'u-lam', rosterName: 'LAM' });
  // A display name is matched without its spaces: @MrBinh is Mr Binh.
  assert.deepEqual(exactMention('MrBinh', users), { kind: 'user', id: 'u-binh', rosterName: 'BINH' });
  assert.deepEqual(mentionSuggestions('lâ', users).map(s => s.id), ['u-lam']);
  assert.deepEqual(findMentions('ask @lâm and @á', users), { shifts: ['A'], userIds: ['u-lam'] });
  assert.equal(trailingMention('fix @lâ'), 'lâ');
});

test('mentionSuggestions lists main shifts then people', () => {
  const all = mentionSuggestions('', users);
  assert.deepEqual(all.slice(0, 3), [{ kind: 'shift', code: 'A' }, { kind: 'shift', code: 'B' }, { kind: 'shift', code: 'C' }]);
  assert.deepEqual(mentionSuggestions('l', users).map(s => s.id), ['u-lam']);
  assert.deepEqual(mentionSuggestions('b', users).map(s => s.code ?? s.id), ['B', 'u-binh']);
  assert.ok(mentionSuggestions('', users).length <= 8);
});

test('findMentions keeps each known mention once, in order', () => {
  assert.deepEqual(findMentions('@a check #12 with @Lam and @zz @A', users), { shifts: ['A'], userIds: ['u-lam'] });
  assert.deepEqual(findMentions('email a@b.c', users), { shifts: [], userIds: [] });
});

test('stripMention removes the first @token and tidies spaces', () => {
  assert.equal(stripMention('Backup @A server', 'A'), 'Backup server');
  assert.equal(stripMention('@lam fix fan', 'lam'), 'fix fan');
});
