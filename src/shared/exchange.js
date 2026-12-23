/*
 * Keeps the library here and the ones on other devices the same. A phone asks, the computer answers;
 * sync.js decides what comes out. This file only knows when and in which order.
 * `app` is the page: { lib(), mark(), takeIn(state, lost, now), save() -> true when it worked, backUp(),
 * received(parcels, device) }.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sync'), require('./lib'));
  else root.PVExchange = factory(root.PVSync, root.PV);
})(typeof self !== 'undefined' ? self : this, function (Sync, Lib) {
  'use strict';

  const COMPUTER = 'computer';
  const OLDER = 'Ambren on your phone and on your computer are different versions. Update both, and they continue.';

  /**
   * The library itself says what it had in common with each device (settings.exchanged), so that this and
   * the library can never disagree. What a device had is too large for that, and is in a file of its own.
   */
  const marks = (app) => app.lib().settings.exchanged;

  /* ---------- sending something to the other device ----------
   * It waits in settings.outbox until the other side says that it has it, and that side remembers what
   * it got (settings.got). So a lost connection neither loses anything nor delivers it twice.
   */

  const waiting = (app, device) => app.lib().settings.outbox[device] || [];

  function send(app, device, parcel) {
    const { settings } = app.lib();
    settings.outbox = { ...settings.outbox, [device]: [...waiting(app, device), parcel].slice(-Lib.MOST_PARCELS) };
    return app.save();
  }

  /** The other side has these. True when that's news. */
  function delivered(app, device, ids) {
    const before = waiting(app, device);
    const left = before.filter((p) => !(ids || []).includes(p.id));
    if (left.length === before.length) return false;
    const { [device]: _, ...others } = app.lib().settings.outbox;
    app.lib().settings.outbox = left.length ? { ...others, [device]: left } : others;
    return true;
  }

  async function receive(app, device, parcels) {
    const { settings } = app.lib();
    const fresh = (Array.isArray(parcels) ? parcels : []).map(Lib.normalizeParcel).filter((p) => p && !settings.got.includes(p.id));
    if (!fresh.length) return;
    settings.got = [...settings.got, ...fresh.map((p) => p.id)].slice(-40);
    app.received(fresh, device);
    await app.save();
  }

  /** The computer's side: what to answer to a phone. */
  async function answer(app, peers, device, message, now = Date.now()) {
    if (message.protocol !== Sync.PROTOCOL) return { protocol: Sync.PROTOCOL };
    if (message.type === 'send') {
      await receive(app, device, message.parcels);
      return { ok: true };
    }
    if (delivered(app, device, message.got)) app.save();
    const reply = await compare(app, peers, device, message, now);
    return waiting(app, device).length ? { ...reply, parcels: waiting(app, device) } : reply;
  }

  async function compare(app, peers, device, message, now) {
    if (message.type === 'look') return { same: message.mark === app.mark() };
    if (message.type !== 'sync') return { failed: true };
    const key = marks(app)[device];
    const kept = key ? await peers.load(device).catch(() => null) : null;
    const memory = kept && [kept.now, kept.was].find((k) => k && k.key === key);
    if (!key) await app.backUp();
    // Nothing may be waited for between reading the library and changing it.
    const done = Sync.answer(memory ? memory.memory : null, Sync.share(app.lib()), message, now);
    const fresh = { key: `${done.memory.sure.mark} ${done.memory.doubt.mark}`, memory: done.memory };
    app.takeIn(done.state, done.lost, now);
    marks(app)[device] = fresh.key;
    await peers.save(device, { now: fresh, was: memory || null });
    if (!(await app.save())) return { failed: true };
    return { state: done.state, lost: done.lost };
  }

  /**
   * The phone's side: one exchange. `ask` sends a message to the computer. Resolves to 'same' when there
   * was nothing new, 'done', 'gone' when the computer disconnected this phone, or 'erase' when it was
   * reported lost.
   */
  async function exchange(app, ask) {
    const { protocol } = { protocol: Sync.PROTOCOL };
    const over = (a) => (a.erase ? 'erase' : a.gone ? 'gone' : '');
    const { got: have } = app.lib().settings;
    const parcels = waiting(app, COMPUTER);
    if (parcels.length) {
      const said = await ask({ protocol, type: 'send', parcels });
      if (over(said)) return over(said);
      if (said.protocol && said.protocol !== protocol) throw OLDER;
      if (said.ok && delivered(app, COMPUTER, parcels.map((p) => p.id))) await app.save();
    }
    const mark = marks(app)[COMPUTER] || '';
    if (mark && mark === app.mark()) {
      const seen = await ask({ protocol, type: 'look', mark, got: have });
      if (over(seen)) return over(seen);
      if (seen.protocol && seen.protocol !== protocol) throw OLDER;
      await receive(app, COMPUTER, seen.parcels);
      if (seen.same && mark === app.mark()) return 'same';
    }
    if (!mark) await app.backUp();
    const sent = Sync.share(app.lib());
    // The categories that a new phone starts with aren't anyone's choice.
    if (!mark && !sent.prompts.length) sent.categories = [];
    const got = await ask({ protocol, type: 'sync', mark, state: sent, got: have, now: Date.now() });
    if (over(got)) return over(got);
    if (got.protocol && got.protocol !== protocol) throw OLDER;
    const state = Sync.normalize(got.state);
    const now = Date.now();
    // What was changed here while the answer was on its way goes on top of it.
    const mine = Sync.share(app.lib());
    if (!mark && !sent.prompts.length) mine.categories = mine.categories.filter((c) => mine.prompts.some((p) => p.categoryId === c.id));
    const merged = Sync.merge(sent, mine, state);
    app.takeIn(merged.state, (got.lost || []).concat(merged.lost), now);
    marks(app)[COMPUTER] = Sync.mark(got.state);
    if (!(await app.save())) throw 'Couldn’t save what came from your computer.';
    await receive(app, COMPUTER, got.parcels);
    return 'done';
  }

  return { COMPUTER, answer, exchange, send, waiting, isEmpty: (lib) => !lib.prompts.some((p) => !Lib.isEmptyPrompt(p)) };
});
