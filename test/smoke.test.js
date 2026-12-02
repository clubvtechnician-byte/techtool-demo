import { test } from 'node:test';
import assert from 'node:assert/strict';
import config from '../config.js';

test('config uses demo store', () => {
  assert.equal(config.store, 'demo');
});
