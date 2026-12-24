'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Lib = require('../src/shared/lib');
const History = require('../src/shared/history');
const Sync = require('../src/shared/sync');

const T = Date.UTC(2026, 11, 23, 12);
const MIN = 60000;
const HOUR = 60 * MIN;
const text = (id, more) => ({ id, title: id, content: `Text of ${id}`, createdAt: T, updatedAt: T, ...more });
const link = (id, url, more) => ({ id, kind: 'link', url, title: id, createdAt: T, updatedAt: T, ...more });
const library = (prompts, more) => Lib.normalizeLibrary({ categories: [{ id: 'c1', name: 'Work', color: 'blue' }], prompts, days: {}, ...more }, T);
const state = (prompts, more) => Sync.share(library(prompts, more));
const find = (s, id) => s.prompts.find((p) => p.id === id);
const ids = (s) => s.prompts.map((p) => p.id);

/** What comes out when a phone and a computer both start from `base` and each does something. */
function both(base, mine, theirs, ahead) {
  const [m, t] = [library(base), library(base)];
  mine(m, find(m, 'a'));
  theirs(t, find(t, 'a'));
  return Sync.merge(state(base), Sync.share(m), Sync.share(t), ahead);
}
const write = (p, content, at) => Object.assign(p, { content, updatedAt: at });

test('different changes to one prompt both survive', () => {
  const { state: s, lost } = both(
    [text('a')],
    (_, a) => write(a, 'New text', T + HOUR),
    (_, a) => Object.assign(a, { favorite: true, tags: ['x'], pinned: true, categoryId: 'c1' })
  );
  const a = find(s, 'a');
  assert.deepEqual([a.content, a.favorite, a.tags, a.pinned, a.categoryId], ['New text', true, ['x'], true, 'c1']);
  assert.equal(lost.length, 0);
});

test('of two texts the newest stays and the other is kept', () => {
  for (const [mineAt, theirsAt, winner, loser] of [[2, 1, 'mine', 'theirs'], [1, 2, 'theirs', 'mine']]) {
    const { state: s, lost } = both([text('a')], (_, a) => write(a, 'mine', T + mineAt * HOUR), (_, a) => write(a, 'theirs', T + theirsAt * HOUR));
    assert.equal(find(s, 'a').content, winner);
    assert.deepEqual(lost, [{ id: 'a', at: T + HOUR, title: 'a', text: loser }]);
  }
});

test('the title and the text are separate changes', () => {
  const { state: s, lost } = both([text('a')], (_, a) => Object.assign(a, { title: 'New', updatedAt: T + 1 }), (_, a) => write(a, 'Other', T + 2));
  assert.deepEqual([find(s, 'a').title, find(s, 'a').content, lost.length], ['New', 'Other', 0]);
});

test('a phone with a wrong clock doesn’t win because of it', () => {
  const { state: s } = both([text('a')], (_, a) => write(a, 'later', T + 2 * HOUR), (_, a) => write(a, 'earlier', T + HOUR + 9 * HOUR), 9 * HOUR);
  assert.equal(find(s, 'a').content, 'later');
  const { state: alone } = both([text('a')], () => {}, (_, a) => write(a, 'x', T + 10 * HOUR), 9 * HOUR);
  assert.equal(find(alone, 'a').updatedAt, T + HOUR, 'the time is put right');
});

