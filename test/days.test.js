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

test('the week ends today, across months and years', () => {
  assert.deepEqual(D.week(at(2027, 1, 2)), ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
});

test('months start at the first day used and line up with the weekdays', () => {
  const m = D.months({ '2026-08-09': [1, 0, 0, 0] }, at(2026, 12, 22));
  assert.equal(m.length, 5);
  assert.deepEqual([m[0].month, m[4].month, m[4].keys.length], [7, 11, 31]);
  assert.equal(m[4].lead, 1, 'December 1, 2026 is a Tuesday');
  assert.equal(D.months({}, at(2026, 12, 22), 7)[2].lead, 2);
  assert.equal(D.months({}, at(2026, 1, 31)).length, 3);
  assert.equal(D.months({}, at(2026, 1, 31), 1, 2).length, 4);
  assert.equal(D.months({ '1999-01-01': [1, 0, 0, 0] }, at(2026, 1, 31)).length, 120);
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
