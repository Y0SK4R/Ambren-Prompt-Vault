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
  // 2: where you were writing, and what's sent from one to the other. 3: pages, named versions, and what stays on one device.
  const PROTOCOL = 3;

  // The settings that belong to the person and not to the device.
  const SHARED = ['name', 'picture', 'rules', 'goal', 'restDays'];
  // What was seen or reached: the furthest counts.
  const FURTHEST = ['yearSeen', 'recapSeen'];

  // Parts of an item that only make sense together.
  const PARTS = [['title'], ['content', 'folded', 'paged'], ['bot'], ['limit'], ['categoryId'], ['tags'], ['favorite'], ['pinned'], ['order'], ['archivedAt'], ['kind', 'url'], ['description'], ['rating'], ['icon'], ['linkType', 'typeLocked']];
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

  /* ---------- what stays on one device ----------
   * An item or a category isn't shared with the devices in its `apart`, and a category that is `off` isn't
   * shared with any, nor is what's in it. These two marks never leave the device they're on.
   */

  const isApart = (x, device) => !!device && !!x.apart && x.apart.includes(device);

  /** { items, categories }: the ids of what this library keeps from a device. */
  function held(lib, device) {
    const off = new Set(device ? lib.categories.filter((c) => c.off).map((c) => c.id) : []);
    const items = new Set(lib.prompts.filter((p) => isApart(p, device) || off.has(p.categoryId)).map((p) => p.id));
    const used = new Set(lib.prompts.filter((p) => !items.has(p.id)).map((p) => p.categoryId));
    lib.categories.forEach((c) => isApart(c, device) && !used.has(c.id) && off.add(c.id));
    return { items, categories: off };
  }

  const setApart = (x, device, on) => {
    const list = (x.apart || []).filter((d) => d !== device).concat(on ? [device] : []);
    if (list.length) x.apart = list;
    else delete x.apart;
  };

  const without = ({ apart, off, ...x }) => x;

  /** The same link or text has the same name on every device, whatever its id. */
  const nameOf = (p) => (Lib.isLink(p) ? `link ${Links.linkKey(p.url)}` : `text ${p.title.trim()}\n${p.content.trim()}`);
  /** What a device tells another one before they come together for the first time. */
  const names = (lib) => lib.prompts.filter((p) => !Lib.isEmptyPrompt(p)).map((p) => ({ id: p.id, name: p.deletedAt ? '' : mark(nameOf(p)), link: Lib.isLink(p) }));

  /** Keeps everything here from `device`, except what it has too. `there` is its names(). */
  function keepApart(lib, device, there, categories) {
    const [ids, known] = [new Set(there.map((x) => x.id)), new Set(there.map((x) => x.name).filter(Boolean))];
    names(lib).forEach((x) => {
      if (!ids.has(x.id) && !(x.name && known.has(x.name))) setApart(lib.prompts.find((p) => p.id === x.id), device, true);
    });
    const same = new Set(categories.map((c) => c.toLowerCase()));
    lib.categories.forEach((c) => same.has(c.name.toLowerCase()) || setApart(c, device, true));
  }

  /** Forgets a device that isn't connected any more. */
  const forget = (lib, gone) => [...lib.prompts, ...lib.categories].forEach((x) => x.apart && x.apart.filter(gone).forEach((d) => setApart(x, d, false)));

  /**
   * What a library has in common with the one on `device`, or with any without it. Prompts without any
   * text aren't in it.
   */
  function share(lib, device) {
    const settings = {};
    [...SHARED, ...FURTHEST, 'lastWrite'].forEach((k) => (settings[k] = lib.settings[k]));
    const { items, categories } = held(lib, device);
    if (settings.lastWrite && items.has(settings.lastWrite.id)) settings.lastWrite = null;
    return copy({
      categories: lib.categories.filter((c) => !categories.has(c.id)).map(without),
      prompts: lib.prompts.filter((p) => !Lib.isEmptyPrompt(p) && !items.has(p.id)).map(without).sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)),
      days: lib.days,
      dayNotes: lib.dayNotes,
      uses: lib.uses,
      settings
    });
  }

  /** What arrived from another device, made safe to use. */
  function normalize(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    if (!Array.isArray(src.prompts) || !Array.isArray(src.categories)) throw new Error(tr('That isn’t a library.'));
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
    const saved = mergeSaved(base && base.saved, mine.saved || [], theirs.saved || []);
    if (saved.length) out.saved = saved;
    else delete out.saved;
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

  /** Versions with a name: new ones from both sides, without the ones that either side took away. */
  function mergeSaved(base, mine, theirs) {
    const [before, other] = [base || [], theirs].map((list) => new Map(list.map((v) => [v.id, v])));
    const have = new Set(mine.map((v) => v.id));
    const list = mine.filter((v) => other.has(v.id) || !before.has(v.id)).map((v) => (other.has(v.id) ? choose(before.get(v.id), v, other.get(v.id), true) : v));
    return Lib.normalizeSaved(list.concat(theirs.filter((v) => !have.has(v.id) && !before.has(v.id))));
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
  const touched = (base, item) => !item.deletedAt && [...PARTS, ['saved'], ['deletedAt']].some((keys) => !same(pick(base, keys), pick(item, keys)));

  function mergeCategories(base, mine, theirs, names) {
    const before = new Map((base || []).map((c) => [c.id, c]));
    const other = new Map(theirs.map((c) => [c.id, c]));
    const have = new Map(mine.map((c) => [c.id, c]));
    // The same name on both sides is the same category, even when each side made its own.
    theirs.forEach((c) => {
      if (have.has(c.id) || before.has(c.id)) return;
      // One that the other side replaced with its own is gone, so it can't be the twin.
      const stays = (m) => !other.has(m.id) && !(before.has(m.id) && same(before.get(m.id), m));
      const twin = mine.find((m) => m.name.toLowerCase() === c.name.toLowerCase() && stays(m));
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
    const twinOf = (p) => (p.deletedAt || (base && !Lib.isLink(p)) ? null : nameOf(p));
    const byName = new Map(mine.prompts.filter((p) => !others.has(p.id) && !before.has(p.id)).map((p) => [twinOf(p), p.id]));
    const takenUp = new Set();
    renamed.forEach((p) => {
      const id = !have.has(p.id) && !before.has(p.id) && twinOf(p) && byName.get(twinOf(p));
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
   * holds on to them. The texts that change are noted in `history`. What's kept from `device` stays.
   * Returns what's different: { changed: Set of ids, any }.
   */
  function apply(lib, state, history, now, lost, device) {
    const before = canonical(share(lib, device));
    const mineOnly = held(lib, device);
    const changed = new Set();
    const next = new Map(state.prompts.map((p) => [p.id, p]));
    lib.prompts = lib.prompts.filter((p) => {
      if (next.has(p.id) || Lib.isEmptyPrompt(p) || mineOnly.items.has(p.id)) return true; // one that's still being written stays
      changed.add(p.id);
      return false;
    });
    const have = new Map(lib.prompts.map((p) => [p.id, p]));
    state.prompts.forEach((p) => {
      const mine = have.get(p.id);
      if (!mine) {
        lib.prompts.push(copy(p));
        changed.add(p.id);
      } else if (!same(without(mine), p)) {
        if (history && !Lib.isLink(p)) History.note(history, p.id, { at: mine.updatedAt, title: mine.title, text: mine.content }, { title: p.title, text: p.content }, now);
        const { apart } = mine; // from another device
        Object.keys(mine).forEach((k) => delete mine[k]);
        Object.assign(mine, copy(p), apart ? { apart } : {});
        changed.add(p.id);
      }
    });
    if (history) {
      (lost || []).forEach((l) => {
        const p = next.get(l.id);
        if (p) History.aside(history, l.id, { at: p.updatedAt, title: p.title, text: p.content }, l, now);
      });
    }
    // The ones that only this device has stay behind the one they came after.
    const local = lib.categories;
    const there = new Set(state.categories.map((c) => c.id));
    const used = new Set(lib.prompts.filter((p) => mineOnly.items.has(p.id)).map((p) => p.categoryId));
    const list = state.categories.map((c) => ({ ...copy(c), ...marksOf(local.find((x) => x.id === c.id), device) }));
    local.forEach((c, i) => {
      if (there.has(c.id) || !(mineOnly.categories.has(c.id) || used.has(c.id))) return;
      if (!c.off) setApart(c, device, true);
      list.splice(i ? list.findIndex((x) => x.id === local[i - 1].id) + 1 || list.length : 0, 0, c);
    });
    lib.categories = list;
    ['days', 'dayNotes', 'uses'].forEach((k) => (lib[k] = copy(state[k])));
    const wrote = lib.settings.lastWrite;
    Object.assign(lib.settings, copy(state.settings));
    if (wrote && mineOnly.items.has(wrote.id)) lib.settings.lastWrite = latest(wrote, state.settings.lastWrite);
    return { changed, any: canonical(share(lib, device)) !== before };
  }

  /** The marks of a category that's shared with `device` now. */
  function marksOf(c, device) {
    if (!c) return {};
    const x = { ...c };
    setApart(x, device, false);
    return { ...(x.apart ? { apart: x.apart } : {}), ...(x.off ? { off: true } : {}) };
  }

  /**
   * What a device sends about things that are kept from it here: something it hadn't heard of yet, such as
   * a category that was turned off meanwhile. Its changes are taken over, and it's told that they're gone.
   * Returns { theirs, changed }: what's left to merge, and the ids that changed here.
   */
  function takeBack(lib, base, theirs, device, lost) {
    const changed = new Set();
    // When it has something of its own accord, it isn't a secret from it.
    const ids = new Set(theirs.prompts.map((p) => p.id));
    lib.prompts.forEach((p) => ids.has(p.id) && setApart(p, device, false));
    const off = new Set(lib.categories.filter((c) => c.off).map((c) => c.id));
    const before = new Map(((base && base.prompts) || []).map((p) => [p.id, p]));
    const prompts = theirs.prompts.filter((t) => {
      const mine = lib.prompts.find((p) => p.id === t.id);
      if (!off.has(t.categoryId) && !(mine && off.has(mine.categoryId))) return true;
      const b = before.get(t.id);
      if (!mine) {
        if (b) return true; // deleted here
        lib.prompts.push(copy(t));
        changed.add(t.id);
        return false;
      }
      const from = [];
      const next = mergeItem(b, without(mine), t, from);
      if (!off.has(next.categoryId)) {
        mine.categoryId = next.categoryId; // it's out of there, and the rest is up to merge()
        return true;
      }
      if (!same(next, without(mine))) {
        const { apart } = mine;
        Object.keys(mine).forEach((k) => delete mine[k]);
        Object.assign(mine, next, apart ? { apart } : {});
        lost.push(...from);
        changed.add(t.id);
      }
      return false;
    });
    return { theirs: { ...theirs, prompts, categories: theirs.categories.filter((c) => !off.has(c.id)) }, changed };
  }

  /* ---------- the exchange ----------
   * A phone sends what it has, and the mark of what both had the last time. The computer merges, keeps
   * the result, and sends it back. The answer can get lost, and then the phone asks again with the old
   * mark. That's why the computer remembers two things: what it answered, and what the phone had sent.
   */

  /**
   * The computer's side. `memory` is what it kept for this device, or null. Returns { state, lost, memory,
   * changed }, where `changed` has the ids of what it already changed in the library.
   */
  function answer(memory, lib, message, now, device) {
    const sent = normalize(message.state);
    const known = (memory && [memory.sure, memory.doubt].find((m) => m && m.mark === message.mark)) || null;
    // Below a minute it's not worth the trouble, or just the time it took to get here.
    const off = Number.isFinite(message.now) ? message.now - now : 0;
    const base = known && known.state;
    const early = [];
    const { theirs, changed } = takeBack(lib, base, correctClock(base, sent, Math.abs(off) < 60000 ? 0 : off), device, early);
    const { state, lost } = merge(base, share(lib, device), theirs, 0);
    return { state, lost: lost.concat(early), changed, memory: { sure: { mark: mark(state), state }, doubt: { mark: message.mark, state: sent } } };
  }

  return { held, names, keepApart, forget, setApart, isApart, PROTOCOL, SHARED, canonical, mark, share, normalize, merge, apply, answer };
});