test('deleting', () => {
  const bin = (at) => (_, a) => (a.deletedAt = at);
  const nothing = () => {};
  const remove = (l) => (l.prompts = l.prompts.filter((p) => p.id !== 'a'));
  const edit = (at) => (_, a) => write(a, 'edited', at);
  const base = [text('a'), text('b')];
  for (const swap of [false, true]) {
    const go = (x, y) => (swap ? both(base, y, x) : both(base, x, y)).state;
    assert.equal(find(go(bin(T + HOUR), nothing), 'a').deletedAt, T + HOUR);
    assert.equal(find(go(bin(T + HOUR), (_, a) => (a.favorite = true)), 'a').deletedAt, T + HOUR);
    assert.equal(find(go(bin(T + HOUR), edit(T + 1)), 'a').deletedAt, T + HOUR, 'edited before that');
    const back = find(go(bin(T + HOUR), edit(T + 2 * HOUR)), 'a');
    assert.deepEqual([back.deletedAt, back.content], [null, 'edited'], 'edited after that');
    assert.deepEqual(ids(go(remove, nothing)), ['b']);
    assert.deepEqual(ids(go(remove, edit(T + 1))), ['a', 'b'], 'what was edited isn’t lost');
    assert.deepEqual(ids(go(remove, bin(T + 1))), ['b']);
    assert.deepEqual(ids(go(remove, remove)), ['b']);
    assert.equal(find(go(bin(T + HOUR), bin(T + 2 * HOUR)), 'a').deletedAt, T + 2 * HOUR);
  }
  const old = [text('a', { deletedAt: T })];
  assert.equal(find(both(old, (_, a) => (a.deletedAt = null), nothing).state, 'a').deletedAt, null);
  assert.equal(find(both(old, nothing, (_, a) => (a.deletedAt = null)).state, 'a').deletedAt, null);
});

test('counters add up what each side did', () => {
  const more = { days: { '2026-12-23': [5, 0, 0, 0] }, uses: { '2026-12': { a: 5 } } };
  const base = state([text('a', { useCount: 5 })], more);
  const side = (n) => state([text('a', { useCount: 5 + n, lastUsedAt: T + n })], { days: { '2026-12-23': [5 + n, 0, n, 0] }, uses: { '2026-12': { a: 5 + n } } });
  const { state: s } = Sync.merge(base, side(2), side(3));
  assert.deepEqual([find(s, 'a').useCount, find(s, 'a').lastUsedAt], [10, T + 3]);
  assert.deepEqual([s.days['2026-12-23'], s.uses['2026-12'].a], [[10, 0, 5, 0], 10]);
});

test('categories', () => {
  const base = [text('a', { categoryId: 'c1' })];
  const cat = (id, name) => ({ id, name, color: 'red' });
  let s = both(base, (l) => (l.categories[0].name = 'Job'), (l) => (l.categories[0].color = 'red')).state;
  assert.deepEqual(s.categories, [cat('c1', 'Job')]);
  s = both(base, (l) => l.categories.push(cat('m', 'Ideas')), (l, a) => (l.categories.push(cat('t', 'ideas')), (a.categoryId = 't'))).state;
  assert.deepEqual([s.categories.length, find(s, 'a').categoryId], [2, 'm'], 'the same name is one category');
  s = both(base, (l) => (l.categories = []), () => {}).state;
  assert.deepEqual([s.categories.length, find(s, 'a').categoryId], [0, null]);
  s = both(base, () => {}, (l) => l.categories.unshift(cat('n', 'New'))).state;
  assert.deepEqual(s.categories.map((c) => c.id), ['n', 'c1'], 'the order comes along');
});

test('settings of the person are shared, those of the device aren’t', () => {
  const s = both([], (l) => (l.settings.name = 'Sam'), (l) => Object.assign(l.settings, { goal: 6, theme: 'dark' })).state;
  assert.deepEqual([s.settings.name, s.settings.goal, s.settings.theme], ['Sam', 6, undefined]);
});

test('notes on a day', () => {
  const s = Sync.merge(state([]), state([], { dayNotes: { '2026-12-23': 'one' } }), state([], { dayNotes: { '2026-12-23': 'two', '2026-12-22': 'x' } })).state;
  assert.deepEqual(s.dayNotes, { '2026-12-23': 'one · two', '2026-12-22': 'x' });
});

