'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const H = require('../src/shared/history');
const MIN = 60000;
const was = (text, title = 'T', at = 1) => ({ at, title, text });

test('only what changed is kept', () => {
  assert.deepEqual(H.change('one two three', 'one 2 three'), [4, 3, '2']);
  assert.deepEqual(H.change('aaa', 'aaaa'), [3, 0, 'a']);
  assert.deepEqual(H.change('', 'x'), [0, 0, 'x']);
  assert.deepEqual(H.change('abc', ''), [0, 3, '']);
});

test('an emoji is never cut in half', () => {
  for (const [a, b] of [['x😀y', 'x😁y'], ['😀', '😀😀'], ['a😀', 'a😁'], ['😀b', '🚀b']]) {
    const [from, cut, put] = H.change(a, b);
    assert.equal(a.slice(0, from) + put + a.slice(from + cut), b);
    assert.doesNotMatch(put, /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/);
  }
});

test('a prompt can go back to every version', () => {
  const h = {};
  H.note(h, 'a', was('one'), { title: 'T', text: 'one two' }, 20 * MIN);
  H.note(h, 'a', was('one two'), { title: 'T', text: 'one two three' }, 22 * MIN);
  H.note(h, 'a', was('one two three'), { title: 'New', text: 'zero two three' }, 60 * MIN);
  const all = H.versions(H.normalize(JSON.parse(JSON.stringify(h))).a);
  assert.deepEqual(all.map((v) => [v.at / MIN, v.title, v.text]), [[1 / MIN, 'T', 'one'], [22, 'T', 'one two three'], [60, 'New', 'zero two three']]);
  assert.equal(all[1].text.slice(all[1].from, all[1].to), ' two three');
});

test('what was taken back leaves nothing behind', () => {
  const h = {};
  H.note(h, 'a', was('one'), { title: 'T', text: 'one two' }, 20 * MIN);
  H.note(h, 'a', was('one two'), { title: 'T', text: 'one' }, 21 * MIN);
  assert.deepEqual(h, {});
  H.note(h, 'new', was('', ''), { title: '', text: 'first words' }, MIN);
  assert.deepEqual(h, {}, 'a new prompt has no earlier version');
});

test('broken histories are cleaned up, and gone prompts forgotten', () => {
  const good = { at: 1, title: 'T', text: 'abc', steps: [[2, 1, 1, 'x', 'T'], [3, 9, 9, 'y', 'T'], [4, 0, 0, 'z', 'T']] };
  const h = H.normalize({ a: good, b: null, c: { at: 1, text: 'x', steps: 'no' }, d: { at: 1, text: 'x', steps: [] } });
  assert.deepEqual(Object.keys(h), ['a']);
  assert.deepEqual(H.versions(h.a).map((v) => v.text), ['abc', 'axc']);
  assert.equal(H.tidy(h, ['a']), false);
  assert.equal(H.tidy(h, []), true);
  assert.deepEqual(H.normalize('x'), {});
});
