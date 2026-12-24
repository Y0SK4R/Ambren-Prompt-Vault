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
    arrived: [],
    broken: false,
    how: { bring: true, give: true },
    get lib() {
      return lib;
    },
    app: {
      lib: () => lib,
      mark: (device) => Sync.mark(Sync.share(lib, device)),
      choose: async () => d.how,
      takeIn: (state, lost, now, device) => Sync.apply(lib, state, null, now, lost, device),
      async save() {
        if (d.broken) return false;
        disk = copy(lib);
        return true;
      },
      received: (parcels, from) => d.arrived.push(...parcels.map((p) => `${from}: ${p.text}`)),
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

const parcel = (id, text, more) => ({ id, title: id, text, link: false, at: T, ...more });

test('something sent arrives once, whatever happens to the connection', async () => {
  const pc = device([text('a')]);
  const phone = device([]);
  await Exchange.send(phone.app, 'computer', parcel('1', 'first'));
  await assert.rejects(Exchange.exchange(phone.app, async () => { throw 'away'; }));
  phone.crash();
  assert.equal(Exchange.waiting(phone.app, 'computer').length, 1, 'it waits');
  await assert.rejects(Exchange.exchange(phone.app, line(pc, { cut: true })));
  assert.deepEqual(pc.arrived, ['phone1: first']);
  await Exchange.exchange(phone.app, line(pc));
  await Exchange.exchange(phone.app, line(pc));
  assert.deepEqual(pc.arrived, ['phone1: first'], 'sent again, but not there twice');
  assert.deepEqual(phone.lib.settings.outbox, {});

  await Exchange.send(pc.app, 'phone1', parcel('2', 'https://example.com', { link: true }));
  await Exchange.send(pc.app, 'phone2', parcel('3', 'for another'));
  await assert.rejects(Exchange.exchange(phone.app, line(pc, { cut: true })));
  assert.deepEqual(phone.arrived, []);
  assert.equal(await Exchange.exchange(phone.app, line(pc)), 'same');
  assert.deepEqual(phone.arrived, ['computer: https://example.com']);
  phone.crash();
  await Exchange.exchange(phone.app, line(pc));
  await Exchange.exchange(phone.app, line(pc));
  assert.deepEqual(phone.arrived, ['computer: https://example.com']);
  assert.deepEqual(Object.keys(pc.lib.settings.outbox), ['phone2'], 'what’s for another phone stays');
});

test('you go on where you wrote last, on whichever device that was', async () => {
  const pc = device([text('a'), text('b')]);
  const phone = device([]);
  await Exchange.exchange(phone.app, line(pc));
  pc.lib.settings.lastWrite = { id: 'a', at: 3, when: T + 1000, words: 'Tex', on: 'computer' };
  phone.write('b', 'New on the phone', T + 5000);
  phone.lib.settings.lastWrite = { id: 'b', at: 7, when: T + 5000, words: 'New on ', on: 'phone' };
  await Exchange.exchange(phone.app, line(pc));
  assert.deepEqual([pc, phone].map((d) => d.lib.settings.lastWrite.id), ['b', 'b']);
  assert.equal(pc.lib.settings.lastWrite.on, 'phone');
  same(pc, phone);
  pc.lib.settings.lastWrite = { id: 'a', at: 5, when: T + 9000, words: 'Text ', on: 'computer' };
  assert.equal(await Exchange.exchange(phone.app, line(pc)), 'done');
  assert.deepEqual([phone.lib.settings.lastWrite.id, phone.lib.settings.lastWrite.at], ['a', 5]);
});

test('going back to a backup on the phone reaches the computer, and what’s new there stays', async () => {
  const pc = device([text('a'), text('b'), text('old')]);
  const phone = device([]);
  await Exchange.exchange(phone.app, line(pc));
  const backup = copy(phone.lib);
  phone.write('a', 'Changed for the worse', T + 1000);
  phone.lib.prompts = phone.lib.prompts.filter((p) => p.id !== 'old');
  await Exchange.exchange(phone.app, line(pc));
  assert.equal(pc.find('a').content, 'Changed for the worse');
  assert.equal(pc.find('old'), undefined);
  // The computer goes on while the phone goes back.
  pc.write('b', 'Written meanwhile', T + 2000);
  pc.lib.prompts.push(Lib.normalizePrompt(text('new'), T));
  phone.lib.prompts = backup.prompts;
  await Exchange.exchange(phone.app, line(pc));
  same(pc, phone);
  assert.deepEqual(pc.lib.prompts.map((p) => p.id).sort(), ['a', 'b', 'new', 'old']);
  assert.deepEqual(['a', 'b'].map((id) => pc.find(id).content), ['Text of a', 'Written meanwhile']);
});

test('the first time you choose what comes along', async () => {
  const cats = (id) => [{ id: `w${id}`, name: 'Work', color: 'blue' }, { id: `own${id}`, name: `Own ${id}`, color: 'red' }];
  for (const [bring, give] of [[true, true], [true, false], [false, true], [false, false]]) {
    const pc = device([text('p1', { categoryId: 'ownpc' }), text('p2'), text('both', { id: 'x1', title: 'Same', content: 'Same' })], cats('pc'));
    const phone = device([text('m1', { categoryId: 'ownm' }), text('m2'), text('both', { id: 'x2', title: 'Same', content: 'Same' })], cats('m'));
    phone.how = { bring, give };
    pc.lib.settings.lastWrite = { id: 'p2', at: 1, when: T, words: 'T', on: 'computer' };
    // The connection breaks twice before it works.
    await assert.rejects(Exchange.exchange(phone.app, async (m) => (m.type === 'meet' ? line(pc)(m) : Promise.reject('cut'))));
    phone.crash();
    phone.how = null; // it isn't asked again
    await assert.rejects(Exchange.exchange(phone.app, line(pc, { cut: true })));
    pc.crash();
    pc.lib.prompts.push(Lib.normalizePrompt(text('new'), T));
    const seen = [];
    await Exchange.exchange(phone.app, async (m) => (seen.push(m), line(pc)(m)));
    const on = (d) => d.lib.prompts.map((p) => p.title).sort();
    const say = JSON.stringify([bring, give]);
    assert.deepEqual(on(pc), ['Same', ...(give ? ['m1', 'm2'] : []), 'new', 'p1', 'p2'], say);
    assert.deepEqual(on(phone), ['Same', 'm1', 'm2', 'new', ...(bring ? ['p1', 'p2'] : [])], say);
    if (!give) assert.ok(!/m1|m2|Own m/.test(JSON.stringify(seen)), 'it never leaves the phone');
    if (!bring) assert.ok(!/p1|p2|Own pc/.test(JSON.stringify(phone.lib)));
    assert.equal(phone.lib.categories.filter((c) => c.name === 'Work').length, 1, say + JSON.stringify([phone.lib.categories, pc.lib.categories]));
    assert.equal(phone.lib.settings.joining, null);
    assert.equal(await Exchange.exchange(phone.app, line(pc)), 'same', say);
    // Later it's shared after all.
    [[pc, 'phone1'], [phone, 'computer']].forEach(([d, from]) => d.lib.prompts.forEach((p) => Sync.setApart(p, from, false)));
    await Exchange.exchange(phone.app, line(pc));
    assert.deepEqual(on(phone), on(pc), say);
    assert.equal(on(pc).length, 6);
    assert.deepEqual(phone.lib.categories.map((c) => c.name).sort(), ['Own m', 'Own pc', 'Work']);
  }
});

test('nothing happens until you chose, and an empty side asks nothing', async () => {
  const pc = device([text('a')]);
  const phone = device([text('b')]);
  phone.how = null;
  assert.equal(await Exchange.exchange(phone.app, line(pc)), 'choose');
  assert.deepEqual([pc.lib.prompts.length, phone.lib.prompts.length, pc.backups], [1, 1, 0]);
  const empty = device([]);
  assert.equal(await Exchange.exchange(phone.app, line(empty)), 'done');
  assert.deepEqual(empty.lib.prompts.map((p) => p.id), ['b']);
});

test('what stays off one phone still goes to another', async () => {
  const pc = device([text('a'), text('b')]);
  const one = device([text('m')]);
  one.how = { bring: false, give: true };
  const two = device([]);
  await Exchange.exchange(one.app, line(pc));
  await Exchange.exchange(two.app, line(pc, { id: 'phone2' }));
  two.write('a', 'Changed on two', T + 5);
  await Exchange.exchange(two.app, line(pc, { id: 'phone2' }));
  await Exchange.exchange(one.app, line(pc));
  assert.deepEqual([one, two, pc].map((d) => d.lib.prompts.map((p) => p.id).sort().join()), ['m', 'a,b,m', 'a,b,m']);
  assert.deepEqual(pc.find('a').apart, ['phone1']);
  assert.equal(two.find('a').apart, undefined);
  Sync.forget(pc.lib, () => true);
  assert.equal(pc.find('a').apart, undefined);
});
