/*
 * Keeps the library here and the ones on other devices the same. A phone asks, the computer answers;
 * sync.js decides what comes out. This file only knows when and in which order.
 * `app` is the page: { lib(), mark(), takeIn(state, lost, now), save() -> true when it worked, backUp(),
 * received(parcels, device), choose(here, there) }. mark(device) is the mark of what's shared with it.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./sync'), require('./lib'));
  else root.PVExchange = factory(root.PVSync, root.PV);
})(typeof self !== 'undefined' ? self : this, function (Sync, Lib) {
  'use strict';

  const COMPUTER = 'computer';
  /** What to say when the other side answers with another number. Nothing is lost while they wait. */
  const older = (theirs) => tr`Your phone and computer have different versions of Ambren. Update Ambren on your ${theirs < Sync.PROTOCOL ? tr('computer') : tr('phone')}, and they continue.`;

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
    if (message.type === 'meet') return { names: Sync.names(app.lib()).filter((x) => !Sync.held(app.lib(), device).items.has(x.id)), categories: app.lib().categories.filter((c) => !c.off).map((c) => c.name) };
    const reply = await compare(app, peers, device, message, now);
    return waiting(app, device).length ? { ...reply, parcels: waiting(app, device) } : reply;
  }

  async function compare(app, peers, device, message, now) {
    if (message.type === 'look') return { same: message.mark === app.mark(device) };
    if (message.type !== 'sync') return { failed: true };
    const key = marks(app)[device];
    const kept = key ? await peers.load(device).catch(() => null) : null;
    const memory = kept && [kept.now, kept.was].find((k) => k && k.key === key);
    if (!key) await app.backUp();
    // Nothing may be waited for between reading the library and changing it.
    if (!key && message.apart) Sync.keepApart(app.lib(), device, Sync.names(Sync.normalize(message.state)), message.state.categories.map((c) => String(c.name)));
    const done = Sync.answer(memory ? memory.memory : null, app.lib(), message, now, device);
    const fresh = { key: `${done.memory.sure.mark} ${done.memory.doubt.mark}`, memory: done.memory };
    app.takeIn(done.state, done.lost, now, device, done.changed);
    marks(app)[device] = fresh.key;
    await peers.save(device, { now: fresh, was: memory || null });
    if (!(await app.save())) return { failed: true };
    return { state: done.state, lost: done.lost };
  }

  /**
   * The phone's side: one exchange. `ask` sends a message to the computer. Resolves to 'same' when there
   * was nothing new, 'done', 'choose' when the two still have to be told how they come together, 'gone' when the computer disconnected this phone, or 'erase' when it was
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
      if (said.protocol && said.protocol !== protocol) throw older(said.protocol);
      if (said.ok && delivered(app, COMPUTER, parcels.map((p) => p.id))) await app.save();
    }
    const mark = marks(app)[COMPUTER] || '';
    if (mark && mark === app.mark(COMPUTER)) {
      const seen = await ask({ protocol, type: 'look', mark, got: have });
      if (over(seen)) return over(seen);
      if (seen.protocol && seen.protocol !== protocol) throw older(seen.protocol);
      await receive(app, COMPUTER, seen.parcels);
      if (seen.same && mark === app.mark(COMPUTER)) return 'same';
    }
    if (!mark) {
      const { settings } = app.lib();
      if (!settings.joining && !isEmpty(app.lib())) {
        const met = await ask({ protocol, type: 'meet' });
        if (over(met)) return over(met);
        if (met.protocol && met.protocol !== protocol) throw older(met.protocol);
        const there = Array.isArray(met.names) ? met.names.filter((x) => x && typeof x.id === 'string') : [];
        const how = !there.length ? { bring: true, give: true } : await app.choose(Sync.names(app.lib()), there);
        if (!how) return 'choose';
        await app.backUp();
        if (!how.give) Sync.keepApart(app.lib(), COMPUTER, there, (met.categories || []).map(String));
        settings.joining = how;
        if (!(await app.save())) throw tr('Couldn’t save on this phone.');
      } else await app.backUp();
    }
    const { joining } = app.lib().settings;
    const sent = Sync.share(app.lib(), COMPUTER);
    // The categories that a new phone starts with aren't anyone's choice.
    const fresh = !mark && isEmpty(app.lib());
    if (fresh) sent.categories = [];
    const got = await ask({ protocol, type: 'sync', mark, ...(!mark && joining && !joining.bring ? { apart: true } : {}), state: sent, got: have, now: Date.now() });
    if (over(got)) return over(got);
    if (got.protocol && got.protocol !== protocol) throw older(got.protocol);
    const state = Sync.normalize(got.state);
    const now = Date.now();
    // What was changed here while the answer was on its way goes on top of it.
    const mine = Sync.share(app.lib(), COMPUTER);
    if (fresh) mine.categories = mine.categories.filter((c) => mine.prompts.some((p) => p.categoryId === c.id));
    const merged = Sync.merge(sent, mine, state);
    app.takeIn(merged.state, (got.lost || []).concat(merged.lost), now, COMPUTER);
    marks(app)[COMPUTER] = Sync.mark(got.state);
    app.lib().settings.joining = null;
    if (!(await app.save())) throw tr('Couldn’t save what came from your computer.');
    await receive(app, COMPUTER, got.parcels);
    return 'done';
  }

  const isEmpty = (lib) => !lib.prompts.some((p) => !Lib.isEmptyPrompt(p));

  return { COMPUTER, answer, exchange, send, waiting, isEmpty };
});
