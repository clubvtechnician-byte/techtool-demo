import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseRoster } from '../../js/core/roster-parse.js';
import { FAKE_NAMES } from '../../js/data/seed.js';
import { isAllowedFixtureString } from '../../tools/roster-fixture-allowlist.mjs';
import { DEFAULT_SHIFT_CODES, WORK_CODE_ORDER, LEAVE_CODES } from '../../js/core/shifts.js';

const load = name => JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

const KNOWN_CAPS = new Set([
  ...FAKE_NAMES, ...WORK_CODE_ORDER, ...LEAVE_CODES.map(l => l.code),
  'SAT', 'SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'TOTAL',
]);

// Guards against real data leaking into fixtures: every short ALL-CAPS string
// must be a fake name, a shift/leave code or a known header.
function assertOnlyKnownCapsTokens(aoa) {
  for (const row of aoa) {
    for (const cell of row) {
      if (typeof cell === 'string' && /^[A-Z]{2,8}$/.test(cell)) {
        assert.ok(KNOWN_CAPS.has(cell), `unexpected ALL-CAPS token in fixture: ${cell}`);
      }
    }
  }
}

test('parses the November roster fixture', () => {
  const nov = parseRoster(load('roster-2026-11.json'));
  assert.equal(nov.ok, true);
  assert.equal(nov.roster.startDate, '2026-10-24');
  assert.equal(nov.roster.endDate, '2026-11-23');
  assert.equal(nov.roster.dates.length, 31);
  assert.deepEqual(nov.roster.people.map(p => p.name), FAKE_NAMES);
  assert.equal(nov.roster.people[1].codes['2026-11-20'], 'A3');   // BINH
  assert.equal(nov.roster.people[6].codes['2026-11-20'], 'OFF');  // LAM
  const a4 = nov.roster.shiftCodes.find(s => s.code === 'A4');
  assert.deepEqual([a4.start, a4.end], [420, 900]);               // ignores the O-V lookup table that says 9:00-17:00
  assert.deepEqual(nov.roster.warnings, []);
});

test('parses the October roster fixture', () => {
  const oct = parseRoster(load('roster-2026-10.json'));
  assert.equal(oct.ok, true);
  assert.equal(oct.roster.startDate, '2026-09-24');
  assert.equal(oct.roster.dates.length, 61);
});

test('tolerates a shifted layout and warns once about unknown codes', () => {
  // "Name" sits at row 2, column 1; the data contains an unknown code
  const synth = [[null, null, 46319, 46320], [null, 'Name', null, null], [null, 'AN', 'A', 'X9']];
  const s = parseRoster(synth);
  assert.equal(s.ok, true);
  assert.match(s.roster.warnings[0], /X9/);
  assert.equal(s.roster.warnings[0], 'Unknown code "X9" on Sun 25 Oct for AN');
  // no legend block: fall back to the default shift table
  assert.deepEqual(
    s.roster.shiftCodes.map(x => x.code).sort(),
    DEFAULT_SHIFT_CODES.map(x => x.code).sort(),
  );
});

test('rejects a file without a Name column', () => {
  assert.deepEqual(parseRoster([['Cashier roster'], [1, 2]]), {
    ok: false, error: 'This file has no "Name" column. Is it the TECH roster?',
  });
});

test('fixtures contain no unknown ALL-CAPS tokens', () => {
  assertOnlyKnownCapsTokens(load('roster-2026-11.json'));
  assertOnlyKnownCapsTokens(load('roster-2026-10.json'));
});

test('every string cell in the fixtures is on the allowlist', () => {
  for (const name of ['roster-2026-10.json', 'roster-2026-11.json']) {
    for (const row of load(name)) {
      for (const cell of row) {
        if (typeof cell === 'string') {
          assert.ok(isAllowedFixtureString(cell, FAKE_NAMES), `${name}: unexpected string cell of length ${cell.length}`);
        }
      }
    }
  }
});
