/*
 * Which days the app was used, for the calendar on the home screen.
 * A library keeps { '2026-12-22': [copied, written, saved, tidied] }, in the computer's own time zone.
 * Loaded as a plain <script> in the renderer (exposes window.PVDays) and via require() in Node.
 */
(function (root, days) {
  if (typeof module === 'object' && module.exports) module.exports = days;
  else root.PVDays = days;
})(typeof self !== 'undefined' ? self : this, (function () {
  'use strict';

  const KINDS = ['copied', 'written', 'saved', 'tidied'];
  const two = (n) => String(n).padStart(2, '0');

  /** '2026-12-22' for a moment (a number or a Date). */
  function key(t) {
    const d = new Date(t);
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  }

  /** Noon on that day, so that clocks going forward or back don't matter. */
  function dateOf(k) {
    const [y, m, d] = k.split('-').map(Number);
    return new Date(y, m - 1, d, 12);
  }

  function shift(k, by) {
    const d = dateOf(k);
    d.setDate(d.getDate() + by);
    return key(d);
  }

  function normalize(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.keys(raw)
      .filter((k) => /^\d{4}-\d\d-\d\d$/.test(k) && key(dateOf(k)) === k)
      .sort()
      .forEach((k) => {
        const counts = KINDS.map((_, i) => {
          const n = Array.isArray(raw[k]) ? raw[k][i] : 0;
          return Number.isFinite(n) && n > 0 ? Math.min(99999, Math.floor(n)) : 0;
        });
        if (counts.some(Boolean)) out[k] = counts;
      });
    return out;
  }

  function add(days, kind, t, many = 1) {
    if (many < 1) return;
    const k = key(t);
    if (!days[k]) days[k] = KINDS.map(() => 0);
    days[k][KINDS.indexOf(kind)] += many;
  }

  /** For libraries from before there was a calendar: what the dates of the items still tell. */
  function fromItems(items) {
    const days = {};
    items.forEach((p) => {
      add(days, p.kind === 'link' ? 'saved' : 'written', p.createdAt);
      if (key(p.updatedAt) !== key(p.createdAt)) add(days, 'written', p.updatedAt);
      if (p.lastUsedAt) add(days, 'copied', p.lastUsedAt);
    });
    return normalize(days);
  }

  /** Two logs of the same days, as after an import. */
  function merge(a, b) {
    const out = normalize(a);
    Object.entries(normalize(b)).forEach(([k, counts]) => {
      out[k] = out[k] ? out[k].map((n, i) => Math.max(n, counts[i])) : counts;
    });
    return out;
  }

  /** How full a day is drawn: 0 to 3. */
  function level(counts) {
    const n = counts ? counts.reduce((a, b) => a + b, 0) : 0;
    return n >= 8 ? 3 : n >= 3 ? 2 : n ? 1 : 0;
  }

  /** Is this one of the weekdays (0 is Sunday) that the user takes off? */
  const isRest = (k, rest) => !!rest && rest.includes(dateOf(k).getDay());

  /**
   * Days in a row until now. Today still counts as possible, so an unused today doesn't end it, and
   * neither do the days off.
   */
  function streak(days, now, rest) {
    let k = key(now);
    let n = 0;
    if (!days[k]) k = shift(k, -1);
    for (let skipped = 0; skipped < 7; ) {
      if (days[k]) {
        n++;
        skipped = 0;
      } else if (isRest(k, rest)) skipped++;
      else break;
      k = shift(k, -1);
    }
    return n;
  }

  /** The longest row of days there has been. */
  function longest(days, rest) {
    const used = Object.keys(days).sort();
    let best = 0;
    let n = 0;
    used.forEach((k, i) => {
      let before = shift(k, -1);
      while (i && before > used[i - 1] && isRest(before, rest)) before = shift(before, -1);
      n = i && before === used[i - 1] ? n + 1 : 1;
      best = Math.max(best, n);
    });
    return best;
  }

  /**
   * The days as columns of a week, oldest first: [[key, …7]]. The last column has today in it.
   * `first` is the day a week starts with: 1 is Monday, 7 is Sunday.
   */
  function weeks(now, many, first = 1) {
    const today = key(now);
    const start = shift(today, -((dateOf(today).getDay() + 7 - (first % 7)) % 7) - (many - 1) * 7);
    return Array.from({ length: many }, (_, w) => Array.from({ length: 7 }, (_, d) => shift(start, w * 7 + d)));
  }

  /** The weeks of a calendar year; days outside it are null. */
  function yearWeeks(year, first = 1) {
    const end = `${year}-12-31`;
    const lead = (new Date(year, 0, 1, 12).getDay() + 7 - (first % 7)) % 7;
    const all = Math.round((dateOf(end) - dateOf(`${year}-01-01`)) / 864e5) + 1;
    return weeks(dateOf(end), Math.ceil((lead + all) / 7), first).map((w) => w.map((k) => (k.startsWith(String(year)) ? k : null)));
  }

  /** How many days of this week the app was used. */
  const thisWeek = (days, now, first) => weeks(now, 1, first)[0].filter((k) => days[k]).length;

  /** How long ago the app was last used before today, in days; null when it never was. */
  function daysAway(days, now) {
    const today = key(now);
    const last = Object.keys(days).filter((k) => k <= today).sort().pop();
    return last ? Math.round((dateOf(today) - dateOf(last)) / 864e5) : null;
  }

  /** The same day one month, three months, and one or more years ago: [{ key, months }]. */
  function sameDayBefore(now) {
    const d = dateOf(key(now));
    return [1, 3, 6, 12, 24, 36].flatMap((months) => {
      const then = new Date(d.getFullYear(), d.getMonth() - months, d.getDate(), 12);
      return then.getDate() === d.getDate() ? [{ key: key(then), months }] : []; // February has no 30th
    });
  }

  const NOTE = 200;
  function normalizeNotes(raw) {
    if (!raw || typeof raw !== 'object') return {};
    return Object.fromEntries(Object.entries(raw).filter(([k, v]) => /^\d{4}-\d\d-\d\d$/.test(k) && typeof v === 'string' && v.trim()).map(([k, v]) => [k, v.slice(0, NOTE)]));
  }

  /** What was copied how often in a month: { '2026-12': { id: times } }. The last thirteen months are kept. */
  function normalizeUses(raw) {
    if (!raw || typeof raw !== 'object') return {};
    const months = Object.keys(raw).filter((k) => /^\d{4}-\d\d$/.test(k) && raw[k] && typeof raw[k] === 'object').sort().slice(-13);
    return Object.fromEntries(months.map((m) => [m, Object.fromEntries(Object.entries(raw[m]).filter(([, n]) => Number.isFinite(n) && n > 0))]));
  }

  function use(uses, id, t) {
    const m = key(t).slice(0, 7);
    if (!uses[m]) uses[m] = {};
    uses[m][id] = (uses[m][id] || 0) + 1;
  }

  /**
   * A month ('2026-12') or a year ('2026') in numbers:
   * { active, counts, busiest, month: the busiest one, longest, most: { id, times }, top: [those, …] }.
   */
  function recap(days, uses, period, rest) {
    const own = Object.fromEntries(Object.entries(days).filter(([k]) => k.startsWith(period)));
    const sum = (k) => own[k].reduce((a, b) => a + b, 0);
    const keys = Object.keys(own).sort();
    const used = {};
    Object.keys(uses).filter((m) => m.startsWith(period)).forEach((m) => Object.entries(uses[m]).forEach(([id, n]) => (used[id] = (used[id] || 0) + n)));
    const top = Object.entries(used).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([id, times]) => ({ id, times }));
    const months = {};
    keys.forEach((k) => (months[k.slice(0, 7)] = (months[k.slice(0, 7)] || 0) + sum(k)));
    return {
      active: keys.length,
      counts: KINDS.map((_, i) => keys.reduce((n, k) => n + own[k][i], 0)),
      busiest: keys.reduce((a, k) => (a && sum(a) >= sum(k) ? a : k), null),
      month: Object.keys(months).reduce((a, m) => (a && months[a] >= months[m] ? a : m), null),
      longest: longest(own, rest),
      most: top[0] || null,
      top
    };
  }

  return { KINDS, NOTE, key, dateOf, shift, normalize, add, fromItems, merge, level, streak, longest, weeks, yearWeeks, thisWeek, daysAway, sameDayBefore, normalizeNotes, normalizeUses, use, recap };
})());
