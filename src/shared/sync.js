/*
 * Brings two copies of a library together after both were changed, as with a phone and a computer.
 * `base` is what both had after the last time, so it's clear what changed on each side since then.
 * Loaded as a plain <script> in the renderer (exposes window.PVSync) and via require() in Node.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./lib'), require('./links'), require('./days'), require('./history'));
  else root.PVSync = factory(root.PV, root.PVLinks, root.PVDays, root.PVHistory);
})(typeof self !== 'undefined' ? self : this, function (Lib, Links, Days, History) {
  'use strict';

  // Goes up when what's shared changes. Two sides with different numbers don't exchange anything:
  // the older one would drop what it doesn't know, and that would look like deleting it.
  const PROTOCOL = 2; // 2: where you were writing, and what's sent from one to the other

  // The settings that belong to the person and not to the device.
  const SHARED = ['name', 'picture', 'rules', 'goal', 'restDays'];
  // What was seen or reached: the furthest counts.
  const FURTHEST = ['yearSeen', 'recapSeen'];

  // Parts of an item that only make sense together.
  const PARTS = [['title'], ['content', 'folded'], ['categoryId'], ['tags'], ['favorite'], ['pinned'], ['order'], ['archivedAt'], ['kind', 'url'], ['description'], ['rating'], ['icon'], ['linkType', 'typeLocked']];
  const TEXT = ['title', 'content', 'url'];
  const TIMES = ['createdAt', 'updatedAt', 'lastUsedAt', 'deletedAt', 'archivedAt'];

  const copy = (v) => JSON.parse(JSON.stringify(v));

  /** The same text for the same content, whatever the order of the keys. */
  function canonical(v) {
    if (Array.isArray(v)) return `[${v.map(canonical).join(',')}]`;
    if (v && typeof v === 'object') {
      const keys = Object.keys(v).filter((k) => v[k] !== undefined).sort();
      return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(',')}}`;
    }
    return JSON.stringify(v === undefined ? null : v);
  }
  const same = (a, b) => a === b || canonical(a) === canonical(b);

  /** A short name for a state (cyrb53, twice). It tells states apart; it doesn't protect anything. */
  function mark(state) {
    const text = canonical(state);
    const half = (seed) => {
      let a = 0xdeadbeef ^ seed;
      let b = 0x41c6ce57 ^ seed;
      for (let i = 0; i < text.length; i++) {
        const c = text.charCodeAt(i);
        a = Math.imul(a ^ c, 2654435761);
        b = Math.imul(b ^ c, 1597334677);
      }
      a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
      b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
      return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
    };
    return `${half(0)}.${half(77)}`;
  }

  /** What a library has in common with those on other devices. Prompts without any text aren't in it. */
  function share(lib) {
    const settings = {};
    [...SHARED, ...FURTHEST, 'lastWrite'].forEach((k) => (settings[k] = lib.settings[k]));
    return copy({
      categories: lib.categories,
      prompts: lib.prompts.filter((p) => !Lib.isEmptyPrompt(p)).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
      days: lib.days,
      dayNotes: lib.dayNotes,
      uses: lib.uses,
      settings
    });
  }

  /** What arrived from another device, made safe to use. */
  function normalize(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    if (!Array.isArray(src.prompts) || !Array.isArray(src.categories)) throw new Error('That isn’t a library.');
    return share(Lib.normalizeLibrary({ ...src, days: src.days || {} }));
  }

  /** One side changed it: that one. Both did: `mine` when it's the newer one. */
  function choose(base, mine, theirs, mineIsNewer) {
    if (same(mine, theirs) || same(base, theirs)) return mine;
    if (same(base, mine)) return theirs;
    return mineIsNewer ? mine : theirs;
  }

  /** Where you were writing last, on whichever device that was. */
  const latest = (a, b) => (!a || (b && (b.when > a.when || (b.when === a.when && canonical(b) > canonical(a)))) ? b : a);

  const added = (base, mine, theirs) => Math.max(0, (mine || 0) + (theirs || 0) - (base || 0));
  const later = (a, b) => (a && b ? Math.max(a, b) : a || b || null);
  const pick = (item, keys) => keys.map((k) => (item[k] === undefined ? null : item[k]));

  /** `lost` gets the text that had to give way. Without a base, the newer one is taken whole. */
  function mergeItem(base, mine, theirs, lost) {
    const newer = mine.updatedAt >= theirs.updatedAt;
    const out = { ...mine };
    const side = (keys) => {
      const [b, m, t] = [base && pick(base, keys), pick(mine, keys), pick(theirs, keys)];
      if (same(m, t) || (b && same(b, t))) return mine;
      if (b && same(b, m)) return theirs;
      return newer ? mine : theirs;
    };
    PARTS.forEach((keys) => {
      const from = side(keys);
      keys.forEach((k) => {
        if (from[k] === undefined) delete out[k];
        else out[k] = from[k];
      });
    });
    const time = (k, both) => (base && base[k] === theirs[k] ? mine[k] : base && base[k] === mine[k] ? theirs[k] : both(mine[k], theirs[k]));
    out.createdAt = time('createdAt', Math.min);
    out.updatedAt = time('updatedAt', Math.max);
    out.lastUsedAt = time('lastUsedAt', later);
    out.useCount = base ? added(base.useCount, mine.useCount, theirs.useCount) : Math.max(mine.useCount, theirs.useCount);
    out.deletedAt = deleted(base, mine, theirs, newer, time);

    const loser = newer ? theirs : mine;
    const both = !base || (base.content !== mine.content && base.content !== theirs.content);
    if (both && mine.content !== theirs.content && loser.content !== out.content && loser.content.trim()) {
      lost.push({ id: mine.id, at: loser.updatedAt, title: loser.title, text: loser.content });
    }
    return out;
  }

  /** Text that was written after the other side deleted the item brings it back. */
  function deleted(base, mine, theirs, newer, time) {
    if (mine.deletedAt && theirs.deletedAt) return time('deletedAt', later);
    if (!mine.deletedAt && !theirs.deletedAt) return null;
    const [gone, there] = mine.deletedAt ? [mine, theirs] : [theirs, mine];
    if (!base) return newer === (gone === mine) ? gone.deletedAt : null;
    if (base.deletedAt) return null; // the other side brought it back
    const written = TEXT.some((k) => !same(base[k], there[k]));
    return written && there.updatedAt > gone.deletedAt ? null : gone.deletedAt;
  }

  /** Has this side done something with an item that's gone for good on the other side? */
  const touched = (base, item) => !item.deletedAt && [...PARTS, ['deletedAt']].some((keys) => !same(pick(base, keys), pick(item, keys)));

  function mergeCategories(base, mine, theirs, names) {
    const before = new Map((base || []).map((c) => [c.id, c]));
    const other = new Map(theirs.map((c) => [c.id, c]));
    const have = new Map(mine.map((c) => [c.id, c]));
    // The same name on both sides is the same category, even when each side made its own.
    theirs.forEach((c) => {
      if (have.has(c.id) || before.has(c.id)) return;
      const twin = mine.find((m) => m.name.toLowerCase() === c.name.toLowerCase() && !other.has(m.id));
      if (twin) names.set(c.id, twin.id);
    });
    const merged = new Map();
    mine.forEach((m) => {
      const [b, t] = [before.get(m.id), other.get(m.id)];
      if (t) merged.set(m.id, { id: m.id, name: b ? choose(b.name, m.name, t.name, true) : m.name, color: b ? choose(b.color, m.color, t.color, true) : m.color });
      else if (!b || !same(b, m)) merged.set(m.id, m); // new here, or changed here after it was deleted there
    });
    theirs.forEach((t) => {
      if (have.has(t.id) || names.has(t.id)) return;
      const b = before.get(t.id);
      if (!b || !same(b, t)) merged.set(t.id, t);
    });
    const ids = (list) => list.map((c) => c.id);
    // Whose order: that of the side that changed the list, or else of the one that moved something.
    const known = (list) => ids(list).filter((id) => before.has(id) && have.has(id) && other.has(id));
    const still = (list) => same(ids(list), ids(base));
    const moved = (list) => !same(known(list), known(base));
    const follow = base && !still(theirs) && (still(mine) || (moved(theirs) && !moved(mine)));
    const order = follow ? [...ids(theirs), ...ids(mine)] : [...ids(mine), ...ids(theirs)];
    return [...new Set(order)].filter((id) => merged.has(id)).map((id) => merged.get(id));
  }

  /** Counters per key: { key: [n, …] } or { key: { id: n } }. */
  function mergeCounts(base, mine, theirs) {
    const out = Array.isArray(mine) || Array.isArray(theirs) ? [] : {};
    new Set([...Object.keys(mine || {}), ...Object.keys(theirs || {})]).forEach((k) => {
      const [b, m, t] = [base && base[k], mine && mine[k], theirs && theirs[k]];
      if (typeof (m === undefined ? t : m) === 'object') out[k] = mergeCounts(base && (b || (Array.isArray(m || t) ? [] : {})), m, t);
      else out[k] = base ? added(b, m, t) : Math.max(m || 0, t || 0);
    });
    return out;
  }

  function mergeNotes(base, mine, theirs) {
    const out = {};
    new Set([...Object.keys(mine), ...Object.keys(theirs)]).forEach((k) => {
      const [b, m, t] = [(base || {})[k] || '', mine[k] || '', theirs[k] || ''];
      let text = b && m !== b && t !== b && m !== t ? [m, t].filter(Boolean).join(' · ') : choose(b, m, t, true);
      if (!b && m && t && m !== t) text = m.includes(t) ? m : t.includes(m) ? t : `${m} · ${t}`;
      if (text) out[k] = text.slice(0, Days.NOTE);
    });
    return out;
  }

  /** The other side's clock may be wrong. Only what's new since `base` was written with it. */
  function correctClock(base, theirs, ahead) {
    if (!ahead) return theirs;
    const before = new Map(((base && base.prompts) || []).map((p) => [p.id, p]));
    const { lastWrite } = theirs.settings;
    const was = base && base.settings && base.settings.lastWrite;
    const wrote = lastWrite && lastWrite.when && !(was && was.when === lastWrite.when);
    return {
      ...theirs,
      settings: wrote ? { ...theirs.settings, lastWrite: { ...lastWrite, when: lastWrite.when - ahead } } : theirs.settings,
      prompts: theirs.prompts.map((p) => {
        const b = before.get(p.id) || {};
        const out = { ...p };
        TIMES.forEach((k) => {
          if (out[k] && out[k] !== b[k]) out[k] -= ahead;
        });
        return out;
      })
    };
  }

  /**
   * `mine` and `theirs` as one. `base` is null the first time. `ahead` is how many milliseconds the
   * other side's clock is ahead. Where both changed the same thing and there's no telling which was
   * later, `mine` stays. Returns { state, lost: [{ id, at, title, text }] }.
   */
  function merge(base, mine, theirs, ahead) {
    theirs = correctClock(base, theirs, ahead);
    const lost = [];
    const names = new Map(); // their categories that are one of mine under another id
    const categories = mergeCategories(base && base.categories, mine.categories, theirs.categories, names);
    const there = new Set(categories.map((c) => c.id));
    const renamed = theirs.prompts.map((p) => (names.has(p.categoryId) ? { ...p, categoryId: names.get(p.categoryId) } : p));

    const before = new Map(((base && base.prompts) || []).map((p) => [p.id, p]));
    const others = new Map(renamed.map((p) => [p.id, p]));
    const have = new Set(mine.prompts.map((p) => p.id));

    // The same link, or the first time the same text, that each side has under an id of its own.
    const twins = new Map();
    const nameOf = (p) => (p.deletedAt ? null : Lib.isLink(p) ? `link ${Links.linkKey(p.url)}` : base ? null : `text ${p.title.trim()}\n${p.content.trim()}`);
    const byName = new Map(mine.prompts.filter((p) => !others.has(p.id) && !before.has(p.id)).map((p) => [nameOf(p), p.id]));
    const takenUp = new Set();
    renamed.forEach((p) => {
      const id = !have.has(p.id) && !before.has(p.id) && nameOf(p) && byName.get(nameOf(p));
      if (id && !takenUp.has(id)) {
        takenUp.add(id);
        twins.set(id, p);
      }
    });
    const doubled = new Set([...twins.values()].map((p) => p.id));

    const prompts = [];
    mine.prompts.forEach((m) => {
      const b = before.get(m.id);
      const t = others.get(m.id);
      const twin = twins.get(m.id);
      if (t) prompts.push(mergeItem(b, m, t, lost));
      else if (twin) prompts.push({ ...mergeItem(null, m, { ...twin, id: m.id }, lost), useCount: m.useCount + twin.useCount });
      else if (!b || touched(b, m)) prompts.push(m);
    });
    renamed.forEach((t) => {
      if (have.has(t.id) || doubled.has(t.id)) return;
      const b = before.get(t.id);
      if (!b || touched(b, t)) prompts.push(t);
    });

    const settings = {};
    const [bs, ms, ts] = [(base && base.settings) || {}, mine.settings, theirs.settings];
    const plain = Lib.normalizeSettings({});
    SHARED.forEach((k) => (settings[k] = base ? choose(bs[k], ms[k], ts[k], true) : same(ms[k], plain[k]) ? ts[k] : ms[k]));
    FURTHEST.forEach((k) => (settings[k] = ms[k] > ts[k] ? ms[k] : ts[k]));
    settings.lastWrite = latest(ms.lastWrite, ts.lastWrite);

    const state = share(
      Lib.normalizeLibrary({
        categories,
        prompts: prompts.map((p) => (p.categoryId && !there.has(p.categoryId) ? { ...p, categoryId: null } : p)),
        days: mergeCounts(base && base.days, mine.days, theirs.days),
        dayNotes: mergeNotes(base && base.dayNotes, mine.dayNotes, theirs.dayNotes),
        uses: mergeCounts(base && base.uses, mine.uses, theirs.uses),
        settings
      })
    );
    return { state, lost };
  }

  /**
   * Puts a merged state into the library itself. Items keep being the same objects, because the page
   * holds on to them. The texts that change are noted in `history`.
   * Returns what's different: { changed: Set of ids, any }.
   */
  function apply(lib, state, history, now, lost) {
    const before = canonical(share(lib));
    const changed = new Set();
    const next = new Map(state.prompts.map((p) => [p.id, p]));
    lib.prompts = lib.prompts.filter((p) => {
      if (next.has(p.id) || Lib.isEmptyPrompt(p)) return true; // one that's still being written stays
      changed.add(p.id);
      return false;
    });
    const have = new Map(lib.prompts.map((p) => [p.id, p]));
    state.prompts.forEach((p) => {
      const mine = have.get(p.id);
      if (!mine) {
        lib.prompts.push(copy(p));
        changed.add(p.id);
      } else if (!same(mine, p)) {
        if (history && !Lib.isLink(p)) History.note(history, p.id, { at: mine.updatedAt, title: mine.title, text: mine.content }, { title: p.title, text: p.content }, now);
        Object.keys(mine).forEach((k) => delete mine[k]);
        Object.assign(mine, copy(p));
        changed.add(p.id);
      }
    });
    if (history) {
      (lost || []).forEach((l) => {
        const p = next.get(l.id);
        if (p) History.aside(history, l.id, { at: p.updatedAt, title: p.title, text: p.content }, l, now);
      });
    }
    lib.categories = copy(state.categories);
    ['days', 'dayNotes', 'uses'].forEach((k) => (lib[k] = copy(state[k])));
    Object.assign(lib.settings, copy(state.settings));
    return { changed, any: canonical(share(lib)) !== before };
  }

  /* ---------- the exchange ----------
   * A phone sends what it has, and the mark of what both had the last time. The computer merges, keeps
   * the result, and sends it back. The answer can get lost, and then the phone asks again with the old
   * mark. That's why the computer remembers two things: what it answered, and what the phone had sent.
   */

  /** The computer's side. `memory` is what it kept for this device, or null. Returns { state, lost, memory }. */
  function answer(memory, mine, message, now) {
    const theirs = normalize(message.state);
    const known = (memory && [memory.sure, memory.doubt].find((m) => m && m.mark === message.mark)) || null;
    // Below a minute it's not worth the trouble, or just the time it took to get here.
    const off = Number.isFinite(message.now) ? message.now - now : 0;
    const { state, lost } = merge(known && known.state, mine, theirs, Math.abs(off) < 60000 ? 0 : off);
    return { state, lost, memory: { sure: { mark: mark(state), state }, doubt: { mark: message.mark, state: theirs } } };
  }

  return { PROTOCOL, SHARED, canonical, mark, share, normalize, merge, apply, answer };
});