test('the first time nothing is lost and nothing is there twice', () => {
  const [mine, theirs] = [Lib.createDefaultLibrary(T), Lib.createDefaultLibrary(T + 1)];
  mine.prompts.push(Lib.normalizePrompt(link('m', 'https://example.com/a', { useCount: 2 })), Lib.normalizePrompt(text('only mine')));
  theirs.prompts.push(Lib.normalizePrompt(link('t', 'https://www.example.com/a/', { useCount: 1 })), Lib.normalizePrompt(text('only theirs')));
  const { state: s } = Sync.merge(null, Sync.share(mine), Sync.share(theirs));
  assert.equal(s.categories.length, 4);
  assert.equal(s.prompts.length, 5 + 3);
  assert.equal(find(s, 'm').useCount, 3);
  assert.ok(find(s, 'only mine') && find(s, 'only theirs'));
});

test('a prompt that’s in both the first time, as after a backup', () => {
  const { state: s, lost } = Sync.merge(null, state([text('a', { content: 'old', useCount: 4 })]), state([text('a', { content: 'new', updatedAt: T + 1, useCount: 3 })]));
  assert.deepEqual([find(s, 'a').content, find(s, 'a').useCount, lost.map((l) => l.text)], ['new', 4, ['old']]);
});

test('the same link saved on both sides becomes one', () => {
  const s = both([], (l) => l.prompts.push(Lib.normalizePrompt(link('m', 'https://example.com'))), (l) => l.prompts.push(Lib.normalizePrompt(link('t', 'https://example.com/')))).state;
  assert.deepEqual(ids(s), ['m']);
});

test('applying keeps the objects, what’s being written and the earlier versions', () => {
  const lib = library([text('a'), text('gone')]);
  const a = lib.prompts[0];
  const blank = Lib.newPrompt({ id: 'blank' }, T);
  lib.prompts.push(blank);
  const history = {};
  const next = state([text('a', { content: 'From the phone', updatedAt: T + HOUR }), text('new')]);
  const { changed, any } = Sync.apply(lib, next, history, T + HOUR, [{ id: 'a', at: T + 1, title: 'a', text: 'What lost' }]);
  assert.ok(any && lib.prompts[0] === a && a.content === 'From the phone' && lib.prompts.includes(blank));
  assert.deepEqual([...changed].sort(), ['a', 'gone', 'new']);
  const texts = History.versions(History.normalize(history).a).map((v) => v.text);
  assert.deepEqual(texts, ['Text of a', 'From the phone', 'What lost', 'From the phone']);
  assert.equal(Sync.apply(lib, next, history, T + HOUR).any, false, 'twice changes nothing');
});

test('what arrives is checked', () => {
  assert.throws(() => Sync.normalize({}));
  assert.throws(() => Sync.normalize(null));
  const s = Sync.normalize({ categories: [], prompts: [{ id: 'x', kind: 'link', url: 'javascript:alert(1)', title: 'x' }] });
  assert.equal(s.prompts[0].kind, undefined);
});

/* ---------- whole exchanges ---------- */

/** A computer with up to three devices. Answers and questions can get lost on the way. */
function world(devices, random) {
  const computer = { lib: library([]), memory: {} };
  const phones = devices.map((id) => ({ id, lib: library([]), base: null, ahead: Math.round((random() - 0.5) * 10) * HOUR }));
  const exchange = (phone, now, trouble, during) => {
    const sent = Sync.share(phone.lib);
    const message = JSON.parse(JSON.stringify({ mark: phone.base && Sync.mark(phone.base), state: sent, now: now + phone.ahead }));
    if (trouble === 'question') return;
    const { state: s, lost, memory } = Sync.answer(computer.memory[phone.id], computer.lib, message, now, phone.id);
    Sync.apply(computer.lib, s, {}, now, lost, phone.id);
    computer.memory[phone.id] = JSON.parse(JSON.stringify(memory));
    if (during) during();
    if (trouble === 'answer') return;
    const got = Sync.normalize(JSON.parse(JSON.stringify(s)));
    Sync.apply(phone.lib, Sync.merge(sent, Sync.share(phone.lib), got).state, {}, now);
    phone.base = got;
  };
  return { computer, phones, exchange };
}

