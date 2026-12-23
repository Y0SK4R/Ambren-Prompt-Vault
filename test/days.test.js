'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/shared/days');
const PV = require('../src/shared/lib');
const at = (y, m, d, h = 12) => new Date(y, m - 1, d, h).getTime();

test('days are counted by kind', () => {
  const days = {};
  D.add(days, 'copied', at(2026, 12, 22, 0));
  D.add(days, 'copied', at(2026, 12, 22, 23));
  D.add(days, 'saved', at(2026, 12, 22), 5);
  D.add(days, 'saved', at(2026, 12, 23), 0);
  assert.deepEqual(days, { '2026-12-22': [2, 0, 5, 0] });
  assert.deepEqual([undefined, [1], [3], [2, 0, 5, 0], [9]].map(D.level), [0, 1, 2, 2, 3]);
});

test('broken logs are cleaned up', () => {
  assert.deepEqual(D.normalize({ '2026-02-30': [1], nope: [1], '2026-03-01': [1.7, -4, 'x'], '2026-03-02': [0], '2026-03-03': 'hi' }), { '2026-03-01': [1, 0, 0, 0] });
  assert.deepEqual(D.normalize(null), {});
});

test('a row of days goes on until a day is skipped', () => {
  const days = Object.fromEntries(['2026-12-18', '2026-12-20', '2026-12-21'].map((k) => [k, [1, 0, 0, 0]]));
  assert.equal(D.streak(days, at(2026, 12, 21)), 2);
  assert.equal(D.streak(days, at(2026, 12, 22)), 2, 'today can still be added');
  assert.equal(D.streak(days, at(2026, 12, 23)), 0);
  assert.equal(D.streak({}, at(2026, 1, 1)), 0);
});

test('days off do not end a row, but do not count either', () => {
  const days = Object.fromEntries(['2026-12-17', '2026-12-18', '2026-12-21'].map((k) => [k, [1, 0, 0, 0]])); // Thu, Fri, Mon
  assert.equal(D.streak(days, at(2026, 12, 22), [0, 6]), 3);
  assert.equal(D.streak(days, at(2026, 12, 22)), 1);
  assert.equal(D.longest(days, [0, 6]), 3);
  assert.equal(D.longest(days), 2);
  assert.equal(D.longest({}), 0);
  assert.equal(D.streak({}, at(2026, 12, 22), [0, 1, 2, 3, 4, 5]), 0);
});

test('weeks end with this one and start on the right day', () => {
  const w = D.weeks(at(2027, 1, 2), 3, 1); // a Saturday
  assert.deepEqual([w.length, w[0][0], w[2][0], w[2][6]], [3, '2026-12-14', '2026-12-28', '2027-01-03']);
  assert.equal(D.weeks(at(2027, 1, 3), 1, 7)[0][0], '2027-01-03');
  assert.equal(D.weeks(at(2027, 1, 3), 1, 1)[0][0], '2026-12-28');
  assert.equal(D.thisWeek({ '2026-12-28': [1], '2027-01-03': [1], '2026-12-27': [1] }, at(2027, 1, 1), 1), 2);
});

test('a year has all its days once', () => {
  for (const [year, first] of [[2024, 1], [2026, 7], [2028, 6], [2000, 7]]) {
    const all = D.yearWeeks(year, first).flat().filter(Boolean);
    assert.equal(all.length, new Date(year, 1, 29).getMonth() === 1 ? 366 : 365);
    assert.deepEqual([all[0], all.at(-1), new Set(all).size], [`${year}-01-01`, `${year}-12-31`, all.length]);
  }
});

