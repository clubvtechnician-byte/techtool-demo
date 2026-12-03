import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SHIFT_COLORS, inkFor, codeColors, mainShift, mixHex } from '../../js/core/shift-colors.js';

test('every Excel code has its colour', () => {
  assert.deepEqual({ ...SHIFT_COLORS }, {
    A: '#60497A', A1: '#31869B', A2: '#C4BD97', A3: '#FF6600', A4: '#87CEEB',
    B: '#632523', C: '#76933C', C1: '#E6B8B7', C2: '#FABF8F',
    OFF: '#FFFF00', OFFB: '#C61ECA', OL: '#CCC0DA', PH: '#008000', PHC: '#00B050',
    PR: '#D8E4BC', BTr: '#95B3D7', AL: '#00B0F0', UP: '#BFBFBF',
  });
});

test('ink picks the readable side', () => {
  assert.equal(inkFor('#FFFF00'), '#0F1720');
  assert.equal(inkFor('#FF6600'), '#0F1720');
  assert.equal(inkFor('#632523'), '#FFFFFF');
  assert.equal(inkFor('#60497A'), '#FFFFFF');
  assert.equal(inkFor('#5B7085'), '#FFFFFF');
});

test('codeColors trims and falls back to grey', () => {
  assert.deepEqual(codeColors(' B '), { bg: '#632523', ink: '#FFFFFF' });
  assert.equal(codeColors('X9').bg, '#5B7085');
  assert.equal(codeColors('').bg, '#5B7085');
  assert.equal(codeColors(null).bg, '#5B7085');
  // Built-in object names must not be read as colours (they used to crash every screen).
  for (const c of ['constructor', 'toString', 'valueOf', 'hasOwnProperty', '__proto__']) {
    assert.deepEqual(codeColors(c), { bg: '#5B7085', ink: '#FFFFFF' }, c);
  }
});

test('mainShift groups work codes by letter only', () => {
  for (const c of ['A', 'A1', 'A2', 'A3', 'A4', 'A5']) assert.equal(mainShift(c), 'A', c);
  assert.equal(mainShift('B'), 'B');
  for (const c of ['C', 'C1', 'C2']) assert.equal(mainShift(c), 'C', c);
  for (const c of ['BTr', 'OFF', 'AL', 'PH', 'XYZ', '', null]) assert.equal(mainShift(c), null, String(c));
});

test('mixHex blends two colours channel by channel', () => {
  assert.equal(mixHex('#31869B', '#16212C', 0.8), '#2C7285');
  assert.equal(mixHex('#FFFF00', '#16212C', 0.8), '#D0D309');
  assert.equal(mixHex('#ff6600', '#000000', 1), '#FF6600');
});
