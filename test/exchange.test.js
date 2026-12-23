'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Lib = require('../src/shared/lib');
const Sync = require('../src/shared/sync');
const Exchange = require('../src/shared/exchange');

const T = Date.UTC(2026, 11, 23, 12);
const copy = (v) => JSON.parse(JSON.stringify(v));
const text = (id, more) => ({ id, title: id, content: `Text of ${id}`, createdAt: T, updatedAt: T, ...more });

/** A device: what's in memory, and what's on its disk. `crash` drops what wasn't saved. */
function device(prompts, categories = []) {
  let lib = Lib.normalizeLibrary({ prompts, categories, days: {} }, T);
  let disk = copy(lib);
  const files = {};
  const d = {
    backups: 0,
    broken: false,
    get lib() {
      return lib;
    },
    app: {
      lib: () => lib,
      mark: () => Sync.mark(Sync.share(lib)),
      takeIn: (state, lost, now) => Sync.apply(lib, state, null, now, lost),
      async save() {
        if (d.broken) return false;
        disk = copy(lib);
        return true;
      },
      async backUp() {
        d.backups++;
      }
    },
    peers: { load: async (id) => copy(files[id] || null), save: async (id, value) => void (files[id] = copy(value)) },
    crash: () => (lib = Lib.normalizeLibrary(copy(disk), T)),
    find: (id) => lib.prompts.find((p) => p.id === id),
    write: (id, content, at) => Object.assign(d.find(id), { content, updatedAt: at })
  };
  return d;
}

/** Asks like over the network. `cut` loses the answer after the computer has worked on it. */
const line = (pc, { cut, log = [], id = 'phone1' } = {}) => async (message) => {
  log.push(message.type);
  const reply = copy(await Exchange.answer(pc.app, pc.peers, id, copy(message)));
  if (cut) throw 'cut';
  if (reply.failed) throw 'failed';
  return reply;
};
const same = (a, b) => assert.equal(a.app.mark(), b.app.mark());

test('an empty phone gets everything, once', async () => {
  const pc = device([text('a'), text('b')], [{ id: 'c1', name: 'Work', color: 'blue' }]);
  const phone = device([], [{ id: 'x', name: 'Writing', color: 'pink' }]);
  assert.equal(await Exchange.exchange(phone.app, line(pc)), 'done');
  same(pc, phone);
  assert.deepEqual(phone.lib.categories.map((c) => c.name), ['Work'], 'a new phone’s own categories aren’t anyone’s choice');
  assert.deepEqual([pc.backups, phone.backups], [1, 1]);
  const log = [];
  assert.equal(await Exchange.exchange(phone.app, line(pc, { log })), 'same');
  assert.deepEqual(log, ['look'], 'nothing new costs one small question');
  assert.deepEqual([pc.backups, phone.backups], [1, 1]);
});

test('changes go both ways', async () => {
  const pc = device([text('a'), text('b')]);
  const phone = device([]);
  await Exchange.exchange(phone.app, line(pc));
  pc.write('a', 'From the computer', T + 5);
  phone.find('b').favorite = true;
  phone.find('b').useCount += 2;
  await Exchange.exchange(phone.app, line(pc));
  same(pc, phone);
  assert.deepEqual([phone.find('a').content, pc.find('b').favorite, pc.find('b').useCount], ['From the computer', true, 2]);
  pc.find('a').deletedAt = T + 9;
  assert.equal(await Exchange.exchange(phone.app, line(pc)), 'done');
  assert.equal(phone.find('a').deletedAt, T + 9);
});

test('a lost answer, a crash and a full disk count nothing twice', async () => {
  const pc = device([text('a')]);
  const phone = device([]);
  await Exchange.exchange(phone.app, line(pc));
  phone.find('a').useCount += 3;
  await assert.rejects(Exchange.exchange(phone.app, line(pc, { cut: true })));
  assert.equal(pc.find('a').useCount, 3);
  pc.find('a').useCount += 1;
  await Exchange.exchange(phone.app, line(pc));
  same(pc, phone);
  assert.equal(phone.find('a').useCount, 4);

  phone.find('a').useCount += 1;
  phone.app.save();
  pc.broken = true;
  await assert.rejects(Exchange.exchange(phone.app, line(pc)));
  pc.crash();
  pc.broken = false;
  assert.equal(pc.find('a').useCount, 4, 'it was never kept');
  await Exchange.exchange(phone.app, line(pc));
  same(pc, phone);
  assert.equal(pc.find('a').useCount, 5);

  phone.find('a').useCount += 1;
  phone.app.save();
  phone.broken = true;
  await assert.rejects(Exchange.exchange(phone.app, line(pc)));
  phone.crash();
  phone.broken = false;
  await Exchange.exchange(phone.app, line(pc));
  same(pc, phone);
  assert.equal(pc.find('a').useCount, 6);
});

test('what’s written while the answer is on its way stays', async () => {
  const pc = device([text('a'), text('b')]);
  const phone = device([]);
  await Exchange.exchange(phone.app, line(pc));
  pc.write('a', 'New on the computer', T + 5);
  const slow = line(pc);
  await Exchange.exchange(phone.app, async (m) => {
    const reply = await slow(m);
    if (m.type === 'sync') phone.write('b', 'Typed meanwhile', T + 6);
    return reply;
  });
  assert.deepEqual([phone.find('a').content, phone.find('b').content], ['New on the computer', 'Typed meanwhile']);
  await Exchange.exchange(phone.app, line(pc));
  same(pc, phone);
  assert.equal(pc.find('b').content, 'Typed meanwhile');
});

test('a phone that was cut off, and one with another version', async () => {
  const pc = device([text('a')]);
  const phone = device([text('b')]);
  assert.equal(await Exchange.exchange(phone.app, async () => ({ gone: true })), 'gone');
  assert.equal(await Exchange.exchange(phone.app, async () => ({ erase: true })), 'erase');
  await assert.rejects(Exchange.exchange(phone.app, async () => ({ protocol: Sync.PROTOCOL + 1 })), (e) => /different versions/.test(e));
  assert.deepEqual(await Exchange.answer(pc.app, pc.peers, 'x', { protocol: 99, type: 'sync', state: {} }), { protocol: Sync.PROTOCOL });
  assert.deepEqual([phone.lib.prompts.length, pc.lib.prompts.length], [1, 1]);
});

test('three phones that change things at once end up the same', async () => {
  const pc = device([text('a'), text('b')]);
  const phones = [1, 2, 3].map(() => device([]));
  const go = async () => {
    for (const [i, p] of phones.entries()) await Exchange.exchange(p.app, line(pc, { id: `phone${i}` }));
  };
  await go();
  phones.forEach((p, i) => {
    p.lib.prompts.push(Lib.normalizePrompt ? Lib.normalizePrompt(text(`new${i}`), T) : Lib.newPrompt(text(`new${i}`), T));
    p.find('a').useCount += 1;
  });
  await go();
  await go();
  phones.forEach((p) => same(pc, p));
  assert.deepEqual([pc.lib.prompts.length, pc.find('a').useCount], [5, 3]);
});