test('earlier days, absences and months are looked up', () => {
  assert.deepEqual(D.sameDayBefore(at(2026, 5, 31)).map((x) => x.key), ['2025-05-31', '2024-05-31', '2023-05-31']);
  assert.equal(D.sameDayBefore(at(2026, 12, 22))[0].key, '2026-11-22');
  assert.equal(D.daysAway({ '2026-12-19': [1] }, at(2026, 12, 22)), 3);
  assert.equal(D.daysAway({}, at(2026, 12, 22)), null);
  const uses = {};
  D.use(uses, 'a', at(2026, 11, 3));
  D.use(uses, 'a', at(2026, 11, 4));
  D.use(uses, 'b', at(2026, 12, 4));
  assert.deepEqual(D.recap({ '2026-11-03': [2, 0, 0, 0], '2026-11-04': [1, 4, 0, 0], '2026-12-04': [9, 0, 0, 0] }, uses, '2026-11'), { active: 2, counts: [3, 4, 0, 0], busiest: '2026-11-04', longest: 2, month: '2026-11', most: { id: 'a', times: 2 }, top: [{ id: 'a', times: 2 }] });
  assert.deepEqual(D.recap({}, {}, '2026-11').busiest, null);
  assert.deepEqual(D.normalizeUses({ '2026-11': { a: 2, b: 'x' }, nope: { a: 1 } }), { '2026-11': { a: 2 } });
  assert.deepEqual(D.normalizeNotes({ '2026-11-01': 'hi', x: 'no', '2026-11-02': ' ' }), { '2026-11-01': 'hi' });
});

test('a library from before the calendar gets one from the dates of its items', () => {
  const lib = PV.normalizeLibrary({ prompts: [
    { id: 'a', content: 'x', createdAt: at(2026, 12, 1), updatedAt: at(2026, 12, 3), lastUsedAt: at(2026, 12, 5) },
    { id: 'b', kind: 'link', url: 'https://a.com', createdAt: at(2026, 12, 1), updatedAt: at(2026, 12, 1) }
  ] });
  assert.deepEqual(lib.days, { '2026-12-01': [0, 1, 1, 0], '2026-12-03': [0, 1, 0, 0], '2026-12-05': [1, 0, 0, 0] });
  assert.deepEqual(PV.normalizeLibrary({ prompts: lib.prompts, days: {} }).days, {}, 'only once');
  assert.deepEqual(PV.createDefaultLibrary().days, {}, 'the examples are not something you did');
});

test('importing keeps the days of both', () => {
  const base = PV.normalizeLibrary({ days: { '2026-12-01': [2, 0, 0, 0] } });
  const { lib } = PV.mergeLibraries(base, { days: { '2026-12-01': [1, 3, 0, 0], '2026-12-02': [1, 0, 0, 0] } });
  assert.deepEqual(lib.days, { '2026-12-01': [2, 3, 0, 0], '2026-12-02': [1, 0, 0, 0] });
});

test('the prompt of the day stays the same all day', () => {
  const lib = PV.normalizeLibrary({ prompts: Array.from({ length: 20 }, (_, i) => ({ id: 'p' + i, title: 't' + i })) });
  const id = (t) => PV.dailyPrompt(lib, t).id;
  assert.equal(id(at(2026, 12, 22, 1)), id(at(2026, 12, 22, 22)));
  assert.ok(new Set(Array.from({ length: 30 }, (_, i) => id(at(2026, 12, 1 + i)))).size > 8);
  assert.equal(PV.dailyPrompt(PV.normalizeLibrary({ prompts: [{ id: 'a', title: 'a' }] }), 0), null, 'not with one or two');
});

test('the parts of the home screen are all there, once', () => {
  const home = PV.normalizeSettings({ home: [{ id: 'links', size: 'large' }, { id: 'links' }, { id: 'nope' }, { id: 'calendar', off: true, size: 'x' }] }).home;
  assert.deepEqual(home.slice(0, 2), [{ id: 'links', size: 'large', off: false }, { id: 'calendar', size: 'medium', off: true }]);
  assert.deepEqual(home.map((h) => h.id).sort(), Object.keys(PV.HOME_PARTS).sort());
  assert.equal(PV.normalizeSettings({}).home[0].id, 'calendar');
});

test('a whole year in numbers', () => {
  const days = { '2025-12-31': [9, 0, 0, 0], '2026-01-02': [1, 0, 0, 0], '2026-05-01': [2, 1, 0, 0], '2026-05-02': [1, 0, 0, 0] };
  const uses = { '2025-12': { a: 9 }, '2026-01': { a: 1, b: 1 }, '2026-05': { b: 3 } };
  const r = D.recap(days, uses, '2026');
  assert.deepEqual([r.active, r.counts, r.busiest, r.month, r.longest], [3, [4, 1, 0, 0], '2026-05-01', '2026-05', 2]);
  assert.deepEqual(r.top, [{ id: 'b', times: 4 }, { id: 'a', times: 1 }]);
  assert.deepEqual([D.recap({}, {}, '2026').month, D.recap({}, {}, '2026').most], [null, null]);
});
