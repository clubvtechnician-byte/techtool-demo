import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compressImage } from '../../js/ui/image.js';

// A browser whose createImageBitmap takes no options object (older Safari), with a canvas that
// encodes to a stand-in blob.
function withOldSafari(fn) {
  const calls = [];
  globalThis.createImageBitmap = async (file, options) => {
    calls.push(options);
    if (file === 'broken') throw new Error('The source image could not be decoded.');
    if (options !== undefined) throw new TypeError('Type error');
    return { width: 4000, height: 3000, close() {} };
  };
  globalThis.OffscreenCanvas = class {
    constructor(w, h) { this.size = [w, h]; }
    getContext() { return { drawImage() {} }; }
    async convertToBlob() { return { jpeg: this.size }; }
  };
  return Promise.resolve(fn(calls)).finally(() => { delete globalThis.createImageBitmap; delete globalThis.OffscreenCanvas; });
}

test('a phone that rejects the decode options still gets its photo compressed', () => withOldSafari(async (calls) => {
  const blob = await compressImage('photo');
  assert.deepEqual(blob, { jpeg: [1600, 1200] });
  assert.equal(calls.length, 2);
}));

test('a photo that cannot be decoded still fails, without a second try', () => withOldSafari(async (calls) => {
  await assert.rejects(compressImage('broken'), /could not be decoded/);
  assert.equal(calls.length, 1);
}));
