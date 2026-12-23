/*
 * How prompts were before. For each prompt it keeps the first text and then only what changed, so a
 * long history stays small: { id: { at, title, text, steps: [[when, from, cut, put, title], …] } }.
 * Loaded as a plain <script> in the renderer (exposes window.PVHistory) and via require() in Node.
 */
(function (root, history) {
  if (typeof module === 'object' && module.exports) module.exports = history;
  else root.PVHistory = history;
})(typeof self !== 'undefined' ? self : this, (function () {
  'use strict';

  const TOGETHER = 10 * 60 * 1000; // changes that follow each other this quickly are one version

  // Half of an emoji can't be saved, so a change never starts or ends inside one.
  const inside = (text, i) => i > 0 && i < text.length && /[\ud800-\udbff]/.test(text[i - 1]) && /[\udc00-\udfff]/.test(text[i]);

  /** What turns one text into the other: from where, how much goes, and what comes instead. */
  function change(a, b) {
    const most = Math.min(a.length, b.length);
    let from = 0;
    while (from < most && a[from] === b[from]) from++;
    while (inside(a, from) || inside(b, from)) from--;
    let end = 0;
    while (end < most - from && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
    while (end && (inside(a, a.length - end) || inside(b, b.length - end))) end--;
    return [from, a.length - end - from, b.slice(from, b.length - end)];
  }

  const apply = (text, [, from, cut, put]) => text.slice(0, from) + put + text.slice(from + cut);

  function normalize(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    Object.entries(raw).forEach(([id, e]) => {
      if (!e || typeof e.text !== 'string' || !Number.isFinite(e.at) || !Array.isArray(e.steps)) return;
      let { text } = e;
      const steps = [];
      for (const s of e.steps) {
        // After a broken step nothing that follows can be trusted.
        if (!Array.isArray(s) || !s.slice(0, 3).every(Number.isFinite) || typeof s[3] !== 'string' || s[1] < 0 || s[2] < 0 || s[1] + s[2] > text.length) break;
        text = apply(text, s);
        steps.push([s[0], s[1], s[2], s[3], String(s[4] || '')]);
      }
      if (steps.length) out[id] = { at: e.at, title: String(e.title || ''), text: e.text, steps };
    });
    return out;
  }

  /** Every version of a prompt, oldest first: [{ at, title, text, from, to }]. What was new is between from and to. */
  function versions(entry) {
    if (!entry) return [];
    const all = [{ at: entry.at, title: entry.title, text: entry.text, from: 0, to: 0 }];
    entry.steps.forEach((s) => all.push({ at: s[0], title: s[4], text: apply(all[all.length - 1].text, s), from: s[1], to: s[1] + s[3].length }));
    return all;
  }

  /** Notes that a prompt changed. `was` is { at, title, text }, `now` is { title, text }. */
  function note(history, id, was, now, t) {
    if (was.text === now.text && was.title === now.title) return;
    if (!history[id]) {
      if (!was.text && !was.title) return; // a new prompt starts with its first words
      history[id] = { at: was.at, title: was.title, text: was.text, steps: [] };
    }
    const entry = history[id];
    const all = versions(entry);
    let last = all[all.length - 1];
    if (all.length > 1 && t - last.at < TOGETHER && t >= last.at) {
      entry.steps.pop();
      last = all[all.length - 2];
    }
    if (last.text !== now.text || last.title !== now.title) entry.steps.push([t, ...change(last.text, now.text), now.title]);
    if (!entry.steps.length) delete history[id];
  }

  /** Keeps a text that had to give way to `now` as a version of its own, just before it. */
  function aside(history, id, now, lost, t) {
    const entry = history[id] || (history[id] = { at: Math.min(now.at, t), title: now.title, text: now.text, steps: [] });
    const all = versions(entry);
    const last = all[all.length - 1];
    if (all.some((v) => v.text === lost.text && v.title === lost.title)) {
      if (!entry.steps.length) delete history[id];
      return;
    }
    entry.steps.push([t, ...change(last.text, lost.text), lost.title], [t, ...change(lost.text, now.text), now.title]);
  }

  /** Forgets the prompts that aren't there any more. Says whether there were any. */
  function tidy(history, ids) {
    const there = new Set(ids);
    const gone = Object.keys(history).filter((id) => !there.has(id));
    gone.forEach((id) => delete history[id]);
    return gone.length > 0;
  }

  return { TOGETHER, change, normalize, versions, note, aside, tidy };
})());