test('an answer that got lost changes nothing about the result', () => {
  const { computer, phones, exchange } = world(['p'], () => 0.5);
  const [p] = phones;
  p.lib.prompts.push(Lib.normalizePrompt(text('a')));
  exchange(p, T);
  const copy = (lib) => (lib.prompts[0].useCount++, (lib.days = { '2026-12-23': [((lib.days['2026-12-23'] || [0])[0] || 0) + 1, 0, 0, 0] }));
  copy(p.lib);
  copy(computer.lib);
  for (let i = 0; i < 3; i++) exchange(p, T + i, 'answer');
  copy(p.lib);
  exchange(p, T + 5);
  exchange(p, T + 6);
  for (const lib of [computer.lib, p.lib]) assert.deepEqual([lib.prompts[0].useCount, lib.days['2026-12-23'][0]], [3, 3]);
});

function numbers(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('three devices, a bad network and hundreds of changes end the same everywhere', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const random = numbers(seed);
    const any = (list) => list[Math.floor(random() * list.length)];
    const { computer, phones, exchange } = world(['p', 'q', 'r'], random);
    let now = T;
    let made = 0;
    let copies = 0;
    const act = (lib, ahead) => {
      const p = any(lib.prompts);
      const at = now + ahead;
      const does = any(['new', 'write', 'write', 'star', 'bin', 'back', 'copy', 'copy', 'category', 'file', 'link']);
      if (does === 'new') lib.prompts.push(Lib.newPrompt({ id: `n${made}`, content: `text ${made++}` }, at));
      else if (does === 'link') lib.prompts.push(Lib.newPrompt({ id: `n${made++}`, kind: 'link', url: `https://example.com/${Math.floor(random() * 9)}` }, at));
      else if (does === 'category') lib.categories.push({ id: `c${made++}`, name: any(['Ideas', 'Work', 'Home']) + made, color: 'red' });
      else if (!p) return;
      else if (does === 'write') write(p, `written ${made++}`, at);
      else if (does === 'star') p.favorite = !p.favorite;
      else if (does === 'bin') p.deletedAt = at;
      else if (does === 'back') p.deletedAt = null;
      else if (does === 'file' && !Lib.isLink(p)) p.categoryId = any(lib.categories.map((c) => c.id));
      else if (does === 'copy') {
        copies++;
        const day = lib.days['2026-12-23'] || (lib.days['2026-12-23'] = [0, 0, 0, 0]);
        day[0]++;
      }
    };
    phones.forEach((p) => exchange(p, now));
    for (let i = 0; i < 150; i++) {
      now += Math.floor(random() * 5 * MIN);
      if (random() < 0.7) {
        const where = any([null, ...phones]);
        act(where ? where.lib : computer.lib, where ? where.ahead : 0);
      } else {
        const phone = any(phones);
        exchange(phone, now, any(['', '', 'question', 'answer']), random() < 0.3 ? () => act(phone.lib, phone.ahead) : null);
      }
    }
    // Everyone gets everything after two quiet rounds.
    for (let i = 0; i < 2; i++) phones.forEach((p) => exchange(p, (now += 1000)));
    const end = Sync.share(computer.lib);
    phones.forEach((p) => assert.deepEqual(Sync.share(p.lib), end, `seed ${seed}, ${p.id}`));
    assert.equal((end.days['2026-12-23'] || [0])[0], copies, `seed ${seed}: every copy is counted once`);
    phones.forEach((p) => {
      const mark = Sync.mark(p.base);
      exchange(p, (now += 1000));
      assert.equal(Sync.mark(p.base), mark, 'and then it’s quiet');
    });
  }
});

