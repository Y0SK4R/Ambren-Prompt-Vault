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

  /** The last seven days, today last. */
  const week = (now) => Array.from({ length: 7 }, (_, i) => shift(key(now), i - 6));

  /** Days in a row until now. Today still counts as possible, so an unused today doesn't end it. */
  function streak(days, now) {
    const today = key(now);
    let k = days[today] ? today : shift(today, -1);
    let n = 0;
    while (days[k]) {
      n++;
      k = shift(k, -1);
    }
    return n;
  }

  /**
   * The months to show, oldest first: from the first day used, at least three and at most ten years.
   * [{ year, month, lead, keys }], where `lead` is how many empty places come before the first.
   * `first` is the day a week starts with: 1 is Monday, 7 is Sunday. `across`: how many are next to
   * each other, so that the last line is full.
   */
  function months(days, now, first = 1, across = 1) {
    const end = dateOf(key(now));
    const used = Object.keys(days).filter((k) => k <= key(now)).sort()[0];
    const start = used ? dateOf(used) : end;
    const span = (end.getFullYear() - start.getFullYear()) * 12 + end.getMonth() - start.getMonth() + 1;
    const all = Math.ceil(Math.min(120, Math.max(3, span)) / across) * across;
    return Array.from({ length: all }, (_, i) => {
      const d = new Date(end.getFullYear(), end.getMonth() - (all - 1 - i), 1, 12);
      const [year, month] = [d.getFullYear(), d.getMonth()];
      const many = new Date(year, month + 1, 0, 12).getDate();
      return { year, month, lead: (d.getDay() + 7 - (first % 7)) % 7, keys: Array.from({ length: many }, (_, n) => `${year}-${two(month + 1)}-${two(n + 1)}`) };
    });
  }

  return { KINDS, key, dateOf, shift, normalize, add, fromItems, merge, level, week, streak, months };
})());
