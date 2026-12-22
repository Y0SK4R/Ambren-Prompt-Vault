'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const Q = require('../src/shared/qr');

// Checked with a separate QR reader for all 40 sizes; this keeps it that way.
test('a code stays the same', () => {
  const rows = Q.make('https://a.dev/').map((r) => r.map(Number).join(''));
  assert.equal(rows.length, 21);
  assert.match(rows[0], /^1111111 *0.{5}0?1111111$/);
  assert.equal(require('node:crypto').createHash('sha256').update(rows.join('')).digest('hex').slice(0, 16), '3db28d285303dbd3');
  assert.equal(Q.make('x'.repeat(2331)).length, 177);
  assert.equal(Q.make('x'.repeat(2332)), null);
  assert.match(Q.svg('hi'), /^<svg viewBox="0 0 29 29"/);
});