test('a category that stays off the phones comes and goes without losing anything', () => {
  for (let seed = 1; seed <= 150; seed++) {
    const random = numbers(seed * 7);
    const any = (list) => list[Math.floor(random() * list.length)];
    const { computer, phones, exchange } = world(['p', 'q'], random);
    phones.forEach((p) => (p.ahead = 0));
    let now = T;
    let made = 0;
    const alive = new Map(); // id: the texts it has had
    computer.lib.categories.push({ id: 'secret', name: 'Secret', color: 'red' });
    phones.forEach((p) => exchange(p, now));
    const off = () => computer.lib.categories.find((c) => c.id === 'secret').off;
    for (let i = 0; i < 120; i++) {
      now += Math.floor(random() * 5 * MIN);
      const r = random();
      if (r < 0.12) {
        const c = computer.lib.categories.find((x) => x.id === 'secret');
        if (c.off) delete c.off;
        else c.off = true;
      } else if (r < 0.6) {
        const { lib } = any([computer, ...phones]);
        const does = any(['new', 'write', 'move', 'copy']);
        const p = any(lib.prompts);
        if (does === 'new') {
          lib.prompts.push(Lib.newPrompt({ id: `n${made}`, content: `text ${made}`, categoryId: any(lib.categories.map((c) => c.id)) }, now));
          alive.set(`n${made++}`, 0);
        } else if (!p) continue;
        else if (does === 'write') write(p, `written ${made++}`, now);
        else if (does === 'move') p.categoryId = any(lib.categories.map((c) => c.id));
        else {
          p.useCount++;
          alive.set(p.id, alive.get(p.id) + 1);
        }
      } else exchange(any(phones), now, any(['', '', 'question', 'answer']));
    }
    for (let i = 0; i < 3; i++) phones.forEach((p) => exchange(p, (now += 1000)));
    assert.deepEqual(computer.lib.prompts.map((p) => p.id).sort(), [...alive.keys()].sort(), `seed ${seed}: everything is on the computer`);
    phones.forEach((p) => {
      assert.deepEqual(Sync.share(p.lib), Sync.share(computer.lib, p.id), `seed ${seed}`);
      if (off()) assert.ok(!JSON.stringify(p.lib).includes('Secret') && !p.lib.prompts.some((x) => computer.lib.prompts.find((c) => c.id === x.id).categoryId === 'secret'), `seed ${seed}: it’s gone from the phone`);
    });
    const counts = (lib) => Object.fromEntries(lib.prompts.map((p) => [p.id, p.useCount]));
    const c = counts(computer.lib);
    alive.forEach((n, id) => assert.ok(c[id] >= n, `seed ${seed}: no copy is lost`));
  }
});

test('versions with a name come together, and one that’s removed stays away', () => {
  const v = (id, name = id) => ({ id, name, at: T, title: 't', text: id });
  const { state: s } = both([text('a', { saved: [v('1'), v('2'), v('3')] })], (_, a) => (a.saved = [v('1', 'renamed'), v('2'), v('4')]), (_, a) => (a.saved = [v('1'), v('3'), v('5')]));
  assert.deepEqual(find(s, 'a').saved.map((x) => x.name), ['renamed', '4', '5']);
  const gone = both([text('a', { saved: [v('1')], bot: 'Claude', limit: { n: 5, by: 'words' } })], (_, a) => delete a.saved, (_, a) => delete a.bot).state;
  assert.deepEqual([find(gone, 'a').saved, find(gone, 'a').bot, find(gone, 'a').limit], [undefined, undefined, { n: 5, by: 'words' }]);
});

test('where the last words were written goes by when, also when a clock is wrong', () => {
  const at = (when) => (l, a) => (l.settings.lastWrite = { id: a.id, at: 3, words: 'abc', when: T + when * HOUR, on: 'phone' });
  const last = (mine, theirs) => (both([text('a')], at(mine), at(theirs + 3), 3 * HOUR).state.settings.lastWrite.when - T) / HOUR;
  assert.equal(last(5, 4), 5);
  assert.equal(last(5, 6), 6);
});
